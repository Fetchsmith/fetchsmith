import { Actor, log } from 'apify';
import { gotScraping } from 'got-scraping';
import { createHash } from 'node:crypto';

await Actor.init();
const input = (await Actor.getInput()) ?? {};

const timeoutAt = Actor.getEnv().timeoutAt?.getTime() ?? null;
const TIME_BUDGET_MARGIN_MS = 45_000;
function remainingMs() { return timeoutAt == null ? Infinity : timeoutAt - Date.now() - TIME_BUDGET_MARGIN_MS; }
function timeBudgetOk() { return remainingMs() > 0; }
let timeBudgetExceeded = false;

// Pre-charge input validation stops the run through Actor.fail(), NOT a bare `throw` (PLAYBOOK,
// cycle 2357): a bare throw does charge $0 correctly, but it leaves the FAILED run's
// `statusMessage` empty, so the explanation lands only in the run log as a stack trace -- which
// buyers do not read. Actor.fail() calls setStatusMessage() before exiting. This Actor was not
// among the four c2357 converted and still had every date/amount/agency guard as a bare throw
// until cycle 2649 (c2648's fleet-wide follow-up). Safe from a top-level-await module because
// Actor.init() has always run by the time input is parsed.
// The trailing `throw` is unreachable in practice (Actor.fail() process.exit()s before its
// promise resolves) and exists only so a rejected value can never fall through as "no filter".
async function failInput(msg) {
    await Actor.fail(msg);
    throw new Error(msg);
}

// Grants.gov's own internal search API (no API key, no auth). It is POST + JSON body, unlike
// Federal Register / ClinicalTrials.gov which are both GET — do not reuse a GET helper here.
const API = 'https://api.grants.gov/v1/api';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// "The API answered and the answer was nothing" and "we never got an answer" both used to
// leave this file as a bare `null`, and every caller below treated them identically: an empty
// search page ended the paging walk as if it were the last page, and a failed detail lookup
// produced a thin row indistinguishable from an opportunity that genuinely has no detail
// record. Recording WHY each null happened is what makes the completeness reporting at the end
// of the run possible.
let lastApiFailure = null;
const apiFail = (reason) => { lastApiFailure = reason; return null; };

// Verified live (cycle 124/125): this API NEVER returns an HTTP error status or a non-zero
// errorcode for a bad parameter or a typo'd enum -- it returns errorcode 0, "Webservice
// Succeeds", and a silently empty (hitCount: 0) result set. There is nothing to catch a mistake,
// so every enum-shaped input below is either constrained by the input schema itself (Apify
// validates enums server-side before the Actor even runs) or resolved against a live value list
// in this file. Only network/5xx failures are retried here.
async function apiPost(path, body) {
    let lastTransport = 'unknown transport failure';
    for (let attempt = 1; attempt <= 4; attempt += 1) {
        if (!timeBudgetOk()) {
            timeBudgetExceeded = true;
            return apiFail('run-timeout budget exceeded');
        }
        let resp;
        try {
            resp = await gotScraping({
                url: `${API}${path}`,
                method: 'POST',
                responseType: 'text',
                throwHttpErrors: false,
                retry: { limit: 0 },
                timeout: { request: 30000 },
                headers: { 'content-type': 'application/json', accept: 'application/json' },
                body: JSON.stringify(body),
            });
        } catch (err) {
            log.warning(`Grants.gov request failed (${err.message}); retrying (${attempt}/4).`);
            lastTransport = `network error: ${err.message}`;
            await sleep(Math.min(attempt * 2000, Math.max(remainingMs(), 0)));
            continue;
        }
        if (resp.statusCode === 429 || resp.statusCode >= 500) {
            // A server Retry-After has no upper bound of its own -- never let it sleep past this
            // run's own timeout (same exposure as every other Actor in the timeout-guard rollout).
            const waitS = Number(resp.headers['retry-after']) || attempt * 5;
            const waitMs = Math.min(waitS * 1000, Math.max(remainingMs(), 0));
            log.warning(`Grants.gov returned ${resp.statusCode}; retrying in ${Math.round(waitMs / 1000)}s (${attempt}/4).`);
            lastTransport = `HTTP ${resp.statusCode}`;
            await sleep(waitMs);
            continue;
        }
        let parsed = null;
        try { parsed = JSON.parse(resp.body); } catch { /* handled below */ }
        if (resp.statusCode !== 200 || !parsed) {
            log.warning(`Grants.gov ${path} returned ${resp.statusCode}, non-JSON or unexpected body: ${String(resp.body).slice(0, 200)}`);
            return apiFail(`HTTP ${resp.statusCode}${parsed ? '' : ', non-JSON body'}`);
        }
        lastApiFailure = null;
        return parsed;
    }
    log.warning(`Grants.gov ${path} kept failing after 4 attempts; stopping early.`);
    return apiFail(`${lastTransport} (4 attempts)`);
}

const keyword = String(input.keyword ?? '').trim();
const oppStatuses = (Array.isArray(input.oppStatuses) && input.oppStatuses.length ? input.oppStatuses : ['forecasted', 'posted']).join('|');
const eligibilities = (input.eligibilities ?? []).join('|');
const fundingCategories = (input.fundingCategories ?? []).join('|');
const fundingInstruments = (input.fundingInstruments ?? []).join('|');
const cfda = String(input.cfda ?? '').trim();
const oppNum = String(input.oppNum ?? '').trim();
// Batch form of the same lookup, e.g. to enrich a list of opportunity numbers a buyer already
// has. Verified live (curl) before coding: Grants.gov's oppNum param does NOT accept a
// pipe/comma-joined list of numbers the way oppStatuses/agencies/etc. do -- "num1|num2" and
// "num1,num2" both return hitCount:0 -- so a batch lookup MUST be one /search2 call per number,
// not a single joined query. `oppNum` and `oppNums` are merged (deduped) so either or both can
// be set; the single-`oppNum`-only case is byte-identical to before this feature (one entry,
// same API call shape).
const oppNums = Array.from(new Set([oppNum, ...(Array.isArray(input.oppNums) ? input.oppNums : [])]
    .map((v) => String(v ?? '').trim())
    .filter(Boolean)));
const sortBy = String(input.sortBy ?? '');
const maxResults = Math.min(Math.max(Number(input.maxResults ?? 100), 1), 20000);
const watchLabel = String(input.watchLabel ?? '').trim();
const watchChanges = Boolean(input.watchChanges);

// Bare names of inputs this run ACCEPTED but cannot honor, collected at every site that drops
// one and surfaced in two places a buyer and a pipeline actually read: a NOTE suffix on the run
// status message, and RUN_SUMMARY.ignoredInputs. A `log.warning` alone is not disclosure --
// somebody who sees a green "Succeeded" beside a full dataset has no reason to open the log, so a
// dropped filter reads exactly like a filter that ran and matched everything, and they pay per
// result either way. Pattern copied from steam-reviews-scraper 0.1.87 (cycle 2412).
const ignoredInputs = [];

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

// Verified live: dateRange takes any positive integer number of days (not just the 3/7/14/...
// preset buttons the site's own facet list advertises -- dateRange:"10" returned a real
// in-between count), but like every other param on this API a garbage value is never rejected,
// just silently matches nothing. Validate client-side rather than trust the platform's plain
// "integer" schema type (a caller could still post a negative number via a raw API call).
let postedWithinDays = null;
if (input.postedWithinDays !== undefined && input.postedWithinDays !== null && input.postedWithinDays !== '') {
    const n = Number(input.postedWithinDays);
    if (Number.isFinite(n) && n >= 1) postedWithinDays = Math.floor(n);
    // Throws rather than warns (cycle 591), same reason as parseIsoDate below: this branch only
    // runs when the caller explicitly set a value, and ignoring it leaves NO date filter at all,
    // so the run would return (and bill for) the whole unfiltered set the caller was narrowing.
    else await failInput(`"postedWithinDays" is not a valid day count: "${input.postedWithinDays}". Use a positive whole number of days (e.g. 7). The run stops instead of ignoring it, because dropping the window would return every matching opportunity and charge you for the difference.`);
}

// Grants.gov's API has no absolute-date filter at all (verified live: posting a
// postedFromDate/postedToDate body param is silently dropped, not echoed back in
// searchParams and not applied). openDate is already present on every thin search2 row
// though (even archived ones), so an absolute range is applied client-side after fetch --
// zero extra requests, same cost as no filter at all. Parsed once here as real Date objects
// so the per-row filter below is a cheap comparison, not a re-parse every iteration.
// A bad date bound THROWS (cycle 591). It used to warn and return null, and null means "no bound"
// everywhere downstream -- so a typo deleted the filter, flipped `hasAbsoluteDateFilter` false
// (silently re-arming postedWithinDays, or leaving no date filter at all), and billed per result
// for the whole unfiltered set. Judge a failed parse by whether ignoring it narrows or widens the
// result set: widening under per-result pricing must stop the run, and a log.warning inside an
// otherwise-successful run is not a fix because nobody reads it.
async function parseIsoDate(s, label) {
    if (s === undefined || s === null || s === '') return null;
    const trimmed = String(s).trim();
    if (!trimmed) return null;
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
    const d = m ? new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))) : null;
    // Date.UTC does NOT reject an out-of-range month or day, it rolls it over (2024-02-30 becomes
    // March 1, 2024-13-01 becomes 2025-01-01), so the ISO round-trip back to the input string is
    // the check that actually catches a calendar-invalid date.
    if (!m || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== trimmed) {
        await failInput(
            `"${label}" is not a valid date: "${trimmed}". Use YYYY-MM-DD (e.g. 2024-01-31). `
            + 'The run stops instead of ignoring the bound, because dropping it would widen the '
            + 'result set to every matching opportunity and charge you for the difference.',
        );
    }
    return d;
}
function parseUsDate(s) {
    const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(s ?? ''));
    if (!m) return null;
    const d = new Date(Date.UTC(Number(m[3]), Number(m[1]) - 1, Number(m[2])));
    return Number.isNaN(d.getTime()) ? null : d;
}
const postedFrom = await parseIsoDate(input.postedFrom, 'postedFrom');
const postedTo = await parseIsoDate(input.postedTo, 'postedTo');
if (postedFrom !== null && postedTo !== null && postedFrom > postedTo) {
    await failInput(`postedFrom (${input.postedFrom}) is after postedTo (${input.postedTo}).`);
}
const hasAbsoluteDateFilter = postedFrom !== null || postedTo !== null;
if (hasAbsoluteDateFilter && postedWithinDays !== null) {
    log.warning('Both postedWithinDays and postedFrom/postedTo are set; ignoring postedWithinDays since an absolute range was given.');
    ignoredInputs.push('postedWithinDays');
}

// Deadline (close date) range. Same client-side mechanism and the same zero-extra-request cost as
// postedFrom/postedTo -- closeDate is on every thin search2 row too -- but a DIFFERENT missing-value
// story, measured live before writing this: `closeDate` is the empty string (not null, not absent)
// on 100% of `docType:"forecast"` rows (a forecast has no firm deadline yet) AND on a material
// slice of posted ones (18/100 on an unfiltered posted sample -- continuous/rolling announcements,
// RFIs, standing notices). Since the default oppStatuses include forecasted, a naive close-date
// filter would silently delete roughly half the default result set, so rows with no deadline are
// dropped with their own named counter in the final summary rather than folded into the
// postedFrom/postedTo one.
const closeDateFrom = await parseIsoDate(input.closeDateFrom, 'closeDateFrom');
const closeDateTo = await parseIsoDate(input.closeDateTo, 'closeDateTo');
if (closeDateFrom !== null && closeDateTo !== null && closeDateFrom > closeDateTo) {
    await failInput(`closeDateFrom (${input.closeDateFrom}) is after closeDateTo (${input.closeDateTo}).`);
}
const hasCloseDateFilter = closeDateFrom !== null || closeDateTo !== null;

// closesWithinDays -- relative convenience filter on top of the absolute closeDateFrom/closeDateTo
// range above, for the common cron use case ("what closes in the next 30 days?") without the buyer
// computing today's date themselves. Resolved to [today, today+N] client-side, same mechanism and
// missing-value handling as closeDateFrom/closeDateTo (they share the same filter loop below), and
// dropped entirely -- same precedence rule as postedWithinDays vs postedFrom/postedTo -- when an
// absolute range is also given, rather than trying to intersect the two.
let closesWithinDays = null;
if (input.closesWithinDays !== undefined && input.closesWithinDays !== null && input.closesWithinDays !== '') {
    const n = Number(input.closesWithinDays);
    if (Number.isFinite(n) && n >= 1) closesWithinDays = Math.floor(n);
    // Throws for the same reason as postedWithinDays above: a dropped deadline window widens the
    // billable result set instead of narrowing it.
    else await failInput(`"closesWithinDays" is not a valid day count: "${input.closesWithinDays}". Use a positive whole number of days (e.g. 30). The run stops instead of ignoring it, because dropping the window would return every matching opportunity and charge you for the difference.`);
}
if (hasCloseDateFilter && closesWithinDays !== null) {
    log.warning('Both closesWithinDays and closeDateFrom/closeDateTo are set; ignoring closesWithinDays since an absolute range was given.');
    ignoredInputs.push('closesWithinDays');
    closesWithinDays = null;
}
// Raw day count only goes into the watch fingerprint (see watchCriteria below), never a resolved
// date -- same cycle-297-trap avoidance as postedWithinDays, since "today" moves every run.
const todayUtc = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate()));
// closesWithinDays is only ever non-null when hasCloseDateFilter is false (nulled out above
// otherwise), so it's safe to treat the two as mutually exclusive here.
const effectiveCloseDateFrom = closesWithinDays !== null ? todayUtc : closeDateFrom;
const effectiveCloseDateTo = closesWithinDays !== null ? new Date(todayUtc.getTime() + closesWithinDays * 86400000) : closeDateTo;
const hasEffectiveCloseDateFilter = effectiveCloseDateFrom !== null || effectiveCloseDateTo !== null;

// awardCeiling only exists on the per-opportunity detail record (search2's thin rows have no
// award data at all), so either bound forces enrich on regardless of the input's own "enrich"
// value -- otherwise the filter would silently have nothing to compare against and every row
// would look like a non-match.
const minAwardAmount = Number.isFinite(Number(input.minAwardAmount)) && input.minAwardAmount !== '' && input.minAwardAmount != null ? Number(input.minAwardAmount) : null;
const maxAwardAmount = Number.isFinite(Number(input.maxAwardAmount)) && input.maxAwardAmount !== '' && input.maxAwardAmount != null ? Number(input.maxAwardAmount) : null;
if (minAwardAmount !== null && maxAwardAmount !== null && minAwardAmount > maxAwardAmount) {
    await failInput(`minAwardAmount (${minAwardAmount}) is greater than maxAwardAmount (${maxAwardAmount}).`);
}
const enrich = input.enrich !== false || minAwardAmount !== null || maxAwardAmount !== null;
const PAGE_SIZE = 1000; // No row cap was found (5000 verified in one call), but keeping requests
// modest means a mid-run failure loses less already-scanned work.

// Agency codes are validated against the live facet list (fetched below) rather than assumed:
// unlike Federal Register, a PARENT agency code here does not roll up to its sub-agencies
// (verified live: "USDA" alone -> 0 hits even though 26 real USDA-* opportunities exist under
// sub-agency codes like "USDA-NIFA"). A parent code is expanded to itself plus every one of its
// sub-agency codes so a user who reasonably types "USDA" still gets USDA-NIFA/USDA-FS/etc.
//
// The probe MUST pin oppStatuses to all four values (cycle 1532). The agencies facet is scoped to
// the statuses being searched, and /search2's own default is "forecasted|posted" -- so a probe
// that omits oppStatuses only ever sees agencies with a CURRENTLY OPEN opportunity. Measured live
// 2026-10-10 (the bug): the default probe returned 163 agency codes against 712 across all four
// statuses. Re-verified live 2026-12-06: 46 parents -> 713 codes / 83,754 opportunities. The
// RATIO is the load-bearing fact and it is stable; the absolute total is CHURN -- Grants.gov adds
// and retires sub-agency codes continuously (712 -> 713 between 2026-10-10 and 2026-11-30 alone),
// so never assert it by equality. bin/vocab-screen checks it against a 10% band plus a hard floor
// of 400, which is what actually distinguishes churn from the status-scoping regression above;
// exact-pinning it instead cost cycles 4263 and 4264 a slot each on a false STALE. The 549
// invisible codes included household names (ED = Department of Education, 1673 opportunities;
// HHS-CDC 1728; USAID 763; SBA 253), and 15 of the 23 then-visible PARENT codes also under-expanded
// (DOS resolved to 40 of its real 219 sub-agencies, USDA 9 of 84, DOD 28 of 75). Both bugs
// silently mangled any historical search: a dropped code is not just a lost filter here, it
// un-filters the run (see the all-unrecognised throw below). Extra codes in the pipe list are
// harmless -- the API ANDs agencies with oppStatuses, verified live: the full 219-code DOS list and
// the 40-code open-only list both return exactly 24 for oppStatuses=posted.
const ALL_OPP_STATUSES = 'forecasted|posted|closed|archived';
async function loadAgencyIndex() {
    const probe = await apiPost('/search2', { rows: 1, oppStatuses: ALL_OPP_STATUSES });
    const list = probe?.data?.agencies;
    const index = new Map(); // code (upper) -> [expanded codes]
    if (!Array.isArray(list)) return index;
    // TWO passes, sub-agencies first, and the order is the whole point (cycle 1532). Grants.gov
    // lists some parents as a sub-agency OF THEMSELVES -- 15 of 46 across all four statuses (DOS,
    // USDA, USAID, DOD, DOI, DOT, VA, DHS, USDOJ, DOE, ...) and 3 of 23 even on the old
    // open-only probe (DOD, DOC, NASA). In a single pass the inner sub-agency loop then overwrote
    // the parent's own entry with [parent] alone, collapsing its expansion to a bare parent code --
    // and a bare parent code matches almost nothing here, which is the entire reason the expansion
    // exists. So {"agencies":["DOD"]} was silently resolving to just "DOD" (its 27 sub-agencies
    // dropped) even before this cycle widened the facet probe. Parents are written last so a code
    // that is both a parent and a sub always expands to the full tree.
    for (const parent of list) {
        for (const sub of parent.subAgencyOptions ?? []) {
            if (sub.value) index.set(String(sub.value).toUpperCase(), [sub.value]);
        }
    }
    for (const parent of list) {
        const subCodes = (parent.subAgencyOptions ?? []).map((s) => s.value).filter(Boolean);
        index.set(String(parent.value).toUpperCase(), Array.from(new Set([parent.value, ...subCodes])));
    }
    return index;
}

const agencyIndex = await loadAgencyIndex();
const wantedAgencies = (input.agencies ?? []).map((a) => String(a).trim()).filter(Boolean);
const resolvedAgencies = [];
const unknownAgencies = [];
for (const raw of wantedAgencies) {
    const hit = agencyIndex.get(raw.toUpperCase());
    if (hit) resolvedAgencies.push(...hit);
    else unknownAgencies.push(raw);
}
if (unknownAgencies.length) {
    log.warning(
        `Ignoring ${unknownAgencies.length} unrecognised agency code(s): ${unknownAgencies.join(', ')}. `
        + 'Use a code from https://www.grants.gov/search-grants (e.g. "NSF", "USDA-NIFA", "DOD-AMC"); '
        + 'a parent code like "USDA" or "DOD" is automatically expanded to its sub-agencies.',
    );
}
// An agency code that resolves to nothing does not merely weaken the filter here -- it DELETES it,
// because an empty `agencies` string is never sent and /search2 then matches every agency. Before
// cycle 1532 a single typo therefore turned "archived grants from ED" into "all 73,376 archived
// grants" (measured live), billed per row under PPE. Partially-valid lists still run on the codes
// that did resolve (warned above); only a list where NOTHING resolved is refused, and a thrown run
// is charged nothing at all, which is the outcome the buyer would have picked.
if (wantedAgencies.length && !resolvedAgencies.length) {
    await failInput(
        `None of the ${wantedAgencies.length} agency code(s) you supplied (${wantedAgencies.join(', ')}) exist on `
        + 'Grants.gov, so the agency filter would have been dropped and the run would have returned EVERY '
        + 'agency\'s opportunities instead. Refusing to run rather than bill you for the wrong rows. Copy an '
        + 'exact code from https://www.grants.gov/search-grants (e.g. "NSF", "ED", "HHS-CDC", "USDA-NIFA").',
    );
}
// Vendor-side cap on the pipe-joined `agencies` param, found while fixing the facet-scope bug above
// (cycle 1532). Deterministic and silent: a 193-code / 1574-char list returns 7058 hits, adding one
// more code (194 / 1582 chars) returns hitCount 0 with errorcode 0 / "Webservice Succeeds" -- i.e.
// indistinguishable from an empty search, 3/3 runs each. Not caused by any single code (no code
// zeroes an "NSF|<code>" pair) and not a pure char or pure count limit (141 codes / 1611 chars is
// fine), so it is an internal limit we can only avoid, not predict. Only DOS (219 codes) exceeds
// it today; the next largest parents are USDA 84, USAID 80, DOD 75.
//
// Cycle 1532 could only guard it (a loud throw past 150 codes, so `{"agencies":["DOS"]}` failed
// instead of silently returning zero rows). Cycle 1536 fixes it: the code list is split into
// chunks that sit well inside the cliff and the whole paging walk runs once per chunk, with the
// results merged. That is only sound because agency membership here is EXCLUSIVE -- an
// opportunity carries exactly one agency code -- which was measured live before writing this,
// not assumed:
//   * hitCount is exactly additive across chunks, delta 0 on every parent tested at two chunks
//     (USDA 84 codes: whole 3001 = 2426+575; USAID 80: 3074 = 1896+1178; DOD 75: 4495 = 3446+1049),
//     so the summed declared-match count below is exact, not an over-count.
//   * row level, USDA/posted split into chunks of 42: the union of the chunk walks is the SAME
//     25 ids as the single-query walk, zero ids in one but not the other, zero cross-chunk
//     overlap -- so chunking neither loses nor duplicates an opportunity.
// DOS, the one input the 1532 guard refused outright, now returns its real 7,639 matches across
// three chunks instead of erroring (and instead of the vendor's silent 0 before the guard).
// Both limits are roughly HALF the known-bad request (194 codes / 1582 chars), deliberately: the
// cliff is not predictable from either dimension on its own (141 codes / 1611 chars works, so it is
// not a char limit; 120 codes / 1892 chars fails, so it is not a code limit), which means the only
// defence is distance from it. The residual risk is that a chunk itself trips the cliff and
// contributes a silent 0 -- undetectable per chunk, since most agency subsets legitimately match
// nothing for a narrow query. Measured chunk counts today: DOS 219 codes/1788 chars -> 3,
// USDA 84/1213 -> 2, DOD 75/986 -> 2, USAID 80/795 -> 1, everything else 1.
const AGENCY_CHUNK_MAX_CODES = 100;
const AGENCY_CHUNK_MAX_CHARS = 900;
const uniqueAgencies = Array.from(new Set(resolvedAgencies));
const agencies = uniqueAgencies.join('|'); // full list, for the startup log line only
const agencyCodesQueried = uniqueAgencies.length;
// One entry per /search2 sub-search. `[null]` = no agency filter at all, i.e. exactly one walk
// that never sends the param -- so every input whose list fits in a single chunk (everything
// except a bare "DOS" today) runs byte-identically to before this change.
const agencyChunks = [];
for (let i = 0; i < uniqueAgencies.length;) {
    const group = [];
    let chars = 0;
    while (i < uniqueAgencies.length && group.length < AGENCY_CHUNK_MAX_CODES) {
        const next = uniqueAgencies[i];
        const added = (group.length ? 1 : 0) + next.length; // the joining "|" counts too
        if (group.length && chars + added > AGENCY_CHUNK_MAX_CHARS) break;
        group.push(next); chars += added; i += 1;
    }
    agencyChunks.push(group.join('|'));
}
if (!agencyChunks.length) agencyChunks.push(null);
const agencyChunked = agencyChunks.length > 1;
if (agencyChunked) {
    log.info(
        `Agency filter expands to ${agencyCodesQueried} codes (${agencies.length} chars), past the per-query chunk `
        + `size (${AGENCY_CHUNK_MAX_CODES} codes / ${AGENCY_CHUNK_MAX_CHARS} chars): `
        + `running ${agencyChunks.length} sub-searches and merging them. Grants.gov's API silently returns ZERO rows `
        + 'for a pipe-joined agency list past roughly 193 codes, so one query is not an option; agency membership is '
        + 'exclusive (one code per opportunity, verified live), so the merge neither loses nor duplicates rows.',
    );
    if (sortBy) {
        log.warning(
            `sortBy="${sortBy}" is applied by Grants.gov WITHIN each of the ${agencyChunks.length} sub-searches, not `
            + 'across the merged set, because the sort happens server-side per query. The delivered rows are the same '
            + 'rows either way, but they arrive grouped by sub-search -- sort them yourself if the global order '
            + 'matters, and note that if maxResults truncates the run you get the top rows of the earlier '
            + 'sub-searches, not the global top rows (the run is then marked incomplete).',
        );
    }
}

// Exclusive lookup mode. Verified live: oppNum is ANDed with every other filter INCLUDING the
// server's own default oppStatuses ("forecasted|posted"), so a bare {"oppNum": "..."} lookup of
// a CLOSED or ARCHIVED opportunity silently returns zero rows -- indistinguishable from a typo.
// Same class of bug as clinicaltrials-scraper's nctIds + schema-default "cancer" interaction
// (cycle 123): when oppNum/oppNums is set, every other filter is dropped and oppStatuses is
// forced to all four values so status can never hide the exact opportunity the user asked for.
const exclusiveOppNum = oppNums.length > 0;

// ---------------------------------------------------------------------------
// Watch mode: "only what is new since my last run", per saved query. Same shape as
// federal-register-scraper (cycle 297) and nih-reporter-scraper (cycle 296) -- copy that
// design, don't reinvent it.
//
// The baseline is the buyer's own -- the opportunity `id`s this label has already delivered --
// kept in a NAMED key-value store so it survives across runs. The default KV store is per-run
// and would reset the baseline every time, i.e. re-charge the whole result set on every
// scheduled run. `id` (not `opportunityNumber`) is the stable identity: it's what
// `/fetchOpportunity` and the public detail URL key off, whereas `opportunityNumber` is a
// human-facing label an agency could in principle reuse or amend.
const WATCH_STORE = 'fetchsmith-grants-watch';
const SEED_CAP = 20000; // Grants.gov's own startRecordNum paging has no wall (cycle 124: rows:5000
// returned in one call, deep offsets page fine) -- this is our own bound on a seed walk's runtime,
// not a server limit.
const WATCH_KEEP = 60000; // bound the record size; oldest ids fall off first

if (watchLabel && exclusiveOppNum) {
    log.warning('watchLabel is ignored when Opportunity number (oppNum) or Opportunity numbers (oppNums) is set -- an exact opportunity-number lookup has no "new since last run" to track.');
    ignoredInputs.push('watchLabel');
}
const watchMode = watchLabel.length > 0 && !exclusiveOppNum;

// An exact opportunity-number lookup takes a DIFFERENT code path (walkOppNums), which sends only
// `oppNum` plus an all-statuses sweep and skips baseParams() entirely -- so every search filter
// the buyer may also have set is accepted by the schema and then never applied. Until cycle 2420
// the only disclosure was the words "other filters ignored" inside the startup `log.info` line:
// not a warning, not in the status message, not in RUN_SUMMARY. A buyer who paired oppNums with a
// close-date window got rows outside that window, SUCCEEDED, and nothing anywhere said so.
// Each entry is [bare field name, prose carrying the buyer's own value] in ONE literal, so the
// machine-readable name and the human sentence cannot drift apart (c2412 lesson).
// Deliberately NOT listed: minAwardAmount/maxAwardAmount (walkOppNums applies both, client-side,
// exactly as the search path does), enrich, maxResults -- all three are honored here.
// oppStatuses is compared against its SCHEMA DEFAULT rather than tested for presence: Apify
// materializes the default into every input object, so a presence check would warn on every run.
if (exclusiveOppNum) {
    const hasPostedFilter = hasAbsoluteDateFilter || postedWithinDays !== null;
    const hasAnyCloseFilter = hasCloseDateFilter || closesWithinDays !== null;
    const oppNumIgnoredPairs = [
        keyword && ['keyword', `keyword ("${keyword}")`],
        Array.isArray(input.oppStatuses) && input.oppStatuses.length
            && oppStatuses !== 'forecasted|posted' && ['oppStatuses', `oppStatuses ([${oppStatuses}])`],
        agencies && ['agencies', `agencies (${agencyCodesQueried} code(s))`],
        eligibilities && ['eligibilities', `eligibilities (${eligibilities.split('|').length})`],
        fundingCategories && ['fundingCategories', `fundingCategories (${fundingCategories.split('|').length})`],
        fundingInstruments && ['fundingInstruments', `fundingInstruments (${fundingInstruments.split('|').length})`],
        cfda && ['cfda', `cfda ("${cfda}")`],
        sortBy && ['sortBy', `sortBy ("${sortBy}")`],
        hasPostedFilter && ['postedWithinDays/postedFrom/postedTo', 'the posted-date window (postedWithinDays/postedFrom/postedTo)'],
        hasAnyCloseFilter && ['closesWithinDays/closeDateFrom/closeDateTo', 'the close-date window (closesWithinDays/closeDateFrom/closeDateTo)'],
    ].filter(Boolean);
    if (oppNumIgnoredPairs.length) {
        ignoredInputs.push(...oppNumIgnoredPairs.map(([name]) => name));
        log.warning(
            `An exact opportunity-number lookup ignores ${oppNumIgnoredPairs.length} filter(s) you also set -- `
            + `${oppNumIgnoredPairs.map(([, prose]) => prose).join(', ')}. The ${oppNums.length} requested number(s) `
            + 'are returned if they exist at all, across every status, regardless of these. Drop oppNum/oppNums to '
            + 'run a filtered search instead. (minAwardAmount/maxAwardAmount ARE still applied.)',
        );
    }
}

// watchChanges is meaningless with no watch label: there is no previous run to compare against,
// so the flag silently does nothing rather than being rejected. Same silence as above, so it
// gets the same disclosure.
if (watchChanges && !watchMode) {
    log.warning(
        `watchChanges is ON but this run is not a watch run${exclusiveOppNum ? ' (an opportunity-number lookup cannot be one)' : ' (no watchLabel is set)'}, `
        + 'so there is no previous baseline to compare against and nothing is reported as changed. Set a watchLabel to use it.',
    );
    ignoredInputs.push('watchChanges');
}

// Apify KV keys allow [a-zA-Z0-9!-_.'()] only, so the label is sanitised rather than trusted.
// The criteria fingerprint is part of the key on purpose: if the buyer edits a filter, that is
// a different question and gets its own baseline, instead of dumping every opportunity the old
// narrower filter happened to exclude as if it were brand new.
//
// postedWithinDays IS in the fingerprint, unlike a resolved date -- its raw value (an integer
// day count) never changes on its own, only the window it resolves to at run time does. The
// federal-register-scraper trap (cycle 297) was fingerprinting a *computed absolute date* from a
// rolling default; here there is no such computed value in the criteria at all (postedWithinDays
// is passed to the API as a raw day count, and postedFrom/postedTo are the buyer's own literal
// strings), so there is nothing relative to accidentally bake in.
function watchKeyFor(label, criteria) {
    const safe = label.toLowerCase().replace(/[^a-z0-9_.-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'default';
    const fp = createHash('sha1').update(JSON.stringify(criteria, Object.keys(criteria).sort())).digest('hex').slice(0, 10);
    return { key: `watch-${safe}-${fp}`, fingerprint: fp };
}

const watchCriteria = {
    keyword,
    oppStatuses: oppStatuses.split('|').sort(),
    agencies: wantedAgencies.map((a) => a.toUpperCase()).sort(),
    eligibilities: eligibilities.split('|').filter(Boolean).sort(),
    fundingCategories: fundingCategories.split('|').filter(Boolean).sort(),
    fundingInstruments: fundingInstruments.split('|').filter(Boolean).sort(),
    cfda,
    postedWithinDays,
    postedFrom: input.postedFrom ? String(input.postedFrom).trim() : null,
    postedTo: input.postedTo ? String(input.postedTo).trim() : null,
    // Literal buyer-supplied strings, same as postedFrom/postedTo -- no computed absolute date
    // goes into the fingerprint, so the cycle-297 rolling-default trap does not apply here either.
    closeDateFrom: input.closeDateFrom ? String(input.closeDateFrom).trim() : null,
    closeDateTo: input.closeDateTo ? String(input.closeDateTo).trim() : null,
    closesWithinDays,
    minAwardAmount,
    maxAwardAmount,
};

let watchStore = null;
let watchKey = null;
let watchRecord = null;
let seeding = false;
// opportunity `id` -> last-seen snapshot of the fields that can change on an otherwise-
// already-delivered opportunity: closing date (deadline amendment), docType (forecast turning
// into a real posted opportunity), oppStatus (posted -> closed/archived/withdrawn early),
// awardCeiling/awardFloor (funding range revised) and lastUpdatedDate (Grants.gov's own
// "something on this synopsis/forecast changed" timestamp -- the generic catch-all for document
// edits we have no more specific field for). closeDate/docType/oppStatus are thin fields, always
// present regardless of `enrich`, so tracking them costs no extra API calls; the other 3 (plus
// applicantEligibilityDesc, hashed below) only populate -- and therefore only get watched -- when
// `enrich` is on, which is the default, so this costs no extra calls either in the common case.
// `watchChanges` decides whether a change re-delivers the row; the snapshot itself is always kept
// current so turning watchChanges on later works without a fresh baseline.
const watchSeen = new Map();
let changedCount = 0;
let baselineTruncated = 0;
let baselineTruncatedTotal = 0;

function truncationNote() {
    return baselineTruncated > 0
        ? ` (baseline cap: ${baselineTruncated} old id(s) dropped this run, ${baselineTruncatedTotal} total -- narrow filters to avoid re-charges)`
        : '';
}

// applicantEligibilityDesc can be a multi-KB free-text field and WATCH_KEEP persists up to 60,000
// snapshots in one KV record, so the full text is never stored -- only an 8-char md5 fingerprint,
// enough to detect that the text changed without risking the record's size budget.
function eligHashOf(desc) {
    return desc ? createHash('md5').update(desc).digest('hex').slice(0, 8) : null;
}

function snapshotOf(item) {
    return {
        closeDate: item.closeDate ?? null,
        docType: item.docType ?? null,
        oppStatus: item.oppStatus ?? null,
        awardCeiling: typeof item.awardCeiling === 'number' ? item.awardCeiling : null,
        awardFloor: typeof item.awardFloor === 'number' ? item.awardFloor : null,
        lastUpdatedDate: item.lastUpdatedDate ?? null,
        eligHash: eligHashOf(item.applicantEligibilityDesc),
    };
}

// A changed opportunity is re-delivered with these fields describing exactly what moved, so a
// buyer doesn't have to diff the row against their own last-seen copy to find out. eligHash is
// compared separately since its "previous" value (a hash) isn't meaningful to show a buyer.
function changesBetween(prev, next) {
    if (!prev) return null;
    const types = [];
    const previous = {};
    for (const field of ['closeDate', 'docType', 'oppStatus', 'awardCeiling', 'awardFloor', 'lastUpdatedDate']) {
        if (prev[field] !== undefined && prev[field] !== null && prev[field] !== next[field]) {
            types.push(field);
            previous[field] = prev[field];
        }
    }
    if (prev.eligHash !== undefined && prev.eligHash !== null && prev.eligHash !== next.eligHash) {
        types.push('applicantEligibilityDesc');
        previous.applicantEligibilityDesc = '(changed; only a fingerprint of the eligibility text is retained, not the previous text)';
    }
    return types.length ? { types, previous } : null;
}

async function saveWatchRecord(status) {
    const all = Array.from(watchSeen.entries());
    const entries = all.slice(-WATCH_KEEP);
    baselineTruncated = all.length - entries.length;
    if (baselineTruncated > 0) {
        baselineTruncatedTotal = (watchRecord.truncatedTotal ?? 0) + baselineTruncated;
        log.warning(
            `Watch label "${watchLabel}": baseline holds ${all.length} opportunity id(s), over the ${WATCH_KEEP}-id `
            + `cap -- the oldest ${baselineTruncated} were dropped and will look like NEW (billable) opportunities the `
            + 'next time this label runs, even though they were already delivered. Narrow the filters (a keyword, '
            + 'agency, or date window) so the whole match set fits under the cap.',
        );
    } else {
        baselineTruncatedTotal = watchRecord.truncatedTotal ?? 0;
    }
    await watchStore.setValue(watchKey, {
        ...watchRecord,
        label: watchLabel,
        criteria: watchCriteria,
        lastRunAt: new Date().toISOString(),
        lastRunStatus: status,
        seenCount: entries.length,
        truncatedLastRun: baselineTruncated,
        truncatedTotal: baselineTruncatedTotal,
        // Compact per-entry shape: id, closeDate, docType, oppStatus, awardCeiling, awardFloor,
        // lastUpdatedDate, eligHash. Kept as short keys because WATCH_KEEP can hold up to 60,000
        // of these in one KV record; eligHash is already an 8-char fingerprint, not the full text.
        seenIds: entries.map(([id, snap]) => ({
            i: id, c: snap.closeDate, d: snap.docType, s: snap.oppStatus,
            ac: snap.awardCeiling, af: snap.awardFloor, lu: snap.lastUpdatedDate, eh: snap.eligHash,
        })),
        runCount: (watchRecord.runCount ?? 0) + 1,
    });
}

if (watchMode) {
    watchStore = await Actor.openKeyValueStore(WATCH_STORE);
    const { key, fingerprint } = watchKeyFor(watchLabel, watchCriteria);
    watchKey = key;
    const existing = await watchStore.getValue(key);
    if (existing && Array.isArray(existing.seenIds)) {
        watchRecord = existing;
        // Pre-change-tracking records stored `seenIds` as a flat array of id strings (or
        // numbers), and records from before the funding/eligibility/lastUpdatedDate fields
        // existed only carry `c`/`d`/`s` -- both handled here so an existing buyer's baseline
        // keeps working unchanged instead of needing a fresh seed each time this feature grows.
        // Missing fields simply have no snapshot yet (nulls/undefined), so watchChanges only
        // starts detecting changes on those fields from here on, same pattern as the original.
        for (const entry of existing.seenIds) {
            if (entry && typeof entry === 'object') {
                watchSeen.set(String(entry.i), {
                    closeDate: entry.c ?? null, docType: entry.d ?? null, oppStatus: entry.s ?? null,
                    awardCeiling: typeof entry.ac === 'number' ? entry.ac : null,
                    awardFloor: typeof entry.af === 'number' ? entry.af : null,
                    lastUpdatedDate: entry.lu ?? null,
                    eligHash: entry.eh ?? null,
                });
            } else {
                watchSeen.set(String(entry), {
                    closeDate: null, docType: null, oppStatus: null,
                    awardCeiling: null, awardFloor: null, lastUpdatedDate: null, eligHash: null,
                });
            }
        }
        log.info(
            `Watch mode "${watchLabel}" (${key}): baseline from ${existing.lastRunAt ?? 'an earlier run'} holds `
            + `${watchSeen.size} already-delivered opportunity(ies). Only opportunities NOT in that baseline are returned and charged`
            + (watchChanges ? ', plus any already-delivered opportunity whose closing date, forecast/posted status, opportunity status, award ceiling/floor, last-updated date or eligibility text changed.' : '.'),
        );
    } else {
        watchRecord = { fingerprint, firstSeededAt: new Date().toISOString(), runCount: 0 };
        seeding = true;
        log.info(
            `Watch mode "${watchLabel}" (${key}): FIRST run for this label and filter set, so this is a baseline run. `
            + 'It records which opportunities already match and returns ZERO results (you are charged nothing). Run it '
            + 'again on the same label and filters -- on a schedule, typically -- to get only what is new since now.',
        );
    }
}

// CHANGE-BLIND FILTERS (cycle 860). watchChanges can only ever compare an already-delivered
// opportunity against its snapshot if that opportunity is still IN this run's match set -- change
// detection lives inside the per-row walk, so a row the query no longer returns is never compared
// and its change is never reported. That makes a filter ON A FIELD watchChanges TRACKS
// self-defeating: the very mutation the buyer is watching for is what removes the row from view.
// Proven live against the real API (keyword "wildfire", 2026-09-26): the DEFAULT
// oppStatuses=forecasted|posted returned 21 hits, none of them closed, while oppStatuses=closed
// returned 380 disjoint hits including ids 363103 (closed 09/17/2026) and 363336 (closed
// 08/28/2026) -- opportunities a month-old watch label would be holding in its baseline, whose
// posted->closed transition it can therefore never report. This is the DEFAULT input shape, so the
// headline watchChanges promise ("posted -> closed/archived") was silently unreachable unless the
// buyer widened oppStatuses by hand. Cannot be fixed by widening the walk ourselves: `archived` is
// hundreds of thousands of rows, and enriching them all would blow the run's time budget while
// delivering closed/archived opportunities the buyer never asked for. So it is named loudly and
// documented instead -- the buyer chooses, and the escape hatch is free (a SEED run charges
// nothing, so seeding the label with all 4 statuses backfills the history at zero cost).
const watchChangeBlindFilters = [];
if (watchMode && watchChanges) {
    const wantedStatuses = new Set(oppStatuses.split('|').filter(Boolean));
    const missingStatuses = ['forecasted', 'posted', 'closed', 'archived'].filter((s) => !wantedStatuses.has(s));
    if (missingStatuses.length) {
        watchChangeBlindFilters.push(`oppStatuses (excludes ${missingStatuses.join(', ')}; blinds oppStatus/docType changes INTO ${missingStatuses.length > 1 ? 'those statuses' : 'that status'})`);
    }
    if (hasCloseDateFilter || closesWithinDays !== null) {
        watchChangeBlindFilters.push(`${closesWithinDays !== null ? 'closesWithinDays' : 'closeDateFrom/closeDateTo'} (blinds a closeDate change that moves the deadline outside the window -- the deadline amendments watchChanges exists to catch)`);
    }
    if (minAwardAmount !== null || maxAwardAmount !== null) {
        watchChangeBlindFilters.push('minAwardAmount/maxAwardAmount (blinds an awardCeiling change that moves the ceiling outside the range)');
    }
    if (eligibilities) {
        watchChangeBlindFilters.push('eligibilities (blinds an eligibility change that drops the opportunity out of the selected categories)');
    }
    if (watchChangeBlindFilters.length) {
        log.warning(
            `watchChanges is ON but ${watchChangeBlindFilters.length} of this run's filter(s) narrow on a field it `
            + `tracks, so those changes can NEVER be reported -- the change itself removes the opportunity from the `
            + `match set, and only opportunities still in the match set are compared against the baseline: `
            + `${watchChangeBlindFilters.join('; ')}.`,
        );
        // Deliberately a SECOND log line: the platform truncates an over-long one with
        // "[line-too-long]" (seen live on build 0.1.36, which cut this Actor's warning off exactly
        // here), and the half that says what to do about it is the half worth keeping.
        log.warning(
            'Fix for the change-blind filter(s) above: for each field you want change alerts on, widen (or drop) the filter on THAT field for this watch '
            + 'label -- e.g. set oppStatuses to all four (forecasted, posted, closed, archived) to catch closures, and '
            + 'leave the deadline/award-amount filters off the watch query, filtering your own copy of the rows '
            + 'instead. Widening costs nothing to backfill: a label\'s FIRST run on a new filter set is a free '
            + 'baseline (0 rows charged), so the historical opportunities the wider query newly matches land in that '
            + 'baseline for free and are never charged. Opportunities NOT in the baseline are still charged as new, '
            + 'as always. This warning is advisory -- the run continues exactly as configured.',
        );
    }
}

// A fixed postedTo caps the watch's own NEW-opportunity match set at a date that gets more stale
// every day the schedule runs. openDate is assigned once when Grants.gov posts a synopsis under a
// given `id` and is never revised in place -- a genuinely revised posting ships under a brand-new
// `id` with its own openDate instead (see the republishedRowsDropped comment above: NNL10ZB1011C's
// revision changed title AND openDate together under a new id, the old id's openDate untouched),
// so there is no mechanism by which a real opportunity's openDate can later become <= an
// already-passed postedTo. Same class as eu-ted-tenders-scraper's publicationDateTo /
// federal-register-scraper's publicationDateTo / fec-campaign-finance-scraper's
// contributionDateTo: once today's date passes a fixed postedTo, no future opportunity can ever
// satisfy the client-side openDate<=postedTo check (line ~1120) again, so a watchLabel using it
// goes permanently quiet while still logging the same reassuring "nothing new" message every
// scheduled run.
const watchDeadDateBound = watchMode && postedTo !== null;
if (watchDeadDateBound) {
    log.warning(
        `watchLabel "${watchLabel}" is combined with a fixed postedTo (${input.postedTo}). Once the real `
        + 'calendar date passes that cutoff, no opportunity can ever have an open (posted) date on or before '
        + 'it anymore, so this watch is now permanently unable to report anything new.',
    );
    log.warning(
        'Drop postedTo from a watched query (postedFrom alone is safe to keep, and postedWithinDays is a '
        + 'rolling window so it is always safe), or remove watchLabel if you really do want a fixed historical '
        + 'window instead of an ongoing watch.',
    );
}

// Grants.gov has TWO opposite silent-failure modes, not the one the comment at the top of this
// file recorded (measured live cycle 744, all counts from the same minute):
//   * a known param with a garbage VALUE fails CLOSED -- errorcode 0, "Webservice Succeeds",
//     hitCount 0 (oppStatuses:"postd", agencies/eligibilities/fundingCategories/cfda/sortBy/
//     dateRange with "ZZZZNOTREAL" all returned 0). Harmless under per-result pricing: nothing
//     matches, nothing is billed.
//   * an unknown param NAME fails OPEN -- it is dropped and you get the UNFILTERED set at the
//     same errorcode 0. The dangerous shape is a near-miss singular/plural, because the response
//     rows are keyed in the singular: `eligibility` instead of `eligibilities` went 690 -> 942
//     hits (+37%), `oppStatus` instead of `oppStatuses` went 942 -> 1533 (+63%), and misspelling
//     `startRecordNum` re-serves page 1 forever.
// Widening under per-result pricing must stop the run (same rule as parseIsoDate above), and the
// API gives us a free detector: `data.searchParams` echoes back only the params the server
// actually recognized, with the values it applied -- a dropped filter is simply absent there.
// All 13 params baseParams()/walkOppNums send were verified to round-trip cleanly, so this
// assertion costs zero extra requests and cannot false-positive on our own known-good names.
// It exists to catch the day Grants.gov renames or retires one of them underneath us.
const ECHO_EXEMPT = new Set(['keywordEncoded']); // boolean flag, echoed as a real bool not our string
async function assertFiltersApplied(sent, page) {
    const echo = page?.data?.searchParams;
    if (!echo || typeof echo !== 'object') return; // no echo block = nothing to check against
    const dropped = Object.keys(sent).filter((k) => {
        if (ECHO_EXEMPT.has(k)) return false;
        const want = sent[k];
        if (want === '' || want === null || want === undefined) return false; // we sent nothing
        return String(echo[k] ?? '') !== String(want);
    });
    if (!dropped.length) return;
    // Reachable mid-walk (page 2+ of a chunk), after earlier pages may already be pushed and
    // charged -- Actor.fail() does not and should not un-charge those; it only makes sure THIS
    // run's FAILED status carries the reason instead of an empty statusMessage (same c2357/c2648
    // bare-throw gap as the pre-charge guards above).
    await failInput(
        `Grants.gov silently ignored ${dropped.length} search filter(s): ${dropped.join(', ')}. `
        + 'An unrecognized parameter name is dropped without any error and the API returns the '
        + 'UNFILTERED result set, which would bill you for far more rows than you asked for. '
        + 'Stopping instead of delivering the wrong (wider) set. This means Grants.gov changed '
        + 'its API -- please report it so the Actor can be updated.',
    );
}

// `agencyChunk` is one entry of `agencyChunks`: the pipe-joined code list for THIS sub-search,
// or null when the run has no agency filter. Never the full list -- see the chunking note above.
function baseParams(agencyChunk) {
    // exclusiveOppNum never reaches here -- it uses walkOppNums (one /search2 call per number,
    // since the API has no batch/joined form), not this filtered-search path.
    const p = {
        resultType: 'json',
        rows: PAGE_SIZE,
        oppStatuses,
        keyword,
        keywordEncoded: false,
    };
    if (agencyChunk) p.agencies = agencyChunk;
    if (eligibilities) p.eligibilities = eligibilities;
    if (fundingCategories) p.fundingCategories = fundingCategories;
    if (fundingInstruments) p.fundingInstruments = fundingInstruments;
    if (cfda) p.cfda = cfda;
    if (sortBy) p.sortBy = sortBy;
    if (postedWithinDays !== null && !hasAbsoluteDateFilter) p.dateRange = String(postedWithinDays);
    return p;
}

// Grants.gov double-encodes its free text: the API returns HTML entities even in fields that
// carry no tags at all. Measured live (cycle 556) on a 10-row enriched sample: 131 entities,
// `&nbsp;` x120 plus `&amp;`/`&rsquo;`/`&ldquo;`/`&rdquo;`, and ZERO tags in synopsisText /
// applicantEligibilityDesc that cycle -- but cycle 1606 measured live again (20-row sample,
// `bin/check-entities`) and found 5/20 rows DOUBLE-encoding this field, i.e. an entity-escaped
// TAG: `&lt;a href=&quot;...&quot;&gt;here&lt;/a&gt;` and `&amp;rsquo;`/`&amp;sect;` (an extra
// layer of `&amp;` wrapping the real entity), not the single layer cycle 556 saw. The old
// single-pass decodeEntities, run AFTER tag-stripping, turned `&amp;rsquo;` into a left-over
// literal `&rsquo;` (only the outer `&amp;` layer gets consumed in one pass) and turned
// `&lt;a href=...&gt;` into a literal, never-stripped `<a href=...>` tag -- because decoding ran
// after the tag-strip, so a tag hidden behind entity-encoding was never there to strip. Decode to
// a fixpoint (loop until a pass changes nothing, bounded so a pathological input can't hang)
// BEFORE stripping tags, so any depth of encoding resolves to real characters first and a tag
// uncovered by decoding still gets stripped; then collapse whitespace (so a decoded `&nbsp;`
// folds into normal spacing).
const ENTITIES = {
    nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", ndash: '–', mdash: '—',
    rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', hellip: '…',
    bull: '•', middot: '·', deg: '°', reg: '®', copy: '©', trade: '™', sect: '§',
};
const decodeEntitiesOnce = (s) => String(s).replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z][a-zA-Z0-9]{1,9});/g, (m, e) => {
    if (e[0] === '#') {
        const cp = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        // Reject non-characters/out-of-range rather than throwing out of String.fromCodePoint.
        return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : m;
    }
    const key = e.toLowerCase();
    return Object.prototype.hasOwnProperty.call(ENTITIES, key) ? ENTITIES[key] : m; // unknown entity: leave verbatim
});
const decodeEntities = (s) => {
    let prev = String(s);
    for (let i = 0; i < 5; i += 1) {
        const next = decodeEntitiesOnce(prev);
        if (next === prev) break;
        prev = next;
    }
    return prev;
};
// Plain-text cleanup for a free-text field: decode entities (to a fixpoint) FIRST so any
// entity-hidden tag becomes a real tag, then drop tags, then collapse whitespace.
const cleanText = (v) => (v ? decodeEntities(String(v)).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() || null : null);
const stripHtml = cleanText;
const listOf = (v) => (Array.isArray(v) ? v.filter(Boolean) : []);

// awardCeiling/awardFloor come back as STRINGS, not numbers, and -- found while testing the new
// award-amount filter below -- the literal string "none" (not null, not "0", not omitted) is how
// the API spells "no ceiling set" on a SYNOPSIS (posted/closed/archived) record: measured live on a
// 60-opportunity sample, 19/60 (~32%) had a literal "none" awardCeiling; re-measured 2026-11-28
// (cycle 3884) at 32/60 posted and again 2026-12-05 (cycle 4220) at 36/60 posted (~60%), with the
// key itself present on 60/60 synopsis records both times. The rate has only ever moved up across
// the three samples (52% -> 53% -> 60%), so treat it as "half or more", never "about a third".
// A FORECAST record spells the same thing differently: it simply OMITS the awardCeiling key (44/60
// forecasts on 2026-12-05 had no such key, up from 36/60 on 2026-11-28, and 0/60 used "none" on
// either date; the other 16/60 carried a normal numeric string); there is no alternative key
// carrying the value -- the whole money block is absent from those records. The `typeof v !==
// 'string'` guard below is what makes `undefined` land on the same null as "none" does, so both
// spellings drop into droppedNoAward (agency set none), never droppedUnknownAward (lookup failed).
// Every enriched row has been shipping this raw,
// inconsistently-typed string since the Actor's first build; parse it into a real number (or null)
// here so both the output and the new amount filter below get a consistent type.
function parseMoney(v) {
    if (typeof v !== 'string') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null; // covers "none" and any other non-numeric string
}

function normalizeThin(row) {
    return {
        id: row.id ?? null,
        opportunityNumber: row.number ?? null,
        title: cleanText(row.title),
        agencyCode: row.agencyCode ?? null,
        agency: row.agency ?? null,
        openDate: row.openDate || null,
        closeDate: row.closeDate || null,
        oppStatus: row.oppStatus ?? null,
        docType: row.docType ?? null,
        cfdaList: listOf(row.cfdaList),
        url: row.id ? `https://www.grants.gov/search-results-detail/${row.id}` : null,
    };
}

// PII rule (CLAUDE.md rule 1), decided before any code was written and RE-VERIFIED against the
// live detail response before writing this function: the detail API's synopsis/forecast
// .agencyName / .agencyPhone / .agencyAddressDesc / .agencyContactName / .agencyContactPhone /
// .agencyContactDesc / .agencyContactEmail / .agencyContactEmailDesc, and the top-level
// publisherUid, are agency-entered free text that is INCONSISTENT -- sometimes a department name
// (NSF), sometimes a named individual program officer with a direct phone/email ("Andrew Day,
// Grants/Agreements Officer", verified live on opportunity 332894; forecast opportunity 355824
// carries the identical field names with a named "Stacey Williams" + direct phone/email too).
// Because it cannot be reliably told apart per-row, ALL eight of those fields plus publisherUid
// are dropped entirely, never just filtered -- and since this function never reads them by name
// (from either sub-object below), that holds automatically for forecast rows with no extra code.
// The clean, always-organizational replacement is agencyDetails/topAgencyDetails (code + name),
// which stayed a department/bureau name on every sample checked, synopsis or forecast.
//
// `sub` is `detail.synopsis` for a posted/closed/archived opportunity or `detail.forecast` for a
// forecasted one -- verified live (opportunity 355824) that Grants.gov uses the SAME field names
// for postingDate/costSharing/awardCeiling/awardFloor/applicantTypes/fundingInstruments/
// fundingActivityCategories/lastUpdatedDate/modComments on both sub-objects, so one generic read
// covers both docTypes for those fields. Only `responseDate`/`archiveDate`/
// `applicantEligibilityDesc`/`fundingDescLinkUrl` have no forecast equivalent (a forecast has no
// firm deadline or eligibility writeup yet) and stay null on forecast rows; `forecastDesc` maps
// onto the same `synopsisText` output field as `synopsisDesc` since they serve the same purpose
// (the free-text description). Forecast-only fields (estimated dates/funding/award count) are
// additive and null on synopsis rows.
function normalizeEnriched(detail) {
    const isForecast = !detail.synopsis && !!detail.forecast;
    const sub = detail.synopsis ?? detail.forecast ?? {};
    const ad = detail.agencyDetails ?? {};
    const tad = detail.topAgencyDetails ?? {};
    return {
        agencyName: ad.agencyName ?? null,
        agencyCode: ad.agencyCode ?? null,
        topAgencyName: tad.agencyName ?? null,
        topAgencyCode: tad.agencyCode ?? null,
        opportunityCategory: detail.opportunityCategory?.description ?? null,
        postingDate: sub.postingDate ?? null,
        responseDate: sub.responseDate ?? null,
        archiveDate: sub.archiveDate ?? null,
        costSharing: typeof sub.costSharing === 'boolean' ? sub.costSharing : null,
        awardCeiling: parseMoney(sub.awardCeiling),
        awardFloor: parseMoney(sub.awardFloor),
        applicantEligibilityDesc: cleanText(sub.applicantEligibilityDesc),
        applicantTypes: listOf(sub.applicantTypes).map((t) => t.description).filter(Boolean),
        fundingInstruments: listOf(sub.fundingInstruments).map((t) => t.description).filter(Boolean),
        fundingActivityCategories: listOf(sub.fundingActivityCategories).map((t) => t.description).filter(Boolean),
        synopsisText: stripHtml(sub.synopsisDesc ?? sub.forecastDesc),
        cfdas: listOf(detail.cfdas).filter((c) => c.cfdaNumber).map((c) => ({ number: c.cfdaNumber, title: c.programTitle ?? null })),
        fundingDescLinkUrl: sub.fundingDescLinkUrl || null,
        synopsisDocumentURLs: listOf(detail.synopsisDocumentURLs).map((d) => ({ url: d.docUrl ?? null, description: d.description ?? null })).filter((d) => d.url),
        // The actual announcement files (the NOFO PDF/DOCX a grant researcher is really after).
        // Found cycle 624 via check-field-fill: `synopsisDocumentURLs` -- the only document field
        // this Actor shipped -- is filled on just 1/20 live opportunities, but 8/20 carry real
        // attachments under `synopsisAttachmentFolders[].synopsisAttachments[]`, so ~35% of rows
        // were silently losing their full announcement. The two are NOT the same list (opportunity
        // 332894 has one docUrl AND five attachments). Forecast rows use this same key -- there is
        // no `forecastAttachmentFolders` (checked on 8 live forecasts) -- so one read covers both
        // docTypes. The download URL is not in the API response; it is built from the attachment
        // id and was verified live on two files (887,949 B PDF and 57,716 B DOCX, both exactly
        // matching `fileLobSize`). Agency-entered file names/descriptions are document metadata,
        // not personal data, so the PII rule above does not apply to them.
        attachments: listOf(detail.synopsisAttachmentFolders).flatMap((f) => listOf(f.synopsisAttachments).map((a) => ({
            fileName: a.fileName ?? null,
            description: cleanText(a.fileDescription),
            mimeType: a.mimeType ?? null,
            sizeBytes: Number.isFinite(a.fileLobSize) ? a.fileLobSize : null,
            folderName: f.folderName ?? null,
            folderType: f.folderType ?? null,
            postedDate: a.createdDate ?? null,
            downloadUrl: a.id ? `https://www.grants.gov/grantsws/rest/opportunity/att/download/${a.id}` : null,
        }))).filter((a) => a.downloadUrl),
        assistURL: detail.assistURL || null,
        lastUpdatedDate: sub.lastUpdatedDate ?? null,
        modComments: cleanText(sub.modComments),
        // Forecast-only: Grants.gov's own estimate of when the real NOFO posts, the application
        // deadline, the award date, and project start -- all genuinely new information not
        // derivable from anything else on a forecast's thin row. null on synopsis-based rows.
        numberOfAwards: isForecast ? parseMoney(sub.numberOfAwards) : null,
        estimatedFunding: isForecast ? parseMoney(sub.estimatedFunding) : null,
        estSynopsisPostingDate: isForecast ? (sub.estSynopsisPostingDate ?? null) : null,
        estApplicationResponseDate: isForecast ? (sub.estApplicationResponseDate ?? null) : null,
        estAwardDate: isForecast ? (sub.estAwardDate ?? null) : null,
        estProjectStartDate: isForecast ? (sub.estProjectStartDate ?? null) : null,
        fiscalYear: isForecast ? (sub.fiscalYear ?? null) : null,
    };
}

// Detail lookups measured at ~0.35s each; run a small concurrent pool rather than one at a time
// so enrich:true stays usable for a few hundred rows without hammering the API.
//
// BUG FIXED cycle 325: this guard used to require `detail.data.synopsis`, so every
// `docType:"forecast"` row (roughly half of the default oppStatuses=[forecasted,posted] result
// set) silently fell through to the thin fallback below even with enrich:true -- no warning, no
// error, just 11 fields instead of the enriched set, AND (worse) a silent correctness bug in the
// minAwardAmount/maxAwardAmount filter, which requires a numeric awardCeiling that a thin row
// never has, so 100% of forecasts were dropped from any amount-filtered run. Forecasts carry
// `detail.data.forecast` instead of `.synopsis` -- accept either.
// Every element is `{ fields, status }`, never a bare null, because the three ways a row can
// come back without enriched fields are NOT the same thing to a buyer and used to be
// indistinguishable on the row:
//   ok               -- the detail record was fetched and merged
//   no-detail-record -- Grants.gov answered, and has no synopsis/forecast for this id
//                       (archived opportunities); the enriched fields genuinely do not exist
//   fetch-failed     -- we never got an answer (retries exhausted / 5xx / non-JSON). The
//                       enriched fields may well exist; we simply did not get them. An empty
//                       `attachments` here means "not asked", not "no attachments", and a
//                       missing `awardCeiling` here is not evidence the agency set none.
const ENRICH_CONCURRENCY = 5;
let detailFetchFailures = 0;
let detailNoRecord = 0;
async function enrichBatch(rows) {
    const out = new Array(rows.length).fill(null);
    let next = 0;
    async function worker() {
        for (;;) {
            const i = next; next += 1;
            if (i >= rows.length) return;
            const detail = await apiPost('/fetchOpportunity', { opportunityId: rows[i].id });
            if (detail?.data && !detail.data.errorMessages?.length && (detail.data.synopsis || detail.data.forecast)) {
                out[i] = { fields: normalizeEnriched(detail.data), status: 'ok' };
            } else if (detail === null) {
                detailFetchFailures += 1;
                out[i] = { fields: null, status: 'fetch-failed' };
            } else {
                detailNoRecord += 1;
                out[i] = { fields: null, status: 'no-detail-record' };
            }
        }
    }
    await Promise.all(Array.from({ length: Math.min(ENRICH_CONCURRENCY, rows.length) }, worker));
    return out;
}

// A row that never cost us a /fetchOpportunity call is cheaper to serve, so it is cheaper to
// buy: the price forks per row, not per run. `ENRICHED` is a Symbol so the marker can ride on
// the row object itself without ever reaching the dataset (JSON.stringify drops symbol keys,
// and Actor.pushData serializes as JSON). Two ways a row ends up thin: the buyer set
// enrich:false, or enrichment was attempted and Grants.gov had no detail record for it
// (archived opportunities with no synopsis) -- in both cases the buyer gets the 11 thin fields
// and is charged the thin price, never the full one for data we failed to deliver.
const ENRICHED = Symbol('enriched');
const THIN_EVENT = 'opportunity-thin';

let pushed = 0;
let thinCharged = 0;
const isPPE = Actor.getChargingManager().getPricingInfo().isPayPerEvent;
// The walk below has no outer try/catch, so a throw from Actor.pushData() (e.g. a dataset API
// timeout, the c4348 shape measured live on google-news-scraper) would otherwise propagate
// uncaught and crash the process before RUN_SUMMARY ever gets written -- losing the
// charged-but-undelivered row unseen. Apify exposes no in-run way to reverse a settled charge
// (c4390), so the only fix is to catch the throw here and stop cleanly, same shape already
// shipped on federal-register-scraper/steam-reviews-scraper/app-store-reviews-scraper.
let pushCrashError = null;
async function pushResult(item) {
    const eventName = item[ENRICHED] ? 'result' : THIN_EVENT;
    // Both of these end the walk with matching opportunities still unvisited, so both are
    // truncation causes the buyer needs named -- `maxResults` is their own choice and benign,
    // the charge limit is not, and until now neither was distinguishable from a finished run.
    const stopNote = () => {
        if (pushed >= maxResults) markIncomplete('max-results', `Stopped at maxResults=${maxResults}; matching opportunities past this point were not returned.`);
    };
    if (isPPE) {
        const r = await Actor.charge({ eventName, count: 1 });
        if (r.chargedCount === 0) {
            markIncomplete('charge-limit', 'Stopped by the run\'s maximum-cost limit before the match set was exhausted; raise it to get the rest.');
            return false;
        }
        if (eventName === THIN_EVENT) thinCharged += 1;
        try {
            await Actor.pushData(item); pushed += 1;
        } catch (err) {
            pushCrashError = `This run was charged for 1 ${eventName === THIN_EVENT ? 'thin ' : ''}result that then failed to save `
                + `to the dataset (${err.message}). Apify settles a charge the instant it is made with no in-run way to `
                + `reverse it, so this charge cannot be undone here -- if it needs reviewing, contact Apify support from `
                + `this Actor's page in Apify Console. Stopping the run now rather than risk this happening again unseen.`;
            return false;
        }
        if (r.eventChargeLimitReached) markIncomplete('charge-limit', 'Stopped by the run\'s maximum-cost limit before the match set was exhausted; raise it to get the rest.');
        stopNote();
        return !r.eventChargeLimitReached && pushed < maxResults;
    }
    if (eventName === THIN_EVENT) thinCharged += 1;
    await Actor.pushData(item); pushed += 1;
    stopNote();
    return pushed < maxResults;
}

log.info(
    exclusiveOppNum
        ? `Grants.gov: exact opportunity-number lookup, ${oppNums.length} number(s): ${oppNums.join(', ')} (all statuses, other filters ignored).`
        : `Grants.gov: keyword="${keyword || '(none)'}" oppStatuses=[${oppStatuses}] enrich=${enrich} maxResults=${maxResults}`
        // Truncated, not dropped: a parent code expands to hundreds of sub-agencies ("DOS" is 219)
        // and printing the whole pipe list buried every other filter in the startup line. The exact
        // list each sub-search sent is still visible per request, and the count is in RUN_SUMMARY.
        + (agencies
            ? ` agencies=[${agencyCodesQueried > 12 ? `${uniqueAgencies.slice(0, 12).join('|')}|... (${agencyCodesQueried} codes total)` : agencies}]`
            : '')
        + (eligibilities ? ` eligibilities=[${eligibilities}]` : '')
        + (fundingCategories ? ` fundingCategories=[${fundingCategories}]` : '')
        + (fundingInstruments ? ` fundingInstruments=[${fundingInstruments}]` : '')
        + (cfda ? ` cfda=${cfda}` : '')
        + (sortBy ? ` sortBy=${sortBy}` : '')
        + (postedWithinDays !== null && !hasAbsoluteDateFilter ? ` postedWithinDays=${postedWithinDays}` : '')
        + (postedFrom !== null ? ` postedFrom=${input.postedFrom}` : '')
        + (postedTo !== null ? ` postedTo=${input.postedTo}` : '')
        + (closeDateFrom !== null ? ` closeDateFrom=${input.closeDateFrom}` : '')
        + (closeDateTo !== null ? ` closeDateTo=${input.closeDateTo}` : '')
        + (closesWithinDays !== null ? ` closesWithinDays=${closesWithinDays}` : '')
        + (minAwardAmount !== null ? ` minAwardAmount=${minAwardAmount}` : '')
        + (maxAwardAmount !== null ? ` maxAwardAmount=${maxAwardAmount}` : '')
        + (watchMode ? ` watchLabel="${watchLabel}"` : ''),
);
if (minAwardAmount !== null || maxAwardAmount !== null) {
    log.info(
        'Award-amount filtering drops any opportunity with no usable award ceiling -- a real, common '
        + 'case, not a rare edge case, and Grants.gov spells it TWO different ways. On a posted '
        + 'opportunity the detail record carries awardCeiling as the literal string "none" (measured '
        + 'live at roughly half or more of posted opportunities, 36/60 on 2026-12-05, depending on '
        + 'the agency/category mix). On a FORECAST the awardCeiling key is ABSENT from the detail '
        + 'record entirely -- not "none", not null (44/60 forecasts on 2026-12-05, and 0/60 of them '
        + 'used the "none" spelling) -- so do not go looking for a "none" on a dropped forecast. Both '
        + 'mean the same thing (the agency has set no ceiling) and are dropped the same way, as is the '
        + 'rare id with no detail record returned at all.',
    );
}
if (hasEffectiveCloseDateFilter && oppStatuses.split('|').includes('forecasted')) {
    log.warning(
        'closeDateFrom/closeDateTo (or closesWithinDays) is set while "forecasted" is in oppStatuses. '
        + 'A forecast has no firm deadline yet -- Grants.gov returns an empty closeDate on every '
        + 'forecast row -- so ALL forecasts will be dropped by the deadline filter (they are counted '
        + 'separately in the final summary). Drop "forecasted" from oppStatuses to make this explicit.',
    );
}

let scanned = 0;
let droppedNoAward = 0;
let droppedUnknownAward = 0;
let droppedOutOfRange = 0;
let droppedNoCloseDate = 0;
let skippedSeen = 0;
// Grants.gov sometimes serves the SAME opportunity twice under two brand-new `id`s within one
// result set -- measured live cycle 762, 400-row unfiltered sample: 1% (3 groups, "Evaluation and
// Improvement in Desert Bighorn Sheep Population Estimates" appeared 3x under ids 51589/51581/
// 51611, all with identical title/agencyCode/openDate/closeDate/docType/number). `opportunityNumber`
// alone is NOT a safe key -- the same 1,000-row sample also had 2 cases where Grants.gov reused an
// oppNum for a genuinely revised posting (NNL10ZB1011C: title AND openDate both changed; that is a
// real correction, not a duplicate, same corrigendum-style distinction `eu-ted-tenders-scraper`
// relies on). Only a same-source hash of number+title+agencyCode+openDate+closeDate+docType --
// requiring ALL of them to match -- catches the byte-identical republication without merging a
// revision into its predecessor. Same defect class as `sam-gov-opportunities-scraper` cycle 761
// and `uk-find-a-tender-scraper` cycle 760.
let republishedRowsDropped = 0;
// Separate from republishedRowsDropped on purpose: that counter means "Grants.gov published the
// same opportunity twice under two ids", which is a statement about their data. This one means
// "the same id came back in two of OUR agency sub-searches", which would be a statement about our
// own chunking. Measured 0 (agency membership is exclusive), and only ever counted on the chunked
// path -- a non-zero here is the signal that the exclusivity assumption has broken.
let crossChunkDuplicateRows = 0;

// Run-level completeness, written to the key-value store as RUN_SUMMARY at the end of the run
// (and onto the webhook payload). `complete` is deliberately NOT folded into a status string: a
// run can be perfectly successful AND truncated at the same time -- that is precisely the case
// this record exists to make machine-readable, and collapsing the two loses it.
let declaredMatches = null;
// True only when the chunked path could not read one sub-search's own hitCount, which makes
// declaredMatches a lower bound instead of a total. Reported rather than silently rolled in,
// because "delivered 40 of 2113" is only checkable if the 2113 is known to be the whole number.
let declaredMatchesPartial = false;
let incompleteReason = null;
let incompleteDetail = null;
function markIncomplete(reason, detail) {
    // First cause wins: it is the one that actually stopped the walk; anything after it is a
    // consequence. A later maxResults stop must not overwrite a real upstream failure.
    if (incompleteReason !== null) return;
    incompleteReason = reason;
    incompleteDetail = detail;
    log.warning(detail);
}

// Walks the full startRecordNum offset paging exactly once, applying enrichment and the
// amount/date filters in one place, so the real run and the watch-mode seed walk can never
// drift out of sync. `onBatch` receives the filtered, normalized rows for one page and
// returns whether to keep paging.
//
// `thinOnly` skips enrichment -- and therefore the amount filter, which needs it -- UNLESS the
// buyer's own amount filter forces it anyway. That's what keeps a watch-mode seed cheap: for
// the common case (no amount filter), no enrich-only field (agency name, synopsis text, etc.)
// can ever change whether an opportunity is in the match set, so seeding has no reason to pay
// for a per-row detail fetch across the WHOLE result set. When an amount filter is set, an
// opportunity's award ceiling can genuinely change between seed time and a later run (an agency
// raises/sets a ceiling), so skipping enrichment there would let a newly-matching opportunity
// get wrongly baked into the "already seen" baseline and never surface as new -- enrichment
// stays on in that case even during seeding.
async function walkMatches(onBatch, { thinOnly = false } = {}) {
    const needsEnrich = minAwardAmount !== null || maxAwardAmount !== null ? true : (thinOnly ? false : enrich);
    let keepGoing = true;
    let aborted = false;
    // Scoped to this one walk (seeding and the real run never share a call, see the caller below),
    // same shape as sam-gov-opportunities-scraper's republication guard. Both sets span every
    // agency chunk, so a row cannot be delivered (or charged) twice across sub-searches.
    const seenContentHashes = new Set();
    const seenRowIds = new Set();
    // One full offset-paging walk per agency chunk (exactly one iteration, with no `agencies`
    // param, whenever the run has no agency filter or its list fits in one chunk). `maxResults`
    // and the charge limit are TOTALS across chunks, not per chunk: both arrive here as a false
    // `keepGoing` out of onBatch, which ends the inner walk and then this loop too.
    // Which chunks we actually got a hitCount out of. `maxResults` or a charge limit can end the
    // walk inside chunk 1 of 3, and then summing only the chunks we visited would UNDERSTATE
    // declaredMatches -- i.e. "delivered 5 of 4,662" for a filter that really matches 7,639, which
    // is exactly the "did I get everything?" question declaredMatches exists to answer. The
    // unvisited chunks are counted after the walk instead (one rows=1 call each, chunked path only).
    const chunksCounted = new Set();
    for (const agencyChunk of agencyChunks) {
        if (!keepGoing || aborted) break;
        let startRecordNum = 0;
        // Per chunk, because each sub-search declares its own hitCount and the total is their
        // sum (exactly additive -- verified live, see the chunking note above).
        let chunkDeclaredSeen = false;
        while (keepGoing) {
            const params = { ...baseParams(agencyChunk), startRecordNum };
            const page = await apiPost('/search2', params);
            // A failed search page used to arrive as `null`, produce zero hits, and end the walk
            // through the SAME `break` as a genuine last page -- so a 5xx on page 3 of 9 returned a
            // third of the match set, said "Done. Pushed N", and the run SUCCEEDED. In watch seeding
            // that also under-seeds the baseline, and the next incremental run then delivers and
            // CHARGES everything past the failure point as "new".
            if (page === null) {
                markIncomplete(
                    timeBudgetExceeded ? 'time-budget' : 'search-request-failed',
                    `Grants.gov search failed at offset ${startRecordNum} (${lastApiFailure})${agencyChunked ? ` in agency sub-search ${agencyChunks.indexOf(agencyChunk) + 1} of ${agencyChunks.length}` : ''}.`,
                );
                // Stops the remaining chunks too. A half-answered walk is already incomplete, and
                // scanning on would bill for more rows while still owing the buyer a re-run.
                aborted = true;
                break;
            }
            // The upstream's own count of everything that matched, read from each sub-search's
            // first page: it is what makes "we delivered 40" checkable against "Grants.gov says
            // 2,113 match".
            if (!chunkDeclaredSeen && Number.isFinite(page?.data?.hitCount)) {
                chunkDeclaredSeen = true;
                chunksCounted.add(agencyChunk);
                declaredMatches = (declaredMatches ?? 0) + page.data.hitCount;
            }
            await assertFiltersApplied(params, page);
            const pageHits = listOf(page?.data?.oppHits);
            if (!pageHits.length) break;
            scanned += pageHits.length;

            // Drop same-source byte-identical republications (new `id`, everything else unchanged)
            // BEFORE enrichment, so a repeat costs neither an extra detail fetch nor a charge.
            const hits = [];
            for (const h of pageHits) {
                // Belt-and-braces for the chunked path only: agency membership measured exclusive
                // (zero cross-chunk id overlap on a full USDA walk), so this should never fire --
                // but if Grants.gov ever lets one opportunity carry two agency codes, the cost of
                // being wrong is a double charge for a row the buyer already has. Kept off the
                // single-chunk path so every existing input behaves byte-identically.
                if (agencyChunked && h.id != null) {
                    const rowId = String(h.id);
                    if (seenRowIds.has(rowId)) { crossChunkDuplicateRows += 1; continue; }
                    seenRowIds.add(rowId);
                }
                const contentHash = [h.number, h.title, h.agencyCode, h.openDate, h.closeDate, h.docType].join('|');
                if (seenContentHashes.has(contentHash)) { republishedRowsDropped += 1; continue; }
                seenContentHashes.add(contentHash);
                hits.push(h);
            }

            const thin = hits.map(normalizeThin);
            let batch = thin;
            if (needsEnrich) {
                const details = await enrichBatch(hits);
                batch = thin.map((row, i) => (details[i].fields
                    ? { ...row, ...details[i].fields, enrichment: 'ok', [ENRICHED]: true }
                    : { ...row, enrichment: details[i].status }));
            } else {
                batch = thin.map((row) => ({ ...row, enrichment: 'not-requested' }));
            }
            if (minAwardAmount !== null || maxAwardAmount !== null) {
                batch = batch.filter((row) => {
                    if (typeof row.awardCeiling !== 'number') {
                        // Two very different reasons, and only one of them is the buyer's filter
                        // doing its job. A row whose detail lookup failed is dropped because we
                        // do not KNOW its ceiling -- counting that as "agency set no ceiling"
                        // would assert a cause we never observed.
                        if (row.enrichment === 'fetch-failed') droppedUnknownAward += 1;
                        else droppedNoAward += 1;
                        return false;
                    }
                    if (minAwardAmount !== null && row.awardCeiling < minAwardAmount) return false;
                    if (maxAwardAmount !== null && row.awardCeiling > maxAwardAmount) return false;
                    return true;
                });
            }
            if (hasAbsoluteDateFilter && !exclusiveOppNum) {
                batch = batch.filter((row) => {
                    const opened = parseUsDate(row.openDate);
                    if (opened === null) { droppedOutOfRange += 1; return false; }
                    if (postedFrom !== null && opened < postedFrom) { droppedOutOfRange += 1; return false; }
                    if (postedTo !== null && opened > postedTo) { droppedOutOfRange += 1; return false; }
                    return true;
                });
            }
            if (hasEffectiveCloseDateFilter && !exclusiveOppNum) {
                batch = batch.filter((row) => {
                    const closes = parseUsDate(row.closeDate);
                    if (closes === null) { droppedNoCloseDate += 1; return false; }
                    if (effectiveCloseDateFrom !== null && closes < effectiveCloseDateFrom) return false;
                    if (effectiveCloseDateTo !== null && closes > effectiveCloseDateTo) return false;
                    return true;
                });
            }
    
            keepGoing = await onBatch(batch);
            // Advance by the RAW page size Grants.gov actually returned, not the post-dedup count --
            // `startRecordNum` is a server-side offset into the underlying (undeduped) result list, so
            // advancing by fewer than that would re-request rows already consumed on this page.
            startRecordNum += pageHits.length;
            if (pageHits.length < PAGE_SIZE) break; // last page
        }
    }
    // Top up declaredMatches for any chunk the walk stopped before reaching (see chunksCounted).
    // Skipped when the walk aborted on a failed request -- the API is not answering, so another
    // call would just fail, and that run is already flagged search-request-failed. A probe that
    // fails leaves declaredMatches short, so say so rather than let the number read as a total.
    if (agencyChunked && !aborted) {
        for (const agencyChunk of agencyChunks) {
            if (chunksCounted.has(agencyChunk)) continue;
            const probe = await apiPost('/search2', { ...baseParams(agencyChunk), rows: 1, startRecordNum: 0 });
            const n = probe?.data?.hitCount;
            if (Number.isFinite(n)) declaredMatches = (declaredMatches ?? 0) + n;
            else {
                declaredMatchesPartial = true;
                log.warning(
                    `Could not read the declared match count for one of the ${agencyChunks.length} agency sub-searches `
                    + `(${lastApiFailure}), so "Grants.gov declared N match(es)" is a LOWER BOUND on this run, not the `
                    + 'total. The rows that were delivered are unaffected.',
                );
            }
        }
    }
}

const notFoundOppNums = [];
const failedOppNums = [];

// Batch form of the exact-number lookup: one /search2 call per number in `oppNums`, since (see
// the note by `oppNums` above) the API has no batch/joined form for this param. Each call is an
// exact-match lookup across all four statuses, same as the single-oppNum path used to run
// through walkMatches -- this reproduces that path's filtering exactly (amount filter still
// applies, date filters never did for an exclusive lookup) so a single oppNum with no oppNums
// set behaves byte-identically to before this feature.
async function walkOppNums(onBatch) {
    const needsEnrich = minAwardAmount !== null || maxAwardAmount !== null ? true : enrich;
    for (const num of oppNums) {
        const page = await apiPost('/search2', {
            resultType: 'json', oppNum: num, oppStatuses: 'forecasted|posted|closed|archived', rows: PAGE_SIZE, startRecordNum: 0,
        });
        // Same distinction as in walkMatches, and it matters more here: "this number had no
        // match" is a claim about Grants.gov's index that a failed request cannot support, and
        // it is reported to the buyer by number in the warning below.
        if (page === null) {
            markIncomplete(
                timeBudgetExceeded ? 'time-budget' : 'search-request-failed',
                `Lookup of opportunity number ${num} failed (${lastApiFailure}); it is NOT reported as "no match" because we never got an answer.`,
            );
            failedOppNums.push(num);
            continue;
        }
        const hits = listOf(page?.data?.oppHits);
        if (!hits.length) { notFoundOppNums.push(num); continue; }
        scanned += hits.length;

        const thin = hits.map(normalizeThin);
        let batch = thin;
        if (needsEnrich) {
            const details = await enrichBatch(hits);
            batch = thin.map((row, i) => (details[i].fields
                ? { ...row, ...details[i].fields, enrichment: 'ok', [ENRICHED]: true }
                : { ...row, enrichment: details[i].status }));
        } else {
            batch = thin.map((row) => ({ ...row, enrichment: 'not-requested' }));
        }
        if (minAwardAmount !== null || maxAwardAmount !== null) {
            batch = batch.filter((row) => {
                if (typeof row.awardCeiling !== 'number') {
                    // Two very different reasons, and only one of them is the buyer's filter
                    // doing its job. A row whose detail lookup failed is dropped because we
                    // do not KNOW its ceiling -- counting that as "agency set no ceiling"
                    // would assert a cause we never observed.
                    if (row.enrichment === 'fetch-failed') droppedUnknownAward += 1;
                    else droppedNoAward += 1;
                    return false;
                }
                if (minAwardAmount !== null && row.awardCeiling < minAwardAmount) return false;
                if (maxAwardAmount !== null && row.awardCeiling > maxAwardAmount) return false;
                return true;
            });
        }

        const keepGoing = await onBatch(batch);
        if (!keepGoing) break;
    }
}

// Seeding only needs the ids, so (outside an amount filter) it skips enrichment entirely.
// It walks the WHOLE match set, unbounded by maxResults -- a baseline that stopped early would
// report every opportunity past the stopping point as "new" on the first incremental run.
async function seedBaseline() {
    await walkMatches(async (batch) => {
        for (const row of batch) {
            if (row.id != null) watchSeen.set(String(row.id), snapshotOf(row));
            if (watchSeen.size >= SEED_CAP) {
                markIncomplete('seed-cap', `The watch baseline stopped at the ${SEED_CAP}-opportunity cap; opportunities past it would be reported as new on the first incremental run.`);
                return false;
            }
        }
        return true;
    }, { thinOnly: true });
    log.info(`Baseline walk: ${watchSeen.size} opportunity id(s) recorded.`);
}

if (watchMode && seeding) await seedBaseline();

let beforePush = 0;
if (!seeding) {
    const walker = exclusiveOppNum ? walkOppNums : walkMatches;
    await walker(async (batch) => {
        for (const row of batch) {
            // Already delivered under this watch label. Normally dropped before any charge, so
            // an opportunity is never paid for twice -- UNLESS watchChanges is on and its
            // closing date, docType or oppStatus moved since we last saw it, in which case it
            // is re-delivered (charged like a new row) tagged with exactly what changed.
            if (watchMode && row.id != null && watchSeen.has(String(row.id))) {
                const id = String(row.id);
                const nextSnap = snapshotOf(row);
                const change = watchChanges ? changesBetween(watchSeen.get(id), nextSnap) : null;
                if (!change) {
                    // Snapshot is kept current either way, so turning watchChanges on later
                    // detects only drift from that point, not a backlog since the baseline.
                    watchSeen.set(id, nextSnap);
                    skippedSeen += 1;
                    continue;
                }
                const cont = await pushResult({ ...row, _watchChangeType: change.types, _watchPrevious: change.previous });
                if (pushed > beforePush) { watchSeen.set(id, nextSnap); changedCount += 1; }
                beforePush = pushed;
                if (!cont) return false;
                continue;
            }
            const cont = await pushResult(row);
            // Recorded as delivered only after the charge actually succeeded -- anything
            // dropped by maxResults or a charge limit stays "new" for the next run.
            if (watchMode && row.id != null && pushed > beforePush) watchSeen.set(String(row.id), snapshotOf(row));
            beforePush = pushed;
            if (!cont) return false;
        }
        return true;
    });
}

// Checked first, ahead of every other cause: a push-after-charge crash matters regardless of
// how many rows already landed, and markIncomplete's "first write wins" guard would otherwise
// let a less specific cause (e.g. max-results, hit moments later in the same loop) mask it.
if (pushCrashError) markIncomplete('upstream-error', pushCrashError);

// A seed walk that never got an answer from Grants.gov for one page is not a smaller baseline,
// it is a WRONG one: every opportunity past the failure point would read as "new" (and be
// charged) on the first incremental run. `seed-cap` is deliberately excluded -- that is the
// buyer's own query being too broad, already surfaced in RUN_SUMMARY, and a capped baseline is
// still strictly better than none. Seeding never charges, so refusing to save costs nothing but
// a re-run.
const seedFailure = seeding && (incompleteReason === 'search-request-failed' || incompleteReason === 'time-budget') ? incompleteDetail : null;

if (watchMode && seedFailure) {
    log.warning(
        `Baseline walk for watch label "${watchLabel}" was cut short (${seedFailure}), so NO baseline was saved. `
        + 'Re-run with the same watchLabel to seed again once Grants.gov is answering -- saving a truncated baseline '
        + 'would make every opportunity past the failure point look "new" (and billable) on the first incremental run.',
    );
} else if (watchMode) {
    await saveWatchRecord(seeding ? 'seeded' : 'incremental');
    if (seeding) {
        log.info(
            `Baseline saved for watch label "${watchLabel}": ${watchSeen.size} opportunity(ies) recorded as already-seen, `
            + '0 results returned, 0 charged. The next run on this label and these filters returns only new opportunities.'
            + (watchSeen.size >= SEED_CAP
                ? ` NOTE: the baseline stopped at the ${SEED_CAP}-opportunity cap. Narrow the query (a keyword, an `
                + 'agency, a shorter posted-date window) so the whole result set fits, or the first incremental run '
                + 'will report opportunities past the cap as new.'
                : '') + truncationNote(),
        );
    } else {
        log.info(
            `Watch label "${watchLabel}": ${pushed - changedCount} new opportunity(ies)`
            + (watchChanges ? ` and ${changedCount} changed opportunity(ies) (deadline/status/forecast/funding/eligibility/last-updated)` : '')
            + ` since the last run (${skippedSeen} already-delivered, unchanged row(s) skipped, uncharged); baseline now holds ${watchSeen.size}.${truncationNote()}`,
        );
    }
}

// `cfda` is the one filter on this Actor that the header comment's own rule does not cover: it is
// neither constrained by an input-schema enum nor resolved against a live value list, it is free
// text passed straight through. So an unusable number is invisible -- measured live (cycle 1016),
// a well-formed-but-unused "99.999" and a malformed "banana" both come back exactly like a
// genuinely empty query: errorcode 0, msg "Webservice Succeeds", hitCount 0. There is no
// vocabulary to validate against either: /search2 returns facet lists for eligibilities,
// fundingCategories, fundingInstruments and agencies, but none for cfda. So rather than ship a
// guessed allowlist of Assistance Listing numbers, ONE extra call re-asks the same cfda with all
// four statuses and no other filter, making Grants.gov's own data the authority on whether the
// number matches anything at all. It fires only when the API itself declared zero matches -- the
// sole ambiguous case -- so a normal run never pays for it, and a zero-row run is uncharged
// anyway under per-result pricing. exclusiveOppNum is excluded because that path never sends cfda
// (it uses walkOppNums; the startup log already says "other filters ignored").
let cfdaMatchesAnyStatus = null;
if (cfda && !exclusiveOppNum && declaredMatches === 0 && !timeBudgetExceeded) {
    const probe = await apiPost('/search2', {
        resultType: 'json',
        rows: 1,
        oppStatuses: 'forecasted|posted|closed|archived',
        keyword: '',
        keywordEncoded: false,
        cfda,
    });
    const probeHits = probe?.data?.hitCount;
    if (!Number.isFinite(probeHits)) {
        // Deliberately NOT markIncomplete: the result set itself is complete and correct (zero
        // rows), we merely failed to diagnose WHY. Saying nothing would let a null in RUN_SUMMARY
        // read as "the cfda checked out", which is the one thing a failed probe does not show.
        log.warning(
            `Could not check whether cfda="${cfda}" matches anything on Grants.gov (${lastApiFailure}). `
            + 'The zero-row result above stands, but the cause is undiagnosed -- the number is NOT known '
            + 'to be good. Re-run to get the check.',
        );
    } else {
        cfdaMatchesAnyStatus = probeHits;
        if (probeHits === 0) {
            log.warning(
                `cfda="${cfda}" matches ZERO opportunities on Grants.gov across ALL four statuses `
                + '(forecasted, posted, closed, archived) -- so the cfda filter, not your other filters, is '
                + 'what emptied this result set. Grants.gov does not reject an unusable Assistance Listing '
                + 'number, it just returns nothing, which is why this took a second query to tell apart from '
                + 'a genuinely empty search. Check the number at https://sam.gov/content/assistance-listings '
                + '(format ##.###, e.g. "93.859"; the dot is optional -- "93859" filters identically). NOTE: a '
                + 'real Assistance Listing that has simply never been attached to a Grants.gov opportunity '
                + 'lands here too (measured: "10.001"), so this means "matches nothing on Grants.gov", NOT '
                + '"is not a real CFDA number". The value was sent to Grants.gov exactly as given -- nothing '
                + 'was dropped, normalised or guessed.',
            );
        } else {
            log.info(
                `cfda="${cfda}" is usable -- it matches ${probeHits} opportunity(ies) on Grants.gov across all `
                + 'four statuses. This search came back empty because the OTHER filters (oppStatuses, keyword, '
                + 'agency, dates, eligibility, award amounts) ANDed it down to zero, not because the number is bad.',
            );
        }
    }
}

// Hoisted into a variable rather than logged inline: a zero-row run is COMPLETE and correct, so
// it never reaches markIncomplete and used to finish SUCCEEDED with statusMessage: null -- i.e.
// the one run shape that most needs an explanation was the only one that got none anywhere a
// machine (or the Console run list) can read. The log.warning calls are kept exactly as they
// were; the same string is additionally handed to Actor.setStatusMessage below.
let zeroRowMessage = null;

// Apify truncates a run status message at 500 characters -- measured live on build 0.1.66, where
// the 769-character full cause list below came back cut mid-word at exactly 500 with an ellipsis.
// Truncation drops the LAST causes, which are the least obvious ones, so a long message is not
// merely shortened, it loses its most useful part. The full text stays in the log; what goes to
// setStatusMessage must fit whole, and this clamp is the backstop for the branches whose length
// depends on user input (an oppNums list has no bound).
const STATUS_MESSAGE_MAX = 500;
const clampStatusMessage = (msg, max = STATUS_MESSAGE_MAX) => {
    if (msg.length <= max) return msg;
    const cut = msg.slice(0, max - 4);
    const lastSpace = cut.lastIndexOf(' ');
    return `${(lastSpace > 0 ? cut.slice(0, lastSpace) : cut).trimEnd()} ...`;
};

// Inputs this run accepted but could not honor, deduped (a field can be named by more than one
// drop site -- postedWithinDays is dropped both by an absolute range and by oppNum mode).
const ignoredUnique = [...new Set(ignoredInputs)];
const ignoredSuffixFull = ignoredUnique.length
    ? ` NOTE: ${ignoredUnique.length} input(s) you set had no effect on this run and were ignored: `
        + `${ignoredUnique.join(', ')} -- see the log for why each one cannot be honored, and RUN_SUMMARY.ignoredInputs.`
    : '';
// oppNum mode can ignore 10 filters at once, which is ~400 characters of names on its own -- past
// the 500-char status-message limit before the run's actual outcome is even said. The names are
// always complete in RUN_SUMMARY, so the long form degrades to a count plus a pointer rather than
// competing with the outcome for the budget. Measured against the limit, not guessed.
const IGNORED_SUFFIX_MAX = 220;
const ignoredSuffix = ignoredSuffixFull.length <= IGNORED_SUFFIX_MAX
    ? ignoredSuffixFull
    : ` NOTE: ${ignoredUnique.length} input(s) you set had no effect on this run and were ignored -- `
        + 'RUN_SUMMARY.ignoredInputs lists them, and the log says why each one cannot be honored.';
// Reserves the NOTE's room BEFORE clamping the outcome text: appending it afterwards would let the
// clamp eat the one part of the message the buyer cannot reconstruct from the dataset.
const withIgnored = (msg) => (ignoredSuffix
    ? clampStatusMessage(msg, STATUS_MESSAGE_MAX - ignoredSuffix.length) + ignoredSuffix
    : clampStatusMessage(msg));

if (pushed === 0 && watchMode && !seeding) {
    zeroRowMessage = `Nothing new for watch label "${watchLabel}" since its last run -- all ${skippedSeen} matching opportunity(ies) `
        + 'had already been delivered. That is the expected result most of the time; you were charged for nothing.';
    log.warning(zeroRowMessage);
} else if (pushed === 0 && !seeding && exclusiveOppNum) {
    zeroRowMessage = `No opportunity found for any of ${oppNums.length} number(s): ${oppNums.join(', ')}. Check the exact number(s) on grants.gov/search-grants.`;
    log.warning(zeroRowMessage);
} else if (pushed === 0 && !seeding) {
    // This one branch needs a separate, compact status message: its log form is 769 characters,
    // well past the 500-character status-message limit. Same six causes in the same order, said
    // shorter, so the status message carries all of them instead of the first four and a half.
    const zeroRowHead = `No opportunities matched${declaredMatches !== null ? ` (Grants.gov declared ${declaredMatches})` : ''}`
        + ' -- a complete result, you were charged nothing.';
    const genericCausesFull = 'Causes in order: filters are ANDed, so drop one; oppStatuses defaults to '
        + 'forecasted+posted, so add "closed"/"archived" to search history; an unrecognised agency code '
        + 'is dropped, not guessed at; posted/close date windows are hard AND filters; the award-amount '
        + 'filter also drops rows with no detail record; an unusable cfda returns nothing rather than an '
        + 'error. The run log states each in full.';
    const genericCausesNoCfda = 'OTHER filters emptied this, not cfda: filters AND together (drop one); '
        + 'oppStatuses defaults to forecasted+posted (add closed/archived); a bad agency code is dropped '
        + 'silently; date windows are hard filters; award-amount filtering drops rows with no detail record.';
    // cfdaMatchesAnyStatus is already a definitive verdict by this point (set above, just before
    // this chain runs) -- stating it inline is strictly more useful than making the console reader
    // go find the log line, which is what this branch used to do for every cfda-filtered zero-row
    // run regardless of whether the probe had already answered the one question that matters.
    if (cfda && cfdaMatchesAnyStatus === 0) {
        zeroRowMessage = `${zeroRowHead} cfda="${cfda}" matches ZERO opportunities across all statuses -- `
            + 'that alone emptied this result, not your other filters. Check it at '
            + 'sam.gov/content/assistance-listings.';
    } else if (cfda && Number.isFinite(cfdaMatchesAnyStatus) && cfdaMatchesAnyStatus > 0) {
        zeroRowMessage = `${zeroRowHead} cfda="${cfda}" is usable (${cfdaMatchesAnyStatus} match(es) `
            + `across all statuses) -- ${genericCausesNoCfda}`;
    } else {
        zeroRowMessage = `${zeroRowHead} ${genericCausesFull}`;
    }
    log.warning(
        'No opportunities matched. Most common causes: (1) filters are ANDed -- a narrow '
        + 'keyword plus agency plus eligibility often has zero real matches, drop one and retry; '
        + '(2) oppStatuses defaults to forecasted+posted (open/upcoming only) -- add "closed" or '
        + '"archived" to search history; (3) an unrecognised agency code is dropped with a warning '
        + 'above, not guessed at; (4) postedWithinDays/postedFrom/postedTo are hard AND filters -- a '
        + 'small window plus a narrow keyword can easily have zero real matches; (5) '
        + 'minAwardAmount/maxAwardAmount excludes any row with no detail record at all, not just '
        + 'rows outside the range; (6) an unusable cfda number returns nothing rather than an error -- '
        + 'if cfda was set, the warning/info line above says outright whether it matches anything.',
    );
} else if (exclusiveOppNum && notFoundOppNums.length > 0) {
    // Some numbers matched (pushed > 0) but not all -- a partial batch miss is easy to overlook
    // silently if only the total-pushed count is checked, so it gets its own always-shown line.
    log.warning(`${notFoundOppNums.length} of ${oppNums.length} number(s) had no match: ${notFoundOppNums.join(', ')}. Check the exact number(s) on grants.gov/search-grants.`);
}
if (failedOppNums.length > 0) {
    log.warning(`${failedOppNums.length} of ${oppNums.length} number(s) could not be looked up at all (Grants.gov did not answer): ${failedOppNums.join(', ')}. They are absent from the results but are NOT known to be missing from Grants.gov -- re-run those numbers.`);
}
if (droppedUnknownAward) {
    log.warning(
        `${droppedUnknownAward} row(s) were dropped by the award-amount filter because their detail lookup FAILED, `
        + 'not because the agency set no ceiling. Those opportunities may well be inside your range -- re-run to get them.',
    );
}
if (detailFetchFailures) {
    log.warning(
        `${detailFetchFailures} row(s) carry enrichment:"fetch-failed" -- Grants.gov did not answer their detail lookup, `
        + 'so their synopsis text, award amounts and attachments are missing because we could not ask, not because they '
        + 'are empty. Rows where Grants.gov answered and genuinely has no detail record carry enrichment:"no-detail-record".',
    );
}

// Independent causes that can each occur on an otherwise COMPLETE pushed>0 run (incompleteReason
// stays null for all three: a number genuinely having no match, or one row's own detail lookup
// failing, is not the same claim as "the walk itself was cut short"). Before this, none of the
// three ever reached setStatusMessage -- only the log and RUN_SUMMARY, which a console-only buyer
// never opens, same bug class as the other fleet Actors' pushed>0 silent-cause fixes.
// failedOppNums is deliberately excluded here: pushing to it always also calls markIncomplete
// (see walkOppNums), so that cause is already surfaced via the incompleteReason branch below.
const pushedCauses = [];
if (exclusiveOppNum && notFoundOppNums.length > 0) {
    pushedCauses.push(`${notFoundOppNums.length} of ${oppNums.length} requested number(s) had no match: ${notFoundOppNums.join(', ')}.`);
}
if (droppedUnknownAward) {
    pushedCauses.push(`${droppedUnknownAward} row(s) were dropped by the award-amount filter because their detail lookup failed, not because the agency set no ceiling.`);
}
if (detailFetchFailures) {
    pushedCauses.push(`${detailFetchFailures} row(s) are missing enrichment (synopsis/award/attachments) because their detail lookup failed, not because those fields are empty.`);
}

// The whole point of this record: everything above is English in a log, and a pipeline reads
// neither. 40 rows against a declared 2,113 matches looks exactly like a complete result set in
// the dataset. Written to the run's key-value store so it is readable with no webhook
// configured: GET /v2/actor-runs/<runId>/key-value-store/records/RUN_SUMMARY
const runSummary = {
    finishedAt: new Date().toISOString(),
    declaredMatches,
    declaredMatchesPartial,
    scanned,
    delivered: pushed,
    // A buyer asking "did I get everything that matched?" needs the answer to be a field, not a
    // sentence. Seeding runs deliver 0 rows BY DESIGN, so they are judged on the baseline walk.
    complete: incompleteReason === null,
    incompleteReason,
    incompleteDetail,
    mode: seeding ? 'watch-seed' : (watchMode ? 'watch-incremental' : 'search'),
    enrichedCharged: pushed - thinCharged,
    thinCharged,
    detailFetchFailures,
    detailNoRecord,
    droppedNoAward,
    droppedUnknownAward,
    droppedOutOfRange,
    droppedNoCloseDate,
    skippedSeen,
    republishedRowsDropped,
    // Written down explicitly rather than left out: the ABSENCE of a number from the results
    // would otherwise read as "Grants.gov has no such opportunity", which is the one thing a
    // failed lookup does not prove.
    notFoundOppNums: exclusiveOppNum ? notFoundOppNums : [],
    // Only ever a number on a cfda-filtered search that declared zero matches; null means "not
    // checked" (no cfda set, rows were returned, or the check itself failed) and must NOT be read
    // as "the cfda is fine". 0 here is the machine-readable form of "the cfda emptied this run".
    cfdaMatchesAnyStatus,
    // Machine-readable form of the unrecognised-agency warning. A partially-valid agency list runs
    // on the codes that did resolve, so a scheduled caller needs to be able to assert this is empty
    // before trusting that the filter it asked for is the filter that ran. agencyCodesQueried is
    // the post-expansion count actually sent (a parent code becomes all of its sub-agencies).
    unknownAgencies,
    agencyCodesQueried,
    // How many /search2 sub-searches the agency filter was split into (1 = not split, the normal
    // case). >1 changes two things a machine consumer can otherwise only guess at: declaredMatches
    // is the SUM of the sub-searches' own hitCounts (exact, because agency membership is
    // exclusive -- verified live), and sortBy ordering is per sub-search, not global.
    agencyChunks: agencyChunks.length,
    crossChunkDuplicateRows,
    failedOppNums,
    baselineSize: watchMode ? watchSeen.size : null,
    baselineTruncated: watchMode ? baselineTruncated : null,
    baselineTruncatedTotal: watchMode ? baselineTruncatedTotal : null,
    // Machine-readable form of the change-blind-filter warning: a scheduled caller that never
    // reads the log can assert on this being empty before trusting "no changes this run".
    watchChangeBlindFilters: watchMode && watchChanges ? watchChangeBlindFilters : null,
    // Bare names of every input this run accepted and then could not honor. ALWAYS an array (`[]`
    // on a clean run), so a pipeline can assert `ignoredInputs.length === 0` with no presence
    // check before trusting that the filters it asked for are the filters that ran.
    ignoredInputs: ignoredUnique,
    // Machine-readable form of the dead-date-bound warning above: true means this watch's openDate
    // upper bound (postedTo) can never again admit a new opportunity once real time passes it.
    watchDeadDateBound: watchMode ? watchDeadDateBound : null,
};
await Actor.setValue('RUN_SUMMARY', runSummary);

// Captured here (not re-derived at the webhook block below) so the payload's `statusMessage`
// is provably the same string the Console shows, not a second, possibly-drifted computation.
let lastStatusMessage = null;
if (incompleteReason !== null) {
    lastStatusMessage = withIgnored(
        `INCOMPLETE (${incompleteReason}): delivered ${pushed} row(s)`
        + (declaredMatches !== null ? ` of ${declaredMatches} declared match(es)` : '')
        + `. ${incompleteDetail} See the RUN_SUMMARY key-value record for the machine-readable detail.`,
    );
    await Actor.setStatusMessage(lastStatusMessage);
} else if (baselineTruncated > 0) {
    lastStatusMessage = withIgnored(
        `Complete, but the watch baseline exceeded its ${WATCH_KEEP}-id cap and dropped ${baselineTruncated} old `
        + `id(s) this run (${baselineTruncatedTotal} total) -- those may be re-delivered and re-charged as "new" `
        + 'on a future run. Narrow the filters to keep the whole match set under the cap.',
    );
    await Actor.setStatusMessage(lastStatusMessage);
} else if (zeroRowMessage) {
    // Last in the chain deliberately: an INCOMPLETE run or a truncated watch baseline is a
    // stronger thing to say than "nothing matched", and both of those can coincide with 0 rows.
    lastStatusMessage = withIgnored(zeroRowMessage);
    await Actor.setStatusMessage(lastStatusMessage);
} else if (pushedCauses.length > 0) {
    lastStatusMessage = withIgnored(`Pushed ${pushed} opportunity(ies). ${pushedCauses.join(' Also, ')}`);
    await Actor.setStatusMessage(lastStatusMessage);
} else if (ignoredSuffix) {
    // The branch that is easy to miss: a clean, complete, pushed>0 run sets no status message at
    // all today, which is exactly the run where a dropped filter is the ONLY thing worth saying --
    // and the only run shape where the dataset looks completely normal while a filter never ran.
    lastStatusMessage = withIgnored(`Pushed ${pushed} opportunity(ies).`);
    await Actor.setStatusMessage(lastStatusMessage);
}

// Hoisted above the webhook block (the fail CALL stays below it, after the watch seed-failure
// check runs against the just-written values) so a FAILED baseline run still POSTs to
// webhookUrl with failed:true, instead of Actor.fail() exiting the process before the webhook
// block is ever reached -- the c3928 gap this whole sweep exists to close.
let willFailMessage = null;
if (watchMode && seedFailure) {
    const seedFailSuffix = ` No baseline was saved for watch label "${clampStatusMessage(watchLabel, 60)}"`
        + ' -- re-run with the same watchLabel to seed again.';
    willFailMessage = clampStatusMessage(
        `The watch baseline could not be completed: ${seedFailure.replace(/[.\s]*$/, '')}.`,
        STATUS_MESSAGE_MAX - seedFailSuffix.length,
    ) + seedFailSuffix;
}

log.info(
    `Done. Pushed ${pushed} opportunities (scanned ${scanned} rows).`
    + (pushed
        ? ` Charged ${pushed - thinCharged} as enriched "result" and ${thinCharged} at the cheaper "${THIN_EVENT}" rate.`
        : '')
    + (declaredMatches !== null
        ? ` Grants.gov declared ${declaredMatchesPartial ? 'at least ' : ''}${declaredMatches} total match(es) for these filters`
            + (agencyChunked ? ` (sum of ${agencyChunks.length} agency sub-searches; exact, agency membership is exclusive).` : '.')
        : '')
    + (crossChunkDuplicateRows ? ` ${crossChunkDuplicateRows} row(s) appeared in more than one agency sub-search and were dropped uncharged.` : '')
    + (incompleteReason !== null ? ` RESULT IS INCOMPLETE (${incompleteReason}).` : '')
    + (droppedNoAward ? ` Dropped ${droppedNoAward} row(s) whose agency set no award ceiling to compare against the amount filter.` : '')
    + (droppedUnknownAward ? ` Dropped ${droppedUnknownAward} row(s) whose award ceiling is UNKNOWN because their detail lookup failed.` : '')
    + (droppedOutOfRange ? ` Dropped ${droppedOutOfRange} row(s) outside the postedFrom/postedTo range.` : '')
    + (droppedNoCloseDate ? ` Dropped ${droppedNoCloseDate} row(s) with no close date (forecasts and rolling/continuous announcements have none) against the closeDateFrom/closeDateTo filter.` : '')
    + (republishedRowsDropped ? ` ${republishedRowsDropped} republished duplicate row(s) dropped, uncharged.` : ''),
);

// Fires after every row is already pushed and charged, so a slow or failing webhook can never
// affect the result set or the bill -- best-effort only, one attempt, short timeout, failures are
// a warning not a thrown error.
if (webhookUrl) {
    const env = Actor.getEnv();
    const payload = {
        actorRunId: env.actorRunId ?? null,
        defaultDatasetId: env.defaultDatasetId ?? null,
        finishedAt: new Date().toISOString(),
        pushed,
        scanned,
        enrichedCharged: pushed - thinCharged,
        thinCharged,
        watchLabel: watchMode ? watchLabel : null,
        watchNewCount: watchMode && !seeding ? pushed - changedCount : null,
        watchChangedCount: watchMode && !seeding ? changedCount : null,
        // Same object as the RUN_SUMMARY key-value record, so a webhook consumer and a
        // dataset-polling consumer cannot end up with different ideas of what the run delivered.
        summary: runSummary,
        // A FAILED run (watch seed failure) still reaches this POST -- the fail-message build is
        // hoisted above this block specifically so these three fields are never structurally
        // false/null on a run that is about to end FAILED. `statusMessage` prefers the fail
        // message because Actor.fail() overwrites whatever setStatusMessage last wrote.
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

// pushCrashError and willFailMessage are mutually exclusive in practice (the former only ever
// sets on the real `!seeding` walk, the latter only on a `seeding` run), but pushCrashError is
// checked first on principle -- a charged-but-unsaved row is the more severe of the two.
if (pushCrashError) {
    await Actor.fail(pushCrashError);
} else if (willFailMessage !== null) {
    // Message itself was built above, before the webhook block (see willFailMessage) -- this is
    // only the actual fail CALL, kept here so it still runs after RUN_SUMMARY/webhook are both
    // written. Actor.fail()'s message becomes the run's status message, so it was clamped under
    // the same 500-char ceiling as the setStatusMessage sites above when it was built.
    await Actor.fail(willFailMessage);
}

await Actor.exit();
