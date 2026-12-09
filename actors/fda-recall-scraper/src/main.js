import { Actor, log } from 'apify';
import { gotScraping } from 'got-scraping';
import { createHash } from 'node:crypto';

await Actor.init();
// Soft-deadline guard (cycle 1735, same pattern as nih-reporter-scraper/court-records-scraper): a
// hard platform kill mid-walk skips the RUN_SUMMARY write and, in watch mode, the baseline save --
// the buyer loses their seed and gets re-billed for everything past the cutoff next run. Stop
// proactively with a safety margin instead, and report it as 'time-budget', not an openFDA failure
// (fetchPage's own retry/retry-after sleeps are the thing most likely to overrun).
const timeoutAt = Actor.getEnv().timeoutAt?.getTime() ?? null;
const TIME_BUDGET_MARGIN_MS = 45_000;
function remainingMs() { return timeoutAt == null ? Infinity : timeoutAt - Date.now() - TIME_BUDGET_MARGIN_MS; }
function timeBudgetOk() { return remainingMs() > 0; }
let timeBudgetExceeded = false;
function failureReason(fallback) { return timeBudgetExceeded ? 'time-budget' : fallback; }

const input = (await Actor.getInput()) ?? {};

// HOISTED (cycle 4272) from its old mid-file home (~line 1477, i.e. AFTER all input
// validation) so the input-validation `Actor.fail(clampStatusMessage(...))` calls below can
// use it. At the old position a call from input validation hit the `const` temporal dead zone
// and threw a bare ReferenceError instead of failing cleanly -- the same hoist
// court-records-scraper needed at cycle 4271. Verified to depend on nothing defined between
// the two positions (asserted mechanically before the move).
// Apify truncates a run status message at 500 characters -- measured live on this Actor
// (`hCyHd3rXe6O7mvayV`, cut mid-word at exactly 500) after the fleet-wide finding on
// grants-gov-scraper build 0.1.67. Truncation drops the LAST causes, which are the least
// obvious ones, so a long message is not merely shortened, it loses its most useful part.
const STATUS_MESSAGE_MAX = 500;
// `suffix` is RESERVED out of the 500-char budget rather than appended after clamping (the
// clamp-reservation sweep's fleet convention, cf. sec-insider-trades-scraper cycle 2428). Both
// call sites below pass a disclosure that must survive the cut: the INCOMPLETE branch's pointer to
// the untruncated RUN_SUMMARY record (measured cycle 2436 at 903 chars worst case with no clamp at
// all -- the pointer AND the "re-run the seed before relying on it" remediation were both being
// silently deleted by Apify's own cut), and the zero-row branch's change-blind NOTE (measured 568
// chars with a 200-char watchLabel, clamping to 493 with the NOTE gone -- i.e. a monitor that can
// never report a change looked byte-identical to a healthy quiet run). The log keeps the full text.
// c3928: captured here, the one place every `setStatusMessage` call site already routes
// through, so the webhook payload can carry the run's last status text without touching
// any call site.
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

// openFDA publishes recalls as three separate endpoints, one per product type. There is no
// combined endpoint and no API key is required. Each selected type is its own paginated
// query; rows are merged here and tagged with `productType`.
const ENDPOINTS = {
    food: 'https://api.fda.gov/food/enforcement.json',
    drug: 'https://api.fda.gov/drug/enforcement.json',
    device: 'https://api.fda.gov/device/enforcement.json',
};

// Hard API limits, re-verified live cycle 2577 on food+drug+device (cycle 87 only recorded one
// endpoint, untagged): limit=1001 -> 400 "Limit cannot exceed 1000 results for search requests."
// skip=25000 -> 200 (skip is INCLUSIVE of 25000: a skip=25000 request with limit up to MAX_LIMIT
// succeeds and returns rows [25000, 25999]); skip=25001 -> 400 "Skip value must 25000 or less."
// regardless of limit. So the true reachable ceiling for an over-cap window is MAX_SKIP +
// MAX_LIMIT (26000 rows), not MAX_SKIP (25000) -- the walk must be allowed to issue one request
// AT skip==MAX_SKIP, not stop just short of it. The skip cap is why wide queries are re-chunked
// into date windows instead of paged straight through.
const MAX_LIMIT = 1000;
const MAX_SKIP = 25000;
const CHUNK_THRESHOLD = 24000; // stay under MAX_SKIP with a page of headroom

// `Not Yet Classified` is a real fourth value FDA uses for recalls whose severity the relevant
// center has not assigned yet -- rare but present on all three endpoints (food 1, drug 1,
// device 1 as of 2026-11-08, via `count=classification.exact`; it was food 2 / drug 2 /
// device 1 on 2026-10-06, so the population churns as FDA classifies the backlog, but it has
// never been empty on any endpoint). Selecting Class I+II+III is therefore NOT the same as
// leaving the filter empty; without this value those rows were unreachable through the
// classifications filter at all. What actually PROVES that is the OR-sum: the four values
// sum EXACTLY to each endpoint total (12994+14798+1793+1=29586 food, 14602+1753+1720+1=18076
// drug, 35732+3677+1040+1=40450 device, re-measured 2026-11-08), so there is no fifth value.
const CLASSIFICATIONS = ['Class I', 'Class II', 'Class III', 'Not Yet Classified'];

const productTypes = (input.productTypes ?? ['food', 'drug', 'device'])
    .map((t) => String(t).toLowerCase().trim())
    .filter((t) => Object.hasOwn(ENDPOINTS, t));
if (!productTypes.length) productTypes.push('food', 'drug', 'device');

const classifications = (input.classifications ?? [])
    .map((c) => String(c).trim())
    .filter((c) => CLASSIFICATIONS.includes(c));

const states = (input.states ?? []).map((s) => String(s).trim().toUpperCase()).filter(Boolean);
const countries = (input.countries ?? []).map((c) => String(c).trim()).filter(Boolean);
const recallNumber = String(input.recallNumber ?? '').trim();
const eventId = String(input.eventId ?? '').trim();
const searchQuery = String(input.searchQuery ?? '').trim();
const status = String(input.status ?? '').trim();
if (status === 'Pending') {
    log.warning(
        'status "Pending" is a value in FDA\'s recall-status vocabulary but has never appeared in openFDA\'s '
        + 'enforcement data for any product type (re-verified live against food/drug/device 2026-11-08, 0 of '
        + '88,112 records) -- this run will almost certainly return zero rows. Use "Ongoing", "Completed" or '
        + '"Terminated", or leave the filter empty.',
    );
}
const recallingFirm = String(input.recallingFirm ?? '').trim();
const city = String(input.city ?? '').trim();
// Drug-only cross-referenced fields (see the openfda comment near normalize() below) --
// filterable at zero extra cost since openFDA's own search index already carries them.
const brandName = String(input.brandName ?? '').trim();
const genericName = String(input.genericName ?? '').trim();
const manufacturerName = String(input.manufacturerName ?? '').trim();
// `N/A` is a real third value in openFDA's `voluntary_mandated` vocabulary (food 6, drug 23,
// device 8, byte-identical on 2026-10-06 and 2026-11-08, via `count=voluntary_mandated.exact`;
// the four-value OR-sum is exact against each endpoint total) -- FDA records it when the
// initiating party was never captured. A further 23 rows (food 1, drug 12, device 10) carry an
// EMPTY string for this field; those are only reachable by leaving the filter off entirely,
// since the empty option here means "no filter" (documented in the README FAQ).
const VOLUNTARY_MANDATED = ['Voluntary: Firm initiated', 'FDA Mandated', 'N/A'];
const voluntaryMandated = VOLUNTARY_MANDATED.includes(String(input.voluntaryMandated ?? '').trim())
    ? String(input.voluntaryMandated).trim()
    : '';
const maxResults = Math.min(Math.max(Number(input.maxResults ?? 100), 1), 50000);
// check-depth-remedy-ceiling (c3579): guards the two "raise maxResults" press-release
// remedies below -- a buyer already at the schema maximum has no higher value to set.
const maxResultsAtCeiling = maxResults >= 50000;
const includeRiskScore = input.includeRiskScore !== false;
const includeRootCause = input.includeRootCause !== false;
// Unlike includeRiskScore/includeRootCause (pure local regex, zero network cost), this one issues
// a real extra openFDA request per unique (productType, recallingFirm) pair seen in the run (cached,
// so a firm repeated across rows costs one lookup) -- opt-in, default false, same shape as
// includePressReleases, so upgrading to this version never silently slows or adds compute cost to
// an existing scheduled/watch-mode run.
const includeFirmHistory = Boolean(input.includeFirmHistory);
const includePressReleases = Boolean(input.includePressReleases);
const watchLabel = String(input.watchLabel ?? '').trim();
const watchMode = watchLabel.length > 0;
const watchChanges = Boolean(input.watchChanges);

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

// Which date the reportDateFrom/reportDateTo range and the sort both apply to. report_date
// (FDA publication) is the long-standing default; the others are real distinct fields on
// all three endpoints (verified live: sort and range both work on food/drug/device for all 4).
//
// Coverage differs sharply between them, which matters because a row with no value in the
// chosen field can never appear in a filtered run no matter how wide the window is
// (`_exists_` counts, re-measured 2026-11-08; shape unchanged from 2026-10-06):
//   report_date                food 29586/29586  drug 18076/18076  device 40450/40450
//   recall_initiation_date     food 29586/29586  drug 18076/18076  device 40450/40450
//   center_classification_date food 29585/29586  drug 18075/18076  device 40449/40450
//   termination_date           food 27976/29586  drug 14813/18076  device 25496/40450
// So termination_date silently excludes ~5% of food, ~18% of drug and ~37% of device recalls
// (the ones never closed out -- mostly still Ongoing). Disclosed in the README FAQ + schema.
const DATE_FIELDS = ['report_date', 'recall_initiation_date', 'center_classification_date', 'termination_date'];
const dateField = DATE_FIELDS.includes(String(input.dateField ?? '').trim())
    ? String(input.dateField).trim()
    : 'report_date';

const compactDay = (d) => d.toISOString().slice(0, 10).replace(/-/g, '');
const today = new Date();
// openFDA's oldest enforcement reports are from 2004; 19000101 is a safe open lower bound.
const EARLIEST = '19000101';
// Round-trip through Date.UTC rather than just checking "8 digits": a digit-count-only check
// (the pre-cycle-2315 version of this function) passed "99999999" and silently fell back to the
// default window with no warning -- same for a calendar-impossible but well-formed-looking date
// like "20260230". Date.UTC normalizes overflow (Feb 30 -> Mar 2) instead of rejecting it, so the
// fix has to compare the normalized date back against what was asked for.
const isValidYmd = (y, m, d) => {
    if (!(m >= 1 && m <= 12)) return false;
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
};
// `async` only so the invalid-date branch can `await Actor.fail()` instead of throwing (c4272): a
// bare `throw` out of input validation leaves the Console/webhook `statusMessage` NULL, so the
// buyer sees a failed run with no stated reason. Both call sites are module top-level, where
// top-level `await` is already in use, so awaiting it costs nothing.
const normDate = async (v, fallback, field) => {
    if (v == null || v === '') return fallback;
    const digits = String(v).replace(/[^0-9]/g, '');
    const valid = digits.length === 8
        && isValidYmd(Number(digits.slice(0, 4)), Number(digits.slice(4, 6)), Number(digits.slice(6, 8)));
    if (!valid) {
        await Actor.fail(clampStatusMessage(
            `"${field}" is not a real calendar date: ${JSON.stringify(v)}. Use YYYY-MM-DD or YYYYMMDD, e.g. 20260801.`,
        ));
    }
    return digits;
};
// An exact recallNumber/eventId lookup can be for any date, so default the window to full
// history instead of the usual rolling year -- cheap even though it looks wide, because
// planWindows' first probe carries the same exact-match clause and comes back tiny (verified
// live), never triggering the date-chunking path.
const lookupMode = Boolean(recallNumber || eventId);
const reportDateFrom = await normDate(
    input.reportDateFrom,
    lookupMode ? EARLIEST : compactDay(new Date(today.getTime() - 365 * 86400_000)),
    'reportDateFrom',
);
const reportDateTo = await normDate(input.reportDateTo, compactDay(today), 'reportDateTo');
if (reportDateFrom > reportDateTo) {
    await Actor.fail(clampStatusMessage(
        `"reportDateFrom" (${reportDateFrom}) is after "reportDateTo" (${reportDateTo}) — the window is empty. Swap them.`,
    ));
}

// The FDA press-release RSS feed (see fetchPressReleases below) has none of the structured
// fields openFDA's enforcement API has -- no classification, state/country, firm, NDC, etc,
// and no product-type split (one feed covers food + drug + device recalls together). A filter
// on any of those fields would silently return zero press-release rows every time rather than
// the buyer's intended "narrow the enforcement rows AND also check press releases" -- so instead
// the whole source is skipped with one clear log line naming why, same policy the openFDA side
// already uses for e.g. brandName on a food-only search (see comment near buildSearch()).
const RSS_UNSUPPORTED_REASONS = [];
if (dateField !== 'report_date') RSS_UNSUPPORTED_REASONS.push(`dateField="${dateField}" (the feed only carries a publish date)`);
if (productTypes.length < 3) RSS_UNSUPPORTED_REASONS.push('productTypes (the feed does not separate food/drug/device)');
if (classifications.length) RSS_UNSUPPORTED_REASONS.push('classifications');
if (states.length) RSS_UNSUPPORTED_REASONS.push('states');
if (countries.length) RSS_UNSUPPORTED_REASONS.push('countries');
if (status) RSS_UNSUPPORTED_REASONS.push('status');
if (recallingFirm) RSS_UNSUPPORTED_REASONS.push('recallingFirm');
if (city) RSS_UNSUPPORTED_REASONS.push('city');
if (voluntaryMandated) RSS_UNSUPPORTED_REASONS.push('voluntaryMandated');
if (brandName) RSS_UNSUPPORTED_REASONS.push('brandName');
if (genericName) RSS_UNSUPPORTED_REASONS.push('genericName');
if (manufacturerName) RSS_UNSUPPORTED_REASONS.push('manufacturerName');
if (lookupMode) RSS_UNSUPPORTED_REASONS.push('recallNumber/eventId');
const runPressReleases = includePressReleases && RSS_UNSUPPORTED_REASONS.length === 0;
if (includePressReleases && !runPressReleases) {
    log.warning(
        `includePressReleases is on but was skipped this run: incompatible with ${RSS_UNSUPPORTED_REASONS.join(', ')} `
        + '(the FDA press-release feed does not carry the field(s) needed to apply that filter). Remove the filter, '
        + 'or turn includePressReleases off, to stop seeing this warning.',
    );
}

// ---------------------------------------------------------------------------
// Watch mode: "only what is new since my last run", per saved query. Same shape as
// grants-gov-scraper (cycle 298) / federal-register-scraper (cycle 297) / nih-reporter-scraper
// (cycle 296) -- copy that design, don't reinvent it.
//
// The baseline is the buyer's own -- the recalls this label has already delivered -- kept in a
// NAMED key-value store on the buyer's own account (the default KV store is per-run and would
// reset the baseline every run, i.e. re-charge the whole result set on every scheduled run).
const WATCH_STORE = 'fetchsmith-fda-recall-watch';
const SEED_CAP = 20000; // our own bound on a seed walk's runtime, not a server limit
const WATCH_KEEP = 60000; // bound the record size; oldest ids fall off first

// reportDateFrom/reportDateTo default to a ROLLING window (last 365 days / today, both computed
// from `today` above) -- this is exactly the federal-register-scraper trap (cycle 297):
// fingerprinting the *resolved* dates would hand a scheduled daily watch a fresh baseline every
// single day (seeding forever, delivering nothing, looking healthy in the log the whole time).
// The fix is the same: fingerprint the buyer's raw input (or null if they left it as the rolling
// default), never the value `normDate()` resolved it to. A sliding default window naturally
// admitting newly-in-range recalls as "new" on a later run is correct watch behaviour, not a bug.
const watchCriteria = {
    productTypes: [...productTypes].sort(),
    dateField,
    reportDateFrom: input.reportDateFrom ? String(input.reportDateFrom).trim() : null,
    reportDateTo: input.reportDateTo ? String(input.reportDateTo).trim() : null,
    classifications: [...classifications].sort(),
    states: [...states].sort(),
    countries: [...countries].sort(),
    recallNumber,
    eventId,
    status,
    recallingFirm,
    city,
    voluntaryMandated,
    searchQuery,
    brandName,
    genericName,
    manufacturerName,
    includePressReleases,
};

function watchKeyFor(label, criteria) {
    const safe = label.toLowerCase().replace(/[^a-z0-9_.-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'default';
    const fp = createHash('sha1').update(JSON.stringify(criteria, Object.keys(criteria).sort())).digest('hex').slice(0, 10);
    return { key: `watch-${safe}-${fp}`, fingerprint: fp };
}

let watchStore = null;
let watchKey = null;
let watchRecord = null;
let seeding = false;
// `${productType}:${recallNumber|event_id:product_description}` -> last-seen snapshot of the 2
// thin fields that can change on an otherwise-already-delivered recall: `status` (Ongoing ->
// Terminated/Completed) and `classification` (FDA sometimes reclassifies a recall's severity,
// e.g. Class II -> Class I). Both come straight off the raw API row with no extra request, so
// tracking them costs nothing. `watchChanges` decides whether a change re-delivers the row; the
// snapshot itself is always kept current so turning watchChanges on later works without a fresh
// baseline. Same shape as grants-gov-scraper's `watchChanges` (cycle 346) -- copy, don't reinvent.
const watchSeen = new Map();
let changedCount = 0;
let baselineTruncated = 0;
let baselineTruncatedTotal = 0;

function truncationNote() {
    return baselineTruncated > 0
        ? ` (baseline cap: ${baselineTruncated} old id(s) dropped this run, ${baselineTruncatedTotal} total -- narrow filters to avoid re-charges)`
        : '';
}

function snapshotOf(row) {
    return { status: row.status ?? null, classification: row.classification ?? null };
}

// A changed recall is re-delivered with these fields describing exactly what moved, so a buyer
// doesn't have to diff the row against their own last-seen copy to find out.
function changesBetween(prev, next) {
    if (!prev) return null;
    const types = [];
    const previous = {};
    for (const field of ['status', 'classification']) {
        if (prev[field] !== undefined && prev[field] !== null && prev[field] !== next[field]) {
            types.push(field);
            previous[field] = prev[field];
        }
    }
    return types.length ? { types, previous } : null;
}

async function saveWatchRecord(status_) {
    const all = Array.from(watchSeen.entries());
    const entries = all.slice(-WATCH_KEEP);
    baselineTruncated = all.length - entries.length;
    if (baselineTruncated > 0) {
        baselineTruncatedTotal = (watchRecord.truncatedTotal ?? 0) + baselineTruncated;
        log.warning(
            `Watch label "${watchLabel}": baseline holds ${all.length} recall id(s), over the ${WATCH_KEEP}-id `
            + `cap -- the oldest ${baselineTruncated} were dropped and will look like NEW (billable) recalls the `
            + 'next time this run happens to see them again. Narrow the filters (productTypes/states/searchQuery) '
            + 'to keep a watch label under the cap.',
        );
    }
    await watchStore.setValue(watchKey, {
        ...watchRecord,
        label: watchLabel,
        criteria: watchCriteria,
        lastRunAt: new Date().toISOString(),
        lastRunStatus: status_,
        runCount: (watchRecord.runCount ?? 0) + 1,
        seenCount: entries.length,
        truncatedLastRun: baselineTruncated,
        truncatedTotal: baselineTruncatedTotal,
        // Compact per-entry shape: id, status, classification. Kept short because WATCH_KEEP
        // can hold up to 60,000 of these in one KV record.
        seenIds: entries.map(([id, snap]) => ({ i: id, s: snap.status, c: snap.classification })),
    });
}

if (watchMode) {
    watchStore = await Actor.openKeyValueStore(WATCH_STORE);
    const { key, fingerprint } = watchKeyFor(watchLabel, watchCriteria);
    watchKey = key;
    const existing = await watchStore.getValue(key);
    if (existing && Array.isArray(existing.seenIds)) {
        watchRecord = existing;
        // Pre-change-tracking records stored `seenIds` as a flat array of plain id strings --
        // handled here so an existing buyer's baseline keeps working unchanged instead of needing
        // a fresh seed the day this feature shipped. Those ids simply have no snapshot yet
        // (nulls), so watchChanges only starts detecting changes from here on, never against a
        // backlog it never captured.
        for (const entry of existing.seenIds) {
            if (entry && typeof entry === 'object') {
                watchSeen.set(String(entry.i), { status: entry.s ?? null, classification: entry.c ?? null });
            } else {
                watchSeen.set(String(entry), { status: null, classification: null });
            }
        }
        log.info(
            `Watch mode "${watchLabel}" (${key}): baseline from ${existing.lastRunAt ?? 'an earlier run'} holds `
            + `${watchSeen.size} already-delivered recall(s). Only recalls NOT in that baseline are returned and charged`
            + (watchChanges ? ', plus any already-delivered recall whose status or classification changed.' : '.'),
        );
    } else {
        watchRecord = { fingerprint, firstSeededAt: new Date().toISOString(), runCount: 0 };
        seeding = true;
        log.info(
            `Watch mode "${watchLabel}" (${key}): FIRST run for this label and filter set, so this is a baseline run. `
            + 'It records which recalls already match and returns ZERO results (you are charged nothing). Run it '
            + 'again on the same label and filters -- on a schedule, typically -- to get only what is new since now.',
        );
    }
}

// Change-blind filters (cycle 1560; same class as grants-gov-scraper c860 / clinicaltrials-scraper
// c861). `status` and `classifications` are pushed into openFDA's server-side `search` (see
// buildSearch below), and they are also the ONLY two fields snapshotOf() watches. So filtering on
// one of them makes the very change `watchChanges` promises structurally undetectable: the moment
// the recall's status leaves "Ongoing", the filtered query stops returning the row at all, so
// changesBetween() is never called for it and the run reports "nothing new, that is expected".
// Verified live cycle 1560: baseline seeded with status="Ongoing", a real recall recorded as
// Ongoing and since Terminated upstream (food:H-0552-2026) -> 0 changed rows; the identical run
// with no status filter -> exactly 1 row, _watchChangeType:["status"]. Advisory only -- both
// filters default to empty, so a default run is unaffected.
const watchChangeBlindFilters = [];
if (watchMode && watchChanges) {
    if (status) watchChangeBlindFilters.push('status');
    if (classifications.length) watchChangeBlindFilters.push('classifications');
    if (watchChangeBlindFilters.length) {
        log.warning(
            `watchChanges cannot see the change you are filtering on: ${watchChangeBlindFilters.join(' and ')} `
            + 'is sent to openFDA as a server-side filter, and it is also the field this run watches for changes. '
            + 'A recall whose value moves out of your filter stops matching the query entirely, so the change is '
            + 'never reported -- the run just says nothing was new.',
        );
        log.warning(
            'What to do: drop that filter from the watch run and filter the delivered rows on your own side '
            + '(every row carries status and classification), or keep two runs -- a filtered one for new recalls '
            + 'and an unfiltered watchChanges one for transitions.',
        );
    }
}

// Dead date bound (same class as grants-gov-scraper c860's postedTo / eu-ted-tenders-scraper's
// publicationDateTo / fec-filings-scraper's contributionDateTo / federal-register-scraper's
// publicationDateTo -- the 6th fleet instance). reportDateTo defaults to a ROLLING window (today,
// computed above), so there is no bug on a default run. The bug is a buyer explicitly pinning
// reportDateTo to a literal date and combining it with watchLabel: the openFDA query clause is
// `${dateField}:[${reportDateFrom} TO ${reportDateTo}]` (see buildSearch below). This does not
// need the "assigned once, never revised" argument the other 5 instances rely on -- it holds
// for whatever VALUE a never-yet-seen recall's dateField carries the first time our query can
// see it, revised or not: report_date/recall_initiation_date are set at report/initiation time;
// center_classification_date is FDA's own "date classified as Class I/II/III" (FDA's Enforcement
// Report API Definitions page) and termination_date is null until termination then set to that
// date -- so for every one of the 4 choices, a brand-new recall's relevant date is simply
// whatever it is AT FIRST SIGHT, and once that is later than a FIXED reportDateTo, the row can
// never satisfy the window on any future run. So once real time passes a FIXED reportDateTo, no
// recall's dateField value -- whichever of the 4 is chosen -- can ever land inside the window
// again, and this watch silently stops finding anything new while reporting a healthy "nothing
// new" run.
const watchDeadDateBound = watchMode && Boolean(input.reportDateTo);
if (watchDeadDateBound) {
    log.warning(
        `watchLabel "${watchLabel}" is combined with a fixed reportDateTo (${input.reportDateTo}), filtering on `
        + `dateField="${dateField}". Once today's date passes that fixed cutoff, no recall whose ${dateField} `
        + 'falls after it can ever match this query -- true for all 4 dateField choices, not just report_date -- '
        + 'and this watch will silently stop finding new recalls while still reporting a healthy run.',
    );
    log.warning(
        'What to do: drop reportDateTo from a watched query (reportDateFrom alone is safe to keep -- it only '
        + 'narrows how far back the baseline seed looks) and let the window keep rolling with today, or re-set '
        + 'reportDateTo forward yourself before each scheduled run if you need an exact cutoff.',
    );
}

// A bare `sort` is rejected unless the field exists on the endpoint; all 3 dateField choices
// are valid sort fields on all three endpoints (verified live).
const order = input.order === 'asc' ? 'asc' : 'desc';
const SORT = `${dateField}:${order}`;

// Lucene-ish query syntax: openFDA ANDs space-separated clauses and needs quoted phrases.
//
// Every value below is interpolated RAW into a hand-assembled query string (see fetchPage and
// the firm-history request), so a character that is special in a URL query has to be
// percent-encoded HERE or it silently breaks the request instead of filtering. Found cycle 2624
// and all verified live against openFDA that day:
//   `&`  ENDS the search parameter mid-phrase -> openFDA 400 BAD_REQUEST "Invalid parameter:
//        W&quot; OR reason_for_recall:&quot;A" for searchQuery "A&W". This is not an exotic
//        input: `recalling_firm:"B%26G Foods"` returns 14 real food recalls, and the same firm
//        spelled with a raw `&` returned a hard 400 before this fix. Firm/brand names with `&`
//        are common ("B&G Foods", "Procter & Gamble", "A&W").
//   `#`  starts a fragment, so the rest of the clause never reaches the server at all.
//   `+`  is openFDA's own clause separator and would be read back as a space.
//   `%`  would be read as the start of someone else's escape.
// `"` and `\` are STRIPPED rather than encoded: an unbalanced or trailing-escaped quote makes
// openFDA's Lucene parser throw, and it reports that as HTTP 500 SERVER_ERROR
// ([token_mgr_error] Lexical error ... <EOF>) -- a permanent input error wearing a transient
// status code, which fetchPage would otherwise retry 4 times for nothing. Literal spaces are
// left alone (got normalizes them to %20, which openFDA accepts inside a quoted phrase).
const encodeValue = (v) => String(v)
    .replace(/["\\]/g, '')
    .replace(/[&#+%]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
const quote = (v) => `"${encodeValue(v)}"`;
const orClause = (field, values) => `${field}:(${values.map(quote).join('+OR+')})`;

// The press-release fallback below (see runPressReleases) re-implements searchQuery client-side
// because the RSS feed has no server-side search of its own. openFDA's quoted phrase search
// (buildSearch above) tokenizes and matches whole words only -- verified live 2026-09-30:
// product_description:"simvastatin" (whole word) -> 41 hits, product_description:"vastat" and
// "simvastat" (mid-word/prefix fragments of that same indexed word) -> 0 hits, not even a
// prefix match. A plain hay.includes(searchQuery) fallback would therefore behave differently
// from the primary path for the exact same input -- e.g. matching "Peperoncini" on the fragment
// "eperoncini", which openFDA's own search would never return. This matches on consecutive
// whole words instead, so the two paths agree.
const WORD_RE = /[\p{L}\p{N}]+/gu;
function wordsOf(s) {
    return String(s).toLowerCase().match(WORD_RE) ?? [];
}
function matchesPhrase(hay, phrase) {
    const hayWords = wordsOf(hay);
    const qWords = wordsOf(phrase);
    if (!qWords.length) return false;
    for (let i = 0; i + qWords.length <= hayWords.length; i += 1) {
        if (qWords.every((w, j) => hayWords[i + j] === w)) return true;
    }
    return false;
}

function buildSearch(from, to) {
    const clauses = [];
    // The date clause used to be unconditional even in lookupMode -- so an EXPLICIT
    // reportDateFrom/reportDateTo left on the input (not just the EARLIEST/today default
    // computed above) was still ANDed against the exact recall_number/event_id clause, silently
    // excluding the very recall being looked up whenever its real date fell outside that window.
    // That directly contradicted the README/FAQ promise that recallNumber/eventId "overrides
    // every other filter ... and automatically searches full history regardless of
    // reportDateFrom/reportDateTo" -- verified live (2026-10-26) with a real recall
    // (F-0276-2017, report_date 20161102): recall_number alone matches 1, but
    // report_date:[20200101 TO 20261026]+AND+recall_number:"F-0276-2017" returns openFDA's
    // literal "No matches found!", and the zero-row status message below asserted "full
    // history, every other filter ignored as documented" while the explicit date window was in
    // fact the cause. Fixed by dropping the date clause entirely in lookupMode, matching every
    // other filter clause skipped below.
    if (!lookupMode) clauses.push(`${dateField}:[${from}+TO+${to}]`);
    if (recallNumber) clauses.push(`recall_number:${quote(recallNumber)}`);
    if (eventId) clauses.push(`event_id:${quote(eventId)}`);
    // README/FAQ promise recallNumber/eventId "overrides every filter above except
    // productTypes" (an exact-identity lookup should not silently zero out because some
    // unrelated filter also set on the input happens not to match that one recall) -- so in
    // lookupMode skip every other filter clause below rather than AND-ing it in. Verified live
    // against the real API (2026-10-11) that AND-ing them in, as this function used to do
    // unconditionally, turns a real recall_number + a mismatched classification/state into
    // openFDA's literal "No matches found!", i.e. the documented override did not actually exist.
    if (!lookupMode) {
        if (classifications.length) clauses.push(orClause('classification', classifications));
        if (states.length) clauses.push(orClause('state', states));
        if (countries.length) clauses.push(orClause('country', countries));
        if (status) clauses.push(`status:${quote(status)}`);
        if (recallingFirm) clauses.push(`recalling_firm:${quote(recallingFirm)}`);
        if (city) clauses.push(`city:${quote(city)}`);
        // Valid on all three endpoints' index mappings but only ever populated on drug rows --
        // food/device rows simply never match, same as any other filter with no data behind it,
        // verified live (not a 400, a normal empty match set): `_exists_:openfda.brand_name`
        // is 0 of 29598 food and 0 of 40481 device rows (re-verified 2026-11-15).
        // These three filters also reach only a MINORITY of drug rows: openFDA's NDC
        // cross-reference exists on just 2934 of 18110 drug rows (16.2%), and the fill rate is
        // strongly recency-skewed (by report_date year: 2016 6%, 2019 9%, 2022 21%, 2024 40%,
        // 2025 47%, 2026 54%; 33 of the newest 100 drug rows). So a drug-name filter over an
        // older window is expected to return far fewer rows than the same window unfiltered --
        // that is upstream coverage, not a filter bug. Disclosed in the README FAQ.
        if (brandName) clauses.push(`openfda.brand_name:${quote(brandName)}`);
        if (genericName) clauses.push(`openfda.generic_name:${quote(genericName)}`);
        if (manufacturerName) clauses.push(`openfda.manufacturer_name:${quote(manufacturerName)}`);
        if (voluntaryMandated) clauses.push(`voluntary_mandated:${quote(voluntaryMandated)}`);
        if (searchQuery) {
            // Free text spans the three fields a buyer actually searches on.
            const q = quote(searchQuery);
            clauses.push(`(product_description:${q}+OR+reason_for_recall:${q}+OR+recalling_firm:${q})`);
        }
    }
    return clauses.join('+AND+');
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// --- Permanent-vs-transient upstream failure (cycle 2624, the cycle-837 defect shape) ---------
// `fetchPage` returns null for BOTH a permanent rejection of the buyer's query and a genuinely
// transient outage, and every downstream message used to collapse the two into one piece of
// advice: "please re-run in a few minutes". On a rejected query that advice is actively wrong --
// the same input fails identically forever, so the buyer re-runs into a wall. Same root cause and
// same remedy as cycle 837's fix on federal-register/court-records/clinicaltrials-scraper, except
// openFDA needs a BODY sniff as well as a status check (see the 429/5xx branch in fetchPage).
const INPUT_ERROR_STATUS = new Set([400, 404, 422]);
// Both of openFDA's own permanent-rejection signatures, verified live cycle 2624:
// 400 {"error":{"code":"BAD_REQUEST","message":"Invalid parameter: ..."}} and
// 500 {"error":{"code":"SERVER_ERROR","details":"[token_mgr_error] Lexical error ..."}}.
const PERMANENT_QUERY_ERROR_RE = /token_mgr_error|Lexical error|parse_exception|BAD_REQUEST|Invalid parameter/i;
const isPermanentQueryError = (body) => PERMANENT_QUERY_ERROR_RE.test(String(body ?? '').slice(0, 2000));
const parseErrorDetail = (body) => {
    let parsed = null;
    try { parsed = JSON.parse(body); } catch { /* fall through to the raw body */ }
    return parsed?.error?.details ?? parsed?.error?.message ?? String(body).slice(0, 300);
};
// Upstream error bodies run to 300+ chars and the run status message is clamped at 500, so an
// uncapped echo displaces the Actor's OWN words after it -- which is where the billing-relevant
// part lives. The full body is always in the log.warning that precedes each use.
const clampDetail = (d) => (String(d).length > 120 ? `${String(d).slice(0, 120)}...` : String(d));
let lastErrorStatus = null;
let lastErrorWasInput = false;
// The one piece of advice that must never be unconditional.
const upstreamAdvice = () => (lastErrorWasInput
    ? `openFDA REJECTED the query rather than failing to answer it (HTTP ${lastErrorStatus}), so re-running `
        + 'the same input will fail the same way. Check the free-text filters (searchQuery, recallingFirm, '
        + 'brandName, genericName, manufacturerName, city) and the date window, then run again.'
    : 'This looks like an openFDA-side outage or rate limit rather than a problem with your input '
        + '— please re-run in a few minutes.');

// `search` is pre-encoded with `+` separators the way openFDA documents it, so the URL is
// assembled by hand rather than through URLSearchParams (which would escape the `+` and the
// bracket range into something the API rejects).
async function fetchPage(productType, search, limit, skip) {
    const url = `${ENDPOINTS[productType]}?search=${search}&limit=${limit}&skip=${skip}&sort=${SORT}`;
    for (let attempt = 1; attempt <= 4; attempt += 1) {
        if (!timeBudgetOk()) {
            timeBudgetExceeded = true;
            lastApiFailure = `stopped before the platform run timeout (attempt ${attempt}/4)`;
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
                headers: { accept: 'application/json' },
            });
        } catch (err) {
            // A network-level failure (timeout, ECONNRESET, DNS) throws instead of resolving with
            // a status code — without this catch it crashes the whole run instead of retrying like
            // a 429/5xx does, even though the same backoff is exactly as valid here.
            const waitS = attempt * 10;
            log.warning(`openFDA ${productType} request failed (${err.message}); retrying in ${waitS}s (${attempt}/4).`);
            await sleep(Math.min(waitS * 1000, Math.max(remainingMs(), 0)));
            continue;
        }
        if (resp.statusCode === 429 || resp.statusCode >= 500) {
            // openFDA reports a query its Lucene parser cannot read as HTTP 500 SERVER_ERROR,
            // not 400 (verified live cycle 2624: a trailing backslash in a quoted phrase ->
            // 500 "[token_mgr_error] Lexical error ... Encountered: <EOF>"). That is a PERMANENT
            // input error wearing a transient status code: retrying it 4 times with backoff
            // burns ~60s of the buyer's run and cannot ever succeed. Branch on the body, not
            // just the code -- status-code branching alone (the cycle-837 INPUT_ERROR_STATUS
            // fix on the other Actors) does not catch this upstream's shape.
            if (isPermanentQueryError(resp.body)) {
                const detail = parseErrorDetail(resp.body);
                log.warning(`openFDA ${productType} rejected the QUERY with ${resp.statusCode}: ${detail}`);
                lastErrorStatus = resp.statusCode;
                lastErrorWasInput = true;
                lastApiFailure = `HTTP ${resp.statusCode} (query rejected): ${clampDetail(detail)}`;
                return null;
            }
            lastErrorStatus = resp.statusCode;
            lastErrorWasInput = false;
            // A server Retry-After has no upper bound of its own (a real one logged elsewhere on
            // this fleet: 3600s) -- never let it sleep past this run's own timeout.
            const waitS = Number(resp.headers['retry-after']) || attempt * 10;
            const waitMs = Math.min(waitS * 1000, Math.max(remainingMs(), 0));
            log.warning(`openFDA ${productType} returned ${resp.statusCode}; retrying in ${Math.round(waitMs / 1000)}s (${attempt}/4).`);
            await sleep(waitMs);
            continue;
        }
        let parsed = null;
        try { parsed = JSON.parse(resp.body); } catch { /* handled below */ }
        // A query matching nothing is a 404 with error.code NOT_FOUND, not an empty 200.
        if (resp.statusCode === 404) return { results: [], total: 0 };
        if (resp.statusCode !== 200) {
            const detail = parsed?.error?.message ?? String(resp.body).slice(0, 300);
            log.warning(`openFDA ${productType} API ${resp.statusCode}: ${detail}`);
            // `lastApiFailure` is interpolated into every `incompleteDetail` below, which is in
            // turn the BASE of the INCOMPLETE status message. Upstream error bodies run to 300+
            // chars, and left uncapped they displace the Actor's OWN words after them -- which is
            // where the billing-relevant part lives ("recalls past that point are NOT in the
            // baseline, so the next incremental run would deliver and charge them as new"). The
            // full body is in the log.warning immediately above, so nothing is lost.
            lastErrorStatus = resp.statusCode;
            lastErrorWasInput = INPUT_ERROR_STATUS.has(resp.statusCode);
            lastApiFailure = `HTTP ${resp.statusCode}: ${clampDetail(detail)}`;
            return null;
        }
        if (!parsed) {
            log.warning(`openFDA ${productType} returned a non-JSON body: ${String(resp.body).slice(0, 200)}`);
            lastErrorStatus = resp.statusCode;
            lastErrorWasInput = false;
            lastApiFailure = 'non-JSON response body';
            return null;
        }
        return { results: parsed.results ?? [], total: parsed.meta?.results?.total ?? 0 };
    }
    log.warning(`openFDA ${productType} kept erroring after 4 attempts; stopping this product type early.`);
    lastApiFailure = 'request kept failing after 4 attempts';
    return null;
}

// ---------------------------------------------------------------------------
// Run completeness (cycle 645). `fetchPage` returns `null` for BOTH "openFDA
// answered with nothing" and "we never got an answer", and every caller used to
// collapse the two into the same silent stop: a dead product type was `continue`d
// out of the plan, a failed window probe truncated the window plan, and a failed
// page ended a walk through the same `break` as a genuine last page. All of those
// produced a SUCCEEDED run whose dataset is indistinguishable from a complete one
// -- and in watch-seed mode an under-seeded baseline makes the NEXT run deliver
// and CHARGE pre-existing recalls as "new".
//
// Everything below exists to say that in a field rather than in English: openFDA
// hands us `meta.results.total` on every page, so this Actor always knows how many
// recalls matched and can state delivered-vs-declared per product type.
// `complete` is deliberately kept OUT of `status` -- a type can be `ok` AND
// truncated at once, which is exactly the case this record exists for.
// ---------------------------------------------------------------------------
let lastApiFailure = null;
// Set when the press-release RSS feed could not be read. It is NOT a product-type failure
// (press releases have no typeSummaries entry), so it needs its own flag: during a seed walk
// an unread feed means zero press-release guids in the baseline, which would make the first
// incremental run deliver and CHARGE the whole feed as "new" (h289).
let pressReleaseFetchFailed = null;
// Set when the feed was compatible and requested but never even read, because the enforcement
// walk had already filled maxResults. Distinct from pressReleaseFetchFailed (which means we
// asked and got nothing): here we never asked. Needed because the feed is read LAST, so on the
// DEFAULT maxResults=100 over the default rolling-365-day window -- 5,293 enforcement matches
// measured 2026-11-16 -- the cap is always reached first and the fresher source silently
// contributes nothing to a run that asked for it.
let pressReleasesSkippedByCap = false;
const typeSummaries = new Map();
function summaryFor(productType) {
    let s = typeSummaries.get(productType);
    if (!s) {
        s = {
            productType,
            // Sum of openFDA's own `meta.results.total` over the planned windows.
            // null = we never got a usable plan, which is NOT the same as 0 matches.
            declaredMatches: null,
            // What paging can actually reach: a window bigger than MAX_SKIP is
            // permanently truncated by openFDA, not by us.
            reachableMatches: null,
            windowsPlanned: null,
            windowsScanned: 0,
            scanned: 0,
            delivered: 0,
            skippedSeen: 0,
            status: 'ok',
            complete: true,
            incompleteReason: null,
            incompleteDetail: null,
        };
        typeSummaries.set(productType, s);
    }
    return s;
}
function markIncomplete(productType, reason, detail) {
    const s = summaryFor(productType);
    // First cause wins: it is the one that actually stopped the walk. A later
    // `max-results` stop must never overwrite the upstream failure above it.
    if (s.incompleteReason !== null) return;
    s.complete = false;
    s.incompleteReason = reason;
    s.incompleteDetail = detail;
    log.warning(`[${productType}] ${detail}`);
}

const yearOf = (d) => Number(String(d).slice(0, 4));

// Splits [from,to] into windows each under CHUNK_THRESHOLD rows. Year-boundary ranges are
// inclusive and were live-verified to sum exactly to the unsplit total (no overlap, no gaps).
async function planWindows(productType, from, to) {
    const probe = await fetchPage(productType, buildSearch(from, to), 1, 0);
    if (!probe) {
        // Not "this product type has no matching recalls" -- we never got an answer.
        // The old code returned null here and the caller `continue`d, dropping the
        // entire product type from the run with nothing but a log line to show it.
        markIncomplete(
            productType,
            failureReason('plan-request-failed'),
            `openFDA never answered the initial ${productType} count query (${lastApiFailure}), so NOT ONE `
            + `${productType} recall was scanned. This is not evidence that no ${productType} recall matched.`,
        );
        summaryFor(productType).status = 'not-scanned';
        return null;
    }
    if (probe.total === 0) { summaryFor(productType).declaredMatches = 0; summaryFor(productType).reachableMatches = 0; summaryFor(productType).windowsPlanned = 0; return []; }
    if (probe.total <= CHUNK_THRESHOLD) return recordPlan(productType, [{ from, to, total: probe.total }], true);

    const windows = [];
    const queue = [];
    for (let y = yearOf(from); y <= yearOf(to); y += 1) {
        const wFrom = y === yearOf(from) ? from : `${y}0101`;
        const wTo = y === yearOf(to) ? to : `${y}1231`;
        queue.push({ from: wFrom, to: wTo, depth: 0 });
    }
    while (queue.length) {
        const w = queue.shift();
        const r = await fetchPage(productType, buildSearch(w.from, w.to), 1, 0);
        if (!r) {
            // A failed probe mid-plan used to return a PARTIAL window list that the
            // caller could not tell from a finished one: every remaining date window
            // (often whole years) was then never scanned, and the run still said
            // "Done. Pushed N".
            markIncomplete(
                productType,
                failureReason('plan-request-failed'),
                `Planning the ${productType} date windows failed at ${w.from}..${w.to} (${lastApiFailure}); `
                + `${queue.length + 1} window(s) of that range were never scanned and their recalls are missing `
                + 'from this run.',
            );
            if (!windows.length) { summaryFor(productType).status = 'not-scanned'; return null; }
            return recordPlan(productType, windows, false);
        }
        if (r.total === 0) continue;
        // A single year still over the cap is halved by month; depth guards against a
        // pathological range that can never be split small enough.
        if (r.total > CHUNK_THRESHOLD && w.depth < 2) {
            const y = yearOf(w.from);
            queue.push({ from: w.from, to: `${y}0630`, depth: w.depth + 1 });
            queue.push({ from: `${y}0701`, to: w.to, depth: w.depth + 1 });
            continue;
        }
        if (r.total > CHUNK_THRESHOLD) {
            markIncomplete(
                productType,
                'skip-ceiling',
                `${productType} window ${w.from}..${w.to} has ${r.total} rows and cannot be split further; `
                + `only the first ${MAX_SKIP + MAX_LIMIT} are reachable (openFDA refuses skip>${MAX_SKIP}). Narrow `
                + 'reportDateFrom/reportDateTo to see the rest.',
            );
        }
        windows.push({ from: w.from, to: w.to, total: r.total });
    }
    log.info(`${productType}: split into ${windows.length} date windows (skip cap workaround).`);
    return recordPlan(productType, windows, true);
}

// Records what the plan says is out there, so delivered-vs-declared is a number the
// dataset's consumer can read. `planComplete=false` means the window list itself was
// cut short by a failure, so `declaredMatches` is a floor, not the match count.
function recordPlan(productType, windows, planComplete) {
    const s = summaryFor(productType);
    s.windowsPlanned = windows.length;
    s.declaredMatches = windows.reduce((n, w) => n + w.total, 0);
    s.reachableMatches = windows.reduce((n, w) => n + Math.min(w.total, MAX_SKIP + MAX_LIMIT), 0);
    s.declaredMatchesIsFloor = !planComplete;
    return windows;
}

const isoOf = (v) => {
    const d = String(v ?? '').replace(/[^0-9]/g, '');
    return d.length === 8 ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}` : null;
};

// A deterministic, documented 0-100 severity/recency/scope score — not a machine-learning
// model, just a transparent weighted formula (see README). Built as an answer to competitor
// `benthepythondev/fda-recall-intelligence`'s "AI-powered intelligence score": we do not call
// an LLM for customer-facing inference (standing rule), and a made-up "AI" label on a formula
// like this would be misleading, so this ships as a plainly-explained risk score instead.
const CLASS_SEVERITY = { 'Class I': 100, 'Class II': 60, 'Class III': 25 };
const US_STATES = new Set(
    'AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC'.split(' '),
);

function severityPoints(classification) {
    return CLASS_SEVERITY[classification] ?? 50; // unclassified/unknown: neutral, not zero
}

// Linear decay from 100 (today) to 0 at two years old. Recalls are actionable news; a two-year-old
// one is mostly historical record-keeping, which is why the floor is 0 rather than some non-zero base.
function recencyPoints(isoDate) {
    if (!isoDate) return 50; // no usable date: neutral
    const days = (today - new Date(isoDate)) / 86_400_000;
    if (!Number.isFinite(days)) return 50;
    return Math.max(0, Math.min(100, Math.round(100 - (days / 730) * 100)));
}

// `distribution_pattern` is free text (verified live sample: "New York.", "NY, NJ, PA",
// "Product was shipped to the following states: KY, NC..."). Detecting explicit nationwide/
// international language is reliable; short of that, the number of distinct US state codes
// found in the text is a reasonable proxy for how many people were exposed.
function scopePoints(pattern) {
    if (!pattern) return 40; // unknown: neutral-low, don't reward missing data
    if (/nationwide|worldwide|international/i.test(pattern)) return 100;
    const codes = new Set((pattern.match(/\b[A-Z]{2}\b/g) ?? []).filter((c) => US_STATES.has(c)));
    if (codes.size === 0) return 30; // no recognizable multi-state code: reads as one state/city
    if (codes.size === 1) return 30;
    if (codes.size <= 5) return 55;
    if (codes.size <= 15) return 75;
    return 90;
}

function riskScore(classification, isoDate, distributionPattern) {
    const s = severityPoints(classification);
    const r = recencyPoints(isoDate);
    const d = scopePoints(distributionPattern);
    return Math.round(0.45 * s + 0.3 * r + 0.25 * d);
}

// ---------------------------------------------------------------------------
// Root-cause classification of openFDA's free-text `reason_for_recall` (cycle 2288).
//
// WHY: the competitor section of this README has named `datalayer/fda-recall-enforcement`'s
// root-cause classification since 2026-10-03 as "a genuine analytical field we do not offer at
// all" -- riskScore grades HOW BAD a recall is, never WHY it happened. This closes that gap.
//
// HOW: an ordered, first-match-wins list of documented regexes over the reason text. It is a
// published keyword rule set, not a model call -- no LLM, no network, no inference, and the
// same text always yields the same category (CLAUDE.md rule 2: product runtime must not call
// Claude). Precedence runs most-specific-cause first, so a row reading "undeclared milk ...
// possible Listeria" reports `undeclared_allergen` as the primary cause and carries BOTH in
// `rootCauses`. `contamination_unspecified` is only reported when no specific contaminant rule
// matched, and `other` is a real, honest bucket for text no rule matches -- not a silent null.
//
// MEASURED on two independent 300-row live samples pulled 2026-10-26 (100 newest food + 100
// drug + 100 device rows each): 100% of rows classified on the sample the rules were tuned
// against, and 96.3% on a HOLDOUT sample (skip=2000, older rows, never used for tuning) --
// 11 of 300 fell to `other`. Report the holdout number, not the tuned one.
const ROOT_CAUSE_RULES = [
    ['undeclared_allergen', /undeclared\s+(?:milk|soy|egg|wheat|gluten|peanut|tree\s*nut|almond|cashew|walnut|pecan|hazelnut|pistachio|sesame|fish|anchov|shellfish|crustacean|shrimp|mollusk|sulfite|lupin|mustard|coconut|allergen|major\s+food\s+allergen)|(?:milk|soy|egg|wheat|gluten|peanut|tree\s*nut|sesame|fish|shellfish|sulfite)s?\s+(?:was|were|is|are)\s+not\s+(?:declared|listed)|not\s+declared\s+(?:on|in)\s+the\s+(?:label|contains\s+statement|ingredient)|undeclared\s+allergen|(?:does|did|do)\s+not\s+declare[^.]{0,70}(?:milk|soy|egg|wheat|gluten|peanut|nut|sesame|fish|anchov|shellfish|crustacean|shrimp|sulfite|allergen)|fail(?:s|ed)?\s+to\s+declare[^.]{0,70}(?:milk|soy|egg|wheat|gluten|peanut|nut|sesame|fish|anchov|shellfish|sulfite|allergen)|allergen[^.]{0,40}not\s+declared|allergen\s+(?:not|improperly)\s+declared|improperly\s+declared\s+allergen|omitted\s+(?:it|them|the)?\s*from\s+the\s+contain|(?:contains|containing)\s+undeclared\s+(?:milk|soy|egg|wheat|gluten|peanut|tree\s*nut|sesame|fish|shellfish|sulfite)/i],
    ['undeclared_additive_or_ingredient', /undeclared\s+(?:yellow|red|blue|green|fd&c|color|colour|dye|additive|sugar|sweetener|caffeine|preservative|ingredient)|unapproved\s+(?:dye|color|colour|additive|food\s+additive)|(?:yellow|red|blue|green)\s*(?:no\.?|#)?\s*\d+[^.]{0,40}(?:not\s+(?:listed|declared)|undeclared)|not\s+listed\s+on\s+(?:the\s+)?(?:finished\s+product\s+)?label|may\s+contain\s+undeclared|(?:does|did|do)\s+not\s+declare|fail(?:s|ed)?\s+to\s+declare|not\s+declared\b/i],
    ['undeclared_drug_ingredient', /undeclared\s+(?:drug|active\s+pharmaceutical|sildenafil|tadalafil|vardenafil|sibutramine|phenolphthalein|tianeptine|yohimbine|ephedr|steroid)|contains\s+undeclared\s+(?:sildenafil|tadalafil|vardenafil|sibutramine|drug)|tainted\s+(?:supplement|product)/i],
    ['sterility_failure', /lack\s+of\s+(?:assurance\s+of\s+)?steril|sterility\s+(?:assurance|failure|concern)|loss\s+of\s+steril|non-?steril|breached?\s+steril|steril(?:e|ity)\s+barrier|compromis\w*\s+(?:the\s+)?steril/i],
    ['microbial_contamination', /salmonell|listeria|monocytogenes|\be\.?\s?coli\b|\bstec\b|o157|shiga|clostridium|botulin|cronobacter|sakazakii|staphylococc|bacillus\s+cereus|campylobacter|hepatitis\s+a|norovirus|cyclospora|burkholderia|pseudomonas|serratia|enterobacter|klebsiella|aspergillus|penicillium|\bmold\b|microbial\s+(?:contamination|growth|limits?)|microbiolog|pathogen|coliform|bacteria|fungal|aflatoxin|mycotoxin/i],
    ['chemical_contamination', /nitrosamine|\bndma\b|\bndea\b|\bnmba\b|benzene|ethylene\s+oxide|heavy\s+metal|arsenic|cadmium|mercury|melamine|pesticide|herbicide|glyphosate|ethylene\s+glycol|diethylene\s+glycol|methanol|scombrotoxin|histamine\s+level|ciguatera|\btoxin\b|chemical\s+contamina|residual\s+solvent|lead\s+(?:contamination|levels?|poisoning)|elevated\s+(?:levels?\s+of\s+)?lead|lead\s*\(pb\)|contaminat\w*\s+with\s+(?:a\s+|an\s+)?(?:lead|lubricant|cleaning\s+(?:agent|solution|chemical)|sanitizer|petroleum|hydrocarbon|oil|grease|solvent)/i],
    ['foreign_material', /foreign\s+(?:object|material|matter|body|bodies|tablet|capsule|product)|particulate\s+matter|metal\s+(?:fragment|shaving|piece|particle)|plastic\s+(?:fragment|piece|particle)|glass\s+(?:fragment|piece|particle)|wood\s+(?:fragment|piece)|rubber\s+(?:fragment|piece)|insect|\bpest\b|rodent|\bmice\b|\bmouse\b|\brat\b|filth|extraneous\s+material|visible\s+particle|residual\s+material|small\s+particles?/i],
    ['potency_or_specification_failure', /subpotent|super\s*potent|failed\s+(?:content\s+uniformity|dissolution|assay|impurit|stability|specification|potency|sterility\s+test|usp)|out\s+of\s+specification|\boos\b|impurit(?:y|ies)\/degradation|degradation\s+specification|content\s+uniformity|dissolution\s+(?:failure|specification)|assay\s+(?:failure|result)|stability\s+(?:failure|data|specification)|does\s+not\s+meet\s+(?:the\s+)?(?:product\s+|performance\s+|design\s+)?specification|potency\s+(?:failure|issue|below)|failed\s+in\s+(?:process\s+)?testing|insufficient\s+(?:strength|pull\s+force)/i],
    ['software_defect', /software|firmware|cyber\s*security|vulnerabilit|source\s+code|algorithm|application[^.]{0,30}crash|may\s+crash|system\s+error\s+message|programming\s+error/i],
    ['labeling_error', /mislabel|mis-?label|incorrect\s+label|wrong\s+label|label\s+mix-?up|mixed\s+up|incorrect\s+(?:product|packag)|wrong\s+(?:product|packag|lot)|labeling\s+(?:error|issue|deficien)|incorrect\s+(?:instructions|directions|dosing|dosage)|missing\s+(?:label|lot|instructions)|incorrect\s+(?:expiration|expiry)|label(?:ed|led)\s+as|packaged\s+in\s+the\s+wrong|misbrand|incorrect\s+(?:udi|barcode|ndc)|distributed\s+to\s+incorrect|operator'?s?\s+manual|user\s+manual|instructions?\s+for\s+use|\bifu\b|package\s+insert|nutrition\s+facts|inaccurate\s+(?:nutrition|information|declaration)|labeling\s+(?:updated|revised|revision|change)|updated\s+warning|incorrectly\s+label|label\s+error|^labeling:|incorrect\s+sizing|inadvertently\s+packaged|packaged\s+as\b|instead\s+of\s+the\s+required|mix\s*-?\s*up\s+of|contains\s+incorrect|packed\s+within\s+the\s+kit/i],
    ['packaging_defect', /packaging\s+(?:defect|failure|integrity|issue)|container\s+closure|seal\s+(?:failure|integrity|defect)|leak(?:ing|age)?\s+(?:container|packag|vial|bag)|pouch|child-?resistant\s+packag|cap\s+(?:failure|defect)|crack(?:ed|ing)?\s+(?:vial|container|bottle)|glass\s+breakage|broken\s+(?:vial|seal|container)|defective\s+container|empty\s+or\s+partially\s+full/i],
    ['storage_or_handling', /temperature\s+(?:abuse|excursion|deviation)|cold\s+chain|improper(?:ly)?\s+(?:stored|storage|refrigerat)|storage\s+condition|not\s+refrigerated|non-?temperature-?controlled/i],
    ['cgmp_deviation', /cgmp|\bgmp\b|good\s+manufacturing\s+practice|manufacturing\s+(?:deviation|error|issue|defect|process\s+(?:issue|deviation))|process\s+(?:not\s+validated|validation)|not\s+(?:properly\s+)?validated|quality\s+system|deviation\s+from|inadequate\s+weld|not\s+properly\s+(?:eviscerated|processed|cooked|pasteuriz)|inconsistent\s+(?:blending|mixing)|blend\s+uniformity|released\s+without\s+(?:full\s+)?testing|without\s+(?:full\s+)?testing\s+being\s+performed/i],
    ['unapproved_or_uncleared', /lack\s+of\s+510\(?k\)?|without\s+510\(?k\)?|unapproved\s+(?:drug|device|new\s+drug)|not\s+(?:been\s+)?(?:approved|cleared)\s+by\s+(?:the\s+)?fda|marketed\s+without\s+(?:approval|clearance)|lacks?\s+(?:fda\s+)?(?:approval|clearance|premarket)|unauthoriz|not\s+approved\s+for/i],
    ['supplier_or_upstream_recall', /recalled\s+by\s+(?:the\s+|its\s+)?supplier|supplier(?:'s)?\s+recall|upstream\s+recall|ingredient\s+(?:was\s+)?recalled|due\s+to\s+(?:a\s+)?recall(?:ed)?\s+(?:of|by)|contains\s+recalled|downstream\s+(?:recall|product)|subject\s+to\s+(?:a\s+)?recall|recalled\s+(?:ingredient|component)|manufactured\s+with\s+recalled|manufacturer-?recalled/i],
    ['shelf_life_or_expiry', /shelf\s+life|expir(?:ation|ed|y)|beyond\s+use\s+date|out\s+of\s+date/i],
    ['physical_appearance_change', /discolo(?:u)?r|crystalliz|precipitat|cloudy|clump|off-?odor|odor\b|separation\s+of\s+(?:the\s+)?(?:emulsion|product)/i],
    ['device_malfunction', /malfunction|may\s+(?:fail|disconnect|detach|break|separate|fractur|leak|loosen)|fail(?:ure|ed)\s+to\s+(?:deliver|function|operate|alarm)|battery|mechanical\s+(?:failure|defect)|crack|fractur|disconnect|loosen|\bleak|degrad(?:ed|ation)|does\s+not\s+(?:function|operate|perform)|inaccurate\s+(?:result|reading|measurement)|false\s+(?:positive|negative|result)|incorrect\s+(?:result|reading|dose|measurement)|defective\s+(?:delivery|component|part|device)|fire\s+hazard|overheat|short\s+circuit|electrical\s+(?:hazard|failure)|increased\s+resistance|break(?:ing|age)\b|falsely\s+(?:high|low|elevated)|false\s+elevati|positive\s+bias|move\s+unexpectedly|electromagnetic\s+noise|design\s+(?:issue|defect|flaw)|void\s+in\s+the\s+material|adverse\s+events?|users?\s+fail/i],
    ['contamination_unspecified', /contaminat/i],
];
function classifyRootCause(reason) {
    if (!reason || !String(reason).trim()) return { rootCause: null, rootCauses: [] };
    const text = String(reason);
    const hits = ROOT_CAUSE_RULES.filter(([, re]) => re.test(text)).map(([c]) => c);
    if (hits.length === 0) return { rootCause: 'other', rootCauses: ['other'] };
    const specific = hits.filter((c) => c !== 'contamination_unspecified');
    const out = specific.length ? specific : hits;
    return { rootCause: out[0], rootCauses: out };
}

// Repeat-offender signal: how many recalls openFDA has on record for this EXACT firm string on
// this same productType feed, all-time -- not the run's own window, which is why this needs its
// own query rather than reusing the page the row came from.
// RESOLVED 2026-10-26 (c2294 left this discrepancy open, c2297 closed it), and RE-MEASURED
// LIVE 2026-12-02 (c4068) with every number below byte-identical -- 120/111 and the same four
// buckets, so this discrepancy is a stable property of openFDA's analyzer, not a data blip: a bare
// `search=recalling_firm:"Pfizer Inc."` returns 120, but `count=recalling_firm.exact` buckets the
// SAME firm at only 111. Live-diffed the aggregation: 111 ("Pfizer Inc.") + 5 ("Pfizer Inc") + 2
// ("PFIZER INC") + 2 ("PFIZER, INC") = 120 exactly -- the bare `search=` clause is NOT a strict
// phrase match, it normalizes case/punctuation and silently merges distinct literal strings,
// which would overcount any firm with inconsistent capitalization in FDA's own data (common).
// `search=recalling_firm.exact:"Pfizer Inc."` (the literal string, `.exact` suffix INSIDE the
// search clause, not just as a `count=` aggregation) returns 111 -- matching the hand-countable
// `.exact` bucket exactly, so that is the form used below. Caveat shipped in the README/FAQ, not
// just here: openFDA's counts grow as new recalls are filed, so this is "as of the run", not a
// permanent figure.
const firmCountCache = new Map();
let firmCountWarned = false;
async function firmRecallCount(productType, firm) {
    if (!includeFirmHistory || !firm) return null;
    const key = `${productType}::${firm}`;
    if (firmCountCache.has(key)) return firmCountCache.get(key);
    // Deliberately NOT cached as null here -- a time-budget skip is run-state, not firm-state, so
    // a later row (with less work left to do) should still get a real try.
    if (!timeBudgetOk()) return null;
    let total = null;
    try {
        const resp = await gotScraping({
            url: `${ENDPOINTS[productType]}?search=recalling_firm.exact:${quote(firm)}&limit=1`,
            responseType: 'text',
            throwHttpErrors: false,
            retry: { limit: 0 },
            timeout: { request: 15000 },
            headers: { accept: 'application/json' },
        });
        if (resp.statusCode === 200) {
            total = JSON.parse(resp.body)?.meta?.results?.total ?? null;
        } else if (resp.statusCode === 404) {
            total = 0; // openFDA's "no matches" shape, same as fetchPage's handling above
        } else {
            throw new Error(`HTTP ${resp.statusCode}`);
        }
    } catch (err) {
        if (!firmCountWarned) {
            firmCountWarned = true;
            log.warning(`firmRecallCount lookup failed (${err.message}); leaving firmRecallCount null on affected row(s) (logged once per run).`);
        }
    }
    firmCountCache.set(key, total);
    return total;
}

async function normalize(r, productType) {
    // `openfda` appears on drug rows ONLY -- 0 of 29598 food and 0 of 40481 device rows carry
    // it (`_exists_:openfda`, re-verified live 2026-11-15), so these flattened fields are
    // advertised for drug recalls only and come back null for the other two product types.
    // But it is NOT on all drug rows: only 2934 of 18110 (16.2%) have an `openfda` block at
    // all. An earlier version of this comment read "verified 5/5 drug rows populated", which
    // was a lucky n=5 draw off the newest page (fill there is ~33%, not 100%) and badly
    // overstated coverage. Fill is strongly recency-skewed by report_date year: 2016 6%,
    // 2019 9%, 2022 21%, 2024 40%, 2025 47%, 2026 54%. Null openfda fields on a drug row are
    // therefore normal and expected, especially pre-2020 -- do NOT treat them as a
    // parse/mapping bug.
    //
    // The block is all-or-nothing only for SOME of the 12 subfields we flatten, NOT all of
    // them -- an earlier version of this comment said "every subfield we flatten
    // (brand_name/generic_name/manufacturer_name) is present on exactly those same rows --
    // the block is all-or-nothing per row", which is true of those three but was read as
    // covering the whole block (the README said "and the rest") and is false for half of it.
    // `_exists_` per subfield, of the 2934 openfda-bearing drug rows, re-verified 2026-11-15
    // (2026-11-08 figures in parentheses -- every ratio held, the archive itself shrank):
    //   brand_name 2934, generic_name 2934, manufacturer_name 2934, product_ndc 2934,
    //   package_ndc 2934, spl_set_id 2934   <- these 6 really are all-or-nothing together
    //   application_number 2886 (98.4%), route 2887 (98.4%), unii 2872 (97.9%),
    //   substance_name 2872 (97.9%), rxcui 2828 (96.4%), upc 1408 (48.0%)  <- sparser
    // `upc` is the outlier by far: 1526 rows carry a filled brand_name with NO upc, and 0 rows
    // carry a upc without a brand_name (so upc is a strict subset, never an independent hit).
    // A null `upc` next to a filled `brandName` is upstream sparsity, not a flattening bug.
    const o = r.openfda ?? {};
    const first = (v) => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null));
    const list = (v) => (Array.isArray(v) ? Array.from(new Set(v.filter(Boolean))) : []);
    return {
        source: 'enforcement',
        productType,
        recallNumber: r.recall_number ?? null,
        eventId: r.event_id != null ? String(r.event_id) : null,
        status: r.status ?? null,
        classification: r.classification ?? null,
        voluntaryMandated: r.voluntary_mandated ?? null,
        initialFirmNotification: r.initial_firm_notification ?? null,

        recallingFirm: r.recalling_firm ?? null,
        city: r.city ?? null,
        state: r.state ?? null,
        country: r.country ?? null,

        productDescription: r.product_description ?? null,
        productQuantity: r.product_quantity ?? null,
        reasonForRecall: r.reason_for_recall ?? null,
        distributionPattern: r.distribution_pattern ?? null,
        codeInfo: r.code_info ?? null,
        moreCodeInfo: r.more_code_info ?? null,

        // openFDA stores every date as a YYYYMMDD string; these are ISO for spreadsheet sanity.
        reportDate: isoOf(r.report_date),
        recallInitiationDate: isoOf(r.recall_initiation_date),
        centerClassificationDate: isoOf(r.center_classification_date),
        terminationDate: isoOf(r.termination_date),

        riskScore: includeRiskScore
            ? riskScore(r.classification, isoOf(r.recall_initiation_date) ?? isoOf(r.report_date), r.distribution_pattern)
            : null,

        // WHY the recall happened, from the free-text reason -- see ROOT_CAUSE_RULES above.
        ...(includeRootCause ? classifyRootCause(r.reason_for_recall) : { rootCause: null, rootCauses: [] }),

        // HOW OFTEN this firm has recalled on this feed, all-time -- see firmRecallCount above.
        firmRecallCount: await firmRecallCount(productType, r.recalling_firm),

        // drug-only, see comment above
        brandName: first(o.brand_name),
        genericName: first(o.generic_name),
        manufacturerName: first(o.manufacturer_name),
        substanceName: list(o.substance_name),
        productNdc: list(o.product_ndc),
        packageNdc: list(o.package_ndc),
        upc: list(o.upc),
        applicationNumber: first(o.application_number),
        drugRoute: list(o.route),
        rxcui: list(o.rxcui),
        unii: list(o.unii),
        splSetId: first(o.spl_set_id),

        // Only ever populated on source:"press_release" rows -- see normalizePressRelease below.
        pressReleaseTitle: null,
        sourceUrl: null,
    };
}

// ---------------------------------------------------------------------------
// Optional 2nd source: FDA's own recall press-release RSS feed. openFDA's enforcement API (the
// only source above, and every other FDA-recall Actor on the Store) lags real recall announcements
// by over a week -- measured live 2026-09-20: newest enforcement report_date was 11 days stale,
// while this feed already had an item from 9 days ahead of that. It is a rolling ~20-item window
// (roughly 3 weeks), not an archive, so it complements the enforcement history rather than
// replacing it -- hence includePressReleases defaults to false and is purely additive.
const PRESS_RELEASE_RSS_URL = 'https://www.fda.gov/about-fda/contact-fda/stay-informed/rss-feeds/recalls/rss.xml';

function decodeXmlEntities(s) {
    return String(s ?? '')
        .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
        .replace(/&amp;/g, '&')
        .trim();
}

// Deliberately a small hand-rolled regex parser, not a real XML library: the feed's shape is
// fixed and simple (verified live, cycle 528/529 -- exactly title/link/description/pubDate/
// dc:creator/guid per <item>, no nesting), and this box avoids extra dependencies where a few
// lines of regex do the job (see standing memory-budget rule).
function parseRssItems(xml) {
    const items = [];
    const itemRe = /<item>([\s\S]*?)<\/item>/g;
    let m;
    while ((m = itemRe.exec(xml))) {
        const block = m[1];
        const grab = (tag) => {
            const r = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`).exec(block);
            return r ? decodeXmlEntities(r[1]) : null;
        };
        const title = grab('title');
        const link = grab('link');
        const description = grab('description');
        const pubDateRaw = grab('pubDate');
        const guid = grab('guid') ?? link;
        if (!title || !link) continue; // malformed item; skip rather than emit a broken row
        // RFC-822 with an EDT/EST zone abbreviation -- Node's Date parser resolves these to the
        // correct UTC offset natively (verified live: "...17:48:00 EDT" -> ...21:48:00.000Z).
        const pubDateMs = pubDateRaw ? Date.parse(pubDateRaw) : NaN;
        items.push({
            title,
            link,
            description,
            guid,
            pubDateIso: Number.isFinite(pubDateMs) ? new Date(pubDateMs).toISOString() : null,
        });
    }
    return items;
}

async function fetchPressReleases() {
    let resp;
    try {
        resp = await gotScraping({
            url: PRESS_RELEASE_RSS_URL,
            responseType: 'text',
            throwHttpErrors: false,
            retry: { limit: 1 },
            timeout: { request: 20000 },
            headers: { accept: 'application/rss+xml, application/xml, text/xml' },
        });
    } catch (err) {
        pressReleaseFetchFailed = `the FDA press-release RSS feed request failed (${err.message})`;
        log.warning(`FDA press-release RSS feed request failed (${err.message}); skipping press releases this run.`);
        return [];
    }
    if (resp.statusCode !== 200) {
        pressReleaseFetchFailed = `the FDA press-release RSS feed returned HTTP ${resp.statusCode}`;
        log.warning(`FDA press-release RSS feed returned ${resp.statusCode}; skipping press releases this run.`);
        return [];
    }
    const items = parseRssItems(resp.body);
    if (!items.length) log.warning('FDA press-release RSS feed returned 200 but no parseable <item> entries.');
    return items;
}

// classification is always null for these rows (the feed doesn't carry one), so severityPoints
// has no input to score -- riskScore is left null rather than silently scoring press releases on
// a different, undocumented scale than enforcement rows.
function normalizePressRelease(item) {
    const reportDate = item.pubDateIso ? item.pubDateIso.slice(0, 10) : null;
    return {
        source: 'press_release',
        productType: null,
        recallNumber: null,
        eventId: null,
        status: null,
        classification: null,
        voluntaryMandated: null,
        initialFirmNotification: null,
        recallingFirm: null,
        city: null,
        state: null,
        country: null,
        productDescription: item.title,
        productQuantity: null,
        reasonForRecall: item.description,
        distributionPattern: null,
        codeInfo: null,
        moreCodeInfo: null,
        reportDate,
        recallInitiationDate: null,
        centerClassificationDate: null,
        terminationDate: null,
        riskScore: null,
        // Unlike riskScore (which needs a `classification` the feed never carries), the root-cause
        // rules read only the reason text, which these rows do have -- so they are classified too.
        ...(includeRootCause ? classifyRootCause(item.description) : { rootCause: null, rootCauses: [] }),
        // The press-release feed never carries a firm name (see recallingFirm: null above), so
        // there is nothing to look up -- always null here, no network call.
        firmRecallCount: null,
        brandName: null,
        genericName: null,
        manufacturerName: null,
        substanceName: [],
        productNdc: [],
        packageNdc: [],
        upc: [],
        applicationNumber: null,
        drugRoute: [],
        rxcui: [],
        unii: [],
        splSetId: null,
        pressReleaseTitle: item.title,
        sourceUrl: item.link,
    };
}

let pushed = 0;
let chargeLimitHit = false;
// The charge settles BEFORE the row is saved, so a throw from `Actor.pushData` leaves the buyer
// paying for a row they never receive (the c4348 shape, confirmed to recur in production and
// already fixed fleet-wide on federal-register-scraper/grants-gov-scraper/clinicaltrials-scraper/
// court-records-scraper/etc.). With no local try/catch here and no outer one anywhere around the
// top-level round-robin walk below, the throw would kill the process before RUN_SUMMARY, the
// status message, the webhook or Actor.exit() ever ran -- an already-charged row lost completely
// unseen, and Apify exposes no in-run way to reverse a settled charge. The fix is to catch it,
// stop the walk cleanly (the same `return false` shape as the charge-limit branch above), and
// record it where a pipeline can read it (see the run-level override in RUN_SUMMARY below).
let pushCrashError = null;
const isPPE = Actor.getChargingManager().getPricingInfo().isPayPerEvent;
async function pushResult(item) {
    if (isPPE) {
        const r = await Actor.charge({ eventName: 'result', count: 1 });
        if (r.chargedCount === 0) { chargeLimitHit = true; return false; }
        try {
            await Actor.pushData(item); pushed += 1;
        } catch (err) {
            pushCrashError = 'This run was charged for 1 result that then failed to save '
                + `(${err.message}). Apify settles a charge the instant it is made with no in-run way `
                + 'to reverse it, so this charge cannot be undone here -- if it needs reviewing, '
                + "contact Apify support from this Actor's page in Apify Console. Stopping the run now "
                + 'rather than risk this happening again unseen.';
            return false;
        }
        if (r.eventChargeLimitReached) chargeLimitHit = true;
        return !r.eventChargeLimitReached && pushed < maxResults;
    }
    await Actor.pushData(item); pushed += 1;
    return pushed < maxResults;
}

log.info(
    `openFDA recalls: productTypes=[${productTypes.join(',')}] `
    + (lookupMode ? `${dateField} window ignored (recallNumber/eventId lookup, full history) ` : `${dateField} ${reportDateFrom}..${reportDateTo} `)
    + `sort=${SORT} maxResults=${maxResults}`
    + (classifications.length ? ` classifications=[${classifications.join(', ')}]` : '')
    + (states.length ? ` states=[${states.join(',')}]` : '')
    + (countries.length ? ` countries=[${countries.join(',')}]` : '')
    + (recallNumber ? ` recallNumber="${recallNumber}"` : '')
    + (eventId ? ` eventId="${eventId}"` : '')
    + (recallingFirm ? ` recallingFirm="${recallingFirm}"` : '')
    + (city ? ` city="${city}"` : '')
    + (voluntaryMandated ? ` voluntaryMandated="${voluntaryMandated}"` : '')
    + (searchQuery ? ` searchQuery="${searchQuery}"` : '')
    + (watchMode ? ` watchLabel="${watchLabel}"` : '')
    + (includePressReleases ? ` includePressReleases=${runPressReleases}${runPressReleases ? '' : ' (skipped, see warning above)'}` : ''),
);

// recall_number is unique per recall; event_id groups several products in one event and is the
// fallback identity when a row has no recall_number. Shared by the real push loop AND the
// watch-mode seed walk below so the two can never disagree on what a recall's stable id is.
function dedupKeyOf(productType, row) {
    return `${productType}:${row.recall_number ?? `${row.event_id}:${row.product_description}`}`;
}

// One page-buffered reader per product type. Rows are emitted round-robin (one per type per
// round) rather than draining one type before the next: a single page holds up to 1000 rows,
// so sequential draining would make any maxResults under a page size return 100% food and
// 0% drug/device.
const pageSize = Math.min(MAX_LIMIT, Math.max(20, Math.min(maxResults, 200)));
const readers = [];
if (!(watchMode && seeding)) {
    for (const productType of productTypes) {
        const windows = await planWindows(productType, reportDateFrom, reportDateTo);
        // API failed for this type; the others still run -- but the failure is now on
        // the record (markIncomplete inside planWindows) instead of vanishing here.
        if (windows === null) continue;
        readers.push({ productType, windows, windowIdx: 0, skip: 0, buffer: [], done: !windows.length, pushed: 0 });
    }
}

async function refill(reader) {
    while (!reader.buffer.length && !reader.done) {
        const w = reader.windows[reader.windowIdx];
        if (!w) { reader.done = true; return; }
        if (reader.skip >= w.total || reader.skip > MAX_SKIP) {
            reader.windowIdx += 1;
            reader.skip = 0;
            summaryFor(reader.productType).windowsScanned += 1;
            continue;
        }
        const limit = Math.min(pageSize, w.total - reader.skip);
        const page = await fetchPage(reader.productType, buildSearch(w.from, w.to), limit, reader.skip);
        if (!page) {
            // Was: silently identical to "this product type is exhausted".
            markIncomplete(
                reader.productType,
                failureReason('search-request-failed'),
                `The ${reader.productType} walk stopped at window ${w.from}..${w.to} offset ${reader.skip} because `
                + `openFDA did not answer (${lastApiFailure}); the rest of that window and every window after it `
                + 'was not scanned.',
            );
            reader.done = true;
            return;
        }
        reader.skip += limit;
        if (!page.results.length) { reader.windowIdx += 1; reader.skip = 0; summaryFor(reader.productType).windowsScanned += 1; continue; }
        reader.buffer = page.results;
    }
}

// Seeding only needs ids, so it walks every window at the API's own max page size (1000, not the
// smaller `pageSize` the real run uses) rather than reusing the `readers` structure above -- the
// federal-register-scraper trap (cycle 297) was a seed silently inheriting a small per-page size
// tied to maxResults and stopping short of the full match set. This still calls the exact same
// `planWindows`/`fetchPage`/`buildSearch` functions the real run uses, so the two walks can never
// page the underlying API differently -- only how many rows they keep differs (ids vs full rows).
// Unbounded by maxResults on purpose: a baseline that stopped early would report every recall past
// the stopping point as "new" on the first incremental run.
async function seedBaseline() {
    for (const productType of productTypes) {
        const windows = await planWindows(productType, reportDateFrom, reportDateTo);
        if (windows === null) continue;
        for (const w of windows) {
            let skip = 0;
            for (;;) {
                if (skip >= w.total || skip > MAX_SKIP) break;
                const limit = Math.min(MAX_LIMIT, w.total - skip);
                const page = await fetchPage(productType, buildSearch(w.from, w.to), limit, skip);
                // Split apart: a failed request is NOT a finished window. Collapsing the
                // two under-seeds the baseline, and every recall past the failure point
                // is then delivered and CHARGED as "new" on the next incremental run.
                if (!page) {
                    markIncomplete(
                        productType,
                        failureReason('search-request-failed'),
                        `The ${productType} baseline walk stopped at window ${w.from}..${w.to} offset ${skip} because `
                        + `openFDA did not answer (${lastApiFailure}). Recalls past that point are NOT in the baseline, `
                        + 'so the next incremental run on this watch label would deliver and charge them as new. '
                        + 'Re-run the seed (delete nothing; seeding overwrites the baseline) before relying on it.',
                    );
                    break;
                }
                if (!page.results.length) break;
                for (const row of page.results) watchSeen.set(dedupKeyOf(productType, row), snapshotOf(row));
                summaryFor(productType).scanned += page.results.length;
                skip += limit;
                if (watchSeen.size >= SEED_CAP) {
                    markIncomplete(
                        productType,
                        'seed-cap',
                        `Watch label "${watchLabel}" seed hit the ${SEED_CAP}-recall cap before scanning the whole `
                        + 'match set. Narrow the query (a shorter date window, a classification, a state) so the '
                        + 'whole result set fits, or the first incremental run will report recalls past the cap as new.',
                    );
                    log.info(`Baseline walk: ${watchSeen.size} recall id(s) recorded.`);
                    return;
                }
                if (page.results.length < limit) break; // last page of this window
            }
            summaryFor(productType).windowsScanned += 1;
        }
    }
    if (runPressReleases) {
        const items = await fetchPressReleases();
        for (const item of items) watchSeen.set(`press_release:${item.guid}`, { status: null, classification: null });
        log.info(`Baseline walk: +${items.length} FDA press release(s) recorded.`);
    }
    log.info(`Baseline walk: ${watchSeen.size} recall id(s) recorded.`);
}

let scanned = 0;
let skippedSeen = 0;

if (watchMode && seeding) {
    await seedBaseline();
} else {
    const seen = new Set();
    let keepGoing = true;

    while (keepGoing && pushed < maxResults && readers.some((r) => !r.done || r.buffer.length)) {
        let emitted = false;
        for (const reader of readers) {
            if (!keepGoing || pushed >= maxResults) break;
            await refill(reader);
            const row = reader.buffer.shift();
            if (!row) continue;
            emitted = true;
            scanned += 1;
            summaryFor(reader.productType).scanned += 1;
            const key = dedupKeyOf(reader.productType, row);
            if (seen.has(key)) continue;
            seen.add(key);
            // Already delivered under this watch label: normally dropped before any charge, so a
            // recall is never paid for twice -- UNLESS watchChanges is on and its status or
            // classification moved since we last saw it, in which case it is re-delivered
            // (charged like a new row) tagged with exactly what changed.
            if (watchMode && watchSeen.has(key)) {
                const nextSnap = snapshotOf(row);
                const change = watchChanges ? changesBetween(watchSeen.get(key), nextSnap) : null;
                if (!change) {
                    // Snapshot kept current either way, so turning watchChanges on later detects
                    // only drift from that point, not a backlog since the baseline.
                    watchSeen.set(key, nextSnap);
                    skippedSeen += 1;
                    summaryFor(reader.productType).skippedSeen += 1;
                    continue;
                }
                reader.pushed += 1;
                const before = pushed;
                keepGoing = await pushResult({
                    ...(await normalize(row, reader.productType)),
                    _watchChangeType: change.types,
                    _watchPrevious: change.previous,
                });
                if (pushed > before) { watchSeen.set(key, nextSnap); changedCount += 1; summaryFor(reader.productType).delivered += 1; }
                continue;
            }
            reader.pushed += 1;
            const before = pushed;
            keepGoing = await pushResult(await normalize(row, reader.productType));
            // Recorded as delivered only after the charge actually succeeded -- anything dropped
            // by maxResults or a charge limit stays "new" for the next run.
            if (pushed > before) summaryFor(reader.productType).delivered += 1;
            if (watchMode && pushed > before) watchSeen.set(key, snapshotOf(row));
        }
        if (!emitted) break;
    }

    // An early stop leaves every product type short of its declared match set, and
    // until now it was recorded nowhere at all -- the run just said "Done. Pushed N".
    // `pushCrashError === null`: a push crash also clears `keepGoing`, and without this guard every
    // product type was labelled `max-results` with the detail "Stopped at maxResults=12" on a run
    // that actually stopped at 2 rows -- the same false-claim family as the zero-row messages below.
    // Skipping this block lets those types fall through to the `not-reached` loop underneath, which
    // is the truthful per-type statement (their windows were genuinely not exhausted).
    if (pushCrashError === null && (!keepGoing || pushed >= maxResults)) {
        const reason = chargeLimitHit ? 'charge-limit' : 'max-results';
        const detail = chargeLimitHit
            ? 'Stopped by the run\'s maximum-cost limit before the match set was exhausted; raise it to get the rest.'
            : `Stopped at maxResults=${maxResults}; matching recalls past this point were not returned.`;
        for (const reader of readers) {
            if (!reader.done || reader.buffer.length) markIncomplete(reader.productType, reason, detail);
        }
    }
    // A type whose reader never ran out of windows is short regardless of why the
    // round-robin left it behind.
    for (const reader of readers) {
        const s = summaryFor(reader.productType);
        if (!reader.done && s.complete) markIncomplete(reader.productType, 'not-reached', `The ${reader.productType} walk ended before its windows were exhausted.`);
    }

    for (const reader of readers) log.info(`${reader.productType}: pushed ${reader.pushed} recalls.`);

    if (runPressReleases && pushed >= maxResults) {
        // The buyer paid for the flag and got none of it. Say so on every channel rather than
        // letting the "on" line in the effective-config log stand as the last word.
        pressReleasesSkippedByCap = true;
        log.warning(
            `includePressReleases is on, but maxResults=${maxResults} was already filled by enforcement `
            + 'records before the press-release feed is read (the feed is read last), so NO press releases '
            + 'are in this run. The feed is the FRESHER source, so this silently costs you exactly the rows '
            + `you turned it on for: ${maxResultsAtCeiling ? 'maxResults is already at this Actor\'s maximum of 50000, so raising it is not an option -- narrow' : 'raise maxResults, or narrow'} the enforcement side so it fits under the `
            + 'cap (a recent reportDateFrom is the usual fix).',
        );
    } else if (runPressReleases) {
        const items = await fetchPressReleases();
        scanned += items.length;
        let prPushed = 0;
        for (const item of items) {
            if (pushed >= maxResults) break;
            if (searchQuery) {
                const hay = `${item.title} ${item.description ?? ''}`;
                if (!matchesPhrase(hay, searchQuery)) continue;
            }
            const day = item.pubDateIso ? item.pubDateIso.slice(0, 10).replace(/-/g, '') : null;
            if (day && (day < reportDateFrom || day > reportDateTo)) continue;
            const key = `press_release:${item.guid}`;
            // watchChanges is a no-op for press releases (spec: they have no status/classification
            // to change), so an already-seen guid is always just skipped, never re-delivered.
            if (watchMode && watchSeen.has(key)) {
                skippedSeen += 1;
                continue;
            }
            const before = pushed;
            const keep = await pushResult(normalizePressRelease(item));
            if (pushed > before) {
                prPushed += 1;
                if (watchMode) watchSeen.set(key, { status: null, classification: null });
            }
            if (!keep) break;
        }
        log.info(`press_release: pushed ${prPushed} FDA press release(s) (${items.length} fetched from the feed).`);
    }
}

// A SEED walk cut short by an upstream error must save NOTHING (h289, first fixed on
// federal-register-scraper cycle 683): saving the partial id set as the baseline makes the first
// incremental run treat every recall past the failure point as "new" and CHARGE for it. A seed
// charges nothing, so re-seeding later is free -- there is nothing lost by not persisting here.
// Deliberately NOT gated on `seed-cap`/`skip-ceiling`: those are the buyer's query being too
// broad, are reported in RUN_SUMMARY and the status message, and a capped baseline is still
// strictly better than none. Only a source that never answered gets the no-save treatment.
const SEED_UPSTREAM_FAILURES = new Set(['plan-request-failed', 'search-request-failed', 'time-budget']);
const seedFailure = seeding
    ? ([...typeSummaries.values()].find((s) => SEED_UPSTREAM_FAILURES.has(s.incompleteReason))?.incompleteDetail
        ?? pressReleaseFetchFailed
        ?? null)
    : null;

if (watchMode && seedFailure) {
    log.warning(
        `Baseline walk for watch label "${watchLabel}" was cut short (${seedFailure}), so NO baseline was saved. `
        + 'A partial baseline would have caused every recall past the stopping point to be delivered and charged '
        + `as "new" on your next run. ${lastErrorWasInput
            ? `Do NOT just re-run: openFDA rejected the query itself (HTTP ${lastErrorStatus}), so the same input `
                + 'will fail the same way. Fix the filters named above first.'
            : 'Re-run the same label and filters once the source recovers.'}`,
    );
} else if (watchMode) {
    await saveWatchRecord(seeding ? 'seeded' : 'incremental');
    if (seeding) {
        log.info(
            `Baseline saved for watch label "${watchLabel}": ${watchSeen.size} recall(s) recorded as already-seen, `
            + `0 results returned, 0 charged. The next run on this label and these filters returns only new recalls.${truncationNote()}`,
        );
    } else {
        log.info(
            `Watch label "${watchLabel}": ${pushed - changedCount} new recall(s)`
            + (watchChanges ? ` and ${changedCount} changed recall(s) (status/classification)` : '')
            + ` since the last run (${skippedSeen} already-delivered, unchanged row(s) skipped, uncharged); baseline now holds ${watchSeen.size}.${truncationNote()}`,
        );
    }
}

// watchLabel/recallNumber/eventId/searchQuery carry no schema maxLength, so a caller-supplied
// value echoed into a status message is unbounded on its own.
const echoCap = (s, max) => (String(s).length > max ? `${String(s).slice(0, max)}...` : String(s));

// Built once and reused below for `setStatusMessage` (cycle 1759) -- until this fix these were
// log-only, so a complete run with 0 rows showed bare "Succeeded" in the Console with the cause
// visible only in the log. Watch-mode SEEDING stays silent (0 rows there is the documented
// by-design baseline result, not an empty search), matching every prior Actor in this audit.
let zeroRowMessage = null;
// Reserved out of the clamp at the setStatusMessage call site below, never concatenated into
// `zeroRowMessage` itself -- see the clampStatusMessage comment above for the measured case.
let zeroRowSuffix = '';
// `pushCrashError === null` on all three arms: with a charged row lost, `pushed === 0` is not an
// empty result set, and every branch below would state as fact that nothing matched / nothing is
// new -- a flatly false claim to the buyer who was just billed for a row. The status-message chain
// below already prefers the INCOMPLETE branch, but these `log.warning` calls fire regardless, so
// the guard has to be here rather than only at the setStatusMessage call site.
if (pushCrashError === null && pushed === 0 && watchMode && !seeding) {
    // `watchLabel` has no schema maxLength, so the status-message copy is echo-capped while the
    // log line below keeps the full label (the full value is what actually keys the watch record).
    const nothingNew = (label) => `Nothing new for watch label "${label}" since its last run -- all ${skippedSeen} matching recall(s) `
        + 'had already been delivered. That is the expected result most of the time; you were charged for nothing.';
    // Without this, a run that CAN NEVER report a change (see watchChangeBlindFilters above)
    // is byte-for-byte indistinguishable from a healthy quiet run -- and this is a monitor, so
    // the buyer schedules it and stops looking.
    zeroRowSuffix = watchChangeBlindFilters.length
        ? ` NOTE: this run also cannot report any ${watchChangeBlindFilters.join('/')} change at all `
        + '(see the change-blind-filter warning above), so "nothing changed" is not evidence here.'
        : '';
    zeroRowMessage = nothingNew(echoCap(watchLabel, 60));
    log.warning(nothingNew(watchLabel) + zeroRowSuffix);
} else if (pushCrashError === null && pushed === 0 && !seeding && lookupMode) {
    // The causes below this branch are all about OTHER filters narrowing the result -- moot here,
    // since buildSearch() now skips every one of them in lookupMode (recallNumber/eventId is an
    // exact-identity lookup, not a narrowing filter). A miss means the value itself, or the
    // productTypes endpoint it was searched against, is wrong -- not a filter combination.
    // Same echo-cap reasoning as the watch branch: recallNumber/eventId carry no schema
    // maxLength, and the two numbered causes at the end are the actionable part of this message --
    // a 300-char typo'd id must not be what pushes them past Apify's cut.
    const noLookupMatch = (rn, ev) => `No recall matched ${rn ? `recallNumber="${rn}"` : ''}`
        + `${rn && ev ? ' / ' : ''}${ev ? `eventId="${ev}"` : ''}`
        + ` across productTypes=[${productTypes.join(',')}] (full history, every other filter ignored as documented). `
        + 'Most likely: (1) a typo in the exact value -- recall numbers look like "F-1233-2022", event ids are plain '
        + 'numbers like "90105"; (2) the recall lives on a product type not selected here -- recall numbers are not '
        + 'unique across food/drug/device, so set productTypes to all three (or leave it empty) if unsure which one.';
    zeroRowMessage = noLookupMatch(recallNumber && echoCap(recallNumber, 40), eventId && echoCap(eventId, 40));
    log.warning(noLookupMatch(recallNumber, eventId));
} else if (pushCrashError === null && pushed === 0 && !seeding) {
    // When a drug-name filter is set it LEADS, instead of trailing as cause (5) (cycle 2888).
    // The generic list only said those filters "only ever match drug recalls", which diagnoses
    // nothing for the buyer most likely to hit this: someone who already selected
    // productTypes=["drug"] and searched a name over an older window. The real cause is
    // coverage, and it is measured -- openFDA's NDC cross-reference exists on just 2934 of
    // 18110 drug rows (16.2%, 2026-11-15) and is strongly recency-skewed (2016 6%, 2019 9%,
    // 2022 21%, 2024 40%, 2025 47%, 2026 54%) -- and it has a real workaround, so both go in
    // the message at the point of failure rather than only in the README FAQ.
    const nameFilters = [brandName && 'brandName', genericName && 'genericName',
        manufacturerName && 'manufacturerName'].filter(Boolean);
    if (nameFilters.length) {
        // Name the filter when there is one, say "the drug-name filters" when there are several --
        // joining all three by name pushes this past the 500-char status cap (513) and would get
        // the workaround cut off, which is the one part the buyer needs.
        zeroRowMessage = `No recalls matched (scanned ${scanned}). Most likely: `
            + `${nameFilters.length > 1 ? 'the drug-name filters' : nameFilters[0]} can only match `
            + 'the 16.2% of DRUG rows carrying openFDA\'s NDC '
            + 'cross-reference (2934 of 18110, worse pre-2020); no food or device row can match them '
            + 'at all. Fix: filter recallingFirm instead (all rows, all years) and match the drug name '
            + 'client-side on productDescription, or widen to a recent window. Also: filters are ANDed; '
            + `dates run on ${dateField}; states = the FIRM's state; searchQuery is a phrase match.`;
        log.warning(
            `No recalls matched. Scanned ${scanned} rows. The most likely cause is the `
            + `${nameFilters.join('/')} filter, not your other filters: openFDA only cross-references `
            + 'brand/generic/manufacturer name for DRUG recalls, and even there on only 2934 of 18110 '
            + 'drug rows — 16.2% (re-verified live 2026-11-15). Coverage is strongly recency-skewed by '
            + 'report_date year: 2016 6%, 2019 9%, 2022 21%, 2024 40%, 2025 47%, 2026 54%. So a '
            + 'drug-name search over an older window is EXPECTED to return few or no rows even when the '
            + 'recall is really there — that is upstream coverage, not a filter bug. Workaround: drop '
            + 'the name filter, filter on recallingFirm instead (populated on all three product types '
            + 'and all years), and match the drug name client-side against productDescription; or keep '
            + 'the name filter and widen the window to recent years. Food- and device-only searches can '
            + 'never match these three filters at all.',
        );
    }
    // Log form keeps the full 5-cause explanation (984 chars, well past the status-message cap).
    // The status message below is a SEPARATE, compact rendering of the same 5 causes in the same
    // order, written to fit under 500 chars whole rather than relying on clampStatusMessage() to
    // cut it -- a truncated-but-non-null message would still lose causes (4) and (5) silently.
    if (!nameFilters.length) zeroRowMessage = `No recalls matched (scanned ${scanned}). Causes, in order: (1) filters are ANDed -- `
        + 'drop one of searchQuery/state/classification; '
        + `(2) date filters run on ${dateField}, which can lag the real recall date -- try the other `
        + 'dateField or widen the window; (3) states means the RECALLING FIRM\'s state, not where the '
        + 'product was distributed; (4) searchQuery is a phrase match, not keywords; (5) brandName/'
        + 'genericName/manufacturerName only ever match drug recalls.';
    log.warning(
        'No recalls matched. Scanned ' + scanned + ' rows. Most common causes, in order: '
        + '(1) the filters are ANDed — a searchQuery plus a state plus a classification over a short '
        + 'report_date window often has zero real matches; drop one filter and retry. '
        + `(2) reportDateFrom/reportDateTo currently filter on ${dateField} — if that's report_date `
        + '(when FDA published the enforcement report), it can be months after the recall actually '
        + 'started; try dateField="recall_initiation_date" or widen the window. '
        + '(3) "states" must be the 2-letter code of the RECALLING FIRM\'s state, not where the '
        + 'product was distributed; use distributionPattern in the output for distribution instead. '
        + '(4) searchQuery is a phrase match over product description, recall reason and firm name — '
        + 'a long phrase rarely matches; try one distinctive word. '
        + '(5) brandName/genericName/manufacturerName only ever match drug recalls (openFDA cross-'
        + 'references those fields for drugs only) — they will zero out a food- or device-only search.',
    );
}

// The whole point of this record: everything above is English in a log, and a pipeline
// reads neither. 40 rows against a declared 12,431 matches is byte-identical to a
// complete result set in the dataset. Written to the run's key-value store so it is
// readable with no webhook configured:
//   GET /v2/actor-runs/<runId>/key-value-store/records/RUN_SUMMARY
for (const productType of productTypes) summaryFor(productType);
const types = [...typeSummaries.values()];
const typeIncomplete = types.find((s) => !s.complete) ?? null;
// The press-release feed is a source in its own right, not a product type, so a feed failure has
// no typeSummaries entry to mark incomplete -- without this the run reports complete:true while
// silently missing every press release the buyer asked for (and, on a seed, leaves them out of
// the baseline so they are all charged as "new" later).
// Same argument for the cap case: the feed was requested and compatible but never read, so the
// run is short of what the buyer asked for on a source that has no typeSummaries entry to say so.
const feedIncomplete = runPressReleases && pressReleaseFetchFailed
    ? {
        incompleteReason: 'press-release-feed-failed',
        incompleteDetail: `Press releases were requested but ${pressReleaseFetchFailed}, so none are in this run.`
            + (seeding ? ' No baseline was saved for this label.' : ''),
    }
    : (pressReleasesSkippedByCap
        ? {
            incompleteReason: 'press-release-feed-not-reached',
            incompleteDetail: `Press releases were requested but maxResults=${maxResults} was filled by `
                + 'enforcement records before the feed was read, so none are in this run. '
                + `${maxResultsAtCeiling ? 'maxResults is already at this Actor\'s maximum of 50000, so narrow' : 'Raise maxResults or narrow'} the enforcement filters to reach the fresher press-release source.`,
        }
        : null);
// A settled charge whose row was lost is a RUN-level fault, not a product-type one, and it is the
// most severe thing this run can report -- so it overrides the per-type/feed causes rather than
// routing through `markIncomplete()`, whose first-cause-wins guard is per product type and already
// fires DURING the walk (`search-request-failed` from refill(), then `max-results`/`charge-limit`/
// `not-reached` right after it). A plain post-walk markIncomplete() call would therefore have been
// a silent no-op on exactly the types that matter. The per-type records are left untouched and stay
// truthful (a type whose windows were not exhausted still reads `not-reached`); only the headline
// cause is replaced, so nothing is lost.
const pushCrashIncomplete = pushCrashError
    ? { incompleteReason: 'upstream-error', incompleteDetail: pushCrashError }
    : null;
const firstIncomplete = pushCrashIncomplete ?? typeIncomplete ?? feedIncomplete;
const runSummary = {
    finishedAt: new Date().toISOString(),
    mode: seeding ? 'watch-seed' : (watchMode ? 'watch-incremental' : 'search'),
    // Sum over product types. null when NO type produced a usable plan -- which is not
    // the same claim as "0 recalls matched", and the difference is the whole point.
    declaredMatches: types.some((s) => s.declaredMatches !== null)
        ? types.reduce((n, s) => n + (s.declaredMatches ?? 0), 0)
        : null,
    // In watch-seed mode the global counter stays 0 (nothing is delivered by design),
    // so the seed walk's own row count is what "scanned" has to mean there.
    scanned: seeding ? types.reduce((n, s) => n + s.scanned, 0) : scanned,
    delivered: pushed,
    // A buyer asking "did I get everything that matched?" needs the answer to be a
    // field, not a sentence. Seeding runs deliver 0 rows BY DESIGN and are judged on
    // the baseline walk instead.
    complete: firstIncomplete === null,
    incompleteReason: firstIncomplete?.incompleteReason ?? null,
    incompleteDetail: firstIncomplete?.incompleteDetail ?? null,
    skippedSeen,
    changedCount: watchMode && !seeding ? changedCount : null,
    // null outside watchChanges, [] when the watch run has no change-blind filter set.
    watchChangeBlindFilters: watchMode && watchChanges ? watchChangeBlindFilters : null,
    // true when a watched query also pins a fixed reportDateTo -- a permanent dead end once
    // today's date passes it, see the comment near watchDeadDateBound above.
    watchDeadDateBound: watchMode ? watchDeadDateBound : null,
    baselineSize: watchMode ? watchSeen.size : null,
    baselineTruncated: watchMode ? baselineTruncated : null,
    baselineTruncatedTotal: watchMode ? baselineTruncatedTotal : null,
    pressReleasesRequested: includePressReleases,
    // "Was the feed actually read?", not "was it requested and filter-compatible?" -- the two
    // diverge whenever maxResults is filled first, and a pipeline reading `true` on a run that
    // never touched the feed would conclude the fresh source had nothing new.
    pressReleasesIncluded: runPressReleases && !pressReleasesSkippedByCap,
    pressReleasesSkippedByCap,
    pressReleaseFeedError: pressReleaseFetchFailed,
    productTypes: types,
};
await Actor.setValue('RUN_SUMMARY', runSummary);

if (firstIncomplete) {
    const short = [
        // First, and listed even though it has no productTypes entry of its own: without it a
        // push-crash run with every type still reading `complete:true` would render "INCOMPLETE ():".
        ...(pushCrashIncomplete ? [`run:${pushCrashIncomplete.incompleteReason}`] : []),
        ...types.filter((s) => !s.complete).map((s) => `${s.productType}:${s.incompleteReason}`),
        ...(feedIncomplete ? [`press_release:${feedIncomplete.incompleteReason}`] : []),
    ].join(', ');
    // The pointer is the SUFFIX, not part of the base: `incompleteDetail` alone runs to 452 chars
    // (the seed-walk-failed wording, even with `lastApiFailure` capped), so with a 4-cause
    // `short` the base measures 656 and a 500-char message physically cannot carry all of it.
    // What matters is WHICH part is guaranteed, and it is this one -- a buyer who loses the
    // pointer has no way to learn that the message they are reading is itself partial, whereas
    // the untruncated detail is always in RUN_SUMMARY and in the log. (The one billing-relevant
    // detail, a seed walk that saved no baseline, does not rely on this branch at all: that run
    // ends in the clamped Actor.fail() at the bottom of this file, which restates it.)
    await Actor.setStatusMessage(clampStatusMessage(
        `INCOMPLETE (${short}): delivered ${pushed} row(s)`
        + (runSummary.declaredMatches !== null ? ` of ${runSummary.declaredMatches} declared match(es)` : '')
        + `. ${firstIncomplete.incompleteDetail}`,
        ' See the RUN_SUMMARY key-value record for the machine-readable detail.',
    ));
} else if (baselineTruncated > 0) {
    await Actor.setStatusMessage(clampStatusMessage(
        `Complete, but the watch baseline exceeded its ${WATCH_KEEP}-id cap and dropped ${baselineTruncated} old `
        + `id(s) this run (${baselineTruncatedTotal} total) -- those may be re-delivered and re-charged as "new" `
        + 'later. Narrow the filters to keep this label under the cap.',
    ));
} else if (zeroRowMessage) {
    // Last in the chain deliberately: an INCOMPLETE run or a truncated watch baseline is a
    // stronger thing to say than "nothing matched", and both of those can coincide with 0 rows.
    // The compact plain-no-match wording above is already written to fit whole; the clamp guards
    // the watch-label/lookup branches, whose length depends on user-supplied strings. The
    // change-blind NOTE is passed as the reserved SUFFIX, not concatenated into the base: it is
    // the only surface saying this monitor cannot report a change at all, so it has to outlive
    // the cut (measured cycle 2436: a 200-char watchLabel made the old single-argument form drop
    // it outright, leaving a quiet-run message indistinguishable from a healthy one).
    await Actor.setStatusMessage(clampStatusMessage(zeroRowMessage, zeroRowSuffix));
}

log.info(`Done. Pushed ${pushed} recalls from ${productTypes.length} product type(s) (scanned ${scanned} rows).`);

// Built here, above the webhook block, rather than inside the `if (watchMode && seedFailure)`
// block below it (h287/c3928): the webhook POST fires before the trailing `Actor.fail()`, so the
// outcome fields it carries have to be known before that point, not after.
let willFailMessage = null;
if (watchMode && seedFailure) {
    willFailMessage = clampStatusMessage(
        `The watch baseline could not be completed: ${seedFailure.replace(/[.\s]*$/, '')}.`,
        ' No baseline was saved (a partial one would cause you to be charged twice for the same'
        + ` recalls later) and nothing was charged.${lastErrorWasInput
            ? ` openFDA rejected the query (HTTP ${lastErrorStatus}) — re-running the same input will fail`
                + ' the same way; fix the free-text filters or the date window first.'
            : ' Please re-run in a few minutes.'}`,
    );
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
        watchLabel: watchMode ? watchLabel : null,
        watchSeeding: watchMode ? seeding : null,
        watchNewCount: watchMode && !seeding ? pushed - changedCount : null,
        watchChangedCount: watchMode && !seeding ? changedCount : null,
        // Same object as the RUN_SUMMARY key-value record, so a webhook consumer and a
        // polling consumer can never be told two different stories about one run.
        summary: runSummary,
        // The run OUTCOME, not just its row counts (c3928): a webhook-only consumer otherwise
        // cannot tell a FAILED watch-seed run apart from a clean empty one, since both post
        // before the one place that distinguishes them, `Actor.fail()` below.
        // A lost charged row also ends in Actor.fail() below, so these two fields have to carry it
        // as well -- keyed on `willFailMessage` alone they read `false`/`null` on exactly the run a
        // webhook consumer most needs to notice. The two are mutually exclusive in practice
        // (pushCrashError only where pushResult runs, willFailMessage only on a watch-seed run, and
        // the seed walk never calls pushResult at all). `statusMessage` needs no separate arm: the
        // `!complete` branch above already set the clamped push-crash text as lastStatusMessage.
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

// Deferred to the very last statement on purpose (h287): failing any earlier would skip the
// RUN_SUMMARY write and the webhook above. A seed pushes no rows, so nothing was charged and
// failing is free -- and failing loudly, instead of exiting 0 with no baseline saved, stops a
// scheduled run from quietly reading "seeded" and moving on to incremental.
// The push crash is checked first as the more severe and more specific cause (and the two cannot
// both be set, see the webhook comment above). Already clamp-safe: the only unbounded part is the
// platform's own err.message, and Actor.fail() applies the same clamp as setStatusMessage.
if (pushCrashError) {
    await Actor.fail(clampStatusMessage(pushCrashError));
} else if (willFailMessage !== null) {
    await Actor.fail(willFailMessage);
}

await Actor.exit();
