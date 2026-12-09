import { createHash } from 'node:crypto';
import { Actor, log } from 'apify';
import { gotScraping } from 'got-scraping';

await Actor.init();
// Soft-deadline guard (cycle 1734, same pattern as google-news-scraper/court-records-scraper): a
// hard platform kill mid-walk skips the RUN_SUMMARY write below AND, in watch mode, the baseline
// save -- the buyer loses their seed and gets re-billed for everything past the cutoff next run.
// Stop proactively with a safety margin instead, and report it as 'time-budget', not a NIH
// RePORTER failure (apiPost's own retry/retry-after sleeps are the thing most likely to overrun).
const timeoutAt = Actor.getEnv().timeoutAt?.getTime() ?? null;
const TIME_BUDGET_MARGIN_MS = 45_000;
function remainingMs() { return timeoutAt == null ? Infinity : timeoutAt - Date.now() - TIME_BUDGET_MARGIN_MS; }
function timeBudgetOk() { return remainingMs() > 0; }

const STATUS_MESSAGE_MAX = 500;
// Apify silently truncates `statusMessage` at 500 chars (found cycle 1760 on other Actors in this
// fleet) -- keyword/orgNames/piNames/watchLabel/projectNums/fiscalYears have no schema maxLength or
// maxItems, so a long caller-supplied value could overflow any message built below. Word-boundary
// cut, not a hard slice. `suffix` is RESERVED out of the budget rather than appended after clamping
// (the clamp-reservation sweep's fleet convention, cf. sec-insider-trades-scraper cycle 2428): the
// setStatusMessage site that appends blindNote()+truncationNote() can measure up to 446 chars of
// note, and the old append-after-clamp order would cut the note itself -- a billing-relevant
// disclosure -- instead of the (less important) base prose.
// DECLARED HERE, not next to the setStatusMessage sites where it used to live (cycle 2444): the
// fiscalYears input guard calls it around line 280, far above those sites, so a `const` declared
// later is in its temporal dead zone and throws ReferenceError instead of failing with the reason.
// Same TDZ trap c2440 hit on clinicaltrials-scraper and c2442 on federal-register-scraper.
// Records the exact clamped text of the most recent status set anywhere in the Actor, so the
// webhook payload below can carry it verbatim (c3928 shape) without a second clamp pass.
let lastStatusMessage = null;
const clampStatusMessage = (msg, suffix = '') => {
    const budget = Math.max(STATUS_MESSAGE_MAX - suffix.length, 0);
    if (msg.length <= budget) {
        lastStatusMessage = msg + suffix;
        return lastStatusMessage;
    }
    const cut = msg.slice(0, Math.max(budget - 4, 0));
    const lastSpace = cut.lastIndexOf(' ');
    lastStatusMessage = `${(lastSpace > 0 ? cut.slice(0, lastSpace) : cut).trimEnd()} ...${suffix}`;
    return lastStatusMessage;
};
// Raw caller-supplied text echoed into a SUFFIX must be capped independently of the backstop
// above: reserving room for the suffix only works if the suffix itself is bounded. (Caller text
// echoed in the BASE needs no echoCap -- the base is what truncates first.)
const echoCap = (s, max = 60) => (s.length > max ? `${s.slice(0, max)}...` : s);

const input = (await Actor.getInput()) ?? {};

// NIH RePORTER's official public API (no API key, no auth). POST + JSON body, like Grants.gov
// and unlike Federal Register / ClinicalTrials.gov -- do not reuse a GET helper here.
const API = 'https://api.reporter.nih.gov/v2';

// Hard limits measured live (cycle 127, every number re-verified live cycle 2548): limit caps at
// 500/request (501 -> clean 400), and no row past offset 15000 is reachable by any means -- there
// is NO cursor of any kind. A single fiscal year already holds >83k projects (83540 for FY2024 as
// of cycle 2548, vs the 83531 cycle 136 measured), so anything broad has to be chunked on a
// categorical dimension and merged -- see splitCriteria() below. These are the two numbers the
// whole pagination design hangs on.
// PRECISION FIX (cycle 2548): the old wording here said "offset + limit may not exceed 15000",
// which is not how the API actually enforces it, and the difference is load-bearing for anyone
// editing the page loops. Measured today: the 400 is on `offset` ALONE (offset 15000 limit 1 ->
// clean 400, offset 20000 -> clean 400), while a page whose offset+limit CROSSES the wall is
// served 200 and silently truncated to the wall instead of rejected (offset 14600 limit 500 ->
// 200 with 400 rows; offset 14999 limit 500 -> 200 with 1 row). So clamping `limit` to
// OFFSET_WALL - offset (what walkChunk does) is not what keeps us out of a 400 -- staying below
// offset 15000 is -- and a loop that instead STOPS when offset + PAGE_LIMIT would cross the wall
// leaves up to 499 genuinely reachable rows unfetched. Do not "simplify" walkChunk's clamp away on
// the theory that the API rejects the overshoot: it does not, it truncates.
// CYCLE 2576: fetchPublications() used to do both things wrong -- it broke on
// `offset + PAGE_LIMIT > OFFSET_WALL` AND it reused the projects wall for the publications
// endpoint, which actually walls 5000 rows earlier (see PUB_OFFSET_WALL). So a batch with >10000
// papers walked straight into a hard 400 at offset 10000, which apiPost() reports as a null page
// and the loop misread as "the lookup failed, re-run to fill it in" -- unrecoverable advice for a
// structural cap, and it threw away the ~10000 pmids already in hand. Both are fixed below.
const PAGE_LIMIT = 500;
const OFFSET_WALL = 15000;
// SEPARATE, LOWER WALL ON /publications/search (measured live cycle 2576 -- this is NOT the same
// number as OFFSET_WALL and the difference is a real defect if you reuse one for the other). The
// publications endpoint rejects `offset` >= 10000 with a clean HTTP 400 whose own body says so
// ("System doesn't support offset value greater than 9,999"), while offset 9999 limit 500 is
// served 200 and truncated to 1 row. Measured on core_project_nums=[P30CA008748] (32598 papers):
// offset 9500/500 -> 200 with 500 rows; 9999/500 -> 200 with 1 row; 9999/1 -> 200; 10000/1 -> 400;
// 10000/500 -> 400. The projects endpoint re-measured the same cycle still walls at 15000
// (14600/500 -> 200 with 400 rows, 14999/500 -> 200 with 1 row, 15000/1 -> 400), so the two
// endpoints genuinely differ by 5000.
const PUB_OFFSET_WALL = 10000;
const SPLIT_AT = 14500; // leave headroom: `total` drifts slightly between the probe and the walk

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------------------
// Machine-readable completeness (cycle 647). Every failure path in this Actor used to collapse
// into the same bare `null` from apiPost(), and every caller read that null as a FACT about NIH's
// index: countOf() turned it into "0 matches", the chunk loops turned it into "this IC funded
// nothing", walkChunk() turned it into "that was the last page", and fetchPublications() turned it
// into "this project produced no papers". Each one SUCCEEDS and looks complete in the dataset,
// which is the only surface a pipeline parses. Same design as fda-recall-scraper /
// clinicaltrials-scraper: a RUN_SUMMARY key-value record (no webhook needed) plus the same object
// on the webhook payload.
let declaredMatches = null;   // NIH's own meta.total for the root query; null = never answered, NEVER 0
let scanned = 0;              // raw project rows read back from the API
// Rows this run fetched, was NOT charged for, and dropped itself because `activeOnlyClientFilter`
// is on and NIH marked them is_active:false. Counted because it is the difference between "NIH
// has nothing for you" and "NIH had plenty and WE filtered it all out" -- see cycle 2928.
let activeDropped = 0;
let pages = 0;
let complete = true;
let incompleteReason = null;
let incompleteDetail = null;
let lastApiError = null;      // WHY the most recent null happened, carried into RUN_SUMMARY
let unreachableMatches = 0;   // declared matches sitting past NIH's 15000-row offset wall
let chunksPlanned = 0;        // sub-queries the chunk-and-merge plan created (0 = no split needed)
let chunksScanned = 0;
let chunksEmpty = 0;          // sub-queries NIH answered with a real 0
let chunksCountFailed = 0;    // sub-queries whose count never answered -- NOT the same as empty
// True the instant NIH's API genuinely fails to answer a request this run (a page or a count
// query). Set independently of `incompleteReason` below, because markIncomplete()'s first-cause-
// wins rule can leave a LATER real request failure hidden behind an EARLIER structural reason
// (offset-wall, seed-cap) that is not itself an over-charge risk -- only THIS flag, not the
// reason string, decides whether a SEED walk's baseline is safe to save.
let seedUpstreamFailure = false;
// Set the instant apiPost() stops short of the time budget rather than NIH genuinely failing to
// answer -- lets every `=== null` call site below report 'time-budget' instead of a misleading
// NIH-side failure reason.
let timeBudgetExceeded = false;
function countFailureReason() { return timeBudgetExceeded ? 'time-budget' : 'count-request-failed'; }

// First cause wins: a walk that stopped because NIH stopped answering and THEN also hit
// maxResults must keep reporting the upstream failure -- that is the cause the buyer can act on.
function markIncomplete(reason, detail = null) {
    if (!complete) return;
    complete = false;
    incompleteReason = reason;
    incompleteDetail = detail;
}

// Same bookkeeping as markIncomplete(), but also flips seedUpstreamFailure unconditionally.
// Use ONLY at a call site where NIH's API genuinely did not answer a request (not a structural
// cap like seed-cap/offset-wall) -- a seed walk that hits this never saves its baseline, no
// matter what earlier reason `incompleteReason` already recorded.
function markUpstreamFailure(reason, detail = null) {
    seedUpstreamFailure = true;
    markIncomplete(reason, detail);
}

async function apiPost(path, body, attempts = 4) {
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
        if (!timeBudgetOk()) {
            timeBudgetExceeded = true;
            lastApiError = `${path}: stopped before the platform run timeout (attempt ${attempt}/${attempts})`;
            return null;
        }
        let resp;
        try {
            resp = await gotScraping({
                url: `${API}${path}`,
                method: 'POST',
                responseType: 'text',
                throwHttpErrors: false,
                retry: { limit: 0 },
                timeout: { request: 60000 },
                headers: { 'content-type': 'application/json', accept: 'application/json' },
                body: JSON.stringify(body),
            });
        } catch (err) {
            lastApiError = `${path}: ${err.message}`;
            log.warning(`NIH RePORTER request failed (${err.message}); retrying (${attempt}/${attempts}).`);
            await sleep(Math.min(attempt * 2000, Math.max(remainingMs(), 0)));
            continue;
        }
        if (resp.statusCode === 429 || resp.statusCode >= 500) {
            lastApiError = `${path}: HTTP ${resp.statusCode}`;
            // A server Retry-After has no upper bound of its own (a real one logged elsewhere on
            // this fleet: 3600s) -- never let it sleep past this run's own timeout.
            const waitS = Number(resp.headers['retry-after']) || attempt * 5;
            const waitMs = Math.min(waitS * 1000, Math.max(remainingMs(), 0));
            log.warning(`NIH RePORTER returned ${resp.statusCode}; retrying in ${Math.round(waitMs / 1000)}s (${attempt}/${attempts}).`);
            await sleep(waitMs);
            continue;
        }
        // NIH's own eRA system outage page (cycle 1877, live-reproduced): the search API answers
        // with a 302 to fallback.era.nih.gov, which got-scraping's default redirect-following
        // turns into a 404 on an HTML "System Unavailable" page. Without this check that 404 fell
        // into the generic branch below and lastApiError became a raw HTML dump -- technically
        // already named as an upstream failure (RUN_SUMMARY/statusMessage, not a silent 0), but
        // unreadable. Don't retry it like a 5xx: this outage has measurably persisted for hours
        // across cycles, not seconds, so spending the run's time budget on backoff just trades a
        // clean, specific RUN_SUMMARY reason for the generic 'time-budget' one -- return
        // immediately with the outage named instead.
        if (resp.url?.startsWith('https://fallback.era.nih.gov/') || /eRA: System Unavailable/.test(resp.body || '')) {
            lastApiError = `${path}: NIH's eRA system is reporting "System Unavailable" (fallback.era.nih.gov) -- an outage on NIH's side, not a filter or request problem. Re-run later.`;
            log.warning(`NIH RePORTER's eRA backend is down (System Unavailable at fallback.era.nih.gov) -- not a filter problem, re-run later.`);
            return null;
        }
        let parsed = null;
        try { parsed = JSON.parse(resp.body); } catch { /* handled below */ }
        if (resp.statusCode !== 200 || !parsed) {
            lastApiError = `${path}: HTTP ${resp.statusCode} ${String(resp.body).slice(0, 120)}`.trim();
            log.warning(`NIH RePORTER ${path} returned ${resp.statusCode}: ${String(resp.body).slice(0, 200)}`);
            return null;
        }
        return parsed;
    }
    lastApiError = `${path}: no answer after ${attempts} attempts (${lastApiError ?? 'unknown'})`;
    log.warning(`NIH RePORTER ${path} kept failing after ${attempts} attempts; stopping early.`);
    return null;
}

// THE TRAP (verified live, cycle 127): an unrecognised criteria FIELD NAME is silently ignored,
// not rejected -- {"criteria":{"totally_fake_field":"xyz"}} returns 200 and the entire unfiltered
// 2.97M-row index, i.e. a typo turns "filter by X" into "return everything" while still looking
// like a success. (A bad *value* on a real field does 400 cleanly; only names are silent.) Every
// criteria object is therefore checked against this allowlist before it is ever sent, and an
// unknown key is a hard failure rather than a silent full-index scan the customer pays for.
const CRITERIA_ALLOWLIST = new Set([
    'fiscal_years', 'include_active_projects', 'pi_names', 'po_names', 'pi_profile_ids',
    'org_names', 'org_names_exact_match', 'org_cities', 'org_states', 'org_countries',
    'project_nums', 'project_num_split', 'appl_ids', 'agencies', 'is_agency_admin',
    'is_agency_funding', 'activity_codes', 'award_types', 'dept_types', 'cong_dists',
    'funding_mechanism', 'organization_type', 'advanced_text_search', 'covid_response',
    'date_added', 'project_start_date', 'project_end_date', 'award_notice_date',
    'spending_categories', 'full_study_sections', 'foa', 'exclude_subprojects',
    'sub_project_only', 'multi_pi_only', 'newly_added_projects_only', 'use_relevance',
    'award_amount_range',
]);

// SECOND-ORDER FORM OF THE SAME TRAP (verified live, cycle 136): award_amount_range is a real
// field, but a HALF-FILLED one is silently ignored the same way an unknown field name is --
// {"min_amount":5000000} alone returned the full unfiltered 83531-row FY2024 total, byte-identical
// to the fake-field control, while {"min_amount":5000000,"max_amount":999999999} correctly returned
// 599. So the allowlist above is not enough here: the object must always be sent with BOTH bounds
// or not at all, or a "grants over $5M" request silently becomes "every grant" that the customer
// pays per result for. Missing bounds are filled with these sentinels; max_amount is capped at
// int32 (2147483647 works, 999999999999 makes the API 500).
const AMOUNT_MIN_SENTINEL = 0;
const AMOUNT_MAX_SENTINEL = 2147483647;

function assertCriteria(criteria) {
    const bad = Object.keys(criteria).filter((k) => !CRITERIA_ALLOWLIST.has(k));
    if (bad.length) throw new Error(`Refusing to send unknown NIH RePORTER criteria field(s): ${bad.join(', ')}. The API would silently ignore them and return the entire unfiltered index.`);
    return criteria;
}

// Administering agency / NIH Institute & Center codes, used both as a user filter and as the
// chunking dimension that walks past the 15000-row offset wall. NIH ICs plus the other HHS
// agencies whose awards appear in RePORTER. **This list must stay complete**: `splitCriteria`
// below falls back to fanning out over exactly this array whenever a query has no `agencies`
// filter, so any real administering agency missing here is silently dropped from every
// unfiltered pull that needs to walk past the offset wall -- not just unavailable as a filter
// value. cycle 834's facet-diff (union of `agencies:[...]` totals vs the unfiltered grand total)
// found 9 real, verified-nonzero (live `meta.total`) administering agencies missing from the
// original 38: `NCRR` (National Center for Research Resources, dissolved 2011, 232063 historical
// rows -- by far the largest single gap), `ADAMHA` (pre-1992 predecessor agency, 143 rows), and
// 7 CDC-internal centers that administer their own NIH RePORTER-listed grants separately from a
// bare `CDC` code: `ATSDR` 1132, `NCCDPHP` 12252, `NCHHSTP` 15097, `NCIPC` 3987, `NCBDDD` 3113,
// `NCEZID` 1364, `NCHS` 33. Closes ~269k of the ~294k-row gap between the pre-834 list's union
// and the unfiltered total (2687442 vs 2981466); the remaining ~48k is presumed to be further
// CDC/PHS sub-centers not yet identified -- see queue.md for the follow-up.
// Re-verified live cycle 2548: all 9 of those cycle-834 additions still return a nonzero
// `meta.total` on an `agencies:[CODE]`-only query, so none has been retired out from under the
// fan-out -- NCRR 232063 and NCBDDD 3113 byte-identical to 834 (NCRR was dissolved in 2011, so a
// frozen historical count is the expected reading, not a stale probe), ATSDR 1132->1138,
// NCCDPHP 12252->12342, NCHHSTP 15097->15101, NCIPC 3987->4064, NCEZID 1364->1372, ADAMHA 143 and
// NCHS 33 unchanged. Note NCHHSTP (15101) is now just past the 15000 offset wall on its own, so it
// is no longer a terminal chunk: a fully unfiltered pull fanned out over this array needs the
// second-level split for that code. splitCriteria() already re-probes each chunk's total against
// SPLIT_AT rather than assuming one agency fits, so this is a confirmation, not a defect.
const IC_CODES = [
    'NCI', 'NIAID', 'NHLBI', 'NIGMS', 'NIDDK', 'NINDS', 'NIMH', 'NIA', 'NICHD', 'NIDA',
    'NIAMS', 'NEI', 'NIEHS', 'NIDCD', 'NIDCR', 'NIAAA', 'NIBIB', 'NHGRI', 'NIMHD', 'NINR',
    'NLM', 'NCATS', 'NCCIH', 'FIC', 'OD', 'CC', 'CIT', 'CSR', 'NIOSH',
    'AHRQ', 'CDC', 'FDA', 'HRSA', 'SAMHSA', 'ACF', 'ACL', 'ASPR', 'VA', 'OASH',
    'NCRR', 'ADAMHA', 'ATSDR', 'NCCDPHP', 'NCHHSTP', 'NCIPC', 'NCBDDD', 'NCEZID', 'NCHS',
];

// NIH activity codes (grant mechanism, e.g. R01/K99/U54), used only as a user filter value --
// unlike IC_CODES above, this is NOT used for chunking/fan-out. NIH publishes no reference API
// for this vocabulary (cycle 1013 confirmed: no `/activity_codes` endpoint, the OpenAPI spec has
// no enum, and the official HTML reference page is Cloudflare-blocked), so this list is built the
// same way IC_CODES' cycle-834 gap-fill was: by live measurement, not by copying a document.
// Method (cycle 1015): sampled `activity_code` from 40 live `/v2/projects/search` calls (500 rows
// each) spanning fiscal years 2005/2008/2011/2014/2017/2020/2023/2025 at 5 offsets per year
// (0/1000/3000/6000/10000), then took the union of distinct codes seen -- 201 codes, matching
// NIH's documented ballpark of 200-300 codes in use. This is a "codes observed in a broad live
// sample," not a claimed-exhaustive official list: a real, very-rarely-used code could still be
// missing. That is why, exactly like IC_CODES/agencyIcCodes below, an unrecognised value is
// WARNED ABOUT and KEPT, never dropped -- a false "unrecognised" warning on a genuine rare code is
// an annoyance, but silently dropping a real filter value from the query is worse.
const ACTIVITY_CODES = [
    'B01', 'B08', 'B09', 'C06', 'D43', 'DP1', 'DP2', 'DP5', 'DP7', 'E11', 'F30', 'F31', 'F32', 'F99',
    'FI2', 'G08', 'G11', 'G12', 'G13', 'G20', 'H23', 'H25', 'H28', 'H64', 'H75', 'H79', 'HR1', 'HS5',
    'I01', 'I21', 'I50', 'IK1', 'IK2', 'IK6', 'IS1', 'K00', 'K01', 'K02', 'K05', 'K07', 'K08', 'K12',
    'K18', 'K22', 'K23', 'K24', 'K25', 'K26', 'K30', 'K38', 'K43', 'K76', 'K99', 'KL2', 'M01', 'N01',
    'N02', 'N03', 'N43', 'N44', 'OT2', 'OT3', 'P01', 'P20', 'P2C', 'P30', 'P40', 'P41', 'P42', 'P50',
    'P51', 'P60', 'PL1', 'PN2', 'R00', 'R01', 'R03', 'R13', 'R15', 'R16', 'R18', 'R21', 'R24', 'R25',
    'R33', 'R34', 'R35', 'R36', 'R37', 'R38', 'R41', 'R42', 'R43', 'R44', 'R49', 'R50', 'R56', 'R61',
    'R90', 'RC2', 'RF1', 'RL1', 'RM1', 'S06', 'S10', 'S21', 'S22', 'SB1', 'SC1', 'SC2', 'SC3', 'T01',
    'T02', 'T03', 'T15', 'T32', 'T34', 'T35', 'T36', 'T37', 'T42', 'T90', 'TL1', 'U01', 'U09', 'U10',
    'U13', 'U14', 'U17', 'U18', 'U19', 'U1A', 'U1B', 'U22', 'U24', 'U2C', 'U2F', 'U2G', 'U2R', 'U32',
    'U34', 'U38', 'U41', 'U42', 'U43', 'U44', 'U45', 'U48', 'U50', 'U51', 'U52', 'U54', 'U55', 'U56',
    'U57', 'U58', 'U59', 'U60', 'U61', 'U62', 'U65', 'U79', 'U87', 'U88', 'U90', 'UC1', 'UC2', 'UC7',
    'UD1', 'UE1', 'UE2', 'UE5', 'UF1', 'UF2', 'UG1', 'UG3', 'UG4', 'UH2', 'UH3', 'UH4', 'UL1', 'UM1',
    'UM2', 'UR1', 'UR3', 'UR6', 'UT1', 'VF1', 'X06', 'X98', 'Z01', 'ZIA', 'ZIB', 'ZIC', 'ZID', 'ZIE',
    'ZIF', 'ZIG', 'ZIH', 'ZII', 'ZIJ',
];

// `org_states` (the funded organization's state, cycle 1531's enum_audit target) is a free-text
// criteria field with NO declared schema enum -- same implicit-vocabulary shape as agencyIcCodes/
// activityCodes above, and the audit note at cycle 1015 only covered those two, not this sibling
// field (exactly the coverage gap cycle 1530 flagged on trademark-search-scraper's `offices`).
// NIH RePORTER has no reference endpoint for this either, so the closed set was found the TMview
// way (cycle 1530): brute-force every two-uppercase-letter combination (676) against the live API
// and keep the ones with a nonzero total. Result: the 50 states + DC + 5 standard US territories
// (AS/GU/MP/PR/VI) + 3 Compact-of-Free-Association states (FM/MH/PW) + UM (US Minor Outlying
// Islands) + 10 Canadian provinces/territories that some NIH-funded orgs (mostly cross-border
// research collaborations) are coded under -- AB/BC/MB/NL/NS/ON/PE/PQ/QC/SK. Both "PQ" and "QC"
// are live for Quebec (NIH's own data has both spellings in use, not a scrape artifact). Verified
// confirmed-INVALID, not just untested: military/diplomatic ZIP codes AA/AE/AP, and the 4 Canadian
// jurisdictions with no NIH-funded org on record (NB, NT, NU, YT) -- all return a real, re-checked
// total:0, same as a plain typo. Exactly the same silent-zero-rows trap as agencyIcCodes/
// activityCodes: "ca" (lowercase) returns 0 (fixed below by uppercasing, already done at
// `orgStates` construction), and "UK" instead of "GB"-shaped mistakes like a stray "US" (not a
// real org_state value -- the country field, not the state field) also return 0 with no error.
const ORG_STATE_CODES = [
    'AB', 'AK', 'AL', 'AR', 'AS', 'AZ', 'BC', 'CA', 'CO', 'CT', 'DC', 'DE', 'FL', 'FM', 'GA', 'GU',
    'HI', 'IA', 'ID', 'IL', 'IN', 'KS', 'KY', 'LA', 'MA', 'MB', 'MD', 'ME', 'MH', 'MI', 'MN', 'MO',
    'MP', 'MS', 'MT', 'NC', 'ND', 'NE', 'NH', 'NJ', 'NL', 'NM', 'NS', 'NV', 'NY', 'OH', 'OK', 'ON',
    'OR', 'PA', 'PE', 'PQ', 'PR', 'PW', 'QC', 'RI', 'SC', 'SD', 'SK', 'TN', 'TX', 'UM', 'UT', 'VA',
    'VI', 'VT', 'WA', 'WI', 'WV', 'WY',
];

const listOf = (v) => (Array.isArray(v) ? v.filter((x) => x !== null && x !== undefined && x !== '') : []);
const strList = (v) => listOf(v).map((x) => String(x).trim()).filter(Boolean);

let keyword = String(input.keyword ?? '').trim();
const includePublications = input.includePublications !== false;
const includeAbstract = input.includeAbstract !== false;
const maxResults = Math.min(Math.max(Number(input.maxResults ?? 100), 1), 20000);

// NIH itself writes fiscal years as "FY2024" (its own RePORTER UI, grant notices, budget docs),
// so a buyer who copies that convention into fiscalYears gets Number("FY2024") = NaN and the
// guard below used to reject every one of them (found live, cycle 2647: a real run sent
// ["FY2000".."FY2012"+] and got refused). Strip a leading FY/fy (optional space) before parsing;
// a bare 4-digit string still parses the same as before, so this only ADDS acceptance.
const parseFiscalYear = (y) => Number(String(y).trim().replace(/^fy\s*/i, ''));
const fiscalYearsRaw = listOf(input.fiscalYears);
const fiscalYears = fiscalYearsRaw.map(parseFiscalYear).filter((y) => Number.isInteger(y) && y >= 1985 && y <= 2100);
// THE SAME TRAP AS c2352's clinicaltrials-scraper nctIds, found live here too (fault-injected,
// not inferred): `fiscalYears` is the ONE field among this Actor's filter inputs whose invalid
// values are DROPPED rather than kept-and-warned (contrast agencyIcCodes/activityCodes/orgStates
// below, which never drop). If every supplied value drops, fiscalYears.length hits 0 -- and
// `otherScope` below reads that length, so a run with no other filter falls through to
// KEYWORD_DEFAULT ("cancer"): a buyer who sent only `fiscalYears:[1800]` (a very typeable typo of
// a 4-digit year) got charged for 3 unrelated cancer-grant rows under `Incomplete: ... offset-wall`
// -- a message that looks like a healthy capped run and names nothing about the fiscal year filter
// being rejected. (NIH's own API handles an out-of-range fiscal_years value fine -- a real,
// correctly-filtered total:0, not a silent full-index return -- so this client-side range check was
// never protecting against an upstream trap; it was creating one.) Refuse instead of silently
// swapping the query, matching every other input-validation throw in this file.
if (fiscalYearsRaw.length > 0 && fiscalYears.length === 0) {
    // Actor.fail() (not a bare throw) so the Console's statusMessage actually carries this reason --
    // a bare throw lands only in the run log as a stack trace (verified empty statusMessage on the
    // sibling sam-gov-opportunities-scraper fix's own FAILED run, cycle 2357).
    // The echo of the rejected values is unbounded (fiscalYears has no schema maxItems), so the
    // billing-relevant half -- "this would otherwise have been a different, CHARGED query" -- is
    // reserved as the suffix and the echo truncates first. Before cycle 2444 this was one naive
    // concat with no clamp at all: 30 bogus values pushed it past 500 and Apify's silent cut took
    // the CHARGED warning off the end, leaving a message that only said the input was invalid.
    // The echo is ALSO echoCap'd, even though it sits in the base: a JSON array contains no
    // spaces, so clampStatusMessage's word-boundary cut would fall back to the lone space in
    // "was given" and drop the echo ENTIRELY (measured live, cycle 2444 -- the message read
    // "fiscalYears was given ..." and named none of the rejected values). Capping first keeps the
    // leading values visible, which is the whole diagnostic point of echoing them.
    await Actor.fail(clampStatusMessage(
        `fiscalYears was given (${echoCap(JSON.stringify(input.fiscalYears), 120)}) but none of the value(s) `
        + 'is a valid NIH fiscal year (a whole number from 1985 to 2100).',
        ' Refusing to run: falling back silently would run this Actor\'s example keyword search ("cancer") '
        + 'instead if no other filter is set -- a different, unrelated, CHARGED query, not the fiscal year(s) '
        + 'you asked for. Nothing was charged for this run.',
    ));
}
if (fiscalYearsRaw.length > fiscalYears.length && fiscalYears.length > 0) {
    const dropped = fiscalYearsRaw.filter((y) => !fiscalYears.includes(parseFiscalYear(y)));
    log.warning(
        `Dropped invalid fiscalYears value(s): ${dropped.join(', ')} (must be a whole number from 1985 to 2100). `
        + `Running with the rest: ${fiscalYears.join(', ')}.`,
    );
}
const agencyIcCodes = strList(input.agencyIcCodes).map((c) => c.toUpperCase());
const activityCodes = strList(input.activityCodes).map((c) => c.toUpperCase());
const awardTypes = strList(input.awardTypes);
const orgNames = strList(input.orgNames);
const orgStates = strList(input.orgStates).map((s) => s.toUpperCase());
const piNames = strList(input.piNames);
const projectNums = strList(input.projectNums);
const watchLabel = String(input.watchLabel ?? '').trim();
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

// `startUrl` -- paste RePORTER's own shared-search link instead of re-typing its filters.
// reporter.nih.gov shares a search as `/search/<search_id>/projects`, and that id is a real
// server-side handle, NOT a client-side token: the DOCUMENTED public API at api.reporter.nih.gov
// accepts `{"search_id": ...}` in place of a criteria object and returns the identical total and
// rows (verified live cycle 380 from a cookie-less curl, and `meta.properties.URL` echoes the
// shareable link straight back). No undocumented endpoint is involved.
// THE TRAP HERE (measured, cycle 380): when `search_id` is set the API SILENTLY IGNORES any
// `criteria` sent alongside it -- adding fiscal_years:[2024] to a 567-row saved search still
// returned all 567. Same silent-ignore class as the criteria allowlist above, so the other filter
// inputs are NOT merged on top; they are named in a warning and dropped.
const SEARCH_ID_RE = /^[A-Za-z0-9_-]{16,64}$/;
// Actor.fail() (not a bare throw) on all 3 branches below -- same reason as every other
// input-validation failure in this file: a bare throw leaves the Console/webhook statusMessage
// null on a FAILED run (verified live on the sibling sam-gov-opportunities-scraper fix, c2357;
// this file's own fiscalYears guard above already follows the convention, this one just didn't).
async function parseSearchId(raw) {
    const s = String(raw ?? '').trim();
    if (!s) return null;
    if (SEARCH_ID_RE.test(s)) return s; // a bare search id, pasted on its own
    let u;
    try { u = new URL(s); } catch { await Actor.fail(clampStatusMessage(`"startUrl" is neither a URL nor a search id: ${s}`)); }
    if (!/(^|\.)nih\.gov$/i.test(u.hostname)) {
        await Actor.fail(clampStatusMessage(`"startUrl" must be a reporter.nih.gov search URL (got "${u.hostname}").`));
    }
    const m = u.pathname.match(/\/search\/([A-Za-z0-9_-]{16,64})(?:\/|$)/);
    if (!m) {
        await Actor.fail(clampStatusMessage(
            `"startUrl" carries no search id: ${s}. Run the search on reporter.nih.gov, then copy the address bar `
            + '(or use its Share button) -- the link looks like https://reporter.nih.gov/search/FIJedD1bG0epAlP7QhG9lw/projects.',
        ));
    }
    return m[1];
}
const searchId = await parseSearchId(input.startUrl);

const amountNum = (v) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? Math.min(Math.floor(n), AMOUNT_MAX_SENTINEL) : null;
};
const minAwardAmount = amountNum(input.minAwardAmount);
const maxAwardAmount = amountNum(input.maxAwardAmount);
if (minAwardAmount !== null && maxAwardAmount !== null && minAwardAmount > maxAwardAmount) {
    await Actor.fail(clampStatusMessage(`minAwardAmount (${minAwardAmount}) is greater than maxAwardAmount (${maxAwardAmount}); no project can match that band.`));
}

// award_notice_date is a real NIH RePORTER criteria field (verified live), but a malformed
// value inside it is silently ignored rather than rejected -- "06/01/2024" returns the exact
// same total as no date filter at all, same silent-ignore class as the unknown-criteria-key
// trap above. So the format is validated up front and a bad value throws instead of quietly
// running an unfiltered query.
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
// Actor.fail(), not a bare throw -- same reason as parseSearchId above.
async function parseDateBound(raw, fieldName) {
    const s = String(raw ?? '').trim();
    if (!s) return null;
    if (!DATE_RE.test(s)) {
        await Actor.fail(clampStatusMessage(`"${fieldName}" must be YYYY-MM-DD (got "${s}"). NIH RePORTER silently ignores any other format instead of rejecting it.`));
    }
    return s;
}
const awardNoticeDateFrom = await parseDateBound(input.awardNoticeDateFrom, 'awardNoticeDateFrom');
const awardNoticeDateTo = await parseDateBound(input.awardNoticeDateTo, 'awardNoticeDateTo');
if (awardNoticeDateFrom && awardNoticeDateTo && awardNoticeDateFrom > awardNoticeDateTo) {
    await Actor.fail(clampStatusMessage(`awardNoticeDateFrom (${awardNoticeDateFrom}) is after awardNoticeDateTo (${awardNoticeDateTo}); no project can match that window.`));
}

// THE DEFAULT-NARROWING TRAP (cycle 1904, same class as the cycle-893/894/895 default-injection
// bug but in its narrowing form). `keyword` used to carry a schema `default` of "cancer", and
// Apify merges a schema default into ANY run that omits the field -- API, CLI, scheduler, webhook,
// not just a Console click. Since `keyword` is ANDed into the criteria (advanced_text_search), an
// API caller who sent {"orgNames":["MASSACHUSETTS INSTITUTE OF TECHNOLOGY"],"fiscalYears":[2025]}
// -- the most natural way to ask "all of MIT's NIH grants for FY2025" -- silently got only MIT's
// CANCER grants, with no warning, while the schema's own description promised "Leave empty to
// return everything matching the other filters." Measured live: that input returned 5/5 cancer
// titles; the identical input with `keyword:""` returned BRAIN-initiative/neuroscience rows.
// This is worse than the additive form of the bug (893's unwanted rows): a narrowing filter hides
// rows the buyer asked and paid for, and nothing in the output says why they are missing.
// FIX, same shape as cycle 894's: the default lives in CODE, not the schema (schema keeps a
// `prefill` so the Console form still shows "cancer" and submits it explicitly), and is applied
// ONLY when the field is truly absent AND the run has no other scope at all -- i.e. the bare `{}`
// run that Apify's automated Store test makes (PLAYBOOK's default-input gate, cycle 96) still
// returns real rows, while any caller who names a scope of their own gets exactly that scope.
// `input.keyword === undefined` is the discriminator: an explicit "" is a deliberate "no keyword"
// and must stay empty, which is why this cannot be done by comparing against the default string.
const KEYWORD_DEFAULT = 'cancer';
const otherScope = fiscalYears.length > 0 || agencyIcCodes.length > 0 || activityCodes.length > 0
    || awardTypes.length > 0 || orgNames.length > 0 || orgStates.length > 0 || piNames.length > 0
    || projectNums.length > 0 || minAwardAmount !== null || maxAwardAmount !== null
    || Boolean(awardNoticeDateFrom) || Boolean(awardNoticeDateTo)
    || input.activeOnly === true || input.newlyAddedOnly === true;
if (input.keyword === undefined && !otherScope && !searchId) {
    keyword = KEYWORD_DEFAULT;
    log.info(
        `No keyword and no other filter was given, so this run uses the example keyword "${KEYWORD_DEFAULT}". `
        + 'Set "keyword" to search for something else, or add any other filter (orgNames, piNames, fiscalYears, '
        + 'agencyIcCodes, projectNums, an award-amount band or a date window) to search without a keyword.',
    );
}

if (minAwardAmount !== null || maxAwardAmount !== null) {
    log.warning(
        'Award-amount filtering is active. NIH RePORTER drops projects that have no award amount recorded '
        + 'from any amount-filtered query (~3% of rows in a measured FY2024 sample), so those will not appear '
        + 'in the results even if they match every other filter.',
    );
}

// THIRD-ORDER FORM OF THE SAME TRAP (verified live, cycle 969; re-verified cycle 4238, same
// shape still holds, counts drift as projects start/end): unlike every other criteria pair,
// `include_active_projects` does NOT intersect with `fiscal_years` -- it UNIONS with it. Measured
// on a narrow agency (agencies:[NIA]) to make the arithmetic checkable: fiscal_years:[2025] alone
// -> 5987 (unchanged, historical FY record); include_active_projects:true alone -> 7519 (was 7586);
// BOTH together -> 12070 (was 12107), i.e. close to the SUM (13506) minus a small overlap, not the
// AND-of-both subset (<=5987) a buyer would reasonably expect from "active projects from fiscal
// year 2025." The combined result genuinely contains
// fiscal_year:2025 rows with is_active:false AND fiscal_year:2026+ rows with is_active:true --
// confirmed on both the raw API and a live run of this Actor. `newly_added_projects_only` does not
// share this bug (measured the same way: it correctly ANDs with fiscal_years, going to 0 matches
// for a combination with none in common).
// FIX (cycle 983): don't send `include_active_projects` to NIH at all when `fiscalYears` is also
// set -- that's what triggers the union. Instead query `fiscal_years` alone (a well-defined,
// reliably-counted superset) and filter `is_active === true` client-side in the row loop in
// walkChunk (see `activeOnlyClientFilter`, defined below once `exclusiveProjectNums` exists). This
// is the same shape as the award-amount filter above: `declaredMatches`/`reachableMatches` stay
// honest because they describe what NIH declared for the query actually sent (fiscal_years alone),
// and the client-side drop is a further, disclosed narrowing on top -- exactly like the ~3%
// amount-filter drop, not a correctness bug in the completeness accounting. `offset`/pagination
// math in walkChunk is untouched (it still walks on the raw, unfiltered row count) so the
// chunk-and-merge / offset-wall logic needed no changes.

const unknownIcs = agencyIcCodes.filter((c) => !IC_CODES.includes(c));
if (unknownIcs.length) {
    log.warning(
        `Unrecognised agency/IC code(s): ${unknownIcs.join(', ')}. They are still sent as-is, but NIH RePORTER `
        + `will simply match nothing for them. Valid codes: ${IC_CODES.join(', ')}.`,
    );
}

const unknownActivityCodes = activityCodes.filter((c) => !ACTIVITY_CODES.includes(c));
if (unknownActivityCodes.length) {
    log.warning(
        `Unrecognised activity code(s): ${unknownActivityCodes.join(', ')}. A well-formed-but-nonexistent activity `
        + 'code is NOT rejected by NIH RePORTER -- it just returns zero rows, indistinguishable from a genuinely '
        + 'empty search. They are still sent as-is (in case this is a real, rare code missed by our live sample), '
        + `but double-check the spelling. Recognised codes: ${ACTIVITY_CODES.join(', ')}.`,
    );
}

const unknownOrgStates = orgStates.filter((c) => !ORG_STATE_CODES.includes(c));
if (unknownOrgStates.length) {
    log.warning(
        `Unrecognised org state code(s): ${unknownOrgStates.join(', ')}. NIH RePORTER does not reject an invalid `
        + 'state code -- it just returns zero rows, same as a genuinely empty search. Common mistakes: "UK" and '
        + '"US" are not real org_state values (the country, not the state), and the full state name ("California") '
        + 'does not work, only the 2-letter code. They are still sent as-is, but double-check the spelling. '
        + `Recognised codes: ${ORG_STATE_CODES.join(', ')}.`,
    );
}

// Quebec is the one jurisdiction NIH RePORTER codes under TWO live org_state values, "QC" and the
// legacy postal abbreviation "PQ" (see the ORG_STATE_CODES note above). Measured live at cycle
// 1636: the two sets are fully DISJOINT (QC 244 projects + PQ 605 = 849 for the union) and both
// are still in current use, not a legacy/modern split -- each code's first 500-row page carries
// ~48 rows at fiscal year 2026 >= 2020. So asking for one alone is a valid, warning-free,
// non-empty run that silently drops roughly half of Quebec -- the same shape of silent data loss
// as the cycle-834 NCRR agency gap, but one the unrecognised-value guard above cannot catch
// because both codes ARE recognised. Warning-only, consistent with the three checks above.
const QUEBEC_ALIASES = ['QC', 'PQ'];
const quebecAsked = QUEBEC_ALIASES.filter((c) => orgStates.includes(c));
if (quebecAsked.length === 1) {
    const missing = QUEBEC_ALIASES.find((c) => c !== quebecAsked[0]);
    log.warning(
        `orgStates asks for "${quebecAsked[0]}" but not "${missing}". NIH RePORTER codes Quebec orgs under BOTH `
        + '"QC" and the legacy postal abbreviation "PQ", in two disjoint sets that are both still actively used '
        + `(measured live: QC 244 projects, PQ 605). Filtering on "${quebecAsked[0]}" alone therefore returns a `
        + 'real, non-empty result that silently omits the other set -- roughly half of Quebec. Use '
        + 'orgStates: ["QC", "PQ"] for all of Quebec.',
    );
}

// Exclusive lookup mode, same rule as grants-gov's oppNum and clinicaltrials' nctIds (cycles
// 123/125): when the user asks for specific project numbers, every other filter -- including a
// fiscal-year default -- is dropped, so a narrowing filter can never silently hide the exact
// project that was asked for by number.
const exclusiveProjectNums = !searchId && projectNums.length > 0;

// See the cycle-969/983 comment above `unknownIcs`: when activeOnly and fiscalYears are both set
// (and neither searchId nor exclusiveProjectNums is overriding everything else), buildCriteria()
// below omits `include_active_projects` from the NIH query and walkChunk() filters `is_active`
// client-side instead, so the delivered rows are the true intersection.
const activeOnlyClientFilter = input.activeOnly === true && fiscalYears.length > 0 && !searchId && !exclusiveProjectNums;
if (activeOnlyClientFilter) {
    log.info(
        'activeOnly is combined with fiscalYears. NIH RePORTER UNIONS these two server-side instead '
        + 'of intersecting them, so this run queries fiscalYears alone and filters isActive=true on '
        + 'the results itself, delivering the true intersection (may deliver fewer rows than '
        + 'declaredMatches, the same way the award-amount filter does).',
    );
}

// Cycle 2592 varied_test: `newlyAddedOnly` is live and ANDs correctly, but the cohort it selects is
// FAR smaller than this Actor documented (schema used to claim ~8.9k from a 2026-09-11 reading).
// Re-measured 2026-11-02 against api.reporter.nih.gov directly: 109 projects index-wide, and every
// single one carried the SAME date_added (2026-10-31) -- NIH's flag holds one weekly index load, not
// a rolling month, so the size swings by an order of magnitude between loads. At that size a narrow
// keyword intersects to nothing by arithmetic ("sickle cell" -> 0 of 109, while "cancer" -> 32), and
// a legitimately empty intersection is indistinguishable to the buyer from a filter they typo'd.
// Say so up front rather than only in the generic zero-row advice at the bottom of the run.
const newlyAddedNarrowed = input.newlyAddedOnly === true && !searchId && !exclusiveProjectNums
    && (Boolean(keyword) || fiscalYears.length > 0 || agencyIcCodes.length > 0 || activityCodes.length > 0
        || awardTypes.length > 0 || orgNames.length > 0 || orgStates.length > 0 || piNames.length > 0
        || minAwardAmount !== null || maxAwardAmount !== null
        || Boolean(awardNoticeDateFrom) || Boolean(awardNoticeDateTo));
if (newlyAddedNarrowed) {
    log.info(
        'newlyAddedOnly is combined with other filters. This flag is NIH RePORTER\'s own "recently '
        + 'added to the index" set, which is one weekly index load and therefore small -- measured '
        + '2026-11-02 at 109 projects index-wide, all added on the same day. ANDing a narrow filter '
        + 'against a set that size legitimately returns zero rows, which is NOT the same as a wrong '
        + 'filter value. If you get nothing, drop newlyAddedOnly to confirm your other filters match '
        + 'at all, or use watchLabel instead for "new since MY last run".',
    );
}

// Named so the warning below can tell the buyer exactly which of their inputs the saved search
// overrode, instead of quietly returning a result set that ignores half the form.
// `keyword` no longer needs the old compare-against-the-default guard here: the schema default is
// gone (see the default-narrowing trap above) and the code default is never applied when
// `searchId` is set, so a non-empty `keyword` at this point is always one the buyer actually typed
// and is worth naming in the warning.
const IGNORED_WITH_SEARCH_ID = [
    ['keyword', keyword], ['fiscalYears', fiscalYears], ['agencyIcCodes', agencyIcCodes],
    ['activityCodes', activityCodes], ['awardTypes', awardTypes], ['orgNames', orgNames],
    ['orgStates', orgStates], ['piNames', piNames], ['projectNums', projectNums],
    ['minAwardAmount', minAwardAmount], ['maxAwardAmount', maxAwardAmount],
    ['awardNoticeDateFrom', awardNoticeDateFrom], ['awardNoticeDateTo', awardNoticeDateTo],
    ['activeOnly', input.activeOnly === true], ['newlyAddedOnly', input.newlyAddedOnly === true],
];

// The second exclusive mode needs the SAME courtesy (cycle 2256): before this, a buyer who sent
// projectNums alongside fiscalYears/agencyIcCodes got only a generic `log.info` "(all other
// filters ignored)" that named nothing, while the sibling startUrl path above named every
// overridden input. Same class of "your input stopped applying" event, so it gets the same
// named warning. Deliberately spelled out as its own literal array rather than derived from
// IGNORED_WITH_SEARCH_ID by `.filter`/spread: `bin/check-mode-scope-warning` can only resolve
// quoted field names from a variable's own initializer TEXT (cycle 2255 proved a `.push()`-built
// array is invisible to it), so DRY-ing these two lists would silently blind the checker.
// This list omits `projectNums` itself (it is the mode) and every OUTPUT-shape input --
// excludeSubprojects / includePublications / includeAbstract / maxResults are NOT dropped in
// this mode and must not be named: cycle 2256 live-proved includeAbstract:false is still
// honoured during an exact lookup.
const IGNORED_WITH_PROJECT_NUMS = [
    ['keyword', keyword], ['fiscalYears', fiscalYears], ['agencyIcCodes', agencyIcCodes],
    ['activityCodes', activityCodes], ['awardTypes', awardTypes], ['orgNames', orgNames],
    ['orgStates', orgStates], ['piNames', piNames],
    ['minAwardAmount', minAwardAmount], ['maxAwardAmount', maxAwardAmount],
    ['awardNoticeDateFrom', awardNoticeDateFrom], ['awardNoticeDateTo', awardNoticeDateTo],
    ['activeOnly', input.activeOnly === true], ['newlyAddedOnly', input.newlyAddedOnly === true],
];

// Every criteria input defaults to null/false in input_schema.json (re-verified cycle 2256), so a
// presence test is correct here and no default-comparison is needed (the LEARNINGS c2234 trap).
const setByBuyer = (pairs) => pairs
    .filter(([, v]) => (Array.isArray(v) ? v.length > 0 : v !== null && v !== false && v !== ''))
    .map(([k]) => k);

function buildCriteria() {
    // A saved search IS the filter set -- NIH resolves it server-side and ignores anything we
    // send beside it, so there is no criteria object to build (and nothing to allowlist-check).
    if (searchId) {
        const overridden = setByBuyer(IGNORED_WITH_SEARCH_ID);
        if (overridden.length) {
            log.warning(
                `startUrl is set, so the pasted saved search decides the filters and these inputs are IGNORED: `
                + `${overridden.join(', ')}. NIH RePORTER discards any filter sent next to a search id rather than `
                + 'combining them, so clear startUrl if you want the form fields to apply instead.',
            );
        }
        return {};
    }
    if (exclusiveProjectNums) {
        const overridden = setByBuyer(IGNORED_WITH_PROJECT_NUMS);
        if (overridden.length) {
            log.warning(
                `projectNums is an exact-lookup mode, so these inputs are IGNORED: ${overridden.join(', ')}. `
                + 'Looking up a project number while a narrowing filter still applied would return zero rows, '
                + 'which is indistinguishable from a wrong number -- so the number wins. Clear projectNums if you '
                + 'want these filters to apply instead.',
            );
        }
        return assertCriteria({ project_nums: projectNums });
    }
    const c = {};
    if (keyword) {
        c.advanced_text_search = {
            operator: 'and',
            search_field: 'projecttitle,abstracttext,terms',
            search_text: keyword,
        };
    }
    if (fiscalYears.length) c.fiscal_years = fiscalYears;
    if (agencyIcCodes.length) c.agencies = agencyIcCodes;
    if (activityCodes.length) c.activity_codes = activityCodes;
    if (awardTypes.length) c.award_types = awardTypes;
    if (orgNames.length) c.org_names = orgNames;
    if (orgStates.length) c.org_states = orgStates;
    if (piNames.length) c.pi_names = piNames.map((n) => ({ any_name: n }));
    if (minAwardAmount !== null || maxAwardAmount !== null) {
        c.award_amount_range = {
            min_amount: minAwardAmount ?? AMOUNT_MIN_SENTINEL,
            max_amount: maxAwardAmount ?? AMOUNT_MAX_SENTINEL,
        };
    }
    // NOT the same half-filled hazard as award_amount_range above, and the asymmetry is
    // deliberate: award_notice_date IS honoured with only one bound, so no sentinel fill is
    // needed (and adding one would be a silent behaviour change). Measured live against
    // api.reporter.nih.gov, cycle 3600, on fiscal_years:[2024] (control total 83541, identical
    // to a fake-criteria-field control -- so an ignored object here would be visible as 83541):
    // {from_date:"2024-06-01"} alone -> 42043, exactly equal to the two-sided
    // {from_date:"2024-06-01",to_date:"2099-12-31"}; {to_date:"2023-12-31"} alone -> 6776,
    // exactly equal to the two-sided {from_date:"1900-01-01",to_date:"2023-12-31"}. Confirmed
    // end-to-end on the deployed build too (2 capped runs, 20/20 delivered rows agreeing with
    // the bound, incl. the ignore-visible corner fiscalYears:[2024]+awardNoticeDateTo
    // 2023-12-31 -> every row FY2024 with a 2023 notice date). Do not "fix" this to match the
    // amount path without re-measuring.
    if (awardNoticeDateFrom || awardNoticeDateTo) {
        c.award_notice_date = {
            ...(awardNoticeDateFrom ? { from_date: awardNoticeDateFrom } : {}),
            ...(awardNoticeDateTo ? { to_date: awardNoticeDateTo } : {}),
        };
    }
    if (input.activeOnly === true && !activeOnlyClientFilter) c.include_active_projects = true;
    if (input.newlyAddedOnly === true) c.newly_added_projects_only = true;
    if (input.excludeSubprojects !== false) c.exclude_subprojects = true;
    return assertCriteria(c);
}

// Every project-search body goes through here: a saved search sends `search_id` INSTEAD of
// `criteria` (sending both is how you get silently-ignored filters -- see parseSearchId above).
function searchBody(criteria, extra) {
    return searchId
        ? { search_id: searchId, ...extra }
        : { criteria: assertCriteria(criteria), ...extra };
}

// Returns NIH's own meta.total, or `null` when the request never got an answer. The distinction is
// the whole point: before cycle 647 this returned a bare 0 for both, so a single failed count query
// became "NIH funds nothing matching that" -- reported as a SUCCEEDED run with an empty dataset and
// a warning blaming the buyer's filters. A timeout cannot support a claim about the NIH index.
async function countOf(criteria) {
    const page = await apiPost('/projects/search', searchBody(criteria, { limit: 1, offset: 0 }));
    const total = page?.meta?.total;
    return typeof total === 'number' ? total : null;
}

// Chunking: pick the next unused categorical dimension and fan the query out across it, then
// merge and dedupe on appl_id. Fiscal year first (cheapest, and the user usually supplies several),
// then administering IC (a bounded ~40-value list), then award type. Returns null when there is
// nothing left to split on -- the caller then warns instead of silently truncating.
function splitCriteria(c) {
    if (Array.isArray(c.fiscal_years) && c.fiscal_years.length > 1) {
        return c.fiscal_years.map((y) => assertCriteria({ ...c, fiscal_years: [y] }));
    }
    if (!c.agencies) return IC_CODES.map((ic) => assertCriteria({ ...c, agencies: [ic] }));
    if (Array.isArray(c.agencies) && c.agencies.length > 1) {
        return c.agencies.map((a) => assertCriteria({ ...c, agencies: [a] }));
    }
    if (!c.award_types) return ['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((t) => assertCriteria({ ...c, award_types: [t] }));
    return null;
}

const stripTerms = (t) => (t ? String(t).replace(/></g, '; ').replace(/^<|>$/g, '').trim() : null);

function normalize(row) {
    const org = row.organization ?? {};
    const ic = row.agency_ic_admin ?? {};
    const out = {
        applId: row.appl_id ?? null,
        projectNum: row.project_num ?? null,
        coreProjectNum: row.core_project_num ?? null,
        subprojectId: row.subproject_id ?? null,
        fiscalYear: row.fiscal_year ?? null,
        projectTitle: row.project_title ?? null,
        activityCode: row.activity_code ?? null,
        awardType: row.award_type ?? null,
        fundingMechanism: row.funding_mechanism ?? null,
        awardAmount: row.award_amount ?? null,
        directCostAmt: row.direct_cost_amt ?? null,
        indirectCostAmt: row.indirect_cost_amt ?? null,
        isActive: typeof row.is_active === 'boolean' ? row.is_active : null,
        isNew: typeof row.is_new === 'boolean' ? row.is_new : null,
        projectStartDate: row.project_start_date ?? null,
        projectEndDate: row.project_end_date ?? null,
        budgetStart: row.budget_start ?? null,
        budgetEnd: row.budget_end ?? null,
        awardNoticeDate: row.award_notice_date ?? null,
        dateAdded: row.date_added ?? null,
        agencyCode: row.agency_code ?? null,
        icCode: ic.code ?? null,
        icAbbreviation: ic.abbreviation ?? null,
        icName: ic.name ?? null,
        icFundings: listOf(row.agency_ic_fundings).map((f) => ({
            fiscalYear: f.fy ?? null,
            abbreviation: f.abbreviation ?? null,
            totalCost: f.total_cost ?? null,
        })),
        opportunityNumber: row.opportunity_number ?? null,
        cfdaCode: row.cfda_code ?? null,
        studySection: row.full_study_section?.name ?? null,
        spendingCategoriesDesc: row.spending_categories_desc ?? null,
        // PII check (CLAUDE.md rule 1), done live before this Actor was written and unusually for
        // this family the verdict was "ship as-is": the schema has NO email and NO phone field
        // anywhere. PI and program-officer names are the same class of already-public statutory
        // disclosure as a federal contract awardee's name -- reporter.nih.gov publishes them on
        // every project page. Nothing is dropped here because there is nothing personal to drop.
        contactPiName: row.contact_pi_name ?? null,
        principalInvestigators: listOf(row.principal_investigators).map((p) => ({
            fullName: p.full_name ?? null,
            title: p.title ?? null,
            isContactPi: typeof p.is_contact_pi === 'boolean' ? p.is_contact_pi : null,
            profileId: p.profile_id ?? null,
        })),
        programOfficers: listOf(row.program_officers).map((p) => p.full_name).filter(Boolean),
        orgName: org.org_name ?? null,
        orgCity: org.org_city ?? null,
        orgState: org.org_state ?? null,
        orgCountry: org.org_country ?? null,
        orgZip: org.org_zipcode ?? null,
        orgDeptType: org.dept_type ?? null,
        orgUei: org.primary_uei ?? null,
        orgType: row.organization_type?.name ?? null,
        congDist: row.cong_dist ?? null,
        latitude: row.geo_lat_lon?.lat ?? null,
        longitude: row.geo_lat_lon?.lon ?? null,
        terms: row.pref_terms ? String(row.pref_terms).split(';').map((t) => t.trim()).filter(Boolean) : stripTerms(row.terms)?.split('; ') ?? [],
        url: row.project_detail_url ?? (row.appl_id ? `https://reporter.nih.gov/project-details/${row.appl_id}` : null),
    };
    if (includeAbstract) {
        out.abstractText = row.abstract_text || null;
        out.publicHealthRelevance = row.phr_text || null;
    }
    return out;
}

// Differentiator: join each project to the PubMed papers it produced, via the sibling
// /publications/search endpoint. Verified live that core_project_nums accepts a BATCH -- two
// project numbers in one call returned both projects' papers -- so this costs roughly one extra
// request per 25 projects rather than one per project.
const PUB_BATCH = 25;
let pubBatchesFailed = 0;
let pubBatchesTruncated = 0;
async function fetchPublications(coreNums) {
    const map = new Map();
    // Core project numbers whose publication lookup never got an answer. Their rows report
    // `publicationCount: null` rather than 0 -- before cycle 647 a failed /publications/search
    // page silently became "this project produced no papers", which is a claim about PubMed that a
    // timeout cannot support (and the exact number a research-funding buyer filters on).
    const unknown = new Set();

    // Walk one core_project_nums batch to the publications wall, filling `map`. Returns WHY it
    // stopped so the caller can tell the three outcomes apart -- they need different handling and
    // the old single loop conflated all of them into "failed":
    //   'ok'        -- NIH answered every page and the last one was genuinely short.
    //   'failed'    -- a page never answered (timeout/5xx); the batch's counts are UNKNOWN.
    //   'split'     -- meta.total says this batch cannot fit under the wall. Only ever returned
    //                  for a multi-project batch, and returned on the FIRST page so the other 19
    //                  pages are not wasted before re-fetching per project.
    //   'truncated' -- a single project really does have more papers than the wall can reach;
    //                  its count is a floor and nothing else can be done about it.
    async function walkPubBatch(batch, allowSplit, order) {
        let offset = 0;
        let batchTotal = null;
        for (;;) {
            // Clamp the page to the wall rather than stopping short of it: a page that CROSSES
            // the wall is served 200-and-truncated, so the clamp is what makes the last ~499
            // reachable rows reachable. offset < PUB_OFFSET_WALL is guaranteed here, so limit >= 1.
            const limit = Math.min(PAGE_LIMIT, PUB_OFFSET_WALL - offset);
            // sort_field/sort_order are honoured INPUTS, not ignored (verified live cycle 3220: a
            // bogus sort_field -> HTTP 500; pmid asc/desc start at provably different rows). Sort on
            // pmid specifically, never the default coreproject: within a single project every row
            // ties on coreproject, so the default has no guaranteed order at all and an asc/desc pair
            // sorted on it would not be mirrors of each other.
            const page = await apiPost('/publications/search', {
                criteria: { core_project_nums: batch },
                limit,
                offset,
                sort_field: 'pmid',
                sort_order: order,
            });
            if (page === null) return { status: 'failed', total: batchTotal };
            if (typeof page?.meta?.total === 'number') batchTotal = page.meta.total;
            const rows = listOf(page?.results);
            for (const r of rows) {
                if (!r.coreproject || !r.pmid) continue;
                if (!map.has(r.coreproject)) map.set(r.coreproject, new Set());
                map.get(r.coreproject).add(r.pmid);
            }
            offset += rows.length;
            if (allowSplit && batchTotal !== null && batchTotal > PUB_OFFSET_WALL) {
                return { status: 'split', total: batchTotal };
            }
            // WALL CHECK BEFORE THE SHORT-PAGE CHECK: a wall-clamped final page IS a short page,
            // so testing `rows.length < limit` first would swallow the truncation signal and
            // report a floor count as a total.
            if (offset >= PUB_OFFSET_WALL) {
                const hitWall = batchTotal === null || offset < batchTotal;
                return { status: hitWall ? 'truncated' : 'ok', total: batchTotal };
            }
            if (rows.length < limit) return { status: 'ok', total: batchTotal };
        }
    }

    function reportFailed(batch) {
        pubBatchesFailed += 1;
        for (const c of batch) unknown.add(c);
        log.warning(
            `Publication lookup failed for ${batch.length} project(s) (${lastApiError}); their publicationCount `
            + 'is reported as null, not 0 -- the papers may well exist. Re-run to fill them in.',
        );
    }

    // `floor` is the actual number of DISTINCT pmids in hand when the floor was declared --
    // PUB_OFFSET_WALL-ish when only one sort direction could be walked (the mirror failed), or up
    // to 2*PUB_OFFSET_WALL once both directions have been walked -- see resolveTruncated() below.
    // Report the real known count rather than assuming a round number: pmid ties across the
    // asc/desc seam (gotcha 4, cycle 3220) can make the true union a little short of 2*WALL.
    function reportTruncated(core, total, floor, bothWalked) {
        pubBatchesTruncated += 1;
        const wallNote = bothWalked
            ? "NIH's publications offset wall in BOTH pmid sort directions"
            : `NIH's ${PUB_OFFSET_WALL}-row publications offset wall`;
        log.warning(
            `Publication lookup for ${core} hit ${wallNote}, reaching ${floor} of `
            + `${total ?? 'an unknown number of'} paper(s); its publicationCount is a floor, not a total. `
            + 'There is no further cursor on this endpoint, so the rest cannot be reached.',
        );
    }

    // A forward (pmid-asc) walk hit the wall. Before reporting a floor, try the mirror: a
    // pmid-desc walk reaches a second, disjoint PUB_OFFSET_WALL-row block (proven disjoint live,
    // cycle 3220: 0 pmid overlap between the two directions on a real project). The two walks'
    // union covers ranks 1..total exactly when total <= 2*PUB_OFFSET_WALL, so a project that size
    // or smaller is now fully reachable instead of reporting a floor at all; above that there is
    // genuinely no third sort direction, so it is still a floor, just one close to 2*PUB_OFFSET_WALL
    // instead of PUB_OFFSET_WALL. Only report a single-direction floor if the mirror itself failed.
    async function resolveTruncated(core, ascTotal) {
        const desc = await walkPubBatch([core], false, 'desc');
        const bothWalked = desc.status !== 'failed';
        const total = desc.total ?? ascTotal;
        const known = map.has(core) ? map.get(core).size : 0;
        if (bothWalked && total !== null && total <= 2 * PUB_OFFSET_WALL && known >= total) return; // exact
        reportTruncated(core, total, known, bothWalked);
    }

    for (let i = 0; i < coreNums.length; i += PUB_BATCH) {
        const batch = coreNums.slice(i, i + PUB_BATCH);
        const res = await walkPubBatch(batch, batch.length > 1, 'asc');
        if (res.status === 'failed') { reportFailed(batch); continue; }
        if (res.status === 'truncated') { await resolveTruncated(batch[0], res.total); continue; }
        if (res.status !== 'split') continue;
        // NIH returns a batch's papers GROUPED BY PROJECT (verified live c2576: the first 200 rows
        // of a 2-project batch were all one project), so a batch cut off at the wall is NOT a
        // uniform undercount -- every project after the cut gets ZERO rows and would be published
        // as `publicationCount: 0`, i.e. a false "this project produced no papers" claim. Re-fetch
        // each project on its own: all but the genuinely huge ones then come back complete.
        log.info(
            `Publication lookup for ${batch.length} project(s) declares ${res.total} paper(s), past the `
            + `${PUB_OFFSET_WALL}-row wall; re-fetching them one project at a time so only the projects that `
            + 'really are over the wall report a floor.',
        );
        for (const core of batch) {
            const one = await walkPubBatch([core], false, 'asc');
            if (one.status === 'failed') reportFailed([core]);
            else if (one.status === 'truncated') await resolveTruncated(core, one.total);
        }
    }
    return { map, unknown };
}

// ---------------------------------------------------------------------------
// Watch mode: a stateful "only what is new since my last run" filter, scoped to
// ONE saved query. Distinct from `newlyAddedOnly`, which reads NIH's own stateless
// "recently added to the index" flag and therefore still re-returns the same rows on
// every run until they age out of that flag. Here the baseline is the buyer's own:
// the appl_ids this label has already delivered, kept in a NAMED key-value store so it
// survives across runs (the default KV store is per-run and would reset every time).
const WATCH_STORE = 'fetchsmith-nih-watch';
const SEED_CAP = 15000; // == OFFSET_WALL: the most ids one un-split query can even reach
const WATCH_KEEP = 60000; // bound the record size; oldest ids fall off first

// `watchChanges`: an already-delivered appl_id is not frozen. NIH's own no-cost-extension
// process (verified live, cycle 355, against era.nih.gov's NCE documentation) updates the
// SAME award record's project period end date in eRA Commons -- no new appl_id is minted for
// an NCE, unlike a non-competing renewal which always gets a fresh appl_id (cycle 354). An
// administrative supplement or a status change (active -> closed) can likewise land on the
// same appl_id. These 4 fields are always present on a full (non-seeding) record, so tracking
// them costs no extra API calls beyond what a normal run already fetches.
function snapshotOf(row) {
    return {
        projectEndDate: row.project_end_date ?? null,
        budgetEnd: row.budget_end ?? null,
        awardAmount: row.award_amount ?? null,
        isActive: typeof row.is_active === 'boolean' ? row.is_active : null,
    };
}

// Same shape as snapshotOf(), read off an already-normalized item instead of a raw API row --
// used after pushResults() delivers an item, since by then only the normalized shape is in hand.
function snapshotFromItem(item) {
    return { projectEndDate: item.projectEndDate, budgetEnd: item.budgetEnd, awardAmount: item.awardAmount, isActive: item.isActive };
}

function changesBetween(prev, next) {
    if (!prev) return null;
    const types = [];
    const previous = {};
    for (const field of ['projectEndDate', 'budgetEnd', 'awardAmount', 'isActive']) {
        if (prev[field] !== undefined && prev[field] !== null && prev[field] !== next[field]) {
            types.push(field);
            previous[field] = prev[field];
        }
    }
    return types.length ? { types, previous } : null;
}

// Apify KV keys allow [a-zA-Z0-9!-_.'()] only, so the label is sanitised rather than
// trusted. The criteria fingerprint is part of the key on purpose: if the buyer edits a
// filter, that is a different question and gets its own baseline, instead of dumping
// every row the old narrower filter happened to exclude as if it were brand new.
// Deep deterministic serialiser: sorts object keys at EVERY nesting level. Cycle 3264 fixed a real
// shipped defect here. This used to hash `JSON.stringify(criteria, Object.keys(criteria).sort())`,
// meaning to get a stable key order -- but an ARRAY in JSON.stringify's second position is a
// property ALLOWLIST, not a key order, and it applies at every depth. Since the allowlist held only
// the TOP-level criteria names, every nested value was stripped before hashing: `advanced_text_search`
// (keyword), `pi_names` (PI), `award_amount_range` (min/max) and `award_notice_date` (from/to) all
// serialised as `{}`. Two runs sharing a watchLabel but differing ONLY in keyword, PI name, amount
// bound or date bound therefore produced the SAME key and shared one baseline -- so the second
// question suppressed every project the first had already delivered as "already seen" and reported
// "nothing new", which is the exact failure the fingerprint exists to prevent.
function stableStringify(value) {
    if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
    if (value && typeof value === 'object') {
        return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`;
    }
    return JSON.stringify(value) ?? 'null';
}

function watchKeyFor(label, criteria) {
    const safe = label.toLowerCase().replace(/[^a-z0-9_.-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'default';
    const fp = createHash('sha1').update(stableStringify(criteria)).digest('hex').slice(0, 10);
    // The pre-fix key, kept so an existing buyer's baseline can be ADOPTED instead of silently
    // re-seeding (one wasted zero-row run) the day this fix ships. Adoption is gated on the stored
    // criteria matching exactly -- see the watchMode block -- because the legacy key is precisely
    // the colliding one, so migrating it unconditionally would re-import the wrong baseline once.
    const legacyFp = createHash('sha1').update(JSON.stringify(criteria, Object.keys(criteria).sort())).digest('hex').slice(0, 10);
    return { key: `watch-${safe}-${fp}`, fingerprint: fp, legacyKey: `watch-${safe}-${legacyFp}` };
}

const watchMode = watchLabel.length > 0;
let watchStore = null;
let watchKey = null;
let watchRecord = null;
let seeding = false;
let changedCount = 0;
// appl_id -> last-seen snapshot (or null, when watchChanges has never run for this label) of
// the 4 fields that can change on an otherwise-already-delivered project.
const watchSeen = new Map();
// Set by saveWatchRecord(): how many ids this run's WATCH_KEEP cap evicted from the baseline.
// An evicted id is indistinguishable from a genuinely new one next run -- it gets delivered
// and CHARGED again for a project the buyer already paid for. Read only AFTER
// saveWatchRecord() has run (see cycle-661's ordering trap on eu-ted-tenders-scraper).
let baselineTruncated = 0;
let baselineTruncatedTotal = 0;

// `watchChangeBlindFilters`: same class as grants-gov/clinicaltrials/sam-gov/us-federal-awards --
// a filter that narrows the query to rows matching a VALUE of one of the 4 fields snapshotOf()
// watches makes a change away from that value permanently unreportable, because the row simply
// stops matching the query before changesBetween() ever runs on it. projectEndDate and budgetEnd
// have no filter input anywhere in this Actor (grepped the input schema and buildCriteria), so
// only the other two are reachable:
//   1) minAwardAmount/maxAwardAmount -> sent as award_amount_range, NIH's own server-side bound
//      on the same award_amount field this run watches as awardAmount. Live-measured (cycle 1570,
//      $0, real api.reporter.nih.gov, no Actor run): appl_id 10827889, award_amount $957,843 --
//      1 row at max_amount=2000000, 0 rows at max_amount=900000. Both directions are affected, the
//      same as us-federal-awards' amount bound (cycle 1568): an NCE or administrative supplement
//      raises the amount, a de-obligation lowers it, and award_amount is not monotonic either way.
//   2) activeOnly -> blinds the watched isActive field through TWO different mechanisms depending
//      on whether fiscalYears is also set (see the cycle-969/983 comment above `unknownIcs`):
//      without fiscalYears it is NIH's server-side include_active_projects filter; with fiscalYears
//      it is this Actor's own client-side `activeOnlyClientFilter` drop in walkChunk's `fresh`
//      computation, applied before the already-seen/changed branch. Either way an is_active:false
//      row never matches the query, so the one transition isActive exists to watch for -- a project
//      going active -> inactive -- is the one it can never report. Live-measured (cycle 1570, $0,
//      same appl_id, is_active:false): include_active_projects:true returns 0 rows for it, no
//      filter returns 1.
// Advisory only: minAwardAmount, maxAwardAmount and activeOnly all default to unset/false, so a
// plain watchChanges run with no amount or activeOnly filter fires none of this.
const watchChangeBlindFilters = [];
if (watchMode && watchChanges) {
    if (minAwardAmount !== null || maxAwardAmount !== null) {
        watchChangeBlindFilters.push('awardAmount');
        log.warning(
            'watchChanges cannot see an award-amount change that crosses your own amount bound: '
            + `${[minAwardAmount !== null ? `minAwardAmount=${minAwardAmount}` : null, maxAwardAmount !== null ? `maxAwardAmount=${maxAwardAmount}` : null].filter(Boolean).join(' / ')} `
            + 'is sent to NIH RePORTER as the server-side award_amount_range filter on the same award_amount '
            + 'field this run watches for changes. An award whose amount moves out of your bound stops matching '
            + 'the query entirely, so the change is never compared and never reported -- the run just says '
            + 'nothing was new. Both directions are affected: a no-cost extension or administrative supplement '
            + 'can raise the amount past an upper bound, a de-obligation can lower it past a lower bound.',
        );
    }
    if (input.activeOnly === true) {
        watchChangeBlindFilters.push('isActive');
        log.warning(
            'watchChanges cannot see a project go active -> inactive while activeOnly is set: '
            + (activeOnlyClientFilter
                ? 'with fiscalYears also set, this run filters is_active=true on the results itself after fetching them'
                : 'this run sends NIH RePORTER the server-side include_active_projects filter')
            + ', and isActive is one of the 4 fields this run watches for changes. The moment a project your '
            + 'watch already delivered reaches the end of its active period, it stops matching an activeOnly '
            + 'query and the active -> inactive transition -- the single most useful alert isActive exists to '
            + 'deliver -- is never reported; the run just says nothing was new.',
        );
    }
    if (watchChangeBlindFilters.length) {
        log.warning(
            'What to do: run the watchChanges label WITHOUT minAwardAmount/maxAwardAmount (for amount drift) '
            + 'or activeOnly (for the active -> inactive transition) and filter the delivered rows yourself, '
            + 'or keep two labels -- a narrow one for new projects and a wide one with watchChanges for drift '
            + 'on projects you already track.',
        );
    }
}

// DEAD-BOUND GUARD (12th fleet instance; identity-watch, not change-blind -- see the block above
// for that separate class). A fixed awardNoticeDateTo is an upper bound sent to NIH RePORTER as
// award_notice_date.to_date. Measured live 2026-10-12 against api.reporter.nih.gov rather than
// assumed from the field name: of the 500 most-recently-added projects (date_added >= 2026-09-15),
// 333 already carry a non-null award_notice_date and its gap to date_added ranges 2-187 days
// (median 32), 0 of 333 past 365 days -- so a genuinely new appl_id's award_notice_date is almost
// always within the last few months, the same registry-adjacent shape as the other 11 instances.
// UNLIKE those 11, this field is not airtight: querying award_notice_date.to_date=2015-01-01
// sorted by date_added desc surfaced exactly 1 project (appl_id 100340) added 2026-08-22 with an
// award_notice_date of 2010-08-16 -- a single backdated/corrected record in index history, not an
// ongoing pattern (0 such rows for date_added>=2026-09-01). So the honest claim is the FEC-style
// hedge (cycle 1565/1566's rule: ask whether the field can be backdated at all before copying the
// absolute "can never" phrasing) -- a rare backdated correction can still slip past a fixed bound,
// but ordinary ongoing award activity cannot.
const watchDeadDateBound = watchMode && !!awardNoticeDateTo;
if (watchDeadDateBound) {
    log.warning(
        `watchLabel "${watchLabel}" is combined with a fixed awardNoticeDateTo (${awardNoticeDateTo}). `
        + 'A newly-awarded project\'s award_notice_date is almost always within a few months of being added to '
        + 'the NIH RePORTER index (measured: 0 of 333 recently-added projects sampled had a gap past 365 days), '
        + 'so once the real calendar date passes this cutoff by more than that, this watch will stop reporting '
        + 'ordinary new awards -- while still logging a healthy "nothing new" every run. (A rare backdated or '
        + 'corrected record can still slip past the bound; that measured exception does not rescue ongoing '
        + 'new-award detection.)',
    );
    log.warning(
        'Drop awardNoticeDateTo from a watched query (awardNoticeDateFrom alone is safe to keep -- it only '
        + 'limits how far back the first baseline reaches), or remove watchLabel if you really do want a fixed '
        + 'historical window instead of an ongoing watch.',
    );
}

// Empty unless a change-blind filter is actually in play. Without this, a run that CAN NEVER
// report one of its watched fields changing is byte-for-byte indistinguishable from a healthy
// quiet run -- and this is a monitor, so the buyer schedules it and stops reading the log (the
// 1556 monitor rule).
function blindNote() {
    return watchChangeBlindFilters.length
        ? ` NOTE: this run cannot report any ${watchChangeBlindFilters.join('/')} change at all `
        + '(see the change-blind-filter warning(s) above), so "nothing changed" is not evidence here.'
        : '';
}

function truncationNote() {
    return baselineTruncated > 0
        ? ` WARNING: the baseline exceeded the ${WATCH_KEEP}-project cap and dropped ${baselineTruncated} `
        + `older id(s) (${baselineTruncatedTotal} total since this label started) -- those projects will be `
        + 'reported and CHARGED as new next run. Narrow the query (a fiscal year, IC or state) to keep the '
        + 'baseline under the cap.'
        : '';
}

// Names only the filters actually applied, so a plain no-match message never blames a filter the
// search never set.
function appliedFilterSummary() {
    const parts = [];
    if (keyword) parts.push(`keyword="${keyword}"`);
    if (fiscalYears.length) parts.push(`fiscalYears=${fiscalYears.join(',')}`);
    if (agencyIcCodes.length) parts.push(`agencyIcCodes=${agencyIcCodes.join(',')}`);
    if (activityCodes.length) parts.push(`activityCodes=${activityCodes.join(',')}`);
    if (awardTypes.length) parts.push(`awardTypes=${awardTypes.join(',')}`);
    if (orgNames.length) parts.push(`orgNames=${orgNames.join(',')}`);
    if (orgStates.length) parts.push(`orgStates=${orgStates.join(',')}`);
    if (piNames.length) parts.push(`piNames=${piNames.join(',')}`);
    if (minAwardAmount !== null) parts.push(`minAwardAmount=${minAwardAmount}`);
    if (maxAwardAmount !== null) parts.push(`maxAwardAmount=${maxAwardAmount}`);
    if (awardNoticeDateFrom) parts.push(`awardNoticeDateFrom=${awardNoticeDateFrom}`);
    if (awardNoticeDateTo) parts.push(`awardNoticeDateTo=${awardNoticeDateTo}`);
    if (input.activeOnly === true) parts.push('activeOnly');
    if (input.newlyAddedOnly === true) parts.push('newlyAddedOnly');
    return parts.length ? parts.join(', ') : '(no filters)';
}

async function saveWatchRecord(status) {
    const entries = Array.from(watchSeen.entries()).slice(-WATCH_KEEP);
    baselineTruncated = watchSeen.size - entries.length;
    baselineTruncatedTotal = (watchRecord.truncatedTotal ?? 0) + baselineTruncated;
    if (baselineTruncated > 0) {
        log.warning(
            `Watch baseline for label "${watchLabel}" exceeded the ${WATCH_KEEP}-project cap: `
            + `${baselineTruncated} older id(s) fell off the record (${baselineTruncatedTotal} total since this `
            + 'label started). Those projects will look brand new on a later run and be CHARGED again -- narrow '
            + 'the query (a fiscal year, IC or state) so the whole result set fits under the cap.',
        );
    }
    await watchStore.setValue(watchKey, {
        ...watchRecord,
        label: watchLabel,
        fingerprint: watchRecord.fingerprint,
        criteria: watchCriteria,
        lastRunAt: new Date().toISOString(),
        lastRunStatus: status,
        // Recorded so a later run (or the buyer reading the store) can tell a baseline that was
        // fully built from one that was cut short by an upstream failure and needs re-seeding.
        lastRunComplete: complete,
        lastRunIncompleteReason: incompleteReason,
        runCount: (watchRecord.runCount ?? 0) + 1,
        seenCount: entries.length,
        truncatedLastRun: baselineTruncated,
        truncatedTotal: baselineTruncatedTotal,
        // Compact per-entry shape: id plus the 4 snapshot fields (short keys because WATCH_KEEP
        // can hold up to 60,000 of these in one KV record). snap is null when watchChanges has
        // never run for this label -- stored as a bare id in that case, same as pre-this-feature
        // records, so a label that never turns watchChanges on keeps the smaller old format.
        seenIds: entries.map(([id, snap]) => (snap
            ? { i: id, e: snap.projectEndDate, b: snap.budgetEnd, a: snap.awardAmount, x: snap.isActive }
            : id)),
    });
}

let pushed = 0;
const seen = new Set(); // appl_id, so chunked queries can never double-charge for one project
const isPPE = Actor.getChargingManager().getPricingInfo().isPayPerEvent;
// No outer try/catch wraps this walk at all, so a throw from Actor.pushData() (e.g. a dataset API
// timeout, the c4348 shape measured live on google-news-scraper) would otherwise propagate
// uncaught and crash the process before RUN_SUMMARY ever gets written -- losing the charged-but-
// undelivered row unseen. Apify exposes no in-run way to reverse a settled charge, so the only fix
// is to catch the throw here and stop cleanly, same shape already shipped fleet-wide (federal-
// register-scraper/grants-gov-scraper/etc.). Only guards the PPE branch: the non-PPE branch below
// never charges, so a crash there is not the charged-but-lost-row risk this item targets.
let pushCrashError = null;

async function pushResults(items) {
    for (const item of items) {
        if (isPPE) {
            const r = await Actor.charge({ eventName: 'result', count: 1 });
            if (r.chargedCount === 0) { markIncomplete('charge-limit'); return false; }
            try {
                await Actor.pushData(item); pushed += 1;
            } catch (err) {
                pushCrashError = `This run was charged for 1 result that then failed to save to the dataset `
                    + `(${err.message}). Apify settles a charge the instant it is made with no in-run way to `
                    + `reverse it, so this charge cannot be undone here -- if it needs reviewing, contact Apify `
                    + `support from this Actor's page in Apify Console. Stopping the run now rather than risk `
                    + `this happening again unseen.`;
                return false;
            }
            // Only a row the buyer was actually charged for counts as delivered: anything left
            // behind by maxResults or the charge limit stays "new" and comes back next run.
            if (watchMode && item.applId != null) {
                watchSeen.set(String(item.applId), watchChanges ? snapshotFromItem(item) : null);
                if (item._watchChangeType) changedCount += 1;
            }
            if (r.eventChargeLimitReached) { markIncomplete('charge-limit'); return false; }
            if (pushed >= maxResults) { markIncomplete('max-results', `maxResults=${maxResults}`); return false; }
        } else {
            await Actor.pushData(item); pushed += 1;
            if (watchMode && item.applId != null) {
                watchSeen.set(String(item.applId), watchChanges ? snapshotFromItem(item) : null);
                if (item._watchChangeType) changedCount += 1;
            }
            if (pushed >= maxResults) { markIncomplete('max-results', `maxResults=${maxResults}`); return false; }
        }
    }
    return true;
}

// Walk one criteria object page by page, up to the offset wall. Returns false when the caller
// should stop entirely (charge limit or maxResults reached).
// `total` may be null: that means the count query for this chunk never got an answer, so instead
// of walking zero pages (which is what a null-as-0 total did before cycle 647) we walk until a
// short page or the offset wall stops us, and the run is already flagged incomplete by the caller.
async function walkChunk(criteria, total) {
    let offset = 0;
    const ceiling = total === null ? OFFSET_WALL : Math.min(total, OFFSET_WALL);
    while (offset < ceiling && (seeding || pushed < maxResults)) {
        if (seeding && watchSeen.size >= SEED_CAP) {
            markIncomplete('seed-cap', `SEED_CAP=${SEED_CAP}`);
            return false;
        }
        // Never over-fetch: the publications join runs on whatever a page returns, so pulling a
        // full 500 rows to satisfy a maxResults of 100 would cost ~16 pointless extra requests.
        // A seeding run is the exception -- it wants ids only, so it always takes full pages and
        // asks the API for just the two id fields instead of the whole ~60-field project record.
        const limit = seeding
            ? Math.min(PAGE_LIMIT, OFFSET_WALL - offset)
            : Math.min(PAGE_LIMIT, OFFSET_WALL - offset, Math.max(maxResults - pushed, 1));
        const body = searchBody(criteria, { limit, offset });
        // watchChanges needs the 4 snapshot fields even during seeding (still far lighter than
        // the ~60-field full record); plain watchLabel keeps the original 2-field seed.
        if (seeding) {
            body.include_fields = watchChanges
                ? ['ApplId', 'ProjectNum', 'ProjectEndDate', 'BudgetEnd', 'AwardAmount', 'IsActive']
                : ['ApplId', 'ProjectNum'];
        }
        const page = await apiPost('/projects/search', body);
        if (page === null) {
            // A page NIH never answered is not the end of the result set. Before cycle 647 this
            // fell through `listOf(page?.results)` into the `!rows.length` exhaustion path below
            // and the run reported "Done. Pushed N project records" -- SUCCEEDED, silently short.
            // In a seeding run it is worse: the baseline is short, so the next incremental run
            // charges the buyer for projects that already existed. (7th appearance of that shape.)
            if (timeBudgetExceeded) {
                markUpstreamFailure('time-budget', `offset=${offset}, approaching the platform run timeout`);
                log.warning(
                    `Stopping at offset ${offset} of ${total === null ? 'an unknown number of' : total} match(es): `
                    + 'approaching the platform run timeout, not a NIH RePORTER failure. See RUN_SUMMARY.',
                );
                return false;
            }
            markUpstreamFailure('search-request-failed', lastApiError);
            log.warning(
                `NIH RePORTER stopped answering at offset ${offset} of `
                + `${total === null ? 'an unknown number of' : total} match(es) for this query. This run returned only `
                + 'what was fetched before the failure -- see RUN_SUMMARY.',
            );
            return false;
        }
        pages += 1;
        const rows = listOf(page?.results);
        scanned += rows.length;
        if (!rows.length) {
            // A genuinely exhausted query; only suspicious if NIH's own total said there was
            // materially more to come (its total drifts by a few rows between probe and walk).
            if (total !== null && total - offset > limit) {
                markUpstreamFailure('empty-page-before-total', `offset=${offset}, declared total=${total}`);
            }
            return true;
        }

        // `rows.length` itself must stay the raw NIH page size for offset/pagination math below --
        // only `fresh` (what continues past this point) drops the union-bug rows, the same way it
        // already drops already-seen ones. See `activeOnlyClientFilter` above.
        if (activeOnlyClientFilter) {
            activeDropped += rows.filter((r) => (r.appl_id == null || !seen.has(r.appl_id))
                && r.is_active !== true).length;
        }
        const fresh = rows.filter((r) => (r.appl_id == null || !seen.has(r.appl_id))
            && (!activeOnlyClientFilter || r.is_active === true));
        for (const r of fresh) if (r.appl_id != null) seen.add(r.appl_id);

        if (seeding) {
            for (const r of fresh) if (r.appl_id != null) watchSeen.set(String(r.appl_id), watchChanges ? snapshotOf(r) : null);
            offset += rows.length;
            if (rows.length < limit) return true;
            continue;
        }

        // Watch mode: drop anything this label has already delivered BEFORE normalising or
        // joining publications, so a suppressed row costs neither an extra request nor a charge --
        // UNLESS watchChanges is on and the project's end date, budget end, award amount or
        // active flag moved since we last saw it, in which case it is kept and tagged with
        // exactly what changed. An unchanged already-seen row still gets its snapshot refreshed
        // here (uncharged) so drift is only ever measured from the most recent state.
        const changeById = new Map();
        const wanted = [];
        for (const r of fresh) {
            const id = r.appl_id != null ? String(r.appl_id) : null;
            if (id == null || !watchMode || !watchSeen.has(id)) { wanted.push(r); continue; }
            const change = watchChanges ? changesBetween(watchSeen.get(id), snapshotOf(r)) : null;
            if (change) { changeById.set(id, change); wanted.push(r); } else { watchSeen.set(id, snapshotOf(r)); }
        }
        if (!wanted.length) {
            offset += rows.length;
            if (rows.length < limit) return true;
            continue;
        }

        let items = wanted.map((r) => {
            const it = normalize(r);
            const change = it.applId != null ? changeById.get(String(it.applId)) : null;
            if (change) { it._watchChangeType = change.types; it._watchPrevious = change.previous; }
            return it;
        });
        if (includePublications && items.length) {
            const coreNums = Array.from(new Set(items.map((i) => i.coreProjectNum).filter(Boolean)));
            const pubs = await fetchPublications(coreNums);
            items = items.map((i) => {
                const pmids = i.coreProjectNum ? Array.from(pubs.map.get(i.coreProjectNum) ?? []) : [];
                // null, not 0: the lookup for this project never got an answer, so "no papers" is
                // not something this run is entitled to say.
                const unknownPubs = i.coreProjectNum ? pubs.unknown.has(i.coreProjectNum) : false;
                return { ...i, publicationCount: unknownPubs ? null : pmids.length, pubmedIds: pmids };
            });
        }

        if (!(await pushResults(items))) return false;
        offset += rows.length;
        if (rows.length < limit) return true;
    }
    return true;
}

const rootCriteria = buildCriteria();
// With a saved search the criteria object is empty, so fingerprinting it would make every
// different pasted URL share one baseline under the same label. The search id is the question.
const watchCriteria = searchId ? { search_id: searchId } : rootCriteria;

if (watchMode) {
    watchStore = await Actor.openKeyValueStore(WATCH_STORE);
    const { key, fingerprint, legacyKey } = watchKeyFor(watchLabel, watchCriteria);
    watchKey = key;
    let existing = await watchStore.getValue(key);
    // No record under the fixed key: a label seeded before the cycle-3264 fingerprint fix lives
    // under `legacyKey`. Adopt it ONLY if the criteria it recorded are byte-identical to this run's
    // -- that is the whole safety check, since the legacy key is the colliding one and a mismatch
    // means the stored baseline answers a DIFFERENT question and must not suppress these rows.
    // saveWatchRecord() writes to `watchKey` (the new key), so adoption migrates it in place.
    if (!existing && legacyKey !== key) {
        const legacy = await watchStore.getValue(legacyKey);
        if (legacy && Array.isArray(legacy.seenIds)) {
            if (legacy.criteria !== undefined
                && stableStringify(legacy.criteria) === stableStringify(watchCriteria)) {
                existing = { ...legacy, fingerprint };
                log.info(
                    `Watch mode "${watchLabel}": adopted the pre-fix baseline stored under ${legacyKey} `
                    + `(its recorded filters match this run exactly) and migrated it to ${key}. No re-seed needed.`,
                );
            } else {
                log.warning(
                    `Watch label "${watchLabel}" has a pre-fix baseline under ${legacyKey}, but its recorded `
                    + 'filters do NOT match this run, so it was NOT adopted -- this run seeds a fresh baseline. '
                    + 'Before cycle 3264 the baseline key ignored the keyword, PI name, award-amount bound and '
                    + 'award-notice-date bound, so one label could share a baseline across genuinely different '
                    + 'questions and under-report new projects. Each filter set now gets its own baseline.',
                );
            }
        }
    }
    if (existing && Array.isArray(existing.seenIds)) {
        watchRecord = existing;
        // Pre-watchChanges records stored `seenIds` as a flat array of ids -- handled here so an
        // existing buyer's baseline keeps working unchanged instead of needing a fresh seed the
        // day this feature shipped. Those ids simply have no snapshot yet (null), so watchChanges
        // only starts detecting drift from this point forward, not an artificial backlog.
        for (const entry of existing.seenIds) {
            if (entry && typeof entry === 'object') {
                watchSeen.set(String(entry.i), { projectEndDate: entry.e ?? null, budgetEnd: entry.b ?? null, awardAmount: entry.a ?? null, isActive: entry.x ?? null });
            } else {
                watchSeen.set(String(entry), null);
            }
        }
        log.info(
            `Watch mode "${watchLabel}" (${key}): baseline from ${existing.lastRunAt ?? 'an earlier run'} holds `
            + `${watchSeen.size} already-delivered project(s). Only projects NOT in that baseline are returned and charged`
            + (watchChanges ? ', plus any already-delivered project whose end date, budget end, award amount or active flag changed.' : '.'),
        );
    } else {
        watchRecord = { fingerprint, firstSeededAt: new Date().toISOString(), runCount: 0 };
        seeding = true;
        log.info(
            `Watch mode "${watchLabel}" (${key}): FIRST run for this label and filter set, so this is a baseline `
            + 'run. It records which projects already match and returns ZERO results (you are charged nothing). '
            + 'Run it again on the same label and filters -- on a schedule, typically -- to get only what is new since now.',
        );
    }
}

log.info(
    searchId
        ? `NIH RePORTER: saved search ${searchId} from startUrl (its filters live on NIH's side, not in this input) `
        + `includePublications=${includePublications} maxResults=${maxResults}`
        : exclusiveProjectNums
        ? `NIH RePORTER: exact project-number lookup [${projectNums.join(', ')}] (all other filters ignored).`
        : `NIH RePORTER: keyword="${keyword || '(none)'}" fiscalYears=[${fiscalYears.join(',') || 'all'}]`
        + (agencyIcCodes.length ? ` agencies=[${agencyIcCodes.join(',')}]` : '')
        + (activityCodes.length ? ` activityCodes=[${activityCodes.join(',')}]` : '')
        + (orgStates.length ? ` orgStates=[${orgStates.join(',')}]` : '')
        + ` includePublications=${includePublications} maxResults=${maxResults}`,
);

// A saved search that NIH no longer recognises comes back as a plain 500 with a generic message,
// which countOf() would read as "0 matches" and report as an empty result -- the one failure mode
// worth spending a dedicated probe on. Two attempts, not four: a mistyped id should fail in
// seconds, and a genuinely flaky upstream still gets one retry before the message goes out.
let rootTotal;
if (searchId) {
    const probe = await apiPost('/projects/search', { search_id: searchId, limit: 1, offset: 0 }, 2);
    if (!probe?.meta) {
        // Actor.fail(), not a bare throw -- same reason as parseSearchId/parseDateBound above.
        await Actor.fail(clampStatusMessage(
            `NIH RePORTER would not resolve the saved search "${searchId}" from your startUrl. Saved-search links `
            + 'are not guaranteed to live forever -- re-run the search on reporter.nih.gov and copy a fresh link. '
            + '(If reporter.nih.gov itself is down right now, the same run will work later unchanged.)',
        ));
    }
    rootTotal = typeof probe.meta.total === 'number' ? probe.meta.total : null;
} else {
    rootTotal = await countOf(rootCriteria);
}
declaredMatches = rootTotal;
if (rootTotal === null) {
    // The count query itself never got an answer. Before cycle 647 this became `0`, the walk was
    // skipped entirely, and the run SUCCEEDED with an empty dataset and a warning telling the buyer
    // their filters were too narrow. Now it is named, and the walk still runs blind to the wall.
    markUpstreamFailure(countFailureReason(), lastApiError);
    log.warning(
        timeBudgetExceeded
            ? 'Stopping before NIH RePORTER could answer the match-count query: approaching the platform run '
            + 'timeout, not a NIH RePORTER failure. See RUN_SUMMARY.'
            : 'NIH RePORTER never answered the match-count query for these filters, so how many projects match is '
            + 'UNKNOWN (not zero). Paging ahead anyway up to the offset wall; whatever comes back is real but may be '
            + 'incomplete, and results-per-query planning is disabled for this run. See RUN_SUMMARY.',
    );
} else {
    log.info(`Matched ${rootTotal} project records before paging.`);
}

// Cycle 2908: NIH's offset wall only binds if nothing NEARER binds first, and `maxResults`
// defaults to 100 -- so on a default-input run over a 138k-match query the walk stops 14,900 rows
// BEFORE the wall. Blaming the wall then told the buyer two false things at once: the wrong
// shortfall (123,331 "past the wall" when 138,231 were really out of reach) and a remedy
// ("narrow the query") that cannot add one single row, because narrowing a query does not raise
// the row cap that actually stopped it. Worse, markIncomplete() is first-cause-wins, so marking
// offset-wall HERE -- before walkChunk() runs at all -- permanently suppressed the true
// `max-results` cause the walk would have recorded. So every offset-wall attribution below is now
// gated on this. Discriminator is `maxResults >= OFFSET_WALL`, not `>`: at exactly 15000 the two
// caps land on the same row, the buyer cannot get a 15001st from this query by any input, and
// narrowing genuinely is the only remedy left -- so the wall is the honest cause there.
// The log.warning still names BOTH caps in every case (the wall is real and worth knowing about);
// only the cause attribution and the order of the remedies change.
const wallBinds = maxResults >= OFFSET_WALL;
// What a single unsplittable query can actually deliver this run, for "taking its first N" claims.
const reachThisRun = Math.min(OFFSET_WALL, maxResults);

if (rootTotal === null) {
    await walkChunk(rootCriteria, null);
} else if (searchId && rootTotal > SPLIT_AT) {
    // The chunk-and-merge trick below rewrites the criteria object, and a saved search has none to
    // rewrite (NIH ignores criteria sent with a search id), so the 15000-row wall is hard here.
    // `unreachableMatches` is deliberately NOT gated on wallBinds: it documents this Actor's
    // permanent ceiling for the query (line 101), which is true whatever maxResults is set to,
    // and RUN_SUMMARY.reachableMatches is derived from it. Only the CAUSE attribution is gated.
    unreachableMatches = rootTotal - OFFSET_WALL;
    if (wallBinds) {
        markIncomplete('offset-wall', `${unreachableMatches} of ${rootTotal} match(es) are past NIH's ${OFFSET_WALL}-row wall and a saved search cannot be split`);
        log.warning(
            `This saved search matches ${rootTotal} projects, but NIH RePORTER caps offset+limit at ${OFFSET_WALL} with no `
            + `cursor, and a saved search cannot be split into sub-queries the way the filter inputs can. Only the first `
            + `${OFFSET_WALL} are reachable. Narrow the search on reporter.nih.gov (a fiscal year, IC or state) and paste `
            + 'the new link, or use this Actor\'s own filter inputs instead of startUrl.',
        );
    } else {
        log.warning(
            `This saved search matches ${rootTotal} projects, but maxResults=${maxResults} stops this run first -- `
            + `that is YOUR row cap, not an upstream limit, so narrowing the search would not add a single row. `
            + `Raise maxResults for more rows: anything up to ${OFFSET_WALL} helps here, and a maxResults above `
            + `${OFFSET_WALL} cannot reach any further on a saved search, because NIH RePORTER caps offset+limit at `
            + `${OFFSET_WALL} with no cursor and a saved search cannot be split into sub-queries the way the filter `
            + 'inputs can. To go past that, narrow the search on reporter.nih.gov (a fiscal year, IC or state) and '
            + 'paste the new link, or use this Actor\'s own filter inputs instead of startUrl.',
        );
    }
    await walkChunk(rootCriteria, rootTotal);
} else if (rootTotal > SPLIT_AT) {
    // Past the 15000-row wall: fan out across a categorical dimension and merge on appl_id.
    const chunks = splitCriteria(rootCriteria);
    if (!chunks) {
        unreachableMatches = rootTotal - OFFSET_WALL;   // see the wallBinds note above
        if (wallBinds) {
            markIncomplete('offset-wall', `${unreachableMatches} of ${rootTotal} match(es) are past NIH's ${OFFSET_WALL}-row wall and no dimension is left to split on`);
            log.warning(
                `${rootTotal} matches but no dimension left to split on -- NIH RePORTER caps offset+limit at ${OFFSET_WALL} `
                + `and has no cursor, so only the first ${OFFSET_WALL} are reachable. Narrow the query (add a fiscal year, IC or state) to see the rest.`,
            );
        } else {
            log.warning(
                `${rootTotal} matches, but maxResults=${maxResults} stops this run first -- that is YOUR row cap, not `
                + `an upstream limit, so narrowing the query would not add a single row. Raise maxResults for more `
                + `rows: anything up to ${OFFSET_WALL} helps here, and a maxResults above ${OFFSET_WALL} cannot reach `
                + `any further on this query, because no dimension is left to split on and NIH RePORTER caps `
                + `offset+limit at ${OFFSET_WALL} with no cursor. To go past that, narrow the query (add a fiscal `
                + 'year, IC or state).',
            );
        }
        await walkChunk(rootCriteria, rootTotal);
    } else {
        log.info(`Over the ${OFFSET_WALL}-row offset wall; splitting into ${chunks.length} sub-queries and merging on appl_id.`);
        chunksPlanned = chunks.length;
        for (const chunk of chunks) {
            if (pushed >= maxResults) break;
            const total = await countOf(chunk);
            // null is NOT "this sub-query matched nothing". Before cycle 647 both landed on the
            // same `if (!total) continue`, so one failed count query deleted an entire institute
            // (or fiscal year) from the run with no row, no warning and no trace -- the buyer got
            // a dataset that read as "NCI funded nothing about this". Now it is walked blind and
            // named in RUN_SUMMARY.
            if (total === null) {
                chunksCountFailed += 1;
                markUpstreamFailure(countFailureReason(), lastApiError);
                log.warning(`Match count failed for sub-query ${JSON.stringify(chunk).slice(0, 120)} (${lastApiError}); paging it blind rather than skipping it.`);
                chunksScanned += 1;
                if (timeBudgetExceeded) break;
                if (!(await walkChunk(chunk, null))) break;
                continue;
            }
            if (total === 0) { chunksEmpty += 1; continue; }
            chunksScanned += 1;
            if (total > SPLIT_AT) {
                const sub = splitCriteria(chunk);
                if (sub) {
                    for (const s of sub) {
                        if (pushed >= maxResults) break;
                        const t = await countOf(s);
                        if (t === null) {
                            chunksCountFailed += 1;
                            markUpstreamFailure(countFailureReason(), lastApiError);
                            log.warning(`Match count failed for sub-query ${JSON.stringify(s).slice(0, 120)} (${lastApiError}); paging it blind rather than skipping it.`);
                            if (timeBudgetExceeded) break;
                            if (!(await walkChunk(s, null))) break;
                            continue;
                        }
                        if (t === 0) continue;
                        if (t > SPLIT_AT) {
                            unreachableMatches += t - OFFSET_WALL;   // see the wallBinds note above
                            if (wallBinds) markIncomplete('offset-wall', `a sub-query has ${t} matches and cannot be split further`);
                            log.warning(
                                `A sub-query still has ${t} matches and cannot be split further; taking at most its `
                                + `first ${reachThisRun}`
                                + (wallBinds
                                    ? ' (NIH\'s offset wall).'
                                    // Below the wall, raising maxResults still helps; at/above it (wallBinds
                                    // true, branch above), raising cannot reach any further -- already at
                                    // this Actor's own OFFSET_WALL ceiling for this query shape.
                                    : ` (your maxResults, well short of NIH's ${OFFSET_WALL}-row wall -- raise maxResults for more).`),
                            );
                        }
                        if (!(await walkChunk(s, t))) break;
                    }
                    continue;
                }
                unreachableMatches += total - OFFSET_WALL;   // see the wallBinds note above
                if (wallBinds) markIncomplete('offset-wall', `a sub-query has ${total} matches and cannot be split further`);
                log.warning(
                    `A sub-query still has ${total} matches and cannot be split further; taking at most its `
                    + `first ${reachThisRun}`
                    + (wallBinds
                        ? ' (NIH\'s offset wall).'
                        // Below the wall, raising maxResults still helps; at/above it (wallBinds true,
                        // branch above), raising cannot reach any further -- already at this Actor's
                        // own OFFSET_WALL ceiling for this query shape.
                        : ` (your maxResults, well short of NIH's ${OFFSET_WALL}-row wall -- raise maxResults for more).`),
                );
            }
            if (!(await walkChunk(chunk, total))) break;
        }
        if (chunksPlanned && chunksScanned + chunksEmpty < chunksPlanned) {
            markIncomplete('not-reached', `${chunksPlanned - chunksScanned - chunksEmpty} of ${chunksPlanned} sub-queries were never scanned`);
        }
    }
} else {
    await walkChunk(rootCriteria, rootTotal);
}

// Deliberately bypasses markIncomplete()'s first-write-wins guard rather than calling it: a push
// crash can arrive AFTER an earlier same-walk cause already set incompleteReason (e.g. the chunk
// loop's own 'not-reached', fired because the crash itself made walkChunk() return false and
// break the loop early) -- measured live via fault injection, where the guard silently kept
// 'not-reached' and buried the charge-loss detail. A charged-but-lost row outranks every other
// cause this run could report, however it was discovered, so this one overwrites unconditionally.
// (pushCrashError only ever sets on the real `!seeding` walk, so it can never collide with the
// seedFailure path computed just below.)
if (pushCrashError) {
    complete = false;
    incompleteReason = 'upstream-error';
    incompleteDetail = pushCrashError;
}

// A SEED walk that NIH RePORTER genuinely failed to answer in full (a page fetch, a count query,
// or a page coming back empty well short of NIH's own declared total) is not a smaller baseline,
// it is a WRONG one: every project past the failure point would read as "new" (and charged) on the
// first incremental run. `seed-cap`/`offset-wall`/`not-reached` are deliberately excluded -- those
// are the buyer's own query being too broad or NIH's own hard paging wall, already surfaced in
// RUN_SUMMARY, and a capped-but-real baseline is still strictly better than none. Seeding never
// charges, so refusing to save costs nothing but a re-run. Before this fix the save was
// unconditional and only the status label read `'seeded-incomplete'` -- cosmetic, since the load
// path (line ~751) only tests `Array.isArray(existing.seenIds)` and never reads `.status` back, so
// the truncated baseline was consumed exactly like a complete one.
const seedFailure = seeding && seedUpstreamFailure
    ? `${incompleteReason}${incompleteDetail ? `: ${incompleteDetail}` : ''}`
    : null;

if (watchMode && seedFailure) {
    log.warning(
        `Baseline walk for watch label "${watchLabel}" was cut short (${seedFailure}), so NO baseline was saved. `
        + 'Re-run with the same watchLabel to seed again once NIH RePORTER is answering -- saving a truncated baseline '
        + 'would make every project past the failure point look "new" (and billable) on the first incremental run.',
    );
} else if (watchMode) {
    await saveWatchRecord(seeding ? (complete ? 'seeded' : 'seeded-incomplete') : (complete ? 'incremental' : 'incremental-incomplete'));
    if (seeding) {
        // An incomplete baseline is the expensive failure in this Actor: every project NIH did not
        // hand over during seeding looks brand new on the next incremental run and is charged for.
        // Say so here, not only in RUN_SUMMARY, because a scheduled seed's log is what gets read.
        if (!complete) {
            log.warning(
                `BASELINE INCOMPLETE (${incompleteReason}${incompleteDetail ? `: ${incompleteDetail}` : ''}). Only `
                + `${watchSeen.size} project(s) were recorded as already-seen out of `
                + `${declaredMatches === null ? 'an unknown number of' : declaredMatches} match(es). Re-run this seed `
                + 'before scheduling incremental runs, or the missing projects will be returned and CHARGED as new.',
            );
        }
        log.info(
            `Baseline saved for watch label "${watchLabel}": ${watchSeen.size} project(s) recorded as already-seen, `
            + '0 results returned, 0 charged. The next run on this label and these filters returns only new projects.'
            + (watchSeen.size >= SEED_CAP
                ? ` NOTE: the baseline hit the ${SEED_CAP}-project cap, which is also NIH RePORTER's own paging wall. `
                + 'Narrow the query (a fiscal year, IC or state) so the whole result set fits, or the first incremental '
                + 'run will report older projects past the cap as new.'
                : '')
            + truncationNote()
            + blindNote(),
        );
    } else {
        log.info(
            `Watch label "${watchLabel}": ${pushed - changedCount} new project(s)`
            + (watchChanges ? ` and ${changedCount} changed project(s) (end date/budget end/award amount/active flag)` : '')
            + ` since the last run; baseline now holds ${watchSeen.size}.`
            + truncationNote()
            + blindNote(),
        );
    }
}

if (pushed === 0 && !seeding && !complete) {
    // Zero rows because NIH stopped answering is not zero matches, and the advice below ("your
    // filters are too narrow") would send the buyer off editing a query that was never the problem.
    log.warning(
        `No rows were returned, but this run did NOT complete (${incompleteReason}`
        + `${incompleteDetail ? `: ${incompleteDetail}` : ''}). That says nothing about how many projects match your `
        + 'filters -- NIH RePORTER did not answer. Re-run it; see RUN_SUMMARY for the exact failure.',
    );
} else if (pushed === 0 && !seeding) {
    log.warning(
        watchMode
            ? `Nothing new for watch label "${watchLabel}" since its last run -- every matching project had already been `
            + 'delivered. That is the expected result most of the time; you were charged for nothing.'
            + blindNote()
            : searchId
            ? `The saved search ${searchId} resolved, but matched no projects. That is what reporter.nih.gov itself `
            + 'would show for this link right now -- open it in a browser to confirm, then widen the search there.'
            : exclusiveProjectNums
            ? `No project found for [${projectNums.join(', ')}]. Use a full project number (5R01CA234538-06) or a core number (R01CA234538) exactly as shown on reporter.nih.gov.`
            : activeOnlyClientFilter && activeDropped > 0
            ? `NIH RePORTER matched ${declaredMatches === null ? 'these' : declaredMatches.toLocaleString('en-US')} `
            + `project(s) for these filters, but activeOnly dropped every one of the ${activeDropped.toLocaleString('en-US')} `
            + 'fetched: NIH marks a project record inactive once its fiscal year is over, so activeOnly combined with a '
            + `PAST fiscalYear is empty by arithmetic, not by mistake. Measured 2026-11-09 on one IC: ${''
            }FY2026 99% of records active, FY2025 22%, FY2024 1.6%, FY2021 and older 0%. Your filters are fine -- `
            + 'either move fiscalYears to the current year, or drop activeOnly to get that fiscal year\'s historical '
            + 'records. You were charged nothing for the dropped rows.'
            : 'No projects matched. Most common causes: (1) all filters are ANDed -- a narrow keyword plus IC plus '
            + 'activity code often has zero real matches, drop one and retry; (2) an IC code, activity code or org '
            + 'state code that is not a real NIH value matches nothing (a warning above lists any unrecognised one); '
            + '(3) fiscal years before 1985 have no data; (4) activeOnly over a past fiscalYear -- see the dedicated '
            + 'warning this run prints instead of this one when that is what happened.',
    );
    // A zero-row run still SUCCEEDS, so without this the Apify console shows the default
    // "Succeeded" status on a run that genuinely matched nothing -- the same null-statusMessage
    // bug the 1752-1764 fleet sweep fixed on every OTHER Actor's reachable zero-row branch. This
    // one was missed because `complete` is true here, so the generic `!complete` status-message
    // block below never fires for it. The watch case folds in truncationNote() itself and the
    // final chain's `baselineTruncated > 0` branch is guarded below so it cannot overwrite this.
    await Actor.setStatusMessage(clampStatusMessage(
        watchMode
            ? `Nothing new for watch label "${watchLabel}" -- every matching project had already been delivered. `
            + 'You were charged for nothing.'
            : searchId
            ? `The saved search ${searchId} resolved, but matched no projects right now.`
            : exclusiveProjectNums
            ? `No project found for [${projectNums.join(', ')}]. Use a full or core project number exactly as shown on reporter.nih.gov.`
            : activeOnlyClientFilter && activeDropped > 0
            // Must NOT say "NIH confirms 0 results" here: NIH confirmed declaredMatches, and this
            // Actor dropped them. Naming the real cause is the whole point (cycle 2928).
            ? `0 row(s) of ${declaredMatches === null ? 'the' : declaredMatches.toLocaleString('en-US')} declared `
            + `(${appliedFilterSummary()}) -- activeOnly dropped all ${activeDropped.toLocaleString('en-US')} fetched `
            + 'row(s): NIH marks a project record inactive once its fiscal year ends, so activeOnly + a past '
            + 'fiscalYear is empty by arithmetic. Use the current fiscal year or drop activeOnly. Charged nothing.'
            : `No projects matched (${appliedFilterSummary()}). NIH RePORTER confirms 0 results for these filters -- `
            + 'not an error. Drop a filter to broaden the search; see the log for the full checklist.',
        // Reserved out of the 500-char budget, not appended after clamping, so a long watchLabel
        // in the base text above can never crowd out this billing-relevant disclosure.
        watchMode ? blindNote() + truncationNote() : '',
    ));
}

log.info(`Done. Pushed ${pushed} project records (scanned ${scanned} row(s) over ${pages} page(s)`
    + `${activeOnlyClientFilter && activeDropped > 0 ? `, ${activeDropped} dropped as inactive by activeOnly, uncharged` : ''}).`);

// ---------------------------------------------------------------------------
// RUN_SUMMARY: this run's completeness, in a form a pipeline can read. Fetch with
//   GET /v2/actor-runs/<runId>/key-value-store/records/RUN_SUMMARY
// which needs no webhook. `complete` is deliberately kept OUT of the status string: a run can be
// SUCCEEDED and short at the same time, and that pair is exactly what this record exists for.
const runMode = exclusiveProjectNums
    ? 'project-lookup'
    : (watchMode ? (seeding ? 'watch-seed' : 'watch-incremental') : (searchId ? 'saved-search' : 'search'));
const runSummary = {
    mode: runMode,
    // What NIH itself says matches this query. `null` means the count query never answered --
    // never read it as 0.
    declaredMatches,
    // Of those, how many are actually fetchable given the 15000-row offset wall.
    reachableMatches: declaredMatches === null ? null : Math.max(declaredMatches - unreachableMatches, 0),
    unreachableMatches,
    scanned,
    // Rows fetched then dropped by this Actor's own activeOnly+fiscalYears intersection, never
    // charged. Non-zero means `delivered` is short of `declaredMatches` BY DESIGN, not by failure.
    activeDropped: activeOnlyClientFilter ? activeDropped : null,
    delivered: pushed,
    pages,
    complete,
    incompleteReason,
    incompleteDetail,
    lastApiError,
    maxResults,
    chunksPlanned,
    chunksScanned,
    chunksEmpty,
    chunksCountFailed,
    publicationLookupBatchesFailed: includePublications ? pubBatchesFailed : null,
    publicationLookupBatchesTruncated: includePublications ? pubBatchesTruncated : null,
    watchLabel: watchMode ? watchLabel : null,
    baselineSize: watchMode ? watchSeen.size : null,
    changedRedelivered: watchMode && !seeding ? changedCount : null,
    baselineTruncated: watchMode ? baselineTruncated : null,
    baselineTruncatedTotal: watchMode ? baselineTruncatedTotal : null,
    watchChangeBlindFilters: watchMode ? watchChangeBlindFilters : null,
    watchDeadDateBound: watchMode ? watchDeadDateBound : null,
    requestedProjectNums: exclusiveProjectNums ? projectNums : null,
};
await Actor.setValue('RUN_SUMMARY', runSummary);

// A short run still SUCCEEDS (the rows it did get are real and already charged), so the status
// message is the only place the Apify console itself shows the shortfall. There was no
// setStatusMessage call anywhere in this Actor before cycle 647.
if (!complete) {
    const of = declaredMatches === null ? '' : ` of ${declaredMatches.toLocaleString('en-US')} declared`;
    await Actor.setStatusMessage(clampStatusMessage(
        `Incomplete: ${pushed.toLocaleString('en-US')} row(s)${of} — ${incompleteReason}`
        + `${incompleteDetail ? ` (${incompleteDetail})` : ''}. See RUN_SUMMARY for details.`,
    ));
} else if (baselineTruncated > 0 && !(pushed === 0 && !seeding)) {
    // pushed === 0 && !seeding already set its own message above (which folds in
    // truncationNote() itself) -- this branch must not overwrite it.
    await Actor.setStatusMessage(clampStatusMessage(
        `Complete, but the watch baseline dropped ${baselineTruncated} older id(s) past the ${WATCH_KEEP}-project `
        + `cap (${baselineTruncatedTotal} total) -- those will be re-delivered and CHARGED next run. See RUN_SUMMARY.`,
    ));
} else if (declaredMatches !== null && !watchMode && !exclusiveProjectNums) {
    // `declaredMatches` describes the query actually SENT (fiscalYears alone when
    // activeOnlyClientFilter is on), so with rows dropped client-side "delivered every one of the
    // N declared" is a flat contradiction of the Pushed line right above it -- cycle 2928 saw it
    // say "delivered every one of the 917" on a run that pushed 0. Report the drop instead.
    log.info(activeDropped > 0
        ? `Complete: walked every one of the ${declaredMatches.toLocaleString('en-US')} project(s) NIH RePORTER `
        + `declared for these filters and delivered the ${pushed.toLocaleString('en-US')} that were active -- `
        + `activeOnly dropped the other ${activeDropped.toLocaleString('en-US')} (uncharged).`
        : `Complete: delivered every one of the ${declaredMatches.toLocaleString('en-US')} project(s) NIH RePORTER declared for these filters.`);
}

// Hoisted above the webhook block (c3928/c3932 shape) so the payload below can report the run's
// real outcome instead of always posting as if it succeeded -- `Actor.fail()` itself now happens
// AFTER the webhook POST, at the bottom of the file.
let willFailMessage = null;
if (watchMode && seedFailure) {
    // `seedFailure` carries an upstream NIH RePORTER error detail (unbounded) and `watchLabel` has
    // no schema maxLength, so this was the sweep's classic shape: one naive concat that Apify's
    // silent 500-char cut would trim from the END, dropping exactly the two things the buyer needs
    // -- that no baseline was saved, and that re-running the same label seeds again. Reserve both
    // as the suffix; echoCap the label because it is IN the suffix (the base truncates first).
    willFailMessage = clampStatusMessage(
        `The watch baseline could not be completed: ${seedFailure.replace(/[.\s]*$/, '')}.`,
        ` No baseline was saved for watch label "${echoCap(watchLabel)}" -- nothing was charged, and `
        + 're-running with the same watchLabel will seed again.',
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
        watchLabel: watchMode ? watchLabel : null,
        watchNewCount: watchMode && !seeding ? pushed - changedCount : null,
        watchChangedCount: watchMode && !seeding ? changedCount : null,
        watchSeeding: watchMode ? seeding : null,
        // Run outcome fields (c3928 shape): the run's actual exit status, mirroring the
        // Apify-console-visible statusMessage so webhook-only consumers see it too.
        failed: willFailMessage !== null || pushCrashError !== null,
        errorMessage: pushCrashError ?? (willFailMessage !== null ? seedFailure : null),
        statusMessage: lastStatusMessage,
        // The same object as the RUN_SUMMARY key-value record, for subscribers who would rather
        // not make a second call to read it.
        summary: runSummary,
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
// checked first on principle -- a charged-but-lost row is the more severe outcome of the two.
if (pushCrashError) await Actor.fail(pushCrashError);
else if (willFailMessage !== null) await Actor.fail(willFailMessage);
else await Actor.exit();
