import { Actor, log } from 'apify';
import { gotScraping } from 'got-scraping';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

// courtId -> human-readable jurisdiction label ("Federal District", "State Supreme", ...).
// Harvested from CourtListener's own /courts/ (both in_use=true and in_use=false) with the
// code->label table taken from the OPTIONS endpoint's jurisdiction choices, so all of it is
// the API's own values rather than hand-written. Cycle 4177 (2026-12-05) rebuilt the
// in_use=true half live (481 courts, up from 472 at the 2026-09-19 harvest -- 9 California
// Court of Appeal district ids flipped in_use=false -> true since then) and re-merged it with
// the unchanged in_use=false harvest: total stayed exactly 3363, and every id's jurisdiction
// code came out byte-identical to the prior build, so this was a provenance-only fix, not a
// content change (bin/vocab-screen's c4167 drift signal was about the stale in_use=true COUNT
// in court-jurisdictions.json's own _source string, not a wrong jurisdiction mapping). 3363 is
// CourtListener's own current full declared court count, which is what makes `knownCourt()`
// below an exhaustive existence test rather than a guess. A court with a blank jurisdiction
// upstream (ohctapp1) is present with a null value rather than omitted, so a real court can
// never read as an unknown id.
// readFileSync + import.meta.url rather than an import attribute: the apify/actor-node:20
// image's exact patch level isn't guaranteed >= 20.10.
const JURISDICTIONS = JSON.parse(readFileSync(new URL('./court-jurisdictions.json', import.meta.url), 'utf8'));

function jurisdictionFor(courtId) {
    if (!courtId) return null;
    return JURISDICTIONS.codes[JURISDICTIONS.courts[courtId]] ?? null;
}

// Distinct from jurisdictionFor(): "the map has no label for this court" and "this court does
// not exist" are different facts, and only the second one is worth warning a buyer about.
function knownCourt(courtId) {
    return Object.prototype.hasOwnProperty.call(JURISDICTIONS.courts, courtId);
}

await Actor.init();
// A watch-mode or recordType=both run can walk thousands of pages sequentially and approach the
// platform timeout with real work still queued. Getting hard-killed there skips the watch-state
// write below (saveWatchRecord), so a timed-out watch customer loses their incremental baseline
// and is re-delivered -- and re-CHARGED for -- the whole result set on the next run (1 TIMED-OUT
// external run observed in 30-day public stats, cycle 1733). Stop proactively with a safety
// margin and save what was collected instead, same pattern as google-news-scraper.
const timeoutAt = Actor.getEnv().timeoutAt?.getTime() ?? null;
const TIME_BUDGET_MARGIN_MS = 45_000;
let timeBudgetExceeded = false;
// Milliseconds of useful work left before the margin starts. Infinity on a local/dev run, where
// the platform sets no deadline.
function remainingMs() { return timeoutAt == null ? Infinity : timeoutAt - Date.now() - TIME_BUDGET_MARGIN_MS; }
function timeBudgetOk() {
    if (remainingMs() <= 0) { timeBudgetExceeded = true; return false; }
    return true;
}
const input = (await Actor.getInput()) ?? {};

const STATUS_MESSAGE_MAX = 500;
// Apify silently truncates `statusMessage` at 500 chars (fleet-wide, found cycle 1760) -- and
// `Actor.fail()`'s message sets that same field. Measured on this Actor's `Actor.fail()` call
// below (cycle 2437): up to 805 chars, since two walkers (docket + opinion) can both fail in the
// same run, doubling the upstream-error text `incompleteDetail` carries. `suffix` is RESERVED out
// of the budget rather than appended after clamping (the clamp-reservation sweep's fleet
// convention, cf. fec-campaign-finance-scraper cycle 2433): the "no partial baseline was saved /
// nothing was charged" disclosure and the branch-specific remediation are billing-relevant and
// must never be the part a long upstream error message pushes off the end -- `incompleteDetail`
// is the part that may be, since its full text already reached RUN_SUMMARY.incompleteDetail and
// (because `seeding` only becomes true inside the `watchMode` branch above, so `seedFailure`
// always implies `watchMode`) the unclamped `log.warning` a few lines above this function always
// fires first.
// c3928: captured here, the one place every `setStatusMessage` call site already routes
// through, so the webhook payload can carry the run's last status text without touching
// any call site. Hoisted above input validation (c4271) so the early bare-input-check throws
// below can route through it too, instead of leaving `statusMessage` null on a FAILED run.
let lastStatusMessage = null;
const clampStatusMessage = (msg, suffix = '') => {
    const budget = Math.max(STATUS_MESSAGE_MAX - suffix.length, 0);
    const result = msg.length <= budget
        ? msg + suffix
        : (() => {
            const cut = msg.slice(0, Math.max(budget - 4, 0));
            const lastSpace = cut.lastIndexOf(' ');
            return `${(lastSpace > 0 ? cut.slice(0, lastSpace) : cut).trimEnd()} ...${suffix}`;
        })();
    lastStatusMessage = result;
    return result;
};

// CourtListener (Free Law Project) publishes a public REST API. The *search index* endpoint
// used here needed NO API token, NO registration and NO cookies through cycle 392 — but
// CourtListener changed policy sometime before cycle 2357, confirmed live with a bare curl
// (401 `Authentication credentials were not provided.` on an anonymous request to the exact
// same endpoint that answered anonymously before). Signup is itself hCaptcha-gated (cycle 2358),
// so the owner created a free account by hand and supplied the token (cycle 2362) — this Actor
// now sends it on every search request. Its free tier is rate-limited to 5/min, 50/hr, 125/day,
// SHARED by this one account across every buyer's run (not per-buyer), so the pacing/budget
// machinery below exists to stay under that ceiling proactively rather than just retrying on a
// 429 after the fact.
const BASE = 'https://www.courtlistener.com';
const SEARCH = `${BASE}/api/rest/v4/search/`;
const CL_API_TOKEN = process.env.CL_API_TOKEN ?? null;
if (!CL_API_TOKEN) {
    // A FetchSmith deployment problem, not anything fixable by input — fail loudly and fast,
    // before any charge, rather than letting every walker's first request 401 and get
    // misdiagnosed later as a source-error.
    await Actor.fail(
        'CL_API_TOKEN is not configured for this deployment. CourtListener now requires an authenticated '
        + 'request for search (see README) -- this is a FetchSmith configuration problem, not something '
        + 'fixable by any input. Nothing was charged.',
    );
}

// Shared across every run of this Actor (same account token, since CourtListener's rate limit is
// per-account, not per-run), persisted in a named key-value store, same design as WATCH_STORE
// below. Best-effort only — two runs started at the same instant can still race on this value —
// but even an undercounted shared budget beats no proactive self-throttling at all, given the
// account-wide cooldown risk of repeatedly tripping 429s (observed cycle 715).
const RATE_STORE = 'fetchsmith-courtlistener-ratelimit';
const RATE_LIMIT_MINUTE = { windowMs: 60_000, max: 4 }; // CourtListener allows 5/min; stay under
const RATE_LIMIT_HOUR = { windowMs: 3_600_000, max: 45 }; // allows 50/hr
const RATE_LIMIT_DAY = { windowMs: 86_400_000, max: 115 }; // allows 125/day
let rateStore = null;
let requestLog = []; // epoch-ms timestamps of real requests sent, trimmed to the last 24h
let rateLimitExceeded = false; // the shared daily budget ran out -- distinct from timeBudgetExceeded

async function loadRateLog() {
    rateStore = await Actor.openKeyValueStore(RATE_STORE);
    const saved = await rateStore.getValue('timestamps');
    const cutoff = Date.now() - RATE_LIMIT_DAY.windowMs;
    requestLog = Array.isArray(saved) ? saved.filter((t) => typeof t === 'number' && t > cutoff) : [];
}

function countSince(windowMs) {
    const cutoff = Date.now() - windowMs;
    return requestLog.filter((t) => t > cutoff).length;
}

function dailyBudgetExhausted() { return countSince(RATE_LIMIT_DAY.windowMs) >= RATE_LIMIT_DAY.max; }

// Sleeps as needed BEFORE a request so this run (and every other buyer's run sharing the same
// account token) stays under CourtListener's minute/hour ceilings -- proactive pacing, not a
// retry after a 429. Capped by remainingMs() the same way the existing retry backoff is, so
// pacing can never itself blow through the platform run timeout; timeBudgetOk() re-checked right
// after is what turns a capped wait into a clean time-budget stop instead of a request sent late.
async function paceRequest() {
    for (const { windowMs, max } of [RATE_LIMIT_MINUTE, RATE_LIMIT_HOUR]) {
        const cutoff = Date.now() - windowMs;
        const recent = requestLog.filter((t) => t > cutoff);
        if (recent.length >= max) {
            const waitMs = Math.max(0, recent[0] + windowMs - Date.now()) + 250;
            await sleep(Math.min(waitMs, Math.max(0, remainingMs())));
        }
    }
}

async function recordRequest() {
    requestLog.push(Date.now());
    const cutoff = Date.now() - RATE_LIMIT_DAY.windowMs;
    requestLog = requestLog.filter((t) => t > cutoff);
    // Best-effort persistence after every request -- a crash mid-run still leaves the shared
    // counter accurate up to the last completed request, rather than losing a whole run's worth
    // of usage from the shared account's perspective.
    await rateStore.setValue('timestamps', requestLog);
}

// The search index returns ~20 rows per page and pages with an opaque `cursor=` token carried
// on the response's own `next` URL. There is no per_page knob that survives, and no offset
// paging at all, so the walk must follow `next` verbatim rather than rebuild the query.
const TYPE_FOR = { opinions: 'o', dockets: 'r' };

const recordTypeRaw = String(input.recordType ?? 'both').toLowerCase().trim();
let recordTypes = recordTypeRaw === 'both'
    ? ['opinions', 'dockets']
    : (Object.hasOwn(TYPE_FOR, recordTypeRaw) ? [recordTypeRaw] : ['opinions', 'dockets']);
if (!Object.hasOwn(TYPE_FOR, recordTypeRaw) && recordTypeRaw !== 'both') {
    log.warning(`Unknown recordType "${input.recordType}"; falling back to "both".`);
}

let query = String(input.query ?? '').trim();
const maxResults = Math.min(Math.max(Number(input.maxResults ?? 100), 1), 20000);
const watchLabel = String(input.watchLabel ?? '').trim();
// Off by default: a re-delivered row is a real charge, and most watch labels just want new
// filings. Same default and reasoning as fda-recall-scraper's watchChanges (cycle 848).
const watchChanges = Boolean(input.watchChanges);
const webhookUrlRaw = String(input.webhookUrl ?? '').trim();
let webhookUrl = null;
if (webhookUrlRaw) {
    try {
        const parsed = new URL(webhookUrlRaw);
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') webhookUrl = parsed.toString();
        else log.warning(`webhookUrl "${webhookUrlRaw}" is not http(s); ignoring.`);
    } catch {
        log.warning(`webhookUrl "${webhookUrlRaw}" is not a valid URL; ignoring.`);
    }
}

// CourtListener's opinion index defaults to Published-only when no `stat_*` param is sent —
// verified live cycle 423: a 2024+ "climate" query returned 545 opinions with no stat param
// (identical to `stat_Published=on` alone), 191 with `stat_Unpublished=on` alone, and the
// true total 736 only with both set. So the API's silent default drops ~26% of real matches
// on that query, with nothing in a normal run's output to reveal it — a competitor
// (automation-lab/court-records-scraper) exposes this as a "Status" filter; we already emit
// the underlying `status` field on every opinion row (line below, `normalizeOpinion`) but had
// no way to filter or complete on it. Default "published" reproduces today's exact behavior
// (no existing run's row count changes); "unpublished" and "any" are additive opt-ins.
//
// Re-measured cycle 743 across 4 fresh topic queries: the drop is NOT a constant ~26% — it
// ranged 5.7% ("patent infringement") to 37.2% ("immigration") to 18.8%/13.7% on two others.
// Also found `any` (published+unpublished) was itself silently incomplete: CourtListener's
// opinion `status` field has 5 more real values beyond those two (`stat_Errata`, `stat_Separate`,
// `stat_In-chambers`, `stat_Relating-to`, `stat_Unknown`) — confirmed live, e.g. on "immigration"
// `stat_Unknown=on` alone matched 31,096 real, dated opinions (2023-2025 district-court rows,
// not junk/placeholders) that "any" was dropping on the floor, ~17.7% on top of published+
// unpublished. Widened `any` to all 7 real status flags so it matches its own name.
const OPINION_STAT_PARAM = {
    published: ['stat_Published'],
    unpublished: ['stat_Unpublished'],
    any: ['stat_Published', 'stat_Unpublished', 'stat_Errata', 'stat_Separate', 'stat_In-chambers', 'stat_Relating-to', 'stat_Unknown'],
};
let opinionStatus = String(input.opinionStatus ?? 'published').toLowerCase().trim();
if (!Object.hasOwn(OPINION_STAT_PARAM, opinionStatus)) {
    log.warning(`Unknown opinionStatus "${input.opinionStatus}"; falling back to "published".`);
    opinionStatus = 'published';
}

// Sort order. `order_by=dateFiled asc|desc` is a real server-side sort — verified live cycle
// 458 against the anonymous search endpoint on BOTH indexes: same total count as unsorted,
// just reordered (an opinion from 1746 first vs. one from today first). `citeCount` sort,
// tempting since we already emit `citeCount`, is opinions-only and returned an Internal Server
// Error (not a 400, not a silent ignore) when sent to the docket index — confirmed twice, not
// a fluke — so it is deliberately not exposed; only the field proven safe on both indexes is.
const SORT_PARAM = { relevance: null, datefileddesc: 'dateFiled desc', datefiledasc: 'dateFiled asc' };
let sortByRaw = String(input.sortBy ?? 'relevance').toLowerCase().trim();
if (!Object.hasOwn(SORT_PARAM, sortByRaw)) {
    log.warning(`Unknown sortBy "${input.sortBy}"; falling back to "relevance".`);
    sortByRaw = 'relevance';
}

// CourtListener court IDs are the short slugs in a courtlistener.com/court/<id>/ URL
// ("scotus", "ca9", "cand", "cacb", ...). 3363 exist (live, 2026-12-03), so this is free text rather than an
// enum; an unknown id is not an error upstream, it just matches nothing — warned about below
// (see the `unknownCourts` check, after the startUrl block that can replace this value).
let courts = (Array.isArray(input.courts) ? input.courts : String(input.courts ?? '').split(','))
    .map((c) => String(c).trim().toLowerCase())
    .filter(Boolean);

// Field searches CourtListener's index supports alongside the free-text `q`. These are real
// server-side fields, not full-text — verified live cycle 456 against the anonymous search
// endpoint (a bogus param leaves the result count untouched; each of these changes it):
// party_name "Google LLC" 6,498 vs 2,110,970 baseline on RECAP, atty_name "Smith" 65,978,
// docket_number "1:20-cv-03590" 6, judge "Posner" 8,411 on opinions.
//
// The catch that shapes the whole design below: an index that does not carry a field does NOT
// reject it, it IGNORES it — `type=o&party_name=...` returns 8,313,056 rows, i.e. the entire
// opinion corpus, because the only filter sent was dropped on the floor. Silently billing a
// buyer for a whole corpus is the worst possible failure here, so a filter that one index
// cannot honour narrows the run to the index that can (below), instead of being sent blind.
let partyName = String(input.partyName ?? '').trim();
let attorneyName = String(input.attorneyName ?? '').trim();
let docketNumber = String(input.docketNumber ?? '').trim();
let judge = String(input.judge ?? '').trim();

// A filed-date bound that fails to parse must never be dropped silently. Unlike the
// opinionStatus fallback above — which NARROWS the run and is therefore safe — losing a date
// bound WIDENS it to the whole corpus, and every extra row is billed at the per-result price.
// Measured on build x4edIEyelG6c0JR4A (cycle 589) with the old digit-counting parser:
// filedAfter "2024-6-5" / filedBefore "2024-6-9" stripped to 6 digits each, both returned null,
// both filters vanished, and the run returned 10/10 SCOTUS opinions filed 1795-1831. The same
// parser turned the US-style "06/15/2024" into the nonsense "0615-20-24", which CourtListener
// answers with HTTP 400 ("The date entered has an invalid format") — so the buyer saw a
// retry-then-give-up failure naming a date they never typed.
//
// So: accept every unambiguous spelling of an ISO date, and abort loudly on anything else
// rather than guessing. Day-first vs. month-first ("06/15/2024") is deliberately NOT guessed.
const normDate = (v, field) => {
    const s = String(v ?? '').trim();
    if (!s) return null;
    // YYYY-MM-DD, YYYY-M-D, YYYY/M/D, YYYY.M.D and bare YYYYMMDD. The leading 4-digit year is
    // what makes this unambiguous: "06/15/2024" cannot match it and is rejected below.
    const m = /^(\d{4})\D?(\d{1,2})\D?(\d{1,2})$/.exec(s);
    const bad = (why) => new Error(
        `${field} "${s}" ${why}. Use an ISO date, YYYY-MM-DD — for example "2024-06-05". `
        + 'Stopping instead of ignoring the filter: a filed-date bound that is dropped widens '
        + 'the search to the whole archive (back to the 1700s) and you would be charged for '
        + 'every one of those rows. US-style dates like "06/15/2024" are rejected on purpose, '
        + 'because 06/15 and 15/06 cannot be told apart.',
    );
    if (!m) throw bad('is not a date I can read');
    const [y, mo, d] = [m[1], m[2].padStart(2, '0'), m[3].padStart(2, '0')];
    const iso = `${y}-${mo}-${d}`;
    // Calendar-validate by round-trip: "2024-06-31" parses fine above but CourtListener
    // answers it with HTTP 400, so catch it here where the message can be useful.
    const dt = new Date(`${iso}T00:00:00Z`);
    if (Number.isNaN(dt.getTime()) || dt.toISOString().slice(0, 10) !== iso) {
        throw bad('is not a real calendar date');
    }
    return iso;
};
let filedAfter = normDate(input.filedAfter, 'filedAfter');
let filedBefore = normDate(input.filedBefore, 'filedBefore');

// Optional shortcut: paste a CourtListener search (or API) URL and its filters replace the
// ones above. Both URL shapes use the identical param vocabulary — verified live cycle 393:
// the search UI's own <input name="q"|"type"|"court"|"filed_after"|"filed_before"> fields
// post straight to this page's own query string, which is the same one /api/rest/v4/search/
// accepts. Only "type=o" (Opinions) and "type=r" (RECAP) are supported, matching the two
// indexes this Actor covers; CourtListener's other type values (oa/p/d/pa — oral arguments,
// judges, RECAP-dockets-only, parentheticals) are different entity shapes this schema does
// not model, so a URL carrying one of those is a clear warning, not a silent misparse.
const startUrlRaw = String(input.startUrl ?? '').trim();
if (startUrlRaw) {
    let parsedUrl = null;
    try { parsedUrl = new URL(startUrlRaw); } catch { /* parsedUrl stays null */ }
    if (!parsedUrl || !/(^|\.)courtlistener\.com$/.test(parsedUrl.hostname)) {
        await Actor.fail(clampStatusMessage(`startUrl must be a courtlistener.com search or API URL; got "${startUrlRaw}".`));
    }
    const qp = parsedUrl.searchParams;
    const ignored = [];

    if (qp.has('q')) { query = qp.get('q') ?? ''; } else { ignored.push('query'); }

    const rawType = qp.get('type');
    if (rawType === 'o' || rawType === 'r') {
        recordTypes = rawType === 'o' ? ['opinions'] : ['dockets'];
    } else if (rawType) {
        log.warning(
            `startUrl has type="${rawType}", which this Actor does not support (only Opinions `
            + '"o" and RECAP "r" are). Using the "Record type" field below instead.',
        );
    } else {
        ignored.push('recordType');
    }

    // `court` is submitted as one space-joined value (our own firstUrl() builds it the same
    // way) but the form also allows repeats, so both shapes are collected and flattened.
    const courtValues = qp.getAll('court')
        .flatMap((v) => v.split(/\s+/))
        .map((c) => c.trim().toLowerCase())
        .filter(Boolean);
    if (courtValues.length) { courts = courtValues; } else { ignored.push('courts'); }

    // The advanced-search form posts these under the same names the API reads them under.
    if (qp.has('party_name')) { partyName = (qp.get('party_name') ?? '').trim(); } else { ignored.push('partyName'); }
    if (qp.has('atty_name')) { attorneyName = (qp.get('atty_name') ?? '').trim(); } else { ignored.push('attorneyName'); }
    if (qp.has('docket_number')) { docketNumber = (qp.get('docket_number') ?? '').trim(); } else { ignored.push('docketNumber'); }
    if (qp.has('judge')) { judge = (qp.get('judge') ?? '').trim(); } else { ignored.push('judge'); }

    if (qp.has('filed_after')) { filedAfter = normDate(qp.get('filed_after'), 'startUrl filed_after'); } else { ignored.push('filedAfter'); }
    if (qp.has('filed_before')) { filedBefore = normDate(qp.get('filed_before'), 'startUrl filed_before'); } else { ignored.push('filedBefore'); }

    const wantsPub = qp.get('stat_Published') === 'on';
    const wantsUnpub = qp.get('stat_Unpublished') === 'on';
    if (wantsPub || wantsUnpub) {
        opinionStatus = wantsPub && wantsUnpub ? 'any' : (wantsUnpub ? 'unpublished' : 'published');
    } else {
        ignored.push('opinionStatus');
    }

    if (qp.has('order_by')) {
        const norm = (qp.get('order_by') ?? '').toLowerCase().replace(/\s+/g, '');
        if (norm === 'scoredesc' || norm === '') {
            sortByRaw = 'relevance';
        } else if (Object.hasOwn(SORT_PARAM, norm)) {
            sortByRaw = norm;
        } else {
            log.warning(
                `startUrl has order_by="${qp.get('order_by')}", which this Actor does not support (only Filing date `
                + 'asc/desc, or the default relevance sort). Using the "Sort by" field below instead.',
            );
        }
    } else {
        ignored.push('sortBy');
    }

    log.info(
        `startUrl parsed: party=${partyName || '(none)'} attorney=${attorneyName || '(none)'} `
        + `docketNumber=${docketNumber || '(none)'} judge=${judge || '(none)'}.`,
    );
    log.info(
        `startUrl parsed: query=${JSON.stringify(query)} recordTypes=${JSON.stringify(recordTypes)} `
        + `courts=${JSON.stringify(courts)} filedAfter=${filedAfter ?? '(none)'} filedBefore=${filedBefore ?? '(none)'} `
        + `opinionStatus=${opinionStatus}.`,
    );
    if (ignored.length) {
        log.info(
            `The pasted URL did not mention: ${ignored.join(', ')} — the matching field(s) below were used instead. `
            + 'maxResults and watchLabel always apply regardless of startUrl.',
        );
    }
}

// `query` defaults to "patent infringement" only when the buyer gave no query AND no other
// scope at all (filters below are unaffected either way). Verified live cycle 1905: the schema
// used to carry this as a hard `default`, which Apify merges into ANY run that omits the field —
// so a buyer asking for "all of Monsanto's docket records" via {"partyName":"Monsanto"} alone
// was silently narrowed to Monsanto's PATENT cases only (same default-narrowing class fixed on
// nih-reporter-scraper at cycle 894). `undefined` on the raw input is the discriminator, same as
// that fix — an explicit `query:""` is a deliberate "no text filter" and must stay empty.
if (!startUrlRaw && input.query === undefined && !query
    && !(courts.length || filedAfter || filedBefore || docketNumber || partyName || attorneyName || judge)) {
    query = 'patent infringement';
    log.info('No query or other filter given; defaulting query to "patent infringement" so the run returns a '
        + 'real, bounded sample instead of the entire multi-million-row corpus. Set query (to anything, including '
        + 'an empty string) or any other filter to see your own results instead.');
}

// Checked here, after the startUrl block above, because a pasted URL can replace `courts`
// wholesale. CourtListener does NOT reject an unknown court id — verified live 2026-09-28:
// `?type=r&court=notarealcourt123` returns a clean `count: 0` with HTTP 200, exactly like a
// real court that happens to have no matching records. A buyer who typos a slug therefore
// gets a plausible-looking empty run and no hint why. The bundled map is CourtListener's own
// complete 3363-court list (live, 2026-12-03), so "absent from it" is a real existence check, not a guess.
// Deliberately warn-only, never drop: dropping every unknown id could empty `courts` and turn
// a narrow search into a whole-corpus walk the buyer pays for row by row, which is the failure
// mode the index-narrowing logic below exists to prevent.
const unknownCourts = courts.filter((c) => !knownCourt(c));
if (unknownCourts.length) {
    const allUnknown = unknownCourts.length === courts.length;
    log.warning(
        `courts contains ${unknownCourts.length} id(s) CourtListener does not publish: ${unknownCourts.join(', ')}. `
        + 'Court ids are the short slug in a courtlistener.com/court/<id>/ URL ("scotus", "ca9", "cand", "cacb"), '
        + 'not a court name or a state code. CourtListener accepts an unknown id silently and matches nothing, so '
        + (allUnknown
            ? 'this run will return 0 rows — the ids are still sent as given rather than dropped, because dropping '
              + 'them would widen the search to every court instead of failing visibly. Fix the ids and re-run.'
            : 'these ids contribute nothing and the run covers only the recognised ones '
              + `(${courts.filter(knownCourt).join(', ')}).`),
    );
}

// `docket_number` is a real field search on BOTH indexes (verified live cycle 456, re-verified
// cycle 2564: `type=o&docket_number=1:20-cv-03590` returns 0, not the 8.3M-row whole opinion
// corpus, so it is honoured rather than dropped on the opinion index too). But on RECAP it is a
// LOOSE, token-wise match, not an exact string compare, and that is a billing trap our own
// advice used to walk buyers straight into. Measured cycle 2564 on two independent numbers:
//   1:24-cv-05691 -> 4 matches | 24-cv-05691 -> 11 | 24-5691 -> 25
//   1:20-cv-03590 -> 6 matches | 20-cv-03590 -> 25
// i.e. dropping the office prefix multiplies the match set 2.75-6.25x, and the extra rows are
// genuinely unrelated cases in other courts and other case types (cv/cr/mj/po/bk across azd,
// gand, flmb, ...) that merely share the "24"/"5691" tokens. Every one of them is a billed
// result. The README/schema have told buyers "if you get nothing, try without the office prefix"
// since the field shipped -- true for findability, but it never said the shortened form also
// quadruples the bill, and 20-cv-03590 was the README's own worked example. So warn on the
// prefix-less SHAPE before any request is sent (free, no probe needed). Warn-only, never
// rewrite the value: the loose match is often exactly what a buyer who does not know the
// office number wants, and silently narrowing it would drop the case they are hunting for.
//
// Deliberately NOT suppressed for appellate-style numbers. Circuit and Supreme Court dockets
// genuinely have no office prefix ("24-5691" at ca9 is the complete, correct number -- it is
// row 0/11 of the cycle-2564 test run), so the prefix-less shape alone cannot distinguish "the
// buyer stripped the prefix" from "this court has none" and a shape-only check must not claim
// the input is wrong. But the BILLING fact holds either way: the cycle-2564 run proves the
// correct appellate number "24-5691" still matched 24 unrelated DISTRICT cases alongside the
// one real ca9 case. So the message states the cost consequence and names `courts` as the fix
// that works for both readings, rather than telling the buyer to add a prefix that may not exist.
const docketNumberHasOffice = /^\s*\d+\s*:/.test(docketNumber);
if (docketNumber && !docketNumberHasOffice) {
    log.warning(
        `docketNumber "${docketNumber}" has no office prefix (the "1:" in "1:20-cv-03590"). CourtListener's `
        + 'docket-number search is a loose, token-wise match rather than an exact one, so a prefix-less number '
        + 'matches every case sharing the same digits across unrelated courts and case types (civil, criminal, '
        + 'magistrate, bankruptcy) — measured 6 matches for "1:20-cv-03590" against 25 for "20-cv-03590". You are '
        + 'charged per result, so this is a real cost difference, not just noise. If this is an appellate or '
        + 'Supreme Court number it is already complete and there is no prefix to add — in that case narrow with '
        + '"courts" (e.g. ["ca9"]) or a filed-date window. Otherwise add the office prefix if you know it. The '
        + 'value is sent exactly as you gave it either way.',
    );
}

// Narrow the indexes to the ones that can actually honour the field searches that are set —
// see the note above `partyName`: the other index would ignore the filter and return its whole
// corpus, which the buyer would be charged for row by row.
const docketOnlyFilters = [partyName && 'partyName', attorneyName && 'attorneyName'].filter(Boolean);
const opinionOnlyFilters = [judge && 'judge'].filter(Boolean);
if (docketOnlyFilters.length && opinionOnlyFilters.length) {
    await Actor.fail(clampStatusMessage(
        `Cannot combine ${docketOnlyFilters.join('/')} (RECAP dockets only — the opinion index has no party or `
        + `attorney data) with ${opinionOnlyFilters.join('/')} (opinions only — the docket index has no authoring `
        + 'judge). No single CourtListener index carries both, so this combination can never match anything. '
        + 'Run it as two separate runs, or drop one of the two filters.',
    ));
}
if (docketOnlyFilters.length && recordTypes.includes('opinions')) {
    if (recordTypes.length === 1) {
        await Actor.fail(clampStatusMessage(
            `${docketOnlyFilters.join('/')} searches RECAP dockets, but recordType is "opinions" — CourtListener's `
            + 'opinion index carries no party or attorney data and would silently ignore the filter (returning the '
            + 'entire opinion corpus). Set recordType to "dockets" or "both".',
        ));
    }
    recordTypes = recordTypes.filter((t) => t !== 'opinions');
    log.warning(
        `${docketOnlyFilters.join('/')} is set, so this run covers RECAP dockets only. CourtListener's opinion index `
        + 'has no party/attorney data and ignores the filter entirely — searching it anyway would return (and charge '
        + 'for) every opinion matching the remaining filters, so it is skipped.',
    );
}
if (opinionOnlyFilters.length && recordTypes.includes('dockets')) {
    if (recordTypes.length === 1) {
        await Actor.fail(clampStatusMessage(
            `${opinionOnlyFilters.join('/')} searches the opinion index, but recordType is "dockets" — the RECAP `
            + 'docket index has no authoring-judge field and would silently ignore the filter (returning the entire '
            + 'docket corpus). Set recordType to "opinions" or "both".',
        ));
    }
    recordTypes = recordTypes.filter((t) => t !== 'dockets');
    log.warning(
        `${opinionOnlyFilters.join('/')} is set, so this run covers opinions only. The RECAP docket index has no `
        + 'authoring-judge field and ignores the filter entirely — searching it anyway would return (and charge for) '
        + 'every docket matching the remaining filters, so it is skipped.',
    );
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// No X-RateLimit-* headers are exposed to anonymous callers, so the real anonymous ceiling is
// unknown. A fixed inter-page delay keeps a long walk well under any plausible limit — the same
// caution applied to every other public API in this fleet.
const PAGE_DELAY_MS = 1200;

// `state` (when given) records WHY a null came back, since the caller only sees null either
// way — without this a permanent 500 and a genuinely exhausted index are indistinguishable to
// everything downstream of apiGet, which is exactly the h250 gap this cycle closes.
// A 400/404/422 is CourtListener rejecting the request itself (e.g. a malformed field
// combination) -- retrying the identical input will fail identically. 429/5xx/network errors
// are the only ones worth telling a buyer to "re-run in a few minutes" for (h836 TED class bug).
const INPUT_ERROR_STATUS = new Set([400, 404, 422]);

async function apiGet(url, state = null) {
    for (let attempt = 1; attempt <= 4; attempt += 1) {
        if (!timeBudgetOk()) {
            if (state) state.lastError = state.lastError ?? 'stopped: approaching run timeout';
            return null;
        }
        if (dailyBudgetExhausted()) {
            rateLimitExceeded = true;
            if (state) state.lastError = state.lastError ?? 'stopped: CourtListener shared daily request quota reached';
            return null;
        }
        await paceRequest();
        // paceRequest's sleep can itself exhaust the remaining run budget -- re-check rather than
        // send a request the time-budget guard above would otherwise have blocked.
        if (!timeBudgetOk()) {
            if (state) state.lastError = state.lastError ?? 'stopped: approaching run timeout';
            return null;
        }
        let resp;
        try {
            resp = await gotScraping({
                url,
                responseType: 'text',
                throwHttpErrors: false,
                retry: { limit: 0 },
                timeout: { request: 60000 },
                headers: { accept: 'application/json', authorization: `Token ${CL_API_TOKEN}` },
            });
        } catch (err) {
            // A network-level failure (timeout, ECONNRESET, DNS) throws instead of resolving with
            // a status code — without this catch it crashes the whole run instead of retrying like
            // a 429/5xx does, even though the same backoff is exactly as valid here.
            const waitS = attempt * 10;
            log.warning(`CourtListener request failed (${err.message}); retrying in ${waitS}s (${attempt}/4).`);
            if (state) state.lastError = `request failed: ${err.message}`;
            // Capped at remainingMs(): the loop's own timeBudgetOk() check at the top of the next
            // attempt is what actually stops the retry chain, not the length of this one sleep.
            await sleep(Math.min(waitS * 1000, Math.max(0, remainingMs())));
            continue;
        }
        // Counts against the shared quota the moment a response (any status) comes back -- it
        // reached CourtListener's server, which is what the quota actually meters. A caught
        // network failure above never got that far, so it is deliberately NOT counted here.
        await recordRequest();
        if (resp.statusCode === 429 || resp.statusCode >= 500) {
            // Capped the same way -- without this, a hostile or just-large Retry-After header (a
            // real one observed: 3600s) would sleep clean past our own run timeout instead of
            // handing control back to the budget check above.
            const waitS = Number(resp.headers['retry-after']) || attempt * 10;
            log.warning(`CourtListener returned ${resp.statusCode}; retrying in ${waitS}s (${attempt}/4).`);
            if (state) { state.lastError = `HTTP ${resp.statusCode}`; state.lastErrorStatus = resp.statusCode; }
            await sleep(Math.min(waitS * 1000, Math.max(0, remainingMs())));
            continue;
        }
        let parsed = null;
        try { parsed = JSON.parse(resp.body); } catch { /* handled below */ }
        if (resp.statusCode !== 200) {
            const detail = parsed ? JSON.stringify(parsed).slice(0, 300) : String(resp.body).slice(0, 300);
            log.warning(`CourtListener ${resp.statusCode}: ${detail}`);
            if (state) { state.lastError = `HTTP ${resp.statusCode}: ${detail.slice(0, 120)}`; state.lastErrorStatus = resp.statusCode; }
            return null;
        }
        if (!parsed) {
            log.warning(`CourtListener returned a non-JSON body: ${String(resp.body).slice(0, 200)}`);
            if (state) state.lastError = `non-JSON body: ${String(resp.body).slice(0, 120).replace(/\s+/g, ' ').trim()}`;
            return null;
        }
        return parsed;
    }
    log.warning('CourtListener kept erroring after 4 attempts; stopping this walk early.');
    if (state) state.lastError = state.lastError ? `${state.lastError} (after 4 retries)` : 'unreachable after 4 retries';
    return null;
}

function firstUrl(kind) {
    const qs = new URLSearchParams();
    qs.set('type', TYPE_FOR[kind]);
    // `party_name`/`atty_name` only constrain RECAP results when `q` is non-empty — verified
    // live cycle 1905 by holding party_name="Monsanto" fixed and varying only q: blank or
    // omitted returned 19,112 rows of mostly-unrelated General Electric cases (the filter
    // silently not applied, same failure shape `unknownCourts` above warns about for `court`),
    // while q="*" returned the same 19,112-row count but correctly ALL named-party "Monsanto"
    // matches. `court`/`filed_after`/`filed_before`/`docket_number`/`judge` do NOT need this —
    // each was separately confirmed live to filter correctly with q blank. So: if this run would
    // otherwise send an empty q to the index that needs party_name/atty_name, send the
    // CourtListener match-everything token instead of nothing, rather than silently losing the
    // one filter the buyer actually asked for.
    const needsQueryToFilterParty = kind === 'dockets' && (partyName || attorneyName) && !query;
    if (query) qs.set('q', query);
    else if (needsQueryToFilterParty) qs.set('q', '*');
    // `court` takes a space-separated list of court ids; repeating the param only keeps the last.
    if (courts.length) qs.set('court', courts.join(' '));
    if (filedAfter) qs.set('filed_after', filedAfter);
    if (filedBefore) qs.set('filed_before', filedBefore);
    // Field searches, each sent only to the index that carries the field (see the narrowing
    // block above — by this point the other index has already been dropped from the run).
    if (docketNumber) qs.set('docket_number', docketNumber);
    if (kind === 'dockets') {
        if (partyName) qs.set('party_name', partyName);
        if (attorneyName) qs.set('atty_name', attorneyName);
    }
    if (kind === 'opinions') {
        if (judge) qs.set('judge', judge);
        for (const p of OPINION_STAT_PARAM[opinionStatus]) qs.set(p, 'on');
    }
    if (SORT_PARAM[sortByRaw]) qs.set('order_by', SORT_PARAM[sortByRaw]);
    return `${SEARCH}?${qs.toString()}`;
}

if (opinionStatus !== 'published' && !recordTypes.includes('opinions')) {
    log.warning(`opinionStatus "${opinionStatus}" is set but recordType "${recordTypeRaw}" does not include opinions — ignored.`);
}

// Each index is sorted independently; the two streams are never merged into one combined
// order. With recordType "both" the walk already visits opinions to their share of maxResults
// before starting dockets (see roundTarget below), so a non-default sort just reorders within
// each of those two chunks, not across the whole output — worth a heads-up since a buyer might
// otherwise expect a single globally-sorted table.
if (sortByRaw !== 'relevance' && recordTypes.length > 1) {
    log.info(
        `sortBy "${sortByRaw}" applies within each index separately — recordType "both" returns opinions `
        + '(sorted) up to their share of maxResults, then dockets (sorted), not one table sorted end to end.',
    );
}

const listOf = (v) => (Array.isArray(v) ? v.filter((x) => x != null && x !== '') : []);
const blankToNull = (v) => (v === '' || v === undefined ? null : v);
const abs = (p) => (p ? `${BASE}${p}` : null);
// RECAP PDFs live on a public bucket, not behind the API's auth. `filepath_local` is the key.
const PDF_BASE = 'https://storage.courtlistener.com/';
const pdfUrl = (p) => (typeof p === 'string' && p.trim() ? `${PDF_BASE}${p.trim()}` : null);

// PACER's `jurisdictionType` free-text field comes back with inconsistent casing across courts
// for what is otherwise the same value — e.g. "Federal Question" (nysd) vs "Federal question"
// (ilnd), confirmed live cycle 494 (429 rows / 20 courts: also "U.S. Government Defendant" vs
// "Government plaintiff"). Title-case every word so a buyer grouping on this field doesn't get
// split buckets for a casing accident. This does NOT merge genuinely different upstream text
// (e.g. "Diversity" vs "Diversity of citizenship", or the presence/absence of a "U.S." prefix)
// — those are real content differences, left as-is rather than guessed at.
const normalizeJurisdictionTypeCasing = (v) => {
    if (typeof v !== 'string' || !v.trim()) return null;
    const LOWER_WORDS = new Set(['of', 'the', 'and']);
    return v
        .trim()
        .split(/\s+/)
        .map((word, i) => {
            if (/^u\.s\.?$/i.test(word)) return 'U.S.';
            const lower = word.toLowerCase();
            if (i > 0 && LOWER_WORDS.has(lower)) return lower;
            return lower.charAt(0).toUpperCase() + lower.slice(1);
        })
        .join(' ');
};

// One superset dataset shape covers both record types, the way both incumbent listings do it:
// a buyer searching "both" gets one sortable table instead of two schemas to reconcile.
// Fields that only exist on one side are null on the other, never omitted.
function normalizeOpinion(r) {
    const opinions = listOf(r.opinions);
    return {
        recordType: 'opinion',
        id: r.cluster_id != null ? `o-${r.cluster_id}` : null,
        caseName: blankToNull(r.caseName) ?? null,
        caseNameFull: blankToNull(r.caseNameFull) ?? null,
        court: blankToNull(r.court) ?? null,
        courtId: blankToNull(r.court_id) ?? null,
        courtJurisdiction: jurisdictionFor(blankToNull(r.court_id)),
        courtCitationString: blankToNull(r.court_citation_string) ?? null,
        docketNumber: blankToNull(r.docketNumber) ?? null,

        dateFiled: r.dateFiled ?? null,
        dateArgued: r.dateArgued ?? null,
        dateTerminated: null,

        // Reported citations ("310 F. Supp. 3d 149"). citeCount is how many later opinions cite
        // this one — the cheapest available proxy for how load-bearing a precedent is.
        citations: listOf(r.citation),
        citeCount: r.citeCount ?? null,
        lexisCite: blankToNull(r.lexisCite) ?? null,
        neutralCite: blankToNull(r.neutralCite) ?? null,

        judge: blankToNull(r.judge) ?? null,
        panelNames: listOf(r.panel_names),
        // Opinions expose `attorney` as one free-text block (with reporter page markers),
        // dockets expose it as a clean array. Kept in the same column, shapes differ by side.
        attorneys: blankToNull(r.attorney) ? [String(r.attorney)] : [],
        parties: [],
        firms: [],

        status: blankToNull(r.status) ?? null,
        proceduralHistory: blankToNull(r.procedural_history) ?? null,
        syllabus: blankToNull(r.syllabus) ?? null,
        suitNature: blankToNull(r.suitNature) ?? null,
        cause: null,
        // Docket-only, like `cause`/`juryDemand`/`chapter` above. This used to pass through the
        // opinion index's `court_jurisdiction`, but that is a different concept wearing the same
        // name: on dockets `jurisdictionType` is PACER's basis for the CASE's federal jurisdiction
        // ("Diversity", "Federal Question"); `court_jurisdiction` classifies the COURT ("F" =
        // Federal Appellate). Measured 20/140 filled across 8 court slices (cycle 492) and 21/240
        // (cycle 488) — effectively scotus-only — so it was a sparse column of the wrong quantity.
        jurisdictionType: null,
        juryDemand: null,
        chapter: null,

        // First lines of the lead opinion's text — enough to triage a hit without a detail fetch.
        snippet: blankToNull(opinions[0]?.snippet) ?? null,
        opinionCount: opinions.length,
        // Where the PDF/text actually lives when CourtListener has it; null on many older rows.
        downloadUrl: opinions.find((o) => o.download_url)?.download_url ?? null,

        docketId: r.docket_id ?? null,
        clusterId: r.cluster_id ?? null,
        pacerCaseId: null,
        documentCount: null,
        documents: [],

        url: abs(r.absolute_url),
        dateCreated: r.meta?.date_created ?? null,
    };
}

function normalizeDocket(r) {
    const docs = listOf(r.recap_documents);
    return {
        recordType: 'docket',
        id: r.docket_id != null ? `r-${r.docket_id}` : null,
        caseName: blankToNull(r.caseName) ?? null,
        caseNameFull: blankToNull(r.case_name_full) ?? null,
        court: blankToNull(r.court) ?? null,
        courtId: blankToNull(r.court_id) ?? null,
        courtJurisdiction: jurisdictionFor(blankToNull(r.court_id)),
        courtCitationString: blankToNull(r.court_citation_string) ?? null,
        docketNumber: blankToNull(r.docketNumber) ?? null,

        dateFiled: r.dateFiled ?? null,
        dateArgued: r.dateArgued ?? null,
        dateTerminated: r.dateTerminated ?? null,

        citations: [],
        citeCount: null,
        lexisCite: null,
        neutralCite: null,

        judge: blankToNull(r.assignedTo) ?? null,
        panelNames: blankToNull(r.referredTo) ? [String(r.referredTo)] : [],
        attorneys: listOf(r.attorney),
        parties: listOf(r.party),
        firms: listOf(r.firm),

        status: null,
        proceduralHistory: null,
        syllabus: null,
        suitNature: blankToNull(r.suitNature) ?? null,
        cause: blankToNull(r.cause) ?? null,
        jurisdictionType: normalizeJurisdictionTypeCasing(blankToNull(r.jurisdictionType)),
        juryDemand: blankToNull(r.juryDemand) ?? null,
        // Bankruptcy chapter (7/11/13) — present only on bankruptcy dockets.
        chapter: blankToNull(r.chapter) ?? null,

        snippet: blankToNull(docs.find((d) => d.snippet)?.snippet) ?? null,
        opinionCount: null,
        // Same meaning as on opinions: where the PDF actually lives. For dockets that is the
        // RECAP archive copy of the first filing that has one (storage.courtlistener.com is
        // public — no token, unlike the /recap-documents/ detail endpoint).
        downloadUrl: docs.map((d) => pdfUrl(d.filepath_local)).find(Boolean) ?? null,

        docketId: r.docket_id ?? null,
        clusterId: null,
        pacerCaseId: blankToNull(r.pacer_case_id) ?? null,
        documentCount: docs.length,
        // Per-filing metadata the search index already returns. `isAvailable` is the honest part:
        // it is false whenever CourtListener has the docket entry but not the PDF behind it, which
        // is common — do not assume every row comes with a downloadable document.
        // `textSnippet` is the OCR'd text of the filing as the index holds it (~500 chars, only on
        // available documents); `pdfUrl` is the full document itself. Both come free with the search
        // response — full plain text needs CourtListener's token-gated /recap-documents/ endpoint.
        documents: docs.map((d) => ({
            documentId: d.id ?? null,
            entryNumber: d.entry_number ?? null,
            attachmentNumber: d.attachment_number ?? null,
            description: blankToNull(d.short_description) ?? blankToNull(d.description) ?? null,
            entryDateFiled: d.entry_date_filed ?? null,
            pageCount: d.page_count ?? null,
            documentType: blankToNull(d.document_type) ?? null,
            isAvailable: d.is_available === true,
            textSnippet: blankToNull(d.snippet) ?? null,
            pdfUrl: pdfUrl(d.filepath_local),
            url: abs(blankToNull(d.absolute_url)),
        })),

        url: abs(r.docket_absolute_url),
        dateCreated: r.meta?.date_created ?? null,
    };
}

// ---------------------------------------------------------------------------
// Watch mode: "only what is new since my last run", per saved query.
// Same design as federal-register/grants-gov: the baseline lives in a NAMED key-value store so
// it survives across runs (the default store is per-run and would re-charge the whole set every
// time), and the filter fingerprint is part of the key so editing a filter starts a new baseline
// instead of dumping everything the older, narrower filter had excluded.
const WATCH_STORE = 'fetchsmith-courtlistener-watch';
const SEED_CAP = 20000;
const WATCH_KEEP = 60000;
let baselineTruncated = 0; // ids dropped by WATCH_KEEP this run -- they come back as "new" and get charged
let baselineTruncatedTotal = 0; // same, cumulative over the life of this label

function watchKeyFor(label, criteria) {
    const safe = label.toLowerCase().replace(/[^a-z0-9_.-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'default';
    const fp = createHash('sha1').update(JSON.stringify(criteria, Object.keys(criteria).sort())).digest('hex').slice(0, 10);
    return { key: `watch-${safe}-${fp}`, fingerprint: fp };
}

const watchCriteria = {
    query,
    recordTypes: [...recordTypes].sort(),
    courts: [...courts].sort(),
    filedAfter,
    filedBefore,
    ...(opinionStatus !== 'published' ? { opinionStatus } : {}),
    // Each of these changes what the server returns, exactly like `query`/`courts`, so a run
    // that edits one must start a fresh baseline rather than inherit the old filter's "seen"
    // set. Omitted when empty so existing watch labels keep their current key.
    ...(partyName ? { partyName } : {}),
    ...(attorneyName ? { attorneyName } : {}),
    ...(docketNumber ? { docketNumber } : {}),
    ...(judge ? { judge } : {}),
    // sortBy is deliberately NOT here: it reorders the same match set, it never changes WHICH
    // records match, so editing it should not throw away a baseline (unlike everything above).
};

const watchMode = watchLabel.length > 0;
let watchStore = null;
let watchKey = null;
let watchRecord = null;
let seeding = false;
let changedCount = 0;
// key -> { t: dateTerminated } | {} (empty = unknown baseline, see below). A docket's own id never
// changes when the case closes, so an id-only baseline (the pre-849 shape) could never tell a
// buyer their watched case was terminated, however long the schedule ran — live-proved cycle 848
// (`r-61654321` filed 2021-12-31, terminated 2024-01-24, 25 months later, same id both times).
// Opinions have no comparable mutable field (`dateTerminated` is always null on that side), so
// their snapshot never changes and this is a pure no-op there.
//
// UNLIKE fda-recall-scraper's status/classification (never legitimately null on a real row, cycle
// 848 verified this live), `dateTerminated: null` IS the real, common value for every still-open
// docket -- the overwhelming majority. A snapshot keyed on "is `t` null?" to mean "unknown legacy
// baseline" would therefore suppress the exact transition this feature exists to catch: a case
// seeded as open (a real, known `t: null`) closing later is null -> a-real-date, identical in
// shape to "we never captured a value at all". So the unknown marker here is PRESENCE of the `t`
// key, not its value -- `{}` (no `t` property) means "never captured", `{ t: null }` means "captured
// and confirmed open". Caught by a local logic-only round-trip test before shipping (live
// CourtListener probing was rate-limited into a ~40min cooldown mid-cycle) -- an earlier draft of
// this Actor used fda's null-means-unknown convention verbatim and it silently never fired on the
// single most common real transition (open -> closed).
const watchSeen = new Map();

function snapshotOf(item) {
    return { t: item.dateTerminated ?? null };
}

// A changed docket is re-delivered with these fields describing exactly what moved, so a buyer
// doesn't have to diff the row against their own last-seen copy to find out.
function changesBetween(prev, next) {
    if (!prev || !Object.hasOwn(prev, 't')) return null;
    if (prev.t !== next.t) return { types: ['dateTerminated'], previous: { dateTerminated: prev.t } };
    return null;
}

if (watchMode) {
    watchStore = await Actor.openKeyValueStore(WATCH_STORE);
    const { key, fingerprint } = watchKeyFor(watchLabel, watchCriteria);
    watchKey = key;
    const existing = await watchStore.getValue(key);
    if (existing && Array.isArray(existing.seenIds)) {
        watchRecord = existing;
        // Pre-849 records stored `seenIds` as a flat array of plain id strings -- handled here so
        // an existing buyer's baseline keeps working unchanged instead of needing a fresh seed the
        // day this feature shipped. Those ids simply have no snapshot yet (the empty-object
        // "unknown" marker above), so watchChanges only starts detecting terminations from here on,
        // never against a backlog it never captured -- the FIRST incremental run that touches each
        // id resyncs it to a real, known snapshot (see the walk loop below), so the gap is exactly
        // one run wide per id, never permanent.
        for (const entry of existing.seenIds) {
            if (entry && typeof entry === 'object') {
                watchSeen.set(String(entry.i), Object.hasOwn(entry, 't') ? { t: entry.t } : {});
            } else {
                watchSeen.set(String(entry), {});
            }
        }
        log.info(
            `Watch mode "${watchLabel}" (${key}): baseline from ${existing.lastRunAt ?? 'an earlier run'} holds `
            + `${watchSeen.size} already-delivered record(s). Only records NOT in that baseline are returned and charged`
            + (watchChanges ? ', plus any already-delivered docket whose case was terminated since we last saw it.' : '.'),
        );
    } else {
        watchRecord = { fingerprint, firstSeededAt: new Date().toISOString(), runCount: 0 };
        seeding = true;
        log.info(
            `Watch mode "${watchLabel}" (${key}): FIRST run for this label and filter set, so this is a baseline run. `
            + 'It records which records already match and returns ZERO results (you are charged nothing). Run it again '
            + 'on the same label and filters — on a schedule, typically — to get only what is new since now.',
        );
    }
    if (!seeding && sortByRaw === 'datefiledasc') {
        // Filing-date-ascending walks from the OLDEST match forward. On an established watch
        // label most of that oldest end is already in the baseline, so an incremental run can
        // spend its whole page budget skipping long-delivered records before it ever reaches
        // anything genuinely new near the recent end — wasted API calls, not a billing risk
        // (skipped rows are never charged), but a real reason to prefer "newest first" here.
        log.warning(
            'sortBy is "Filing date, oldest first" together with Watch label: an incremental run walks from the '
            + 'oldest match forward, so on a large result set it may page through a long run of already-delivered '
            + 'records before reaching anything new. "Filing date, newest first" or the default relevance sort do '
            + 'not have this problem, since a newly-added record is far more likely to appear near the front either way.',
        );
    }
}

async function saveWatchRecord(status) {
    const all = Array.from(watchSeen.entries());
    const entries = all.slice(-WATCH_KEEP);
    // An id past the record cap is not forgotten harmlessly: the next run does not find it in the
    // baseline, so the opinion/docket is delivered and CHARGED again even though the buyer already
    // paid for it. The dropped end is oldest-FIRST-SEEN (re-seeing an id does not move it in a Map),
    // so on CourtListener -- where a docket keeps matching the same court/party filter for
    // years -- the ids that fall off are exactly the long-lived records that will match again on
    // the very next run. The cap itself is deliberate (KV record size budget); the bug this fixes
    // was that it applied in silence.
    baselineTruncated = all.length - entries.length;
    baselineTruncatedTotal = (watchRecord.truncatedTotal ?? 0) + baselineTruncated;
    if (baselineTruncated > 0) {
        log.warning(
            `The baseline for "${watchLabel}" exceeded the ${WATCH_KEEP}-entry record cap; the ${baselineTruncated} `
            + 'oldest record id(s) were dropped and will be returned and CHARGED as new on a future run '
            + `(${baselineTruncatedTotal} dropped over the life of this label). Narrow the watch query `
            + '(a court, fewer record types, a shorter filed-date window) or split it across several labels so '
            + 'each baseline stays under the cap.',
        );
    }
    await watchStore.setValue(watchKey, {
        ...watchRecord,
        label: watchLabel,
        criteria: watchCriteria,
        lastRunAt: new Date().toISOString(),
        lastRunStatus: status,
        runCount: (watchRecord.runCount ?? 0) + 1,
        seenCount: entries.length,
        truncatedLastRun: baselineTruncated,
        truncatedTotal: baselineTruncatedTotal,
        // Compact per-entry shape: id + terminated-date snapshot. `t` is OMITTED (not `null`) for
        // an id whose snapshot was never captured (a pre-849 baseline entry untouched by any run
        // since) -- that omission is the "unknown" marker `changesBetween` checks for, distinct
        // from a captured-and-confirmed-open `t: null`. Kept short because WATCH_KEEP can hold up
        // to 60,000 of these in one KV record.
        seenIds: entries.map(([id, snap]) => (Object.hasOwn(snap, 't') ? { i: id, t: snap.t } : { i: id })),
    });
}

// Empty unless WATCH_KEEP actually dropped something, so it can never add noise to a healthy run.
function truncationNote() {
    if (baselineTruncated <= 0) return '';
    return ` WARNING: the baseline hit its ${WATCH_KEEP}-entry cap and ${baselineTruncated} oldest record id(s) were`
        + ' dropped — those will be delivered and charged again as "new". Narrow the query or split it across labels.';
}

// Empty unless `courts` contained an id CourtListener does not publish, so it can never add
// noise to a healthy run. Before this, `unknownCourts` (computed above and already logged via
// `log.warning`) had no other channel at all — not the status message, not RUN_SUMMARY — so a
// run that mixed one typo'd slug with real ones pushed real rows and looked completely clean in
// the console, with the typo visible only in a log line nobody reads on a SUCCEEDED run. Same
// warning-only-is-not-disclosure gap already fixed fleet-wide on shopify-products-scraper/
// ats-jobs-scraper/sec-insider-trades-scraper/grants-gov-scraper/steam-reviews-scraper/
// substack-scraper.
function unknownCourtsNote() {
    if (!unknownCourts.length) return '';
    return ` NOTE: ${unknownCourts.length} of the "courts" id(s) you requested are not ones CourtListener publishes `
        + `and contributed nothing: ${unknownCourts.join(', ')}. See RUN_SUMMARY.unknownCourts.`;
}

let pushed = 0;
let chargeLimitReached = false;
// A throw from Actor.pushData() right after a successful Actor.charge() is the live c4348 shape
// (confirmed to recur in production, already fixed fleet-wide on federal-register-scraper/
// grants-gov-scraper/clinicaltrials-scraper/etc.): with no local try/catch here and no outer one
// wrapping the top-level `await walk(...)` calls below, the throw would kill the process before
// RUN_SUMMARY, the status message, the webhook or Actor.exit() ever ran -- an already-charged row
// lost completely unseen, and Apify exposes no in-run way to reverse a settled charge. The fix is
// to catch it, stop this walker cleanly (same `return false` shape as the charge-limit branch
// above), and record it where a pipeline can read it (see the completeness contract below).
let pushCrashError = null;
const isPPE = Actor.getChargingManager().getPricingInfo().isPayPerEvent;
async function pushResult(item) {
    if (isPPE) {
        const r = await Actor.charge({ eventName: 'result', count: 1 });
        // Both of these end the walk; only the charge limit is a cause the buyer set on the RUN
        // rather than in the input, so RUN_SUMMARY has to tell them apart from maxResults.
        if (r.chargedCount === 0) { chargeLimitReached = true; return false; }
        try {
            await Actor.pushData(item); pushed += 1;
        } catch (err) {
            pushCrashError = `This run was charged for 1 result that then failed to save `
                + `(${err.message}). Apify settles a charge the instant it is made with no in-run way `
                + `to reverse it, so this charge cannot be undone here -- if it needs reviewing, `
                + `contact Apify support from this Actor's page in Apify Console. Stopping the run now `
                + `rather than risk this happening again unseen.`;
            return false;
        }
        if (r.eventChargeLimitReached) chargeLimitReached = true;
        return !r.eventChargeLimitReached && pushed < maxResults;
    }
    await Actor.pushData(item); pushed += 1;
    return pushed < maxResults;
}

log.info(
    `CourtListener: recordType=${recordTypes.join('+')} query="${query || '(none)'}" maxResults=${maxResults}`
    + (courts.length ? ` courts=[${courts.join(',')}]` : '')
    + (filedAfter ? ` filedAfter=${filedAfter}` : '')
    + (filedBefore ? ` filedBefore=${filedBefore}` : '')
    + (recordTypes.includes('opinions') ? ` opinionStatus=${opinionStatus}` : '')
    + (sortByRaw !== 'relevance' ? ` sortBy=${sortByRaw}` : ''),
);

const seenIdsThisRun = new Set();
let scanned = 0;
let pages = 0;
let skippedSeen = 0;
let totalReported = 0;
let stop = false;

// Walk one index until the run's cumulative `pushed` reaches `target` (or the index runs out).
// Returns the cursor URL to resume from, or null when that index is exhausted OR failed —
// `state.exhausted`/`state.failed` are what tell those two apart afterwards (see the
// completeness contract below); before this cycle nothing recorded the difference at all.
async function walk(state, target) {
    let first = state.started !== true;
    state.started = true;
    while (state.url && !stop && pushed < target) {
        if (!first) await sleep(PAGE_DELAY_MS);
        const page = await apiGet(state.url, state);
        first = false;
        if (!page) {
            // Distinguish a proactive time-budget/rate-limit stop from a genuine upstream failure:
            // neither of the first two is a source problem, and `stop = true` here ends every
            // OTHER walker's loop too (not just this one), since once either budget is gone it is
            // gone for the whole run.
            if (timeBudgetExceeded) { state.timedOut = true; stop = true; }
            else if (rateLimitExceeded) { state.rateLimited = true; stop = true; }
            else { state.failed = true; }
            state.url = null;
            break;
        }
        const results = listOf(page.results);
        if (typeof page.count === 'number' && state.declaredMatches === null) {
            state.declaredMatches = page.count;
            totalReported += page.count;
        }
        if (!results.length) { state.exhausted = true; state.url = null; break; }
        pages += 1;
        state.pages += 1;

        // True only if the loop below broke out before looking at every row in this page for a
        // budget reason (target/maxResults/charge-limit/seed-cap) -- NOT merely whether it used a
        // `break` statement, since the very last row in the page also reaches one of these same
        // `break`s with nothing left unread. A page we already fetched can hold more rows than we
        // chose to deliver from it, and `page.next` says nothing about those -- it only tells us
        // whether CourtListener has another page BEYOND this one. Reading a null `page.next` as
        // "exhausted" while rows from THIS page were still sitting unprocessed was a live bug
        // (c3919): a `court-records-scraper` run with courts=[ca9,ca2], recordType=both,
        // maxResults=6 against a day where dockets had 6 real matches on one page stopped after
        // delivering 4 of them, yet reported `exhausted:true`/`complete:true` with no
        // `incompleteReason` -- the 2 remaining known dockets vanished from a run that claimed to
        // have read every selected index to the end of its matches.
        let brokeOut = false;
        for (let idx = 0; idx < results.length; idx += 1) {
            const row = results[idx];
            const rowsLeftAfterThis = idx < results.length - 1;
            scanned += 1;
            state.scanned += 1;
            const item = state.kind === 'opinions' ? normalizeOpinion(row) : normalizeDocket(row);
            const key = item.id ?? `${state.kind}:${item.caseName}:${item.dateFiled}`;
            if (seenIdsThisRun.has(key)) continue;
            seenIdsThisRun.add(key);

            if (seeding) {
                watchSeen.set(key, snapshotOf(item));
                if (watchSeen.size >= SEED_CAP) { stop = true; brokeOut = rowsLeftAfterThis; break; }
                continue;
            }
            // Already delivered under this watch label: normally dropped before any charge, so a
            // record is never paid for twice -- UNLESS watchChanges is on and its case was
            // terminated since we last saw it, in which case it is re-delivered (charged like a
            // new row) tagged with exactly what changed.
            if (watchMode && watchSeen.has(key)) {
                const nextSnap = snapshotOf(item);
                const change = watchChanges ? changesBetween(watchSeen.get(key), nextSnap) : null;
                if (!change) {
                    // Snapshot kept current either way, so turning watchChanges on later detects
                    // only drift from that point, not a backlog since the baseline.
                    watchSeen.set(key, nextSnap);
                    skippedSeen += 1;
                    continue;
                }
                const before = pushed;
                const keepGoing = await pushResult({ ...item, _watchChangeType: change.types, _watchPrevious: change.previous });
                if (pushed > before) { state.delivered += 1; watchSeen.set(key, nextSnap); changedCount += 1; }
                if (!keepGoing || pushed >= maxResults) { stop = true; brokeOut = rowsLeftAfterThis; break; }
                if (pushed >= target) { brokeOut = rowsLeftAfterThis; break; }
                continue;
            }

            const before = pushed;
            const keepGoing = await pushResult(item);
            if (pushed > before) state.delivered += 1;
            if (watchMode && pushed > before) watchSeen.set(key, snapshotOf(item));
            if (!keepGoing || pushed >= maxResults) { stop = true; brokeOut = rowsLeftAfterThis; break; }
            if (pushed >= target) { brokeOut = rowsLeftAfterThis; break; }
        }
        // Skip the cursor/exhausted bookkeeping entirely when we broke out early: `state.url`
        // stays pointed at the page we just fetched (still truthy), which both keeps this walker
        // in `stillOpen` for the completeness contract below and lets a later round re-fetch the
        // same page and pick up where we stopped (`seenIdsThisRun` dedupes the rows already
        // delivered, so re-reading it is wasteful but never double-charges or double-delivers).
        if (!brokeOut) {
            // Follow the API's own cursor link rather than rebuilding it: the cursor token is
            // opaque and there is no offset paging to fall back on.
            state.url = typeof page.next === 'string' && page.next ? page.next : null;
            if (!state.url) state.exhausted = true;
        }
    }
    return state.url;
}

await loadRateLog();

const walkers = recordTypes.map((kind) => ({
    kind,
    url: firstUrl(kind),
    started: false,
    pages: 0,
    scanned: 0,
    delivered: 0,
    declaredMatches: null,
    exhausted: false,
    failed: false,
    timedOut: false,
    rateLimited: false,
    lastError: null,
}));

// With recordType "both" the two indexes are walked to a fair share of maxResults each, not
// first-come-first-served. The opinion index is far larger than the RECAP one for most queries,
// so a naive sequential walk spends the entire budget on opinions and a buyer who asked for
// "both" never sees a single docket — measured, not assumed (40/40 opinions on the first draft).
const shareCap = Math.ceil(maxResults / walkers.length);
// A baseline walk must cover the WHOLE match set of every selected index, not a share of it:
// a baseline that stopped early would report everything past the stopping point as "new".
const roundTarget = (i) => (seeding ? maxResults : Math.min(maxResults, shareCap * (i + 1)));

for (const [i, state] of walkers.entries()) {
    if (stop) break;
    await walk(state, roundTarget(i));
}
// Second round: whatever share one index left unused goes to the others, so an exhausted or
// empty index never silently shrinks the result set below maxResults.
while (!stop && pushed < maxResults && walkers.some((s) => s.url)) {
    const before = pushed;
    for (const state of walkers) {
        if (stop || pushed >= maxResults || !state.url) continue;
        await walk(state, maxResults);
    }
    if (pushed === before) break;
}

// ---------------------------------------------------------------------------
// Completeness contract (cycle 653), same shape as sam-gov-opportunities-scraper /
// uk-find-a-tender-scraper: a RUN_SUMMARY key-value record, a status message, and the same
// object on the webhook payload. This was the h250 scan's last untouched target, and the gap
// was in `walk()`'s stop path: `if (!page) { state.url = null; break; }` treated a permanent
// upstream failure (4 failed retries, a non-200, a non-JSON body) exactly like a natural end
// of the index (`!results.length` or no `next` cursor) — both just set `state.url = null` and
// the run ended "Done. Pushed N record(s)..." either way. A buyer searching a court with
// ongoing litigation who got "0 dockets" could not tell a genuinely empty court from a
// mid-walk 500; `walk()` now records `exhausted`/`failed`/`lastError` per index instead.
let complete = true;
let incompleteReason = null;
let incompleteDetail = null;
function markIncomplete(reason, detail = null) {
    if (!complete) return;
    complete = false;
    incompleteReason = reason;
    incompleteDetail = detail;
}

// Checked first, before any of the walker-derived causes below: a charged-but-lost row outranks
// every other cause this run could report, and since nothing else has called markIncomplete() yet
// at this point, its plain first-write-wins guard is enough here (no walker-side tracker in this
// Actor is called repeatedly DURING the walk the way some other fleet Actors' are -- confirmed by
// reading: every markIncomplete() call in this contract runs once, after both walk rounds finish).
// pushCrashError can only set where pushResult runs, i.e. never during seeding (seeding never
// calls pushResult, see the `if (seeding) { ...; continue; }` branch above), so it cannot collide
// with the seedFailure path below.
if (pushCrashError) {
    markIncomplete('upstream-error', pushCrashError);
}

const failedWalkers = walkers.filter((w) => w.failed);
// True when at least one failed walker's last error was CourtListener rejecting the request
// itself (400/404/422), not a transient 429/5xx/network fault -- re-running with the same
// input would fail identically (h836 TED class bug).
const seedFailureIsInputError = failedWalkers.some((w) => INPUT_ERROR_STATUS.has(w.lastErrorStatus));
if (failedWalkers.length) {
    markIncomplete(
        'source-error',
        `${failedWalkers.map((w) => w.kind).join(' and ')} stopped answering `
        + `(${failedWalkers.map((w) => `${w.kind}: ${w.lastError ?? 'unknown error'}`).join('; ')}); its remaining `
        + 'matches are missing from this run, and a low or zero delivered count for it does NOT mean the index had that few',
    );
}
const timedOutWalkers = walkers.filter((w) => w.timedOut);
if (timedOutWalkers.length) {
    markIncomplete(
        'time-budget',
        `the run stopped early (${timedOutWalkers.map((w) => w.kind).join(' and ')} still had results left) because `
        + 'it was approaching the platform run timeout; its remaining matches are missing from this run',
    );
}
// Distinct from the input-error cause above: there is no source to recover from and no input to
// fix -- the query itself is just bigger than one run's time budget, so the actionable advice is
// to narrow it (fewer courts, a shorter filed-date window, a lower maxResults), not to retry the
// identical input and expect a different result.
const seedFailureIsTimeBudget = timedOutWalkers.length > 0;
const rateLimitedWalkers = walkers.filter((w) => w.rateLimited);
if (rateLimitedWalkers.length) {
    markIncomplete(
        'rate-limit',
        `the run stopped early (${rateLimitedWalkers.map((w) => w.kind).join(' and ')} still had results left) because `
        + 'CourtListener\'s free-tier daily request quota (125/day, shared across every buyer of this Actor, not '
        + 'per-run) was reached; its remaining matches are missing from this run',
    );
}
// Distinct from both causes above again: re-running sooner won't help (it's not your input) and
// narrowing the query won't help either (the shared account is out of requests for the day, not
// this run out of time) -- the only real fix is to wait for the quota to roll over.
const seedFailureIsRateLimit = rateLimitedWalkers.length > 0;
// A walker that still has a cursor to follow only happens because the shared `stop` flag fired
// (maxResults, a charge limit, or the watch seed cap) — the redistribution loop above only ends
// early via `stop`; otherwise it keeps rotating budget until every walker's `url` is null
// (exhausted or failed), so this is checked after both rounds, not per-round.
const stillOpen = walkers.filter((w) => w.url);
if (stillOpen.length) {
    const rest = stillOpen.map((w) => w.kind).join(' and ');
    if (chargeLimitReached) {
        markIncomplete('charge-limit', `the run's pay-per-event charge limit was reached with ${rest} still to read`);
    } else if (seeding && watchSeen.size >= SEED_CAP) {
        markIncomplete('seed-cap', `the baseline stopped at the ${SEED_CAP}-record cap with ${rest} still to read`);
    } else if (!seeding && pushed >= maxResults) {
        markIncomplete('max-results', `maxResults=${maxResults} was reached with ${rest} still to read`);
    } else {
        // Should be unreachable given the loop structure above — say so rather than reporting
        // a false "complete".
        markIncomplete('stopped-early', `the walk ended with ${rest} still to read for no recorded reason`);
    }
}

// A seed walk cut short by a genuine upstream failure (`source-error`) or the unreachable
// `stopped-early` fallback must NOT save its partial id set as the baseline: the next incremental
// run would then deliver and CHARGE every record past the failure point as "new", even though
// the buyer already paid nothing for this run. `seed-cap` is deliberately excluded — that is the
// buyer's own query being broader than WATCH_KEEP, already surfaced above, and a capped-but-real
// baseline beats none (same policy as the rest of the fleet's h289 fixes).
// 'time-budget' and 'rate-limit' belong in this set for the same reason as the other two: a seed
// cut short by the run timeout or the shared daily quota has only scanned part of the match set,
// so saving it as the baseline would make the next incremental run deliver -- and CHARGE for --
// everything past the stopping point as "new", even though the buyer paid nothing for this seed.
const seedFailure = seeding
    && (incompleteReason === 'source-error' || incompleteReason === 'stopped-early'
        || incompleteReason === 'time-budget' || incompleteReason === 'rate-limit');

if (watchMode && seedFailure) {
    log.warning(
        `Baseline NOT saved for watch label "${watchLabel}": ${incompleteReason} — ${incompleteDetail}. `
        + 'Saving a partial baseline here would cause every record past the failure point to be delivered '
        + `and CHARGED as "new" on the next incremental run. ${seedFailureIsInputError
            ? 'This is CourtListener rejecting the input itself -- fix the filter values and re-run.'
            : seedFailureIsTimeBudget
                ? 'The query is bigger than one run can seed in time -- narrow it (fewer courts, a '
                  + 'shorter filed-date window, or a lower maxResults) and re-run.'
                : seedFailureIsRateLimit
                    ? 'CourtListener\'s shared daily request quota was reached -- this is not about your input '
                      + 'or query size; re-run after the quota resets (CourtListener\'s day boundary) rather than '
                      + 'retrying sooner.'
                    : 'Re-run the seed once the source recovers.'}`,
    );
} else if (watchMode) {
    await saveWatchRecord(seeding ? 'seeded' : 'incremental');
    if (seeding) {
        log.info(
            `Baseline saved for watch label "${watchLabel}": ${watchSeen.size} record(s) recorded as already-seen, `
            + '0 results returned, 0 charged. The next run on this label and these filters returns only new records.'
            + (watchSeen.size >= SEED_CAP
                ? ` NOTE: the baseline stopped at the ${SEED_CAP}-record cap. Narrow the query (a court, a shorter `
                + 'filed-date window) so the whole result set fits, or the first incremental run will report records '
                + 'past the cap as new.'
                : ''),
        );
    } else {
        log.info(
            `Watch label "${watchLabel}": ${pushed - changedCount} new record(s)`
            + (watchChanges ? ` and ${changedCount} changed record(s) (case terminated)` : '')
            + ` since the last run (${skippedSeen} already-delivered row(s) skipped, uncharged); `
            + `baseline now holds ${watchSeen.size}.`,
        );
    }
}

// Built once and reused below for `setStatusMessage` -- until cycle 1753 these were log-only,
// so a run that is COMPLETE (every selected index exhausted, no cap, no upstream failure) with
// zero matches fell through the `!complete`/`baselineTruncated` checks further down and reached
// the console as a plain green SUCCEEDED run with `statusMessage: null`, same bug class as
// trademark-search-scraper 0.1.58 (cycle 1752). Live-reproduced before this fix: query
// "zzyzxqplonknonexistentcasefetchsmithtest1987" + courts ["ca9"] + recordType "both" (every
// filter value valid) finished SUCCEEDED, dataset empty, statusMessage null, RUN_SUMMARY
// complete:true/delivered:0 -- exactly this branch.
// `pushCrashError === null` on both arms: with a charged row lost, `pushed === 0` is not an empty
// result set, and either message below would assert something false to the buyer ("Nothing new",
// "No records matched") about a run that actually lost a paid-for row. The !complete status-message
// branch already wins over `zeroRowMessage` once the override above fires, but the log.warning
// calls in here run regardless, so the guard belongs here too.
let zeroRowMessage = null;
if (pushCrashError === null && pushed === 0 && watchMode && !seeding) {
    zeroRowMessage = `Nothing new for watch label "${watchLabel}" since its last run — all ${skippedSeen} matching record(s) had `
        + 'already been delivered. That is the expected result most of the time; you were charged for nothing.';
    log.warning(zeroRowMessage);
} else if (pushCrashError === null && pushed === 0 && !seeding) {
    zeroRowMessage = `No records matched. Scanned ${scanned} rows. Most common causes, in order: `
        + '(1) every filter is ANDed — a query plus a court plus a narrow filed-date window often has zero real '
        + 'matches; drop one and retry. '
        + '(2) a court id must be CourtListener\'s own short slug, the one in a courtlistener.com/court/<id>/ URL '
        + '("scotus", "ca9", "cand", "cacb") — an unrecognised id is not rejected upstream, it silently matches nothing. '
        + '(3) recordType matters: RECAP dockets ("dockets") and published opinions ("opinions") are separate indexes, '
        + 'and a case present in one is often absent from the other. Use "both" when unsure. '
        + '(4) the query is a full-text search over case text and metadata, not a case-number lookup — use the '
        + 'dedicated docketNumber field for a case number, and if that returns nothing try it without the office '
        + 'prefix ("20-cv-03590" rather than "1:20-cv-03590"), since the format varies by court. '
        + '(5) partyName/attorneyName match the parties and attorneys recorded on a RECAP docket — a name that only '
        + 'appears in the body text of an opinion will not match; put that in the query instead.';
    log.warning(zeroRowMessage);
}

log.info(
    `Done. Pushed ${pushed} record(s) over ${pages} page(s) (scanned ${scanned} rows; `
    + `CourtListener reported ${totalReported} total matches across the selected index(es)).`,
);

// RUN_SUMMARY: this run's completeness, in a form a pipeline can read. Fetch with
//   GET /v2/actor-runs/<runId>/key-value-store/records/RUN_SUMMARY
// which needs no webhook. `complete` is deliberately kept out of the run STATUS: a run can be
// SUCCEEDED and short at the same time, and that pair is exactly what this record exists for.
// `recordTypes` is per-index on purpose — a single fleet-standard `complete` flag would still
// leave "which index, opinions or dockets, is this number missing from?" unanswered.
// `declaredMatches` is null (not summed as 0) unless EVERY requested index returned its own
// count at least once — present-and-0 would read as "we asked and the archive has none",
// which is a different fact than "one index failed before it ever told us its total".
const allDeclared = walkers.every((w) => w.declaredMatches !== null);
const declaredMatchesTotal = allDeclared ? walkers.reduce((n, w) => n + w.declaredMatches, 0) : null;
const runSummary = {
    mode: watchMode ? (seeding ? 'watch-seed' : 'watch-incremental') : 'search',
    recordTypes: Object.fromEntries(walkers.map((w) => [w.kind, {
        pages: w.pages,
        scanned: w.scanned,
        delivered: w.delivered,
        declaredMatches: w.declaredMatches,
        // TRUE only if this index answered until it ran out of results/cursor. When false,
        // `delivered` for it is unknown, not "this index had that few".
        exhausted: w.exhausted,
        failed: w.failed,
        timedOut: w.timedOut,
        rateLimited: w.rateLimited,
        lastError: w.lastError,
    }])),
    recordTypesRequested: recordTypes,
    declaredMatches: declaredMatchesTotal,
    scanned,
    delivered: pushed,
    pages,
    complete,
    incompleteReason,
    incompleteDetail,
    maxResults,
    chargeLimitReached,
    watchLabel: watchMode ? watchLabel : null,
    watchSeeding: watchMode ? seeding : null,
    baselineSize: watchMode ? watchSeen.size : null,
    // Ids the WATCH_KEEP record cap dropped this run / over the life of this label. A dropped id
    // is re-delivered and re-charged later, so this is a billing signal, not just a size stat.
    baselineTruncated: watchMode ? baselineTruncated : null,
    baselineTruncatedTotal: watchMode ? baselineTruncatedTotal : null,
    skippedSeen: watchMode && !seeding ? skippedSeen : null,
    changedCount: watchMode && !seeding ? changedCount : null,
    // ALWAYS an array ([] when every requested court id is recognised), so a pipeline needs no
    // presence check — same convention as every other Actor carrying this pattern.
    unknownCourts,
};
await Actor.setValue('RUN_SUMMARY', runSummary);

// A short run still SUCCEEDS (the rows it did get are real and already charged), so the status
// message is the only place the Apify console itself shows the shortfall. There was no
// setStatusMessage call anywhere in this Actor before cycle 653.
if (!complete) {
    await Actor.setStatusMessage(clampStatusMessage(
        (seeding
            ? `Baseline INCOMPLETE: ${watchSeen.size.toLocaleString('en-US')} record(s) recorded — ${incompleteReason}`
              + `${incompleteDetail ? ` (${incompleteDetail})` : ''}. Re-seed before scheduling, or the rest will be charged as new. See RUN_SUMMARY.`
            : `Incomplete: ${pushed.toLocaleString('en-US')} record(s) delivered — ${incompleteReason}`
              + `${incompleteDetail ? ` (${incompleteDetail})` : ''}. See RUN_SUMMARY for details.`)
        + truncationNote() + unknownCourtsNote(),
    ));
} else if (baselineTruncated > 0) {
    // A complete run that evicted baseline ids would otherwise show nothing in the console at all
    // — the shortfall lands in a future bill, not in this run's row count.
    await Actor.setStatusMessage(clampStatusMessage(
        (seeding
            ? `Baseline run for watch label "${watchLabel}": ${watchSeen.size.toLocaleString('en-US')} record(s) recorded, 0 charged.`
            : `Watch label "${watchLabel}": ${pushed.toLocaleString('en-US')} record(s) delivered.`)
        + truncationNote() + unknownCourtsNote(),
    ));
} else if (zeroRowMessage) {
    await Actor.setStatusMessage(clampStatusMessage(zeroRowMessage + unknownCourtsNote()));
} else if (unknownCourtsNote()) {
    // The branch the c2420/c2424 sweep keeps finding missed: a clean, complete, pushed>0 run
    // otherwise sets NO status message at all, which is exactly the one run shape where an
    // unrecognised court id is the only thing worth saying.
    await Actor.setStatusMessage(clampStatusMessage(
        `Complete: every selected index (${recordTypes.join(', ')}) was read to the end of its matches for `
        + `these filters.${unknownCourtsNote()}`,
    ));
} else {
    log.info(`Complete: every selected index (${recordTypes.join(', ')}) was read to the end of its matches for these filters.`);
}

// Built here, above the webhook block, rather than inside the `if (seedFailure)` block below it
// (h287/h289/c3928): the webhook POST fires before the trailing `Actor.fail()`, so the outcome
// fields it carries have to be known before that point, not after.
let willFailMessage = null;
if (seedFailure) {
    const seedFailureAdvice = seedFailureIsInputError
        ? 'This is CourtListener rejecting your input (an unrecognised court id or a malformed filter) — '
            + 're-running with the same input will fail the same way; fix the filter values above and re-run.'
        : seedFailureIsTimeBudget
            ? 'The query is bigger than one run can seed in time -- narrow it (fewer courts, a shorter '
              + 'filed-date window, or a lower maxResults) and re-run, rather than retrying the same input.'
            : seedFailureIsRateLimit
                ? 'CourtListener\'s shared daily request quota was reached -- re-run after the quota resets '
                  + '(CourtListener\'s day boundary) rather than retrying immediately.'
                : 'Please re-run in a few minutes.';
    willFailMessage = clampStatusMessage(
        `The watch baseline could not be completed: ${incompleteDetail ?? incompleteReason}.`,
        ' No baseline was saved (a partial one would cause you to be charged twice for the same records '
        + `later) and nothing was charged. ${seedFailureAdvice}`,
    );
}

// Fires after every row is already pushed and charged, so a slow or failing webhook can never
// affect the result set or the bill — best-effort only, one attempt, short timeout, failures are
// a warning not a thrown error.
if (webhookUrl) {
    const env = Actor.getEnv();
    const payload = {
        actorRunId: env.actorRunId ?? null,
        defaultDatasetId: env.defaultDatasetId ?? null,
        finishedAt: new Date().toISOString(),
        pushed,
        scanned,
        pages,
        totalReported,
        watchLabel: watchMode ? watchLabel : null,
        watchNewCount: watchMode && !seeding ? pushed - changedCount : null,
        watchChangedCount: watchMode && !seeding ? changedCount : null,
        watchSeeding: watchMode ? seeding : null,
        // Same object as the RUN_SUMMARY key-value record, so a webhook consumer and a polling
        // consumer read the identical completeness facts.
        summary: runSummary,
        // The run OUTCOME, not just its row counts (c3928): a webhook-only consumer otherwise
        // cannot tell a FAILED watch-seed run (or a run that crashed mid-push) apart from a clean
        // empty one, since both post before the one place that distinguishes them, `Actor.fail()`
        // below. pushCrashError and willFailMessage are mutually exclusive in practice (the former
        // can only set where pushResult runs, the latter only on a watch-seed run); `lastStatusMessage`
        // already carries the clamped pushCrashError text via the `!complete` status-message branch
        // above, so no separate pushCrashError arm is needed on this field.
        failed: willFailMessage !== null || pushCrashError !== null,
        errorMessage: pushCrashError ?? willFailMessage,
        statusMessage: willFailMessage ?? lastStatusMessage,
    };
    try {
        const resp = await gotScraping({
            url: webhookUrl,
            method: 'POST',
            responseType: 'text',
            throwHttpErrors: false,
            retry: { limit: 0 },
            timeout: { request: 10000 },
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(payload),
        });
        if (resp.statusCode >= 400) log.warning(`webhookUrl POST returned ${resp.statusCode}; run result is unaffected.`);
        else log.info(`Posted completion summary to webhookUrl (${resp.statusCode}).`);
    } catch (err) {
        log.warning(`webhookUrl POST failed (${err.message}); run result is unaffected.`);
    }
}

// Same deferred position for the push-crash fail, and for the same reason (h287/h289): failing
// any earlier would skip the RUN_SUMMARY write and the webhook above, which are the only two
// places a pipeline can learn that a settled charge lost its row. Checked ahead of
// willFailMessage as the more severe, more specific cause (and the two cannot both be set --
// pushCrashError only where pushResult runs, willFailMessage only on a watch-seed run); already
// clamp-safe, since the only unbounded part is the platform's own err.message and Actor.fail()
// applies the same clamp as setStatusMessage.
//
// Deferred to the very last statement on purpose (h287/h289): failing any earlier would skip the
// RUN_SUMMARY write and the webhook above. A seed pushes no rows, so nothing was charged and
// failing is free -- and failing loudly, instead of exiting 0 with no baseline saved, stops a
// scheduled run from quietly reading "seeded" and moving on to incremental.
if (pushCrashError) {
    await Actor.fail(clampStatusMessage(pushCrashError));
} else if (willFailMessage !== null) {
    await Actor.fail(willFailMessage);
}

await Actor.exit();
