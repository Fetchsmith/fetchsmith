import { Actor, log } from 'apify';
import { gotScraping } from 'got-scraping';
import { createHash } from 'node:crypto';

await Actor.init();
const input = (await Actor.getInput()) ?? {};

// Apify silently cuts `statusMessage` at ~500 chars with no marker. Declared up here (not next to
// its first real use further down) because the all-blank-filter-value guards below (textFilterInput)
// call Actor.fail() before any later `const` would exist yet -- a declaration after them would throw
// a temporal-dead-zone ReferenceError on the one path that must never crash (same trap hit on
// clinicaltrials-scraper/federal-register-scraper/nih-reporter-scraper/sam-gov-opportunities-scraper).
// `suffix` is RESERVED out of the budget rather than appended after clamping, so the billing-relevant
// clause (what was/wasn't charged, what to do next) can never be the part silently dropped.
const STATUS_MESSAGE_MAX = 500;
const clampStatusMessage = (msg, suffix = '') => {
    const budget = STATUS_MESSAGE_MAX - suffix.length;
    if (msg.length <= budget) return msg + suffix;
    const cut = msg.slice(0, budget - 4);
    const lastSpace = cut.lastIndexOf(' ');
    return `${(lastSpace > 0 ? cut.slice(0, lastSpace) : cut).trimEnd()} ...${suffix}`;
};
// The verbatim text this run's console statusMessage ends up showing, for the webhookUrl payload's
// `statusMessage` field (cycle 3928 shape, ported here in cycle 3944). Deliberately NOT folded
// into clampStatusMessage() the way eu-ted-tenders-scraper does it: two call sites below (the
// watch "nothing new" notice and the no-match checklist) use the clamp only to BUILD
// `zeroRowMessage`, which a higher-priority arm may then never show -- capturing inside the helper
// would report a message the console never displayed. So capture at the real call sites instead.
let lastStatusMessage = null;
const setStatusMessage = async (text) => {
    lastStatusMessage = text;
    await Actor.setStatusMessage(text);
};
// For echoing buyer-controlled free text inline (no schema maxLength to rely on) without letting
// it alone blow the 500-char ceiling.
const echoCap = (s, max) => (s.length > max ? `${s.slice(0, max).trimEnd()}...` : s);

// Soft run-timeout budget (timeout-guard rollout). Every retry/throttle sleep below is capped at
// the time this run actually has left, so a slow or rate-limiting portal can never park the run
// inside a sleep until the platform kills it mid-walk -- a hard kill writes no RUN_SUMMARY, no
// status message, and (worst of all, in watch mode) can leave a half-written baseline behind.
const timeoutAt = Actor.getEnv().timeoutAt?.getTime() ?? null;
const TIME_BUDGET_MARGIN_MS = 45_000;
function remainingMs() { return timeoutAt == null ? Infinity : timeoutAt - Date.now() - TIME_BUDGET_MARGIN_MS; }
function timeBudgetOk() { return remainingMs() > 0; }
let timeBudgetExceeded = false;

// Cycle 2815: the run budget above is shared by every selected portal, and `fetchPage` below
// retries a dead one four times at a 45s request timeout each. On a default 180s run that is
// the WHOLE budget, so a single unreachable portal could starve a perfectly healthy sibling
// that had not been fetched even once -- measured live: Find a Tender was answering 500 after
// ~53s, FTS burned all 180s on its own retries, and Contracts Finder (200 in 0.6s, data
// sitting right there) was never asked, turning a half-good run into a 0-row run. So hold back
// a reserve for each sibling that has not yet fetched a single page, and stop the current
// source once it has spent down to that reserve. Deliberately scoped to NOT-YET-TRIED siblings
// only: once every source has a page in hand, round-robin already shares the feed fairly and
// the last source left paging should get the full remainder rather than a permanent handicap.
const SIBLING_RESERVE_MS = 30_000;
let siblingReserveMs = 0;
function fetchBudgetMs() { return remainingMs() - siblingReserveMs; }
function setSiblingReserve(cursors, current) {
    const untried = cursors.filter((c) => c !== current && !c.done && !c.failed && c.pages === 0).length;
    // Never let the reserve claim more than half of what is actually left: on a short run (or a
    // long first source) a big raw reserve would starve the CURRENT source instead, which is the
    // same bug pointed the other way.
    siblingReserveMs = Math.min(untried * SIBLING_RESERVE_MS, Math.max(remainingMs(), 0) / 2);
}

function uniqStrings(arr) {
    return Array.from(new Set((arr ?? []).filter(Boolean)));
}

const VALID_STAGES = ['planning', 'tender', 'award', 'contract', 'implementation'];
const stages = (input.stages ?? ['tender'])
    .map((s) => String(s).toLowerCase().trim())
    .filter((s) => VALID_STAGES.includes(s));
const VALID_SOURCES = ['fts', 'cf'];
const sources = uniqStrings((input.sources ?? ['fts', 'cf']).map((s) => String(s).toLowerCase().trim()))
    .filter((s) => VALID_SOURCES.includes(s));

// Contracts Finder's "stages" API parameter silently accepts "contract"/"implementation" (no
// 400, unlike a genuinely invalid value) but its OCDS feed never actually tags a release either
// way -- live-verified cycle 891: querying it for stages=contract or stages=implementation
// returns the exact same award/awardUpdate-tagged releases as querying for stages=award (same
// 90/10 split, same records), and an unfiltered 800-release sample across a year never produced
// a single "contract" or "implementation" tag. Since matches() below only trusts the real
// release tag, CF can never deliver a row for either value -- only Find a Tender's own tag can
// (verified separately, cycle 838). This directly contradicted this Actor's own README/FAQ claim
// that CF "handles all 5 values correctly" with "genuine data" -- corrected there too.
const CF_BLIND_STAGES = ['contract', 'implementation'];
const cfBlindStages = stages.filter((s) => CF_BLIND_STAGES.includes(s));
if (cfBlindStages.length && sources.includes('cf')) {
    const usableByCf = stages.filter((s) => !CF_BLIND_STAGES.includes(s));
    const ftsExcluded = !sources.includes('fts');
    log.warning(
        `Contracts Finder's OCDS feed never tags a release "${cfBlindStages.join('" or "')}" -- it only ever uses `
        + `planning/tender/award/awardUpdate tags, even though its "stages" API parameter silently accepts `
        + `${cfBlindStages.join('/')} (returning the same releases as "award", not distinct data). Contracts Finder `
        + `can never contribute a row for ${cfBlindStages.join('/')} -- only Find a Tender's own tag can. `
        + (ftsExcluded
            ? (usableByCf.length
                ? `"fts" is excluded from sources, so this run will only match ${usableByCf.join('/')} (from Contracts Finder); `
                  + `nothing will ever match ${cfBlindStages.join('/')} this way.`
                : `"fts" is excluded from sources and no other stage was requested, so this run cannot return anything at all. `
                  + 'Add "fts" to sources, or add "planning"/"tender"/"award" to stages.')
            : `Find a Tender will supply any ${cfBlindStages.join('/')} matches; Contracts Finder rows in this run `
              + `will only cover ${usableByCf.length ? usableByCf.join('/') : 'nothing'}.`),
    );
}

const updatedWithinDays = Math.min(Math.max(Number(input.updatedWithinDays ?? 7), 1), 365);

// Absolute date window. When either bound is given it overrides the relative
// "updatedWithinDays" window. Both portals enforce these server-side and precisely
// (verified live: a 2026-08-10..2026-08-13 window returns only 08-10..08-12 rows on
// both FTS and Contracts Finder), so this is a real filter, not a client-side trim.
// `async` only so the invalid-date branch can `await Actor.fail()` instead of throwing (same
// fleet-wide fix as clinicaltrials/fda-recall/ats-jobs etc.): a bare `throw` out of input
// validation leaves the Console/webhook `statusMessage` NULL, so the buyer sees a failed run
// with no stated reason. Both call sites are module top-level, where top-level `await` is
// already in use, so awaiting it costs nothing.
async function parseBound(raw, label) {
    if (raw == null || String(raw).trim() === '') return null;
    const s = String(raw).trim();
    // Accept YYYY-MM-DD (midnight UTC) or a full ISO datetime.
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    const ms = m ? Date.parse(`${s}T00:00:00Z`) : Date.parse(s);
    if (!Number.isFinite(ms)) {
        await Actor.fail(clampStatusMessage(
            `"${label}" is not a valid date: ${JSON.stringify(raw)}. Use YYYY-MM-DD (e.g. 2026-08-01) or a full ISO datetime.`,
        ));
    }
    return ms;
}

const dateFromMs = await parseBound(input.dateFrom, 'dateFrom');
const dateToMs = await parseBound(input.dateTo, 'dateTo');
if (dateFromMs != null && dateToMs != null && dateFromMs > dateToMs) {
    await Actor.fail(clampStatusMessage(
        `"dateFrom" (${input.dateFrom}) is after "dateTo" (${input.dateTo}) — the window is empty. Swap them.`,
    ));
}
const useAbsoluteWindow = dateFromMs != null || dateToMs != null;
// Lower bound: explicit dateFrom, else now - updatedWithinDays.
const windowFromMs = dateFromMs ?? (Date.now() - updatedWithinDays * 86400_000);
// Upper bound: explicit dateTo, else "now" (which is what both portals already did).
const windowToMs = dateToMs ?? Date.now();
// Blank-entry guard for every client-side filter (fleet-wide bug class, cycles 2352/2353/2355/2356
// on clinicaltrials/nih-reporter/federal-register/sam-gov; this Actor audited cycle 2360).
// Every filter below is a client-side `matches()` gate written `if (x.length) { ... }`, and every
// list input is normalised with a `.filter(Boolean)` that silently drops blank/whitespace-only
// entries. So if EVERY value the buyer gave in a list was blank, the list ends up empty and the
// gate does not become "matches nothing" -- it DISAPPEARS, and the run delivers the whole
// UNFILTERED feed and charges $0.003 for every row of it (default maxResults 100 = 75 charged rows
// past the 25 free, none of them asked for). An empty list (`[]`) or an absent field is a
// deliberate "do not filter on this" and stays allowed; only a non-empty list that normalises to
// nothing is the mistake. Reachability verified live cycle 2360: the platform ACCEPTS
// `cpvCodes:["  "]`, `keywordsAny:[""]`, `regions:["   "]` and `searchQuery:"   "` on an
// API-started run (4 runs created then aborted) -- only `stages`/`sources` are guarded for us,
// because they are the two inputs carrying an `items.enum` (`stages:["zzz-bogus"]` -> HTTP 400
// invalid-input before the run starts), matching the cycle-2356 fleet rule exactly.
const blankFilterEntriesDropped = {};
async function arrayFilterInput(name, mapEntry = (v) => String(v).trim()) {
    const raw = Array.isArray(input[name]) ? input[name] : [];
    const kept = raw.map(mapEntry).filter(Boolean);
    if (raw.length > kept.length) blankFilterEntriesDropped[name] = raw.length - kept.length;
    if (raw.length && !kept.length) {
        // Pre-charge, pre-request: an input mistake the buyer can fix, not an upstream failure.
        // Actor.fail() rather than a bare throw so the Console's statusMessage actually carries
        // the reason (cycle 2357: a bare throw leaves statusMessage null, log stack trace only).
        await Actor.fail(
            `Every one of the ${raw.length} value(s) you gave in \`${name}\` is empty or whitespace-only, so the `
            + `\`${name}\` filter would have been dropped entirely and this run would have returned notices `
            + `UNFILTERED by ${name} -- not zero rows, but every notice both portals published in the window, `
            + `each one pushed and charged at $0.003. Stopping before any unfiltered row is delivered or charged. `
            + `Put real values in \`${name}\`, or remove the field to search without that filter deliberately.`,
        );
    }
    return kept;
}
// Scalar text filters have the same shape one level down: `"   "` is truthy, so it passes the
// `input.x ? ... : null` guard, then `.trim()` empties it and the gate below reads as "no filter".
// `""` is NOT treated as a mistake -- an empty string is how the Console and most pipelines send a
// cleared optional field, and failing those runs would be a regression; only a non-empty string
// that trims away is unambiguous.
async function textFilterInput(name) {
    const raw = input[name];
    if (raw == null) return null;
    const normalised = String(raw).normalize('NFC').toLowerCase().trim();
    if (String(raw).length && !normalised) {
        // `raw` has no schema maxLength -- echoCap it so a very long whitespace-only value can
        // never push the "stopping before any row is charged" clause past the 500-char ceiling.
        await Actor.fail(
            `\`${name}\` is whitespace-only (${JSON.stringify(echoCap(String(raw), 80))}), so the \`${name}\` filter `
            + `would have been dropped entirely and this run would have returned notices UNFILTERED by ${name} -- `
            + `every notice both portals published in the window, pushed and charged at $0.003 each. Stopping `
            + `before any unfiltered row is delivered or charged. Put a real value in \`${name}\`, or remove the field.`,
        );
    }
    return normalised || null;
}
const cpvCodes = await arrayFilterInput('cpvCodes');
// Both portals' feeds only ever carry exactly-8-digit CPV codes (the CPV 2008 vocabulary has
// no other length), and this Actor's own matching below is entirely client-side prefix-matching
// against those feeds -- there is no upstream API to ask "is this a valid CPV code" the way TED's
// expert-query grammar does for eu-ted-tenders-scraper (live-verified 2026-09-30: TED answers
// HTTP 400 QUERY_UNSUPPORTED_FIELD_VALUE for an unknown classification-cpv value; this portal
// pair has no equivalent -- everything is filtered locally).
// A malformed value is NOT reliably harmless to feed into the prefix match below: non-digit
// garbage ("banana") can never match, but a WRONG-DIGIT-COUNT numeric value silently goes
// through the same trailing-zero-stripping every real code does and can land on a real, much
// WIDER prefix by accident. Live-verified 2026-09-30: "7200000" (7 digits, one short of
// "72000000") strips to prefix "72" and matched -- and got billed for -- the exact same row a
// deliberate "72000000" whole-division filter would. That is worse than the deterministic-zero
// shape this bug class usually takes elsewhere in the fleet (grants-gov cfda / nih-reporter
// activityCodes): silently WIDENING a filter charges the buyer for rows outside what they asked
// for, with nothing to signal it happened beyond this warning. So unlike those Actors' "keep, do
// not drop" rule, a malformed value here is EXCLUDED from cpvPrefixes -- it can never drive a
// match -- while cpvCodes.length (used by the `matches()` gate below) still reflects the raw
// input, so an all-malformed cpvCodes list still correctly filters everything out (0 results,
// fails closed) instead of silently matching everything.
const malformedCpvCodes = cpvCodes.filter((c) => !/^\d{8}$/.test(c));
const wellFormedCpvCodes = cpvCodes.filter((c) => /^\d{8}$/.test(c));
if (malformedCpvCodes.length) {
    log.warning(
        `cpvCodes value(s) ${malformedCpvCodes.map((c) => `"${c}"`).join(', ')} are not 8-digit CPV codes `
        + '(e.g. "72000000" for IT services) and are excluded from matching -- a non-numeric value could never '
        + 'match anything anyway, but a numeric value with the wrong digit count is excluded on purpose because '
        + 'it can accidentally collapse into a real, wider CPV prefix and match (and charge for) rows outside '
        + 'what you intended. Fix the value(s) to exactly 8 digits.',
    );
}
// Coverage, not validity: a perfectly valid cpvCodes value still matches nothing on the Find a
// Tender releases that carry NO CPV classification at all, and on the award side that is now
// almost all of them. Measured live 2026-10-31 over four sampled day-windows (278 FTS
// award/contract-stage releases): every one of the 226 filed under the Procurement Act 2023
// (`tender.legalBasis.id` UKPGA 2023/54) has no `classification` and no `items[]`, so allCpv()
// returns [] and `matches()` drops it; all 52 filed under the legacy EU directives
// (32014L0023/24/25) do carry CPV codes. Tender/tenderUpdate/planning/planningUpdate stages are
// at 100% coverage on both portals, and Contracts Finder is at 100% across every stage, so this
// is specific to FTS awards. Nothing upstream errors and nothing in the row shape says "this
// notice was never classified" rather than "this notice is not in your subtree", so without
// this warning the buyer reads a 3x-too-small award set as the real market. Kept at warning
// level, not an error: filtering FTS awards by CPV is still a legitimate thing to ask for if you
// only want the legacy-regime ones.
const cpvBlindStages = stages.filter((s) => ['award', 'contract', 'implementation'].includes(s));
if (cpvCodes.length && sources.includes('fts') && cpvBlindStages.length) {
    log.warning(
        `cpvCodes is set and you asked for the ${cpvBlindStages.join('/')} stage(s) on Find a Tender. `
        + 'Find a Tender publishes NO CPV classification on award/contract-stage notices filed under the '
        + 'Procurement Act 2023 (measured 2026-10-31: 226 of 226 sampled, ~81% of its current award flow), '
        + 'so those notices carry an empty cpvCodes list and a CPV filter can never match them -- you will see '
        + 'only the older EU-directive-era awards, which do carry codes. This is an upstream data gap, not a '
        + 'filter bug, and you are not charged for the dropped rows. Contracts Finder classifies 100% of its '
        + 'notices at every stage, so for award-side CPV analysis use sources: ["cf"], or drop cpvCodes and '
        + 'filter FTS awards with searchQuery/keywordsAny/buyerName instead.',
    );
}
// CPV subtree prefix for a wanted code. Trailing zeros are padding, so stripping them
// gives the subtree ("72267000" -> "72267" also matches 72267100/72267200). But a division
// whose second digit is 0 must NOT collapse to one digit: "80000000" -> "8" would match all
// of 80-89, i.e. an education filter returning 85xxxxxx health notices (measured: 9 of 10 rows).
// The division is the shortest meaningful CPV prefix, so never go below 2 digits.
const cpvPrefixes = wellFormedCpvCodes.map((c) => {
    const stripped = c.replace(/0+$/, '');
    return stripped.length >= 2 ? stripped : c.slice(0, 2);
});
const searchQuery = await textFilterInput('searchQuery');
// Narrower than searchQuery on purpose: searchQuery ORs across title/description/CPV/lots too,
// so searchQuery="NHS" also returns council notices that merely mention the NHS.
const buyerNameFilter = await textFilterInput('buyerName');
// OR-of-phrases variant of searchQuery: searchQuery is AND-of-words within one phrase
// (competitor gap check, cycle 415 — ciel_labs/neverempty both expose a comma/array "any of
// these phrases" mode, which our single AND-only searchQuery can't express: e.g. "software OR
// cyber OR cleaning" needs 3 separate runs today). Each phrase can itself be multi-word and is
// matched as a whole unit, not split into words, so "IT support" stays one phrase — but it is
// anchored to a word start like searchQuery's words are (cycle 1020, see atWordStart).
const keywordsAny = await arrayFilterInput('keywordsAny', (k) => String(k).normalize('NFC').toLowerCase().trim());
// Regions filter (competitor gap, cycle 415 — neverempty's "regions"): OR-match against the
// notice's own deliveryRegions/deliveryLocations arrays, both already computed for free by
// normalize() as output fields but never filterable on until now.
const regionFilter = await arrayFilterInput('regions', (r) => String(r).normalize('NFC').toLowerCase().trim());
// A PARTIAL blank drop still applies the surviving values, so it is a warning rather than a stop --
// but it silently narrows nothing and widens nothing the buyer can see, so it also has to reach a
// surface the Console shows (blankDropNote(), appended to every status message below) and
// RUN_SUMMARY. Without those, the only trace of it is this one console line.
if (Object.keys(blankFilterEntriesDropped).length) {
    log.warning(
        `Ignored blank/whitespace-only entries in ${Object.entries(blankFilterEntriesDropped)
            .map(([f, n]) => `${f} (${n})`).join(', ')}. The non-blank values you gave are still applied; `
        + 'a blank is never guessed at, because an empty filter value here would match every notice.',
    );
}
function blankDropNote() {
    const fields = Object.entries(blankFilterEntriesDropped);
    if (!fields.length) return '';
    return ` NOTE: ${fields.map(([f, n]) => `${n} blank entr${n === 1 ? 'y' : 'ies'} in ${f}`).join(', ')} `
        + 'ignored (not guessed at); the non-blank values you gave still applied.';
}
const minValueGbp = input.minValueGbp != null ? Number(input.minValueGbp) : null;
const maxValueGbp = input.maxValueGbp != null ? Number(input.maxValueGbp) : null;
if (minValueGbp != null && maxValueGbp != null && minValueGbp > maxValueGbp) {
    await Actor.fail(clampStatusMessage(
        `"minValueGbp" (${minValueGbp}) is greater than "maxValueGbp" (${maxValueGbp}) — no notice can ever match. Swap them.`,
    ));
}
const openOnly = input.openOnly === true;
const includeRawOcds = input.includeRawOcds === true;
const maxResults = Math.min(Math.max(Number(input.maxResults ?? 100), 1), 5000);
const maxPagesScanned = Math.min(Math.max(Number(input.maxPagesScanned ?? 50), 1), 500);
const watchLabel = String(input.watchLabel ?? '').trim();
const digestMode = input.digestMode === true;

// Convenience completion ping (same shape as grants-gov-scraper, cycle 421). A bad value is
// warned and ignored rather than thrown -- this is a notification nicety, not core function.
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

const PAGE_SIZE = 100; // hard API cap on both portals: limit=200 returns HTTP 400

// Find a Tender's own "stages" filter only recognizes these 3 (re-verified live cycle 1534: FTS
// now returns an explicit HTTP 400 "'stages' must be one of 'planning', 'tender', 'award'" for
// "contract"/"implementation"/any other value — a FAILURE-MODE change since cycle 838, which
// found the same 3-value set but via a silent 0-rows-no-error response, the same "silently
// matches nothing" trap cycle 359 found for a comma-joined multi-value stage. The closed set
// itself hasn't drifted in 696 cycles; only the error behaviour has, which is harmless here
// because buildUrl() below never sends FTS a value outside FTS_STAGES in the first place.
// Contracts Finder's API doesn't 400 on "contract" or
// "implementation" either, but don't read that as support: live-verified cycle 891, both values
// return the identical award/awardUpdate-tagged releases "award" itself returns, and CF's own
// feed never emits a "contract" or "implementation" tag at all (0 of 800 sampled over a year) —
// see the CF_BLIND_STAGES warning above. CF's filter is only genuinely correct for its other 3
// values (planning/tender/award).
const FTS_STAGES = new Set(['planning', 'tender', 'award']);

// The two official UK procurement portals. Find a Tender carries above-threshold notices
// (a thin feed, ~5 tender-stage notices/day); Contracts Finder carries the much larger
// sub-threshold flow (~7 tender-stage and ~80 award notices/day). Re-measured cycle 4232
// (2026-12-06) from naturally-exhausted walks (FTS 146/28d, CF tender 183/28d, CF award 1128
// releases/1092 distinct ocids/14d); the two tender figures are flat against cycle 3896's
// 150/185, the award one is up ~21% from 933. Note the shape the pre-3896 ~7-8 / ~18 / 100+
// figures hid: CF's volume lead is in AWARDS, at the TENDER stage it is only ~1.2x FTS
// (1.25x on 28d, 1.10x on 14d at this lap). Both publish the same
// OCDS 1.1 release shape, so one normalizer handles both.
const SOURCES = {
    fts: {
        key: 'fts',
        label: 'Find a Tender',
        api: 'https://www.find-tender.service.gov.uk/api/1.0/ocdsReleasePackages',
        // Both portals share this exact rate limiter: "Rate limit of 12 exceeded. Please retry
        // after 120 seconds." (live-reconfirmed on FTS cycle 359; Contracts Finder, previously
        // assumed to tolerate 20/window below, was live-caught throwing the IDENTICAL message
        // cycle 2877 -- a real config drift, not a guess, so both now use the same safe margin.)
        rateMax: 10,
        requestTimes: [],
        buildUrl() {
            const u = new URL(this.api);
            u.searchParams.set('limit', String(PAGE_SIZE));
            u.searchParams.set('updatedFrom', isoSeconds(windowFromMs));
            // Only sent when the caller asked for an explicit upper bound. Omitting it (the
            // previous always-on behaviour) means "up to now", which is the same thing.
            if (dateToMs != null) u.searchParams.set('updatedTo', isoSeconds(windowToMs));
            // FTS wants each stage as its own repeated "stages" param — a single comma-joined
            // value (which works fine on Contracts Finder, below) is silently treated as one
            // unrecognized stage string and matches NOTHING, with no error (verified live,
            // cycle 359: stages=tender,award -> 0 releases; stages=tender&stages=award -> 5).
            // If the buyer asked for "contract"/"implementation" (alone or mixed with a stage
            // FTS does support), this filter can't express that at all — see FTS_STAGES above —
            // so skip it entirely and let the client-side `matches()` stage check do the work
            // against every release FTS has, instead of silently dropping real matching rows.
            if (stages.length && stages.every((s) => FTS_STAGES.has(s))) {
                for (const s of stages) u.searchParams.append('stages', s);
            }
            return u.toString();
        },
        noticeUrl: (release) => (release.id ? `https://www.find-tender.service.gov.uk/Notice/${release.id}` : null),
    },
    cf: {
        key: 'cf',
        label: 'Contracts Finder',
        api: 'https://www.contractsfinder.service.gov.uk/Published/Notices/OCDS/Search',
        // See the FTS comment above -- live-caught cycle 2877 enforcing the same 12-per-window
        // limit, not the 20 this previously assumed.
        rateMax: 10,
        requestTimes: [],
        buildUrl() {
            const u = new URL(this.api);
            u.searchParams.set('limit', String(PAGE_SIZE));
            u.searchParams.set('publishedFrom', isoSeconds(windowFromMs));
            // publishedTo MUST be sent explicitly. Without it, Contracts Finder defaults it to
            // "now" and omits links.next entirely, silently capping every run at 100 rows.
            u.searchParams.set('publishedTo', isoSeconds(windowToMs));
            if (stages.length) u.searchParams.set('stages', stages.join(','));
            return u.toString();
        },
        // The OCDS release id is "<notice guid>-<internal number>"; only the guid resolves.
        // Passing the full id lands on a "You have been signed out" page instead of the notice.
        noticeUrl: (release) => {
            const guid = String(release.id ?? '').replace(/-\d+$/, '');
            return guid ? `https://www.contractsfinder.service.gov.uk/notice/${guid}` : null;
        },
    },
};

const searchWords = searchQuery ? searchQuery.split(/\s+/).filter(Boolean) : [];

// Word-START anchored matching for searchQuery/keywordsAny (cycle 1020). Both used a bare
// hay.includes(), so every term also matched MID-word: the README's own worked example
// searchQuery="IT support" returned "Supply of Specialist Military Clothing" (mil-IT-ary,
// UXO S-IT-e Surveys, Arch-IT-ectural Services...), and the pure fragments "ilitar lothing"
// matched that same notice — live-proven on the platform, not theoretical. Users were being
// charged per result for rows that contain the word nowhere. Anchoring each term to a word
// start removes the collisions while KEEPING stem/prefix search, which is the useful half of
// substring matching: "consult" still matches "consultancy", "support" still "supporting".
// indexOf loop rather than a lookbehind regex: no escaping, no engine-version risk.
const WORD_CHAR = /[\p{L}\p{N}]/u;
function atWordStart(hay, needle) {
    if (!needle) return false;
    // A term that opens with a non-word char (e.g. "-19", "&co") has no word start to anchor
    // to; fall back to plain substring so it stays findable rather than silently never matching.
    if (!WORD_CHAR.test(needle[0])) return hay.includes(needle);
    for (let from = 0; ; ) {
        const i = hay.indexOf(needle, from);
        if (i === -1) return false;
        if (i === 0 || !WORD_CHAR.test(hay[i - 1])) return true;
        from = i + 1;
    }
}

function isoSeconds(ms) {
    // Both APIs want YYYY-MM-DDTHH:MM:SS with no timezone suffix.
    return new Date(ms).toISOString().slice(0, 19);
}

function uniq(arr) {
    return Array.from(new Set((arr ?? []).filter((v) => v != null && v !== '')));
}

function party(release, role) {
    return (release.parties ?? []).find((p) => (p.roles ?? []).includes(role)) ?? null;
}

function partiesWithRole(release, role) {
    return (release.parties ?? []).filter((p) => (p.roles ?? []).includes(role));
}

// Collect every CPV code on the notice: the tender-level classification plus each item's
// additionalClassifications (which is where the specific codes actually live).
function allCpv(tender) {
    const out = [];
    if (tender?.classification?.scheme === 'CPV' && tender.classification.id) out.push(String(tender.classification.id));
    for (const item of tender?.items ?? []) {
        if (item.classification?.scheme === 'CPV' && item.classification.id) out.push(String(item.classification.id));
        for (const c of item.additionalClassifications ?? []) {
            if (c.scheme === 'CPV' && c.id) out.push(String(c.id));
        }
    }
    return uniq(out);
}

function deliveryRegions(tender) {
    const out = [];
    for (const item of tender?.items ?? []) {
        for (const addr of item.deliveryAddresses ?? []) {
            if (addr.region) out.push(addr.region);
        }
    }
    return uniq(out);
}

function deliveryLocations(tender) {
    const out = [];
    for (const item of tender?.items ?? []) {
        if (item.deliveryLocation?.description) out.push(item.deliveryLocation.description);
    }
    return uniq(out);
}

// On award notices the money is usually NOT on awards[].value — it sits on contracts[].value,
// with awards[] carrying only id/status/suppliers. Prefer an explicit award value; otherwise
// total the signed contracts (contractCount tells the reader how many were added up).
function awardValue(release) {
    for (const a of release.awards ?? []) {
        if (typeof a.value?.amount === 'number') return [a.value.amount, a.value.currency ?? null, 'award'];
    }
    const withValue = (release.contracts ?? []).filter((c) => typeof c.value?.amount === 'number');
    if (withValue.length) {
        const total = withValue.reduce((s, c) => s + c.value.amount, 0);
        return [total, withValue[0].value.currency ?? null, 'contracts'];
    }
    return [null, null, null];
}

function normalize(release, source, includeRaw) {
    const tender = release.tender ?? {};
    const buyer = party(release, 'buyer');
    const awards = release.awards ?? [];
    const contracts = release.contracts ?? [];
    // Suppliers appear either as awards[].suppliers or as parties with the "supplier" role, depending on notice.
    const suppliers = [
        ...awards.flatMap((a) => a.suppliers ?? []),
        ...partiesWithRole(release, 'supplier'),
    ];
    const [awardAmount, awardCurrency, awardValueSource] = awardValue(release);
    const signedDates = contracts.map((c) => c.dateSigned).filter(Boolean).sort();
    // A multi-lot notice can have one award per lot, and the lots don't all land the same way —
    // e.g. lot 1 cancelled/unsuccessful, lot 2 actually awarded. Picking awards[0] unconditionally
    // (the old behaviour) could report awardStatus:"unsuccessful" on a row whose awardedSuppliers
    // (flattened from EVERY award) already names the winner of a different, successful lot —
    // a visible self-contradiction in the same row. Prefer an active award so awardStatus answers
    // "was anything on this notice awarded" rather than "what happened to the first lot listed".
    const firstAward = awards.find((a) => a.status === 'active') ?? awards[0] ?? null;
    const awardStatuses = uniq(awards.map((a) => a.status).filter(Boolean));
    const lots = tender.lots ?? [];
    const addr = buyer?.address ?? {};
    const contact = buyer?.contactPoint ?? {};
    const cpv = allCpv(tender);

    return {
        source: source.key,
        sourceName: source.label,
        ocid: release.ocid ?? null,
        noticeId: release.id ?? null,
        noticeUrl: source.noticeUrl(release),
        stage: uniq(release.tag),
        publishedDate: release.date ?? null,
        language: release.language ?? null,

        title: tender.title ?? null,
        description: tender.description ?? release.description ?? null,
        status: tender.status ?? null,
        procurementMethod: tender.procurementMethod ?? null,
        procurementMethodDetails: tender.procurementMethodDetails ?? null,
        mainProcurementCategory: tender.mainProcurementCategory ?? firstAward?.mainProcurementCategory ?? null,
        legalBasis: tender.legalBasis?.id ?? null,

        cpvCode: cpv[0] ?? null,
        cpvDescription: tender.classification?.description ?? null,
        cpvCodes: cpv,

        valueAmount: tender.value?.amount ?? null,
        valueCurrency: tender.value?.currency ?? null,

        deadlineDate: tender.tenderPeriod?.endDate ?? null,
        awardPeriodStart: tender.awardPeriod?.startDate ?? null,
        // Contracts Finder has no lots and carries the period on tender.contractPeriod instead.
        contractStartDate: firstAward?.contractPeriod?.startDate ?? lots[0]?.contractPeriod?.startDate ?? tender.contractPeriod?.startDate ?? null,
        contractEndDate: firstAward?.contractPeriod?.endDate ?? lots[0]?.contractPeriod?.endDate ?? tender.contractPeriod?.endDate ?? null,

        buyerName: buyer?.name ?? release.buyer?.name ?? null,
        buyerId: buyer?.id ?? release.buyer?.id ?? null,
        buyerEmail: contact.email ?? null,
        buyerPhone: contact.telephone ?? null,
        buyerUrl: buyer?.details?.url ?? contact.url ?? null,
        buyerStreet: addr.streetAddress ?? null,
        buyerLocality: addr.locality ?? null,
        buyerPostalCode: addr.postalCode ?? null,
        buyerRegion: addr.region ?? null,
        buyerCountry: addr.countryName ?? addr.country ?? null,

        deliveryRegions: deliveryRegions(tender),
        deliveryLocations: deliveryLocations(tender),

        lotCount: lots.length,
        lotTitles: uniq(lots.map((l) => l.title)),
        // Find a Tender puts suitability per lot; Contracts Finder puts it once on the tender.
        suitableForSme: (tender.suitability?.sme === true || lots.some((l) => l.suitability?.sme === true)) || null,
        suitableForVcse: (tender.suitability?.vcse === true || lots.some((l) => l.suitability?.vcse === true)) || null,

        awardStatus: firstAward?.status ?? null,
        // Populated only when a multi-lot notice's awards disagree (e.g. ["active","unsuccessful"]);
        // null on every single-award/single-status notice, which is the overwhelming majority.
        awardStatuses: awardStatuses.length > 1 ? awardStatuses : null,
        awardValueAmount: awardAmount,
        awardValueCurrency: awardCurrency,
        awardValueSource,
        awardedSuppliers: uniq(suppliers.map((s) => s.name)),
        contractCount: contracts.length,
        contractDateSigned: signedDates[0] ?? null,

        documentUrls: uniq((tender.documents ?? []).map((d) => d.url)),

        ...(includeRaw ? { rawOcds: release } : {}),
    };
}

// Client-side filters. The FTS API only supports stages/updatedFrom/updatedTo server-side,
// so anything else has to be applied to the fetched page.
function matches(row) {
    // Normally redundant with the server-side stage filter (both portals apply it exactly
    // when they can), but it's the ONLY filter for FTS rows fetched unfiltered above because
    // "contract"/"implementation" was requested — see FTS_STAGES.
    // OCDS tags an amendment/update/cancellation release as "<stage>Amendment"/"<stage>Update"/
    // "<stage>Cancellation" (e.g. "tenderAmendment", "awardUpdate"), not bare "<stage>" — a plain
    // `row.stage.includes(s)` only matched the bare form, so under the default `stages: ["tender"]`
    // every Contracts Finder tender amendment was silently dropped (measured live 2026-10-18:
    // 61/368 CF tender-stage releases in a 6-week window carried "tenderAmendment" instead of
    // "tender", even though CF's own server-side `stages=tender` filter already returns them —
    // this client-side re-check was throwing back out what the portal itself had included). Match
    // on a stage-name prefix instead of exact equality so an amendment/update/cancellation of a
    // requested stage counts as that stage, same as CF's own filter already treats it.
    if (stages.length && !stages.some((s) => row.stage.some((tag) => tag.startsWith(s)))) return false;
    if (cpvCodes.length) {
        const hit = cpvPrefixes.some((prefix) => row.cpvCodes.some((have) => have.startsWith(prefix)));
        if (!hit) return false;
    }
    if (searchWords.length || keywordsAny.length) {
        const hay = [row.title, row.description, row.buyerName, row.cpvDescription, ...row.lotTitles].join(' ').normalize('NFC').toLowerCase();
        if (searchWords.length && !searchWords.every((w) => atWordStart(hay, w))) return false;
        if (keywordsAny.length && !keywordsAny.some((k) => atWordStart(hay, k))) return false;
    }
    if (buyerNameFilter && !String(row.buyerName ?? '').normalize('NFC').toLowerCase().includes(buyerNameFilter)) return false;
    if (regionFilter.length) {
        const hay = [...row.deliveryRegions, ...row.deliveryLocations].join(' ').normalize('NFC').toLowerCase();
        if (!regionFilter.some((r) => hay.includes(r))) return false;
    }
    if (minValueGbp != null && !(typeof row.valueAmount === 'number' && row.valueAmount >= minValueGbp)) return false;
    if (maxValueGbp != null && !(typeof row.valueAmount === 'number' && row.valueAmount <= maxValueGbp)) return false;
    if (openOnly) {
        if (!row.deadlineDate) return false;
        if (new Date(row.deadlineDate).getTime() <= Date.now()) return false;
    }
    return true;
}

// ---------------------------------------------------------------------------
// Watch mode: "only what is new since my last run", per saved query. Same
// design as federal-register-scraper/grants-gov-scraper/eu-ted-tenders-scraper:
// baseline (notice ids already delivered) kept in a NAMED key-value store so
// it survives across scheduled runs; the default KV store is per-run and
// would reset the baseline every time.
const WATCH_STORE = 'fetchsmith-uk-tender-watch';
const SEED_CAP = 20000; // bound a seed walk against an unfiltered/very broad query
const SEED_PAGE_CAP = 1000; // pages scanned (combined across sources) during a seed walk — well above maxPagesScanned's own 500 schema max, so seeding is never less thorough than the widest normal run could be
const WATCH_KEEP = 60000; // bound the record size; oldest ids fall off first

// updatedWithinDays is a ROLLING window (its resolved value changes every day),
// so it is deliberately excluded from the fingerprint — same trap cycles
// 297/298 found the hard way on other Actors. dateFromMs/dateToMs are only
// non-null when the buyer set an explicit bound (see parseBound above), so
// including them is safe: an explicit absolute window is a real criteria
// choice, not a moving target. searchQuery/buyerNameFilter are stored in
// their already-normalized (NFC-folded, lowercased) form since that is what
// actually drives matching, not the buyer's raw input casing.
const watchCriteria = {
    sources: [...sources].sort(),
    stages: [...stages].sort(),
    cpvCodes: [...cpvCodes].sort(),
    searchQuery,
    buyerName: buyerNameFilter,
    minValueGbp,
    maxValueGbp,
    openOnly,
    dateFromMs,
    dateToMs,
    // keywordsAny/regionFilter (cycle 415) join the fingerprint only when set, so every watch
    // baseline saved before this cycle keeps its existing key (same rule as every other
    // new-filter cycle in this fleet, e.g. ats-jobs-scraper cycle 408, steam cycle 404).
    ...(keywordsAny.length ? { keywordsAny: [...keywordsAny].sort() } : {}),
    ...(regionFilter.length ? { regionFilter: [...regionFilter].sort() } : {}),
};

// Apify KV keys allow [a-zA-Z0-9!-_.'()] only, so the label is sanitised rather than trusted directly.
function watchKeyFor(label, criteria) {
    const safe = label.toLowerCase().replace(/[^a-z0-9_.-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'default';
    const fp = createHash('sha1').update(JSON.stringify(criteria, Object.keys(criteria).sort())).digest('hex').slice(0, 10);
    return { key: `watch-${safe}-${fp}`, fingerprint: fp };
}

const watchMode = watchLabel.length > 0;
let watchStore = null;
let watchKey = null;
let watchRecord = null;
let seeding = false;
let skippedSeen = 0;
const watchSeen = new Set(); // notice ids (ocid, falling back to noticeId) already delivered under this label+fingerprint

// Ids evicted by the WATCH_KEEP cap on THIS run, and cumulatively over the life of the record.
// Set by saveWatchRecord(), so read them only after it has been awaited.
let baselineTruncated = 0;
let baselineTruncatedTotal = 0;

async function saveWatchRecord(status) {
    const ids = Array.from(watchSeen).slice(-WATCH_KEEP);
    // The slice above silently drops the OLDEST ids once the baseline passes WATCH_KEEP. Those
    // notices were already delivered and paid for, but the next run no longer recognises them and
    // will hand them over -- and charge for them -- a second time. Count it and say so.
    baselineTruncated = watchSeen.size - ids.length;
    baselineTruncatedTotal = (watchRecord.truncatedTotal ?? 0) + baselineTruncated;
    if (baselineTruncated > 0) {
        log.warning(
            `Baseline size cap reached: ${baselineTruncated.toLocaleString('en-US')} of the oldest already-delivered `
            + `notice id(s) were dropped to keep the watch record at ${WATCH_KEEP.toLocaleString('en-US')} `
            + `(${baselineTruncatedTotal.toLocaleString('en-US')} dropped in total so far). Those notices are no longer `
            + 'recognised as seen, so a later run will deliver and CHARGE for them again. Narrow the watch (a CPV code, '
            + 'a buyer name, a shorter "updatedWithinDays", one portal in "sources") so the result set stays under the cap.',
        );
    }
    await watchStore.setValue(watchKey, {
        ...watchRecord,
        label: watchLabel,
        criteria: watchCriteria,
        lastRunAt: new Date().toISOString(),
        lastRunStatus: status,
        runCount: (watchRecord.runCount ?? 0) + 1,
        seenCount: ids.length,
        seenIds: ids,
        truncatedLastRun: baselineTruncated,
        truncatedTotal: baselineTruncatedTotal,
    });
}

if (watchMode) {
    watchStore = await Actor.openKeyValueStore(WATCH_STORE);
    const { key, fingerprint } = watchKeyFor(watchLabel, watchCriteria);
    watchKey = key;
    const existing = await watchStore.getValue(key);
    if (existing && Array.isArray(existing.seenIds)) {
        watchRecord = existing;
        for (const id of existing.seenIds) watchSeen.add(String(id));
        log.info(
            `Watch mode "${watchLabel}" (${key}): baseline from ${existing.lastRunAt ?? 'an earlier run'} holds `
            + `${watchSeen.size} already-delivered notice(s). Only notices NOT in that baseline are returned and charged.`,
        );
    } else {
        watchRecord = { fingerprint, firstSeededAt: new Date().toISOString(), runCount: 0 };
        seeding = true;
        log.info(
            `Watch mode "${watchLabel}" (${key}): FIRST run for this label and filter set, so this is a baseline run. `
            + 'It records which notices already match and returns ZERO results (you are charged nothing). Run it '
            + 'again on the same label and filters — on a schedule, typically — to get only what is new since now.',
        );
    }
}

// A fixed dateTo on a WATCHED query is a dead end, the same defect class as
// eu-ted-tenders-scraper's publicationDateTo and federal-register-scraper's
// publicationDateTo. This Actor's watch is identity-only (ocid/noticeId, see watchSeen above),
// so the only thing it can ever report is a notice it has not delivered before — and dateTo is
// an upper bound on the one field that is always "now" for a brand-new notice. Measured live
// 2026-10-12 on BOTH portals, using each portal's own monotonic release counter as a proxy for
// "when did this row enter the feed": Find a Tender's 457 releases dated 2026-09-01 occupy
// notice ids 82421-82877, an exactly contiguous block, while today's live feed is at 95883 —
// not one old-dated release carries a recent id. Contracts Finder is the same shape on its
// internal release sequence (2025-06-02 -> ~847.8k, 2026-01-05 -> ~877.3k, 2026-06-01 -> ~900.0k,
// 2026-10-09 -> ~917.3k, strictly increasing with publishedDate). So FTS's `updated` and CF's
// `published` are REGISTRY-EVENT dates assigned at publication, never backdated — this gets the
// absolute phrasing (federal-register's shape), not the hedged "dominant case" wording FEC and
// nih-reporter needed for fields that genuinely can be backdated.
// Gated on watchMode alone: this Actor has no field-diff watch to also require, and new-notice
// blindness is the core watch job either way (cycle 1584's lesson).
const watchDeadDateBound = watchMode && dateToMs != null;
if (watchDeadDateBound) {
    log.warning(
        `watchLabel "${watchLabel}" is combined with a fixed dateTo (${input.dateTo}) — a dead end. That fixed `
        + 'upper bound is sent to Find a Tender as "updatedTo" and to Contracts Finder as "publishedTo", and both portals stamp those '
        + 'dates at the moment of publication — so once the real calendar date passes the cutoff, no newly '
        + 'published notice can ever satisfy the query again and this watch is permanently unable to report '
        + 'anything new, while still finishing cleanly with a reassuring "nothing new" every run.',
    );
    log.warning(
        'Drop dateTo from a watched query (dateFrom alone is safe to keep — a lower bound never goes dead, and '
        + 'leaving both out just means "the last updatedWithinDays days", which moves with time), or remove '
        + 'watchLabel if you really do want a fixed historical window instead of an ongoing watch.',
    );
}

// First FREE_PER_RUN matching records of every run are free (matches the leading
// competitor's trial hook) so a buyer can see real data shape before paying for any of it.
const FREE_PER_RUN = 25;
let pushed = 0;
let freeGiven = 0;
const isPPE = Actor.getChargingManager().getPricingInfo().isPayPerEvent;
// Lightweight digest source: only the handful of fields the markdown summary needs, not the
// full normalized row -- keeps memory flat regardless of maxResults when digestMode is off
// (the common case), since this array is never populated at all in that case.
const digestRows = [];
function recordForDigest(item) {
    if (!digestMode) return;
    digestRows.push({
        source: item.sourceName ?? item.source ?? null,
        // Keep every stage tag, not just the first — a release is routinely tagged BOTH
        // "award" and "contract" at once (verified live, cycle 2566: 6/8 FTS award-stage rows
        // in one real run carried both tags), so collapsing to stage[0] would silently drop
        // the "contract" count from the By-stage breakdown below for every such row.
        stage: Array.isArray(item.stage) ? item.stage : (item.stage ? [item.stage] : []),
        title: item.title ?? null,
        buyerName: item.buyerName ?? null,
        valueAmount: item.valueAmount ?? null,
        valueCurrency: item.valueCurrency ?? null,
        deadlineDate: item.deadlineDate ?? null,
        noticeUrl: item.noticeUrl ?? null,
    });
}
// A throw from Actor.pushData() right after a successful Actor.charge() is the live c4348 shape
// (already fixed fleet-wide on federal-register-scraper/grants-gov-scraper/court-records-scraper/
// etc.): with no try/catch here, the throw would kill the process before RUN_SUMMARY, the status
// message, the webhook or Actor.exit() ever ran -- an already-charged row lost completely unseen,
// and Apify exposes no in-run way to reverse a settled charge. Only guards the charged branch: the
// free-tier push just above and the non-PPE push below never charge, so a crash there is not the
// charged-but-lost-row risk this item targets.
let pushCrashError = null;
async function pushResult(item) {
    if (isPPE) {
        if (freeGiven < FREE_PER_RUN) {
            freeGiven += 1;
            await Actor.pushData(item); pushed += 1; recordForDigest(item);
            return pushed < maxResults;
        }
        const r = await Actor.charge({ eventName: 'result', count: 1 });
        // Both of these end the walk; only the charge limit is a cause the buyer set on the RUN
        // rather than in the input, so RUN_SUMMARY has to tell them apart.
        if (r.chargedCount === 0) { chargeLimitReached = true; return false; }
        try {
            await Actor.pushData(item); pushed += 1; recordForDigest(item);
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
    await Actor.pushData(item); pushed += 1; recordForDigest(item);
    return pushed < maxResults;
}

log.info(
    `Sources=[${sources.join(',') || 'none'}] stages=[${stages.join(',') || 'all'}] `
    + (useAbsoluteWindow
        ? `window=${isoSeconds(windowFromMs)}..${isoSeconds(windowToMs)} (absolute, overrides updatedWithinDays) `
        : `updatedWithinDays=${updatedWithinDays} `)
    + `maxResults=${maxResults}`,
);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Both portals rate-limit and answer errors with a PLAIN-TEXT body, so responseType:'json'
// must not be used — an unparsed error body would otherwise look like an empty page and end
// the run with 0 rows silently. Each source carries its own request-time window.
const RATE_WINDOW_MS = 60_000;

async function fetchPage(pageUrl, source) {
    const { requestTimes, rateMax } = source;
    for (let attempt = 1; attempt <= 4; attempt += 1) {
        if (fetchBudgetMs() <= 0) {
            // Two different stops wear the same check. Only the first is a real run-wide
            // timeout; the second means this source spent its share and the clock still has
            // room for a sibling that has not been tried yet, so the global flag must stay
            // OFF or that sibling's own stop would be mislabelled (and the run summary would
            // blame the clock for a portal outage).
            if (!timeBudgetOk()) {
                timeBudgetExceeded = true;
                source.lastError = 'run-timeout budget exceeded';
            } else {
                source.sliceExceeded = true;
                source.lastError = 'stopped early to leave run time for the other portal';
            }
            return null;
        }
        const now = Date.now();
        while (requestTimes.length && now - requestTimes[0] > RATE_WINDOW_MS) requestTimes.shift();
        if (requestTimes.length >= rateMax) {
            const waitMs = RATE_WINDOW_MS - (now - requestTimes[0]) + 500;
            // Unlike the retry sleeps below, this one must NOT be shortened to fit the budget:
            // waking early here would fire a request that breaks the portal's published rate
            // limit. If the wait no longer fits, stop this source cleanly instead.
            if (waitMs > fetchBudgetMs()) {
                if (!timeBudgetOk()) {
                    timeBudgetExceeded = true;
                    source.lastError = 'run-timeout budget exceeded';
                } else {
                    source.sliceExceeded = true;
                    source.lastError = 'stopped early to leave run time for the other portal';
                }
                return null;
            }
            log.info(`Self-throttling ${source.label} to stay under its rate limit: waiting ${Math.ceil(waitMs / 1000)}s`);
            await sleep(waitMs);
        }
        requestTimes.push(Date.now());

        let resp;
        try {
            resp = await gotScraping({
                url: pageUrl,
                responseType: 'text',
                throwHttpErrors: false,
                headers: { accept: 'application/json' },
                retry: { limit: 0 },
                timeout: { request: 45000 },
            });
        } catch (err) {
            // A network-level failure (timeout, ECONNRESET, DNS) throws instead of resolving with
            // a status code — without this catch it crashes the whole run instead of retrying like
            // a 429/5xx does, even though the same backoff is exactly as valid here.
            const waitS = attempt * 10;
            const waitMs = Math.min(waitS * 1000, Math.max(fetchBudgetMs(), 0));
            log.warning(`${source.label} request failed (${err.message}); retrying in ${Math.round(waitMs / 1000)}s (${attempt}/4).`);
            await sleep(waitMs);
            continue;
        }

        if (resp.statusCode === 429) {
            // A server Retry-After has no upper bound of its own (and this branch defaults to a
            // full 120s), so four attempts could sleep for minutes of portal-chosen time -- never
            // let it sleep past this run's own timeout. Same exposure closed on every other Actor
            // in the timeout-guard rollout.
            const retryAfter = Number(resp.headers['retry-after']) || 120;
            const waitMs = Math.min((retryAfter + 2) * 1000, Math.max(fetchBudgetMs(), 0));
            log.warning(`Rate-limited by ${source.label} (429). Waiting ${Math.round(waitMs / 1000)}s before retry ${attempt}/4.`);
            await sleep(waitMs);
            continue;
        }
        if (resp.statusCode !== 200) {
            log.warning(`${source.label} API returned ${resp.statusCode}: ${String(resp.body).slice(0, 300)}`);
            // WHY this source died, carried into RUN_SUMMARY. Without it the record could only
            // say "fts stopped early", which is the same sentence for a 500 and a bad filter.
            source.lastError = `HTTP ${resp.statusCode}: ${String(resp.body).slice(0, 120).replace(/\s+/g, ' ').trim()}`;
            return null;
        }
        let parsed;
        try {
            parsed = JSON.parse(resp.body);
        } catch {
            log.warning(`${source.label} returned a non-JSON body (${String(resp.body).slice(0, 200)})`);
            source.lastError = `non-JSON body: ${String(resp.body).slice(0, 120).replace(/\s+/g, ' ').trim()}`;
            return null;
        }
        // Contracts Finder soft-degrade (live-caught cycle 2877, reproduced 3+ times): under
        // recent load it answers with HTTP 200, a well-formed but EMPTY `releases: []`, and its
        // own echoed `uri` field silently missing the `publishedFrom` param that was actually
        // sent — indistinguishable from a genuine zero-row window except for that drop. A real
        // empty-window response still echoes `publishedFrom` in its `uri`, so a missing echo
        // alongside 0 releases is the one signal available; treat it as retry-eligible exactly
        // like a 429 (same backoff/attempt cap) instead of trusting it as a real empty page —
        // otherwise this surfaces to buyers as a confidently wrong zeroRowMessage.
        if (pageUrl.includes('publishedFrom=') && Array.isArray(parsed.releases) && parsed.releases.length === 0
            && !resp.body.includes('publishedFrom')) {
            const waitMs = Math.min(122_000, Math.max(fetchBudgetMs(), 0));
            log.warning(`${source.label} returned an empty page that dropped the publishedFrom param it sent (soft-degrade signature); waiting ${Math.round(waitMs / 1000)}s before retry ${attempt}/4.`);
            await sleep(waitMs);
            continue;
        }
        return parsed;
    }
    // Reached after 4 failed attempts from either cause — a 429 or a network-level error — so the
    // wording must not claim rate-limiting specifically.
    log.warning(`${source.label} kept rate-limiting/failing after 4 retries; stopping that source early rather than returning a partial page silently.`);
    source.lastError = 'rate-limited or unreachable after 4 retries';
    return null;
}

let page = 0;
let scanned = 0;
let filtered = 0;
// Deduped across both portals: a contract can legitimately appear on each, and OCIDs are
// portal-prefixed, so the ocid is the only key that could collide — check it as well as the id.
const seen = new Set();
// Count of releases dropped by the `seen`/isDup check below — distinct from `republished`
// (byte-identical content under a DIFFERENT ocid, see the comment on contentSeen). This one
// fires whenever a release shares an ocid ALREADY delivered this run, even when the content
// differs (e.g. a genuine value revision between successive amendments) — found live cycle
// 2230: a real Epsom & St Helier NHS renal-dialysis procurement republished 4 times in 23
// hours, 3 of them with a DIFFERENT tender.value (£1.6m then 3x £20m), so contentKey alone
// would not have caught them as "republished". Before this cycle these drops were invisible:
// not `filtered` (matches() already passed), not `republishedSuppressed` (content differs),
// not `pushed` — scanned minus every other RUN_SUMMARY field left an unexplained gap.
let supersededOlder = 0;
// Republication dedup (cycle 760). Distinct from `seen` above, which keys on ids: both portals
// routinely re-publish the SAME notice under a brand-new ocid AND a brand-new release id, so
// nothing id-based can catch it. Measured live over 374 tender-stage notices (30-day window,
// both portals): 11 rows, 2.9% of the run, were byte-identical republications a PPE buyer paid
// for — Islington shipped one notice 5 times inside 11 seconds, Dundee shipped one 5 times over
// 3 days. In 4 of the 5 groups NO field differed except the ids and the publication timestamp.
// Two deliberate narrowings, both from live data:
//  - Same source only. The 5th group was a Kent County Council notice carried by BOTH portals,
//    and those two rows differ in 16 fields (buyerId/Region/Url, delivery*, legalBasis, lots,
//    suitableForSme/Vcse, ...) — complementary, not redundant. Dropping either loses data.
//  - The description is part of the key. Buyer+title alone over-merges: East Sussex publishes
//    one notice per school-transport route under a single generic title, and those rows really
//    are distinct contracts (descriptions differ). Same lesson as remote-jobs-scraper, cycle
//    755 — a title match is not a duplicate.
const contentSeen = new Set();
let republished = 0;
const contentKey = (row) => [
    row.source, (row.title ?? '').trim().toLowerCase(), row.buyerName ?? '',
    row.valueAmount ?? '', row.deadlineDate ?? '', (row.description ?? '').trim(),
].join('\0');
const perSource = {};
let keepGoing = true;

// ---------------------------------------------------------------------------
// Completeness contract (cycle 651), same shape as sam-gov-opportunities-scraper /
// nih-reporter-scraper / clinicaltrials-scraper: a RUN_SUMMARY key-value record, a status
// message, and the same object on the webhook payload.
//
// This Actor's version of the defect was worse than the fleet's because it merges TWO portals.
// `fetchPage` returns null on a 4xx/5xx, a non-JSON body, or four failed retries; `fillBuffer`
// then drops that cursor and the run carries on with the OTHER portal, ends SUCCEEDED, and the
// final log line reads "Find a Tender: 0, Contracts Finder: 47". Find a Tender is a genuinely
// thin feed (~5 tender-stage notices/day, re-measured cycle 4232), so "0" is a completely ordinary number — a dead
// portal and an empty portal were indistinguishable, in the log and in the dataset alike. The
// shared `page < effectivePageCap` budget and `maxResults` end the walk just as quietly.
//
// Neither portal declares a match count (both are pure cursor walks over `links.next` — no
// totalElements/hitCount anywhere in the OCDS package, verified live), so there is no "N of M"
// to report. The completeness question here is per-source and binary: did this source's walk
// reach its natural end (`links.next` absent), or did something stop it early?
let complete = true;
let incompleteReason = null;
let incompleteDetail = null;
let chargeLimitReached = false;

// First cause wins: a walk that lost a portal and THEN also hit maxResults must keep reporting
// the dead portal — that is the cause the buyer can act on.
function markIncomplete(reason, detail = null) {
    if (!complete) return;
    complete = false;
    incompleteReason = reason;
    incompleteDetail = detail;
}

if (!sources.length) {
    log.warning('No valid "sources" selected — pick "fts" (Find a Tender), "cf" (Contracts Finder), or both.');
    markIncomplete('no-sources', 'the "sources" input selected neither "fts" nor "cf", so nothing was searched');
}

// Row-level round-robin across sources, not page-level. A single Find a Tender page already
// returns up to 100 releases — with both sources on and a small maxResults (the common case),
// draining FTS's first page before ever fetching Contracts Finder meant a "both sources" run
// could come back 100% FTS with no CF rows at all, since FTS is the thinner feed
// (~5 tender-stage notices/day vs CF's ~7 tender + ~80 award, re-measured cycle 4232; the gap
// is wide on award-stage runs and only ~1.2x on tender-only ones, so round-robin matters most
// on the former and is harmless on the latter). Buffer each source's current page and
// pop one release at a time round-robin, only fetching a source's next page when its buffer
// empties, so both sources contribute from the very first pushed rows.
const cursors = sources.map((key) => ({
    key,
    source: SOURCES[key],
    url: SOURCES[key].buildUrl(),
    buffer: [],
    pushed: 0,
    done: false,
    // Per-source completeness state. `exhausted` means this portal answered until it ran out of
    // `links.next` — the only state in which "0 notices" honestly means "this portal has none".
    pages: 0,
    scanned: 0,
    exhausted: false,
    failed: false,
    // Span of release dates actually seen on this cursor, tracked across every page fetched
    // (not just the current buffer) so a cursor drop can be checked against the requested
    // window before being trusted as real exhaustion. See the suspectEarlyStop check below.
    oldestMs: Infinity,
    newestMs: -Infinity,
    suspectEarlyStop: false,
}));
for (const c of cursors) log.info(`${c.source.label}: ${c.url}`);

// During a seed walk the loop is bounded by SEED_CAP/SEED_PAGE_CAP, not the buyer's
// own maxPagesScanned — see the watch-mode block above for why (a baseline that
// stopped early would report every notice past the stopping point as "new" on
// the first incremental run, the cycle 297/298 trap).
const effectivePageCap = seeding ? Math.max(maxPagesScanned, SEED_PAGE_CAP) : maxPagesScanned;

async function fillBuffer(c) {
    while (!c.buffer.length && c.url && page < effectivePageCap) {
        const body = await fetchPage(c.url, c.source);
        if (!body) {
            // The run does NOT abort — the other portal's rows are real and already charged —
            // but this portal's contribution is now unknown, not zero.
            c.failed = true;
            c.url = null;
            // A clock-caused stop must not be reported as the PORTAL failing: the advice a buyer
            // can act on is "raise the run timeout / narrow the query", not "the portal is down".
            if (c.source.sliceExceeded) {
                // Not the run clock and not (necessarily) a dead portal: this source was cut
                // off deliberately so an untouched sibling could still be fetched. Say so, or a
                // buyer reads "ran out of time" and raises a timeout that was never the limit.
                markIncomplete(
                    'source-time-share',
                    `${c.source.label} was slow or unreachable and was stopped after ${c.pages} page(s) so the other `
                    + `portal could still be searched (${c.source.lastError ?? 'unknown error'}); its notices are missing `
                    + `from this run, and "0 from ${c.source.label}" here does NOT mean it had none — re-run with `
                    + `sources:["${c.key}"] alone, or raise the run timeout, to give it the whole budget`,
                );
            } else if (timeBudgetExceeded) {
                markIncomplete(
                    'time-budget',
                    `the run ran out of time after ${c.pages} page(s) with ${c.source.label} still paging; `
                    + `its remaining notices are missing from this run, and "0 from ${c.source.label}" here does NOT mean `
                    + 'it had none — raise the run timeout or narrow the query (fewer stages, a shorter window)',
                );
            } else {
                markIncomplete(
                    'source-failed',
                    `${c.source.label} stopped answering after ${c.pages} page(s) (${c.source.lastError ?? 'unknown error'}); `
                    + `its notices are missing from this run, and "0 from ${c.source.label}" here does NOT mean it had none`,
                );
            }
            break;
        }
        const releases = body.releases ?? [];
        page += 1;
        c.pages += 1;
        scanned += releases.length;
        c.scanned += releases.length;
        for (const r of releases) {
            const t = r.date ? Date.parse(r.date) : NaN;
            if (!Number.isNaN(t)) {
                if (t < c.oldestMs) c.oldestMs = t;
                if (t > c.newestMs) c.newestMs = t;
            }
        }
        log.info(`${c.source.label} page ${page}: scanned ${releases.length} releases (${scanned} total so far)`);
        c.url = body.links?.next ?? null;
        // Natural end of this portal's walk: no cursor left to follow. Recorded before the
        // empty-page break so a final empty page still counts as exhausted, not as a stop.
        //
        // NOT trusted blindly — Contracts Finder's award stage drops `links.next` after EXACTLY
        // 500 rows (5 pages) and returns an IDENTICAL narrow slab regardless of whether 7 or 21
        // days were requested (live-measured cycle 3560: the same 21-day window re-sliced as
        // [21d..14d] yielded 581 further, zero-overlap ocids past the point this "exhaustion"
        // stopped at). The 500-row count alone is brittle as a signal (a feed that is genuinely
        // exhausted could coincidentally land on a multiple of 500), so it is combined with the
        // one check that actually tells the two cases apart: whether the dates we were handed
        // reach back anywhere near the requested lower bound. A feed that really ran out returns
        // rows spanning close to the full window; one Contracts Finder cut off keeps returning
        // the same few newest days no matter how far back the window asked.
        if (!c.url) {
            const requestedSpanMs = windowToMs - windowFromMs;
            const deliveredSpanMs = Number.isFinite(c.oldestMs) && Number.isFinite(c.newestMs)
                ? c.newestMs - c.oldestMs : null;
            const suspectEarlyStop = c.scanned > 0 && c.scanned % 500 === 0
                && requestedSpanMs > 0 && deliveredSpanMs != null
                && deliveredSpanMs < requestedSpanMs * 0.9;
            if (suspectEarlyStop) {
                c.suspectEarlyStop = true;
                markIncomplete(
                    'source-early-stop',
                    `${c.source.label} stopped paging after exactly ${c.scanned} record(s) with no cursor left, but the `
                    + `dates it returned (${new Date(c.oldestMs).toISOString().slice(0, 10)}..`
                    + `${new Date(c.newestMs).toISOString().slice(0, 10)}) cover far less than the requested window `
                    + `(${new Date(windowFromMs).toISOString().slice(0, 10)}..${new Date(windowToMs).toISOString().slice(0, 10)}); `
                    + `this looks like a premature stop, not real exhaustion — "0 from ${c.source.label}" (or a short `
                    + `count) here does NOT mean the window is empty. Narrow updatedWithinDays/dateFrom/dateTo into `
                    + `smaller slices and re-run each with sources:["${c.key}"] to recover the rest`,
                );
            } else {
                c.exhausted = true;
            }
        }
        if (!releases.length) break;
        c.buffer = releases;
    }
    // Ran out of the shared page budget with a cursor still to follow — more notices exist and
    // this run will not see them.
    if (!c.buffer.length && c.url && page >= effectivePageCap) {
        markIncomplete(
            'page-cap',
            `the ${effectivePageCap}-page scan budget (maxPagesScanned) ran out with ${c.source.label} still paging`,
        );
    }
    if (!c.buffer.length) c.done = true;
}

while (keepGoing && cursors.some((c) => !c.done) && (seeding ? watchSeen.size < SEED_CAP : pushed < maxResults)) {
    for (const c of cursors) {
        if (c.done || !keepGoing) continue;
        if (seeding ? watchSeen.size >= SEED_CAP : pushed >= maxResults) continue;
        // Recomputed per call, not once: as soon as a sibling lands its first page it stops
        // being "untried" and the reserve shrinks to 0, handing the remainder back.
        if (!c.buffer.length) { setSiblingReserve(cursors, c); await fillBuffer(c); siblingReserveMs = 0; }
        if (c.done || !c.buffer.length) continue;

        const release = c.buffer.shift();
        const row = normalize(release, c.source, includeRawOcds);
        if (!matches(row)) { filtered += 1; continue; }

        // The same OCID can be re-published (amendments); keep the first (newest) copy only.
        // Checked AFTER matches(), not before: registering the ocid/id here regardless of
        // whether this release matched used to let a non-matching release for an ocid "claim"
        // it and block a later, actually-matching release of the SAME ocid from ever being
        // seen — exactly what happened to every amended tender notice before the stage-prefix
        // fix above, and would still happen to any procurement where the newest release fails
        // some OTHER filter (cpvCodes, minValueGbp, ...) while an earlier release for the same
        // ocid would have matched.
        const key2 = release.id ?? release.ocid;
        const isDup = (key2 && seen.has(key2)) || (release.ocid && seen.has(release.ocid));
        if (key2) seen.add(key2);
        if (release.ocid) seen.add(release.ocid);
        if (isDup) { supersededOlder += 1; continue; }

        // Keep the first copy the walk reaches, which is the newest (both portals page
        // newest-first), and never charge for the rest.
        const ck = contentKey(row);
        if (contentSeen.has(ck)) { republished += 1; continue; }
        contentSeen.add(ck);

        // Per-publication id, not ocid: neither portal ever mutates a published release in
        // place (verified live, cycle 359) — an award or amendment always ships as a NEW
        // release id under the SAME ocid as the original tender notice. Keying watch identity
        // on ocid (the pre-cycle-359 behaviour) meant that once a procurement's tender notice
        // had been delivered once, every later award/update/amendment notice sharing that ocid
        // was silently swallowed forever, since its ocid already looked "seen". noticeId is
        // per-publication, so each new release event is correctly treated as new — matching
        // eu-ted-tenders-scraper's precedent (keyed on publication-number, not procedure-id).
        const watchId = watchMode ? (row.noticeId ?? row.ocid) : null;
        if (watchMode && !seeding && watchId && watchSeen.has(watchId)) {
            skippedSeen += 1;
            continue;
        }
        if (seeding) {
            if (watchId) watchSeen.add(watchId);
            continue;
        }
        const beforePush = pushed;
        keepGoing = await pushResult(row);
        // Only counted as delivered for this source when the push actually succeeded: a
        // charge-limit stop or a push crash returns false WITHOUT incrementing `pushed`, and
        // counting it anyway overstates perSource/RUN_SUMMARY's per-portal `delivered` by exactly
        // the rows this run never handed over (the same FIFTH-TRAP shape found live on
        // shopify-products-scraper, cycle 4415).
        if (pushed > beforePush) c.pushed += 1;
        // Recorded as delivered only after the charge actually succeeded — anything
        // dropped by maxResults or a charge limit stays "new" for the next run.
        if (watchMode && watchId && pushed > beforePush) watchSeen.add(watchId);
    }
}
log.info(`Pushed ${pushed}/${maxResults}, filtered out ${filtered}, suppressed ${republished} republication(s) and ${supersededOlder} older same-procurement release(s), after ${page} page(s) scanned.`);
for (const c of cursors) perSource[c.key] = c.pushed;

// Stop causes that can only be judged once the walk is over. A cursor that still has buffered
// releases or a `links.next` to follow is a portal with more notices we never delivered.
//
// `exhausted` deliberately does NOT suppress this. The two flags answer different questions:
// `exhausted` is "did we read this portal's feed to its end", which is what makes a per-source
// `delivered: 0` trustworthy; this check is "did the buyer get every matching notice". Both
// portals routinely fit a short window in one page, so a run can read both feeds to the end and
// STILL be 30 notices short because maxResults cut it off — caught by live run H4J3c67eIEWyYKd33,
// which read all 42 available notices, delivered 12, and reported itself complete. The offline
// fixture could not catch it (its row count was below maxResults, so the buffers drained).
const stoppedShort = cursors.filter((c) => !c.failed && (c.buffer.length || c.url));
// Only meaningful when every source ran out of pages: then nothing is left unread upstream and
// the leftover buffers are the exact count of matching notices the run did not hand over.
const undelivered = cursors.every((c) => c.exhausted || c.failed)
    ? cursors.reduce((n, c) => n + c.buffer.length, 0)
    : null;
if (stoppedShort.length) {
    const rest = stoppedShort.map((c) => c.source.label).join(' and ');
    const short = undelivered ? `; ${undelivered} already-fetched matching notice(s) were not delivered` : '';
    if (chargeLimitReached) {
        markIncomplete('charge-limit', `the run's pay-per-event charge limit was reached with ${rest} still to read${short}`);
    } else if (seeding && watchSeen.size >= SEED_CAP) {
        markIncomplete('seed-cap', `the baseline stopped at the ${SEED_CAP}-notice cap with ${rest} still to read${short}`);
    } else if (!seeding && pushed >= maxResults) {
        markIncomplete('max-results', `maxResults=${maxResults} was reached with ${rest} still to read${short}`);
    } else {
        // No known bound fired but a cursor survived the loop — should be unreachable; say so
        // rather than letting it report as complete.
        markIncomplete('stopped-early', `the walk ended with ${rest} still to read${short} for no recorded reason`);
    }
}

// Deliberately bypasses markIncomplete()'s first-write-wins guard rather than calling it: a push
// crash can arrive AFTER an earlier same-walk cause already set incompleteReason (e.g. a sibling
// cursor's fillBuffer failure, or the `stoppedShort` block just above) -- a charged-but-lost row
// outranks every other cause this run could report, however it was discovered, so this one
// overwrites unconditionally. (pushCrashError only ever sets where pushResult runs, i.e. never
// during seeding -- see the `if (seeding) { ...; continue; }` branch above -- so it cannot
// collide with the seedFailure path computed just below.)
if (pushCrashError) {
    complete = false;
    incompleteReason = 'upstream-error';
    incompleteDetail = pushCrashError;
}

// A seed walk that lost a portal mid-way is not a smaller baseline, it is a WRONG one: every
// notice past the failure point would read as "new" (and be charged) on the first incremental
// run. `page-cap`/`seed-cap` are deliberately excluded -- those are the buyer's own query/budget
// being too broad, already surfaced in RUN_SUMMARY, and a capped-but-real baseline is still
// strictly better than none. Seeding never charges, so refusing to save costs nothing but a re-run.
//
// `time-budget` belongs with `source-failed`, NOT with the caps: the buyer picks a page/seed cap
// deliberately and the walk stops at a spot they chose, whereas the clock cuts the walk at an
// arbitrary, run-to-run-varying point. Saving that is the cycle 297/298 trap with extra noise.
const SEED_FATAL_REASONS = new Set(['source-failed', 'time-budget']);
const seedFailure = seeding && SEED_FATAL_REASONS.has(incompleteReason) ? incompleteDetail : null;

if (watchMode && seedFailure) {
    log.warning(
        `Baseline walk for watch label "${watchLabel}" was cut short (${seedFailure}), so NO baseline was saved. `
        + 'Re-run with the same watchLabel to seed again once the portal is answering -- saving a truncated baseline '
        + 'would make every notice past the failure point look "new" (and billable) on the first incremental run.',
    );
} else if (watchMode) {
    await saveWatchRecord(seeding ? 'seeded' : 'incremental');
    // Computed only AFTER saveWatchRecord() has run -- it is the call that sets baselineTruncated.
    const truncationNote = () => (baselineTruncated > 0
        ? ` WARNING: ${baselineTruncated.toLocaleString('en-US')} of the oldest seen id(s) were dropped at the `
          + `${WATCH_KEEP.toLocaleString('en-US')}-notice baseline cap, so they will be delivered and charged again. `
          + 'Narrow the watch filters.'
        : '');
    if (seeding) {
        log.info(
            `Baseline saved for watch label "${watchLabel}": ${watchSeen.size} notice(s) recorded as already-seen, `
            + '0 results returned, 0 charged. The next run on this label and these filters returns only new notices.'
            + (watchSeen.size >= SEED_CAP
                ? ` NOTE: the baseline stopped at the ${SEED_CAP}-notice cap. Narrow the query (a CPV code, a buyer `
                + 'name, a shorter date window) so the whole result set fits, or the first incremental run will '
                + 'report notices past the cap as new.'
                : '')
            + truncationNote(),
        );
    } else {
        log.info(
            `Watch label "${watchLabel}": ${pushed} new notice(s) since the last run `
            + `(${skippedSeen} already-delivered notice(s) skipped, uncharged); baseline now holds ${watchSeen.size}.`
            + truncationNote(),
        );
    }
}

// Built once and reused below for `setStatusMessage` -- until this fix these were log-only, so a
// run that is COMPLETE (both portals' feeds exhausted, no cap, no upstream failure) with zero
// matches fell through the `!complete`/`baselineTruncated` checks further down and reached the
// console as a plain green SUCCEEDED run with `statusMessage: null`, same bug class fixed on
// trademark-search-scraper (cycle 1752) and court-records-scraper (cycle 1753). Live-reproduced
// before this fix: searchQuery "zzyzxqplonknonexistentfetchsmithtest1987" (every filter valid)
// finished SUCCEEDED, scanned 92/filtered 88, dataset empty, statusMessage null, RUN_SUMMARY
// complete:true/delivered:0 -- exactly this branch.
//
// Apify silently truncates `statusMessage` at exactly 500 characters, cutting from the end
// (found cycle 1760; closed on grants-gov-scraper 0.1.67, fda-recall-scraper 0.1.68,
// clinicaltrials-scraper 0.1.71). The plain-no-match text below rendered 702-1213 chars in every
// variant and shipped CUT: live run 4bJtydJqIPNB7F2gp (cycle 1764) ended mid-clause at
// "...a trailing-zero code like 72000000 is matched as a" -- causes (3), (4) and (5) were lost
// silently. So the log keeps the full checklist and the status message gets its own SEPARATE
// compact rendering of the same causes in the same order, written to fit whole rather than
// relying on the clamp (a clamped message is still non-null and still loses its tail).
// `watchLabel` has no schema maxLength, so the clamp stays as a backstop for that branch.
// `suffix` is RESERVED out of the 500-char budget rather than appended after clamping (cycle
// 2432, pattern from sec-insider-trades-scraper cycle 2428). The one suffix passed here is
// blankDropNote(), the disclosure that part of what the buyer typed was ignored -- and it was
// previously appended OUTSIDE the clamp on every branch, so the platform ate it with no marker.
// Measured worst cases before this fix: the no-match zeroRowMessage (490 chars, already at the
// clamp ceiling) plus a 3-field note (166) rendered 656, and the `!complete` branch -- which had
// no clamp at all -- rendered 598 on a source-failed seeding run. Both shipped cut at exactly 500
// with the note gone. The log keeps the full, unclamped text either way.
// (`STATUS_MESSAGE_MAX`/`clampStatusMessage` now declared near the top of the file -- the
// textFilterInput Actor.fail() guard above needs it long before this point would exist.)
let zeroRowMessage = null;
// `pushCrashError === null` guard: with a charged row lost, `pushed === 0` is not an empty result
// set, and every branch below would assert something false to the buyer ("No notices matched",
// "nothing new") about a run that actually lost a paid-for row. The `!complete` status-message
// branch further down already wins over `zeroRowMessage` once the override above fires, but the
// log.warning calls in here run regardless, so the guard belongs here too.
if (pushCrashError === null && pushed === 0 && !seeding) {
    if (cursors.some((c) => c.suspectEarlyStop)) {
        // Same reasoning as the timeBudgetExceeded branch just below: a suspect-early-stop
        // cursor already calls markIncomplete in fillBuffer, so this is always `!complete` and
        // gets its real status message from that branch -- this stays a log-only detail, and
        // deliberately does NOT fall into the generic "No notices matched" checklist, which
        // would blame filters that were never actually the cause.
        log.warning(
            '0 notices delivered, but at least one source looked like a premature stop rather than a genuine '
            + 'empty window -- do not change your filters on the strength of this run. See RUN_SUMMARY/the '
            + 'status message for which source and what to do.',
        );
    } else if (timeBudgetExceeded) {
        // Every path that sets timeBudgetExceeded also fails a cursor and calls markIncomplete
        // (see fillBuffer), so this case is always `!complete` and already gets a status message
        // from that branch below -- no zeroRowMessage needed here, this stays a log-only detail.
        // Neither of the two diagnostics below can be told the truth on a clock-cut run: the
        // filter checklist blames inputs the run never actually tested, and the watch-mode line
        // ("that is the expected result most of the time") would reassure a buyer that their
        // watch is healthy when it never finished looking. Say what really happened instead.
        log.warning(
            `0 notices delivered because the run ran out of time, NOT because nothing matched — `
            + `only ${scanned} release(s) over ${page} page(s) were read before the clock stopped the walk. `
            + 'Do not change your filters on the strength of this run: raise the run timeout, or narrow the '
            + 'query (fewer stages, a shorter updatedWithinDays, one source), and re-run. See RUN_SUMMARY.',
        );
    } else if (watchMode) {
        // 191 chars on a normal label, but `watchLabel` has no schema maxLength -- a 400-char
        // label renders 582 and would be cut by the platform, so clamp this one on a word
        // boundary instead. The log always keeps the full, unclamped text.
        const watchFull = `Nothing new for watch label "${watchLabel}" since its last run — all ${skippedSeen} matching notice(s) `
            + 'had already been delivered. That is the expected result most of the time; you were charged for nothing.';
        zeroRowMessage = clampStatusMessage(watchFull);
        log.warning(watchFull);
    } else {
        const malformedCpvNote = malformedCpvCodes.length
            ? `cpvCodes value(s) ${malformedCpvCodes.map((c) => `"${c}"`).join(', ')} are not 8-digit CPV codes and `
              + 'were excluded from matching — if that left no valid cpvCodes value at all, that alone would explain '
              + '0 results. Fix them to exactly 8 digits, then re-check the other causes below if it still matches '
              + 'nothing. '
            : '';
        // Cause (1) names whichever text filter the buyer actually set. `keywordsAny` can be the
        // SOLE reason a run returns 0 rows (matches() rejects a row when no phrase hits), so the
        // old searchQuery-only wording pointed a keywordsAny-only run at an input it never set.
        // The field list must stay in sync with the matches() haystack -- "CPV description" is in
        // it (populated on every row from both portals, verified live cycle 1544) and was missing
        // here, though README and input_schema both listed it correctly.
        const TEXT_FIELDS = 'the title, description, buyer name, CPV description or lot titles';
        const WORD_START = 'each matched from a word start (so "ware" will not find "software")';
        let textFilterCause;
        if (searchWords.length && keywordsAny.length) {
            textFilterCause = `the text filters are too specific — EVERY "searchQuery" word AND at least one `
                + `"keywordsAny" phrase must appear in ${TEXT_FIELDS}, ${WORD_START}; drop one of the two filters `
                + 'to see which is doing the excluding.';
        } else if (searchWords.length) {
            textFilterCause = `"searchQuery" is too specific — every word must appear in ${TEXT_FIELDS}, `
                + `${WORD_START}; try one word, or a shorter stem.`;
        } else if (keywordsAny.length) {
            textFilterCause = `"keywordsAny" matched nothing — at least one phrase must appear in ${TEXT_FIELDS}, `
                + `${WORD_START} and each phrase matched as a whole unit (so "IT support" needs those two words `
                + 'adjacent); try a shorter phrase, or add more alternatives.';
        } else {
            textFilterCause = 'no text filter ("searchQuery"/"keywordsAny") was set, so that is not the cause here.';
        }
        // Cause (6), added cycle 4262 (varied_test): `buyerName`/`regions`/`minValueGbp`/
        // `maxValueGbp` are ALL client-side AND-gates (matches(), main.js:610-616) with no OR
        // fallback and no mention anywhere in this checklist, even though any one of them alone
        // can be the sole reason for 0 rows exactly like a text filter can. Live-reproduced
        // (run 8lQteYUOMA2JWUtDw, cycle 4262): sources:["cf"], stages:["award"], a 3-day window
        // that genuinely held 251 Contracts Finder award notices (scanned 251, exhausted:true,
        // 0 failures) with minValueGbp/regions/buyerName set to values that match nothing —
        // filtered 251/251, and the live statusMessage ran through causes (1)-(5) blaming text
        // filters, cpvCodes, openOnly, updatedWithinDays and sources, none of which the run had
        // even set — the one real cause was never named.
        const activeValueFilterParts = [];
        if (buyerNameFilter) activeValueFilterParts.push(`"buyerName" ("${buyerNameFilter}") must appear in the buyer's name`);
        if (regionFilter.length) activeValueFilterParts.push(`"regions" (${regionFilter.join(' / ')}) must appear in the delivery region or location`);
        if (minValueGbp != null || maxValueGbp != null) {
            const lo = minValueGbp != null ? `>= £${minValueGbp.toLocaleString()}` : null;
            const hi = maxValueGbp != null ? `<= £${maxValueGbp.toLocaleString()}` : null;
            activeValueFilterParts.push(`the contract value must be ${[lo, hi].filter(Boolean).join(' and ')}`);
        }
        const valueFilterCause = activeValueFilterParts.length
            ? `${activeValueFilterParts.join('; ')} — a notice failing any one of these is dropped with no other explanation.`
            : '"buyerName"/"regions"/"minValueGbp"/"maxValueGbp" were not set, so none of those is the cause here.';
        log.warning(
            `No notices matched. ${malformedCpvNote}Scanned ${scanned} releases over ${page} page(s) and filtered out `
            + `${filtered}. Most common causes, in order: (1) ${textFilterCause} (2) "cpvCodes" does not match — both `
            + 'portals use 8-digit CPV codes and a trailing-zero code like 72000000 is matched as a prefix (72...). '
            + '(3) "openOnly" is true but the notices found are award notices, which have no future deadline — set '
            + '"stages" to ["tender"]. (4) "updatedWithinDays" is too short. (5) "sources" excludes the portal your '
            + 'notices are on — Find a Tender is above-threshold only and is a thin feed; Contracts Finder carries the '
            + 'much larger sub-threshold flow, but that lead is in AWARD notices (~80/day vs Find a Tender\'s ~5 '
            + 'tender-stage/day): at the TENDER stage Contracts Finder runs only ~1.2x Find a Tender (~7/day), so '
            + 'adding "cf" to a tender-only search widens the net modestly, not hugely. (6) ' + valueFilterCause
            + ' Filtered rows are never charged.',
        );
        // Compact rendering for the status message: the same causes in the same order, written
        // to fit whole under the 500-char cap. Measured in `node` across all 10 variants before
        // pushing (the cycle 1760/1761 rule -- two earlier "compact" rewrites in this fleet still
        // measured 504-569 and would not have fixed the bug): worst case 491 chars, at
        // pathological scanned/filtered/page counters. Mirrors `textFilterCause` above; keep the
        // two in sync, and re-measure here on any wording change.
        const FIELDS_SHORT = 'title/description/buyer/CPV desc/lots';
        let textCauseShort;
        if (searchWords.length && keywordsAny.length) {
            textCauseShort = `"searchQuery" (all words) AND "keywordsAny" (one phrase) must BOTH hit ${FIELDS_SHORT}; `
                + 'drop one of the two.';
        } else if (searchWords.length) {
            textCauseShort = `"searchQuery" too specific — every word must hit ${FIELDS_SHORT}, matched from a word start.`;
        } else if (keywordsAny.length) {
            textCauseShort = `"keywordsAny" missed — one phrase must hit ${FIELDS_SHORT} as adjacent whole words; `
                + 'try a shorter phrase.';
        } else {
            textCauseShort = 'no text filter was set, so that is not the cause here.';
        }
        if (malformedCpvCodes.length) {
            // A malformed CPV code is almost always THE cause, and the code list is caller-sized
            // (40 codes rendered 281 chars of note alone), so this variant leads with it and
            // sends the rest of the checklist to the log rather than shipping a five-cause
            // message the platform would cut. The example code is sliced: `cpvCodes` entries have
            // no schema maxLength, so one pathological value could otherwise overflow on its own.
            zeroRowMessage = `No notices matched. ${malformedCpvCodes.length} "cpvCodes" value(s) (e.g. `
                + `"${malformedCpvCodes[0].slice(0, 20)}") are not 8-digit CPV codes and were excluded from matching `
                + '— if that left no valid "cpvCodes" value, that alone explains 0 results. Fix them to exactly 8 '
                + `digits and re-run. Scanned ${scanned}, filtered out ${filtered} over ${page} page(s). The log `
                + 'lists every bad code and the other causes to check.';
        } else if (activeValueFilterParts.length) {
            // Same "lead with the likely cause, defer the rest to the log" shape as the
            // malformedCpvCodes branch just above, added cycle 4262 for the same reason: trying
            // to fold `buyerName`/`regions`/min-maxValueGbp into the generic 6-cause checklist
            // below blows the 500-char cap in the worst case (measured up to 560 chars combining
            // a text-filter cause with a value-filter one) and a combinatorial per-variant rewrite
            // of that checklist was not worth it when this filter group is, like a malformed CPV
            // code, usually THE cause on its own. Worst-case length measured in node across all 7
            // non-empty combinations of buyer/region/value-range before shipping: 353 chars.
            const parts = [];
            if (buyerNameFilter) parts.push('"buyerName"');
            if (regionFilter.length) parts.push('"regions"');
            if (minValueGbp != null || maxValueGbp != null) parts.push('the value range');
            const isAre = parts.length > 1 ? 'are' : 'is';
            const oneOfThem = parts.length > 1 ? 'one of them' : 'it';
            zeroRowMessage = `No notices matched. You set ${parts.join('/')}, which ${isAre} strict filter(s) with `
                + `no fallback — a notice failing any one of them is dropped even if everything else matches. `
                + `Scanned ${scanned}, filtered ${filtered} over ${page} page(s). Drop ${oneOfThem} to confirm, or `
                + 'check buyer-name/region spelling and GBP units. See the log for the full checklist.';
        } else {
            zeroRowMessage = `No notices matched: ${scanned} scanned, ${filtered} filtered. Causes: (1) `
                + `${textCauseShort} (2) "cpvCodes" must be 8 digits; 72000000 matches as prefix 72... `
                + '(3) "openOnly" hides award notices — use "stages":["tender"]. (4) "updatedWithinDays" too short. '
                + '(5) "sources" excludes the portal — Find a Tender is above-threshold only; Contracts Finder has '
                + 'the sub-threshold flow. See the log.';
        }
        zeroRowMessage = clampStatusMessage(zeroRowMessage);
    }
}

log.info(
    `Done. Scanned ${scanned} releases over ${page} page(s), pushed ${pushed} `
    + `(${sources.map((s) => `${SOURCES[s].label}: ${perSource[s] ?? 0}`).join(', ')}).`,
);

// ---------------------------------------------------------------------------
// RUN_SUMMARY: this run's completeness, in a form a pipeline can read. Fetch with
//   GET /v2/actor-runs/<runId>/key-value-store/records/RUN_SUMMARY
// which needs no webhook. `complete` is deliberately kept out of the run STATUS: a run can be
// SUCCEEDED and short at the same time, and that pair is exactly what this record exists for.
// `sources` is per-portal on purpose — a fleet-standard single `complete` flag would still leave
// "which of the two portals is this number missing?" unanswered.
const runSummary = {
    mode: watchMode ? (seeding ? 'watch-seed' : 'watch-incremental') : 'search',
    // Neither portal publishes a match count, so there is no declaredMatches field here. Present
    // and null would read as "we asked and got nothing"; absent says "this API cannot be asked".
    sources: Object.fromEntries(cursors.map((c) => [c.key, {
        label: c.source.label,
        pages: c.pages,
        scanned: c.scanned,
        delivered: c.pushed,
        // TRUE only if this portal answered until it ran out of `links.next`. When it is false,
        // `delivered: 0` means "unknown", not "this portal had nothing".
        exhausted: c.exhausted,
        failed: c.failed,
        // TRUE when the cursor was dropped by the portal but the dates returned did not reach
        // back near the requested window -- a likely premature stop, not real exhaustion. See
        // the suspectEarlyStop check in fillBuffer. `exhausted` is always false when this is true.
        suspectEarlyStop: c.suspectEarlyStop,
        // TRUE when this source was cut off to protect a sibling's share of the run budget
        // (cycle 2815), which is a different triage story from a portal that genuinely died:
        // the data is probably still there, this run just did not have time to reach it.
        sliceExceeded: c.source.sliceExceeded === true,
        lastError: c.source.lastError ?? null,
    }])),
    sourcesRequested: sources,
    sourcesFailed: cursors.filter((c) => c.failed).map((c) => c.key),
    scanned,
    delivered: pushed,
    filteredOut: filtered,
    // Byte-identical re-publications of a notice already delivered in this run (same portal),
    // suppressed so they are not charged. See the contentKey comment above.
    republishedSuppressed: republished,
    // Older releases of a procurement ALREADY delivered this run under the same ocid, dropped
    // even when their content differs (an amendment that changed the value/description, not
    // just a byte-identical re-publish) — see the `supersededOlder` comment above `seen`.
    // scanned == delivered + filteredOut + republishedSuppressed + supersededOlderReleases now
    // holds with no unaccounted gap; before this field existed it did not.
    supersededOlderReleases: supersededOlder,
    pages: page,
    pageCap: effectivePageCap,
    // Matching notices that were fetched but never handed over (maxResults/charge limit cut the
    // run short). `null` means at least one portal still had pages left, so no total is knowable.
    undelivered,
    complete,
    incompleteReason,
    incompleteDetail,
    maxResults,
    chargeLimitReached,
    freeRowsGiven: freeGiven,
    watchLabel: watchMode ? watchLabel : null,
    watchSeeding: watchMode ? seeding : null,
    baselineSize: watchMode ? watchSeen.size : null,
    // Already-delivered ids evicted by the WATCH_KEEP cap: this run, and cumulatively. Anything
    // above 0 means a later run will re-deliver and re-charge those notices.
    baselineTruncated: watchMode ? baselineTruncated : null,
    baselineTruncatedTotal: watchMode ? baselineTruncatedTotal : null,
    skippedSeen: watchMode && !seeding ? skippedSeen : null,
    // true means this watch is pinned behind a fixed dateTo upper bound and will go (or already
    // is) permanently blind to newly published notices -- see the watchDeadDateBound warning.
    watchDeadDateBound: watchMode ? watchDeadDateBound : null,
    // Non-empty only when "stages" included "contract" and/or "implementation" -- see the
    // CF_BLIND_STAGES warning above. Contracts Finder's OCDS feed never tags a release either
    // way, so these values can only ever be matched via Find a Tender.
    cfBlindStagesRequested: cfBlindStages.length ? cfBlindStages : null,
    // Non-empty means one or more cpvCodes values are not 8 digits and were excluded from
    // matching -- see the malformedCpvCodes comment above cpvPrefixes.
    malformedCpvCodes: malformedCpvCodes.length ? malformedCpvCodes : null,
    // Non-empty means some (not all -- all would have failed the run pre-charge) entries in a list
    // filter were blank/whitespace-only and were ignored; the surviving values were still applied.
    blankFilterEntriesDropped: Object.keys(blankFilterEntriesDropped).length ? blankFilterEntriesDropped : null,
    // true only when digestMode was requested AND at least one notice was delivered (the only
    // case that writes the DIGEST key-value record and charges the one-off digest event below).
    digestWritten: digestMode && pushed > 0,
};
await Actor.setValue('RUN_SUMMARY', runSummary);

// Digest: a markdown summary document for buyers who want something human-readable without
// pulling the dataset themselves. Deliberately built from `digestRows` (collected above, not
// re-derived here) rather than re-fetching the dataset -- pure post-processing over rows already
// paid for, no extra upstream request. Only charged once the run has actually produced at least
// one row, same "no data, no charge" shape as every other event in this fleet.
if (digestMode && pushed > 0) {
    const bySource = {};
    const byStage = {};
    // A dual-tagged release (e.g. award+contract) increments BOTH buckets below, so the
    // By-stage total can exceed the delivered count — that's accurate, not a bug: see the
    // heading note below and the recordForDigest comment above.
    let multiStageCount = 0;
    for (const r of digestRows) {
        const s = r.source ?? 'unknown';
        const stages = r.stage?.length ? r.stage : ['unknown'];
        if (stages.length > 1) multiStageCount += 1;
        bySource[s] = (bySource[s] ?? 0) + 1;
        for (const g of stages) byStage[g] = (byStage[g] ?? 0) + 1;
    }
    const fmtValue = (r) => (r.valueAmount != null
        ? `${r.valueCurrency ?? 'GBP'} ${Number(r.valueAmount).toLocaleString('en-GB')}`
        : 'not published');
    const fmtDeadline = (r) => (r.deadlineDate ? String(r.deadlineDate).slice(0, 10) : 'n/a');
    // Nulls sort last (no published value), not first -- Infinity would put them first instead.
    const topNotices = [...digestRows]
        .sort((a, b) => (b.valueAmount ?? -1) - (a.valueAmount ?? -1))
        .slice(0, 20);
    const lines = [
        '# UK Public Sector Tenders — digest',
        '',
        `Generated ${new Date().toISOString()} — ${pushed.toLocaleString('en-US')} notice(s) delivered this run.`,
        '',
        '## By portal',
        ...Object.entries(bySource).map(([k, v]) => `- ${k}: ${v}`),
        '',
        '## By stage',
        ...(multiStageCount > 0
            ? [`(${multiStageCount} notice(s) carry more than one stage tag, e.g. award+contract, and are counted in each — totals below can exceed ${pushed})`]
            : []),
        ...Object.entries(byStage).map(([k, v]) => `- ${k}: ${v}`),
        '',
        `## Top ${topNotices.length} notice(s) by published contract value`,
        ...topNotices.map((r) => `- **${r.title ?? 'Untitled notice'}** — ${r.buyerName ?? 'unknown buyer'} — `
            + `${fmtValue(r)} — deadline ${fmtDeadline(r)} — ${r.noticeUrl ?? ''}`),
    ];
    await Actor.setValue('DIGEST', lines.join('\n'), { contentType: 'text/markdown' });
    // The "digest" charge event was registered on 2026-10-29 with Apify's mandatory 2-week
    // advance-notice window for a BRAND-NEW event on an already-priced Actor (see bin/apify-admin's
    // cycle-2409 comment) -- it does not actually take effect until 2026-11-13. Charging for an
    // event before its own startedAt throws, and that would happen AFTER every row this run is
    // already pushed and charged for `result`, which must never turn an otherwise-successful run
    // into a late FAILED one. So the charge is best-effort: before activation, the digest is
    // delivered free (a harmless early-access window, same shape as the FREE_PER_RUN trial rows)
    // and a warning is logged; after 2026-11-13 this charges normally every time.
    if (isPPE) {
        try {
            await Actor.charge({ eventName: 'digest', count: 1 });
        } catch (err) {
            log.warning(`"digest" charge event not active yet (${err.message}) -- digest delivered free this run.`);
        }
    }
    log.info(`Digest written to the key-value store (key "DIGEST"), summarizing ${digestRows.length} notice(s).`);
}

// A short run still SUCCEEDS (the rows it did get are real and already charged), so the status
// message is the only place the Apify console itself shows the shortfall. There was no
// setStatusMessage call anywhere in this Actor before cycle 651.
// Every branch below routes through clampStatusMessage(base, blankDropNote()) so the note is
// reserved out of the 500 chars instead of being appended past them (cycle 2432) -- the base text
// is what gets shortened when the two cannot both fit, because a buyer can recover the full
// checklist from the log but has no other surface telling them an input of theirs was dropped.
if (!complete) {
    await setStatusMessage(clampStatusMessage(
        seeding
            ? `Baseline INCOMPLETE: ${watchSeen.size.toLocaleString('en-US')} notice(s) recorded — ${incompleteReason}`
              + `${incompleteDetail ? ` (${incompleteDetail})` : ''}. Re-seed before scheduling, or the rest will be charged as new. See RUN_SUMMARY.`
            : `Incomplete: ${pushed.toLocaleString('en-US')} notice(s) delivered — ${incompleteReason}`
              + `${incompleteDetail ? ` (${incompleteDetail})` : ''}. See RUN_SUMMARY for details.`,
        blankDropNote(),
    ));
} else if (baselineTruncated > 0) {
    // A COMPLETE run can still have evicted ids at the baseline cap, and that costs the buyer money
    // on the NEXT run. Without this branch the console would show nothing at all for it.
    await setStatusMessage(clampStatusMessage(
        seeding
            ? `Baseline capped: ${baselineTruncated.toLocaleString('en-US')} oldest id(s) dropped at the `
              + `${WATCH_KEEP.toLocaleString('en-US')}-notice limit — they will be charged again as new. Narrow the watch filters. See RUN_SUMMARY.`
            : `${pushed.toLocaleString('en-US')} new notice(s) — but ${baselineTruncated.toLocaleString('en-US')} `
              + `already-delivered id(s) were dropped at the ${WATCH_KEEP.toLocaleString('en-US')}-notice baseline limit `
              + `and will be charged again. Narrow the watch filters. See RUN_SUMMARY.`,
        blankDropNote(),
    ));
} else if (zeroRowMessage) {
    // `zeroRowMessage` was already clamped to 500 on its own above (it has to be: the watch
    // variant echoes an unbounded `watchLabel`), so re-clamping here with the note reserved is
    // what keeps the two together -- the old `${zeroRowMessage}${blankDropNote()}` measured 656.
    await setStatusMessage(clampStatusMessage(zeroRowMessage, blankDropNote()));
} else if (blankDropNote()) {
    // A complete, non-empty run that still silently ignored some of what the buyer typed: the
    // Console would otherwise show nothing at all for it.
    await setStatusMessage(clampStatusMessage(
        `${pushed.toLocaleString('en-US')} notice(s) delivered.`,
        blankDropNote(),
    ));
} else {
    log.info(
        `Complete: every notice both portal(s) (${cursors.map((c) => c.source.label).join(', ')}) had for these `
        + 'filters was read to the end of its feed.',
    );
}

// Built HERE, above the webhook POST, although the Actor.fail() that consumes it stays the last
// statement in the file (it has to: Actor.fail() ends the run, and the webhook must still get its
// POST on a failing run). Two reasons the construction moved up: the payload below can only
// report `failed`/`errorMessage` if it already knows the run is doomed, and routing the text
// through clampStatusMessage() up here is what puts the FAILED run's real console statusMessage
// into `lastStatusMessage`. Cycle 3928 shape, with the cycle 3932 hoist (federal-register-scraper)
// because this Actor has no runError accumulator -- its one post-webhook fail cause is the watch
// seed failure. (The two textFilterInput Actor.fail() guards near the top are NOT hoisted and
// need no flags: they fire before `webhookUrl` is even parsed, so the block below never runs on
// those paths and `failed`/`errorMessage` could only ever be false/null there.)
let willFailMessage = null;
// The raw upstream cause, short and machine-readable, kept separate from the buyer-facing prose.
// NOTE this is NOT the same as `summary`'s completeness fields: a seed failure is the one cause
// that exits FAILED, while an ordinary incomplete walk ends SUCCEEDED with rows kept.
let failErrorMessage = null;
if (watchMode && seedFailure) {
    // `seedFailure` itself is bounded (built from fixed labels, numbers and a `.slice(0,120)`
    // upstream error), but `watchLabel` has no schema maxLength -- reserve the billing-safety
    // disclosure + re-run advice as a suffix so an oversized label can never silently delete it
    // (the bug class this whole fleet-wide sweep has been closing).
    failErrorMessage = `watch baseline incomplete: ${seedFailure}`;
    willFailMessage = clampStatusMessage(
        `The watch baseline could not be completed: ${seedFailure.replace(/[.\s]*$/, '')}.`,
        ` No baseline was saved for watch label "${echoCap(watchLabel, 60)}" -- re-run with the same `
        + 'watchLabel to seed again.',
    );
    // A FAILED run's console shows the fail reason, not whichever status arm ran above, so this is
    // the text a webhook consumer must be told about.
    lastStatusMessage = willFailMessage;
}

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
        filtered,
        republishedSuppressed: republished,
        supersededOlderReleases: supersededOlder,
        pagesScanned: page,
        watchLabel: watchMode ? watchLabel : null,
        watchSeeding: watchMode ? seeding : null,
        watchNewCount: watchMode && !seeding ? pushed : null,
        watchDeadDateBound: watchMode ? watchDeadDateBound : null,
        // Same object as the RUN_SUMMARY key-value record, so a webhook consumer and a
        // polling consumer read the identical completeness facts.
        summary: runSummary,
        // The run OUTCOME, which `summary`'s completeness fields do not give you: an incomplete
        // walk still ends SUCCEEDED (its rows are real and were charged), while a watch SEED
        // failure -- or now a push crash -- exits FAILED with nothing further charged. `failed` is
        // true if and only if this run is about to exit FAILED. pushCrashError and willFailMessage
        // are mutually exclusive in practice (the former only ever sets where pushResult runs, the
        // latter only on a watch-seed run); `lastStatusMessage` already carries the clamped
        // pushCrashError text via the `!complete` status-message branch above, so no separate
        // pushCrashError arm is needed on that field.
        failed: willFailMessage !== null || pushCrashError !== null,
        errorMessage: pushCrashError ?? failErrorMessage,
        // The verbatim text this run's console statusMessage ends up showing (the shortfall
        // notice, the "nothing new" notice, or the failure reason) -- null only if no arm set one.
        statusMessage: lastStatusMessage,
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

// Stays the last statement in the file so the webhook POST above still happens on a failing run;
// the message itself was built before that POST (see `willFailMessage` above) so the payload could
// report the outcome. `pushCrashError` checked first as the more severe, more specific cause (and
// the two cannot both be set -- pushCrashError only where pushResult runs, willFailMessage only on
// a watch-seed run); already clamp-safe, since the only unbounded part is the platform's own
// err.message and Actor.fail() applies the same clamp as setStatusMessage.
if (pushCrashError) {
    await Actor.fail(clampStatusMessage(pushCrashError));
} else if (willFailMessage) {
    await Actor.fail(willFailMessage);
}

await Actor.exit();
