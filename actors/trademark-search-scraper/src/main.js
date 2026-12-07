// Trademark Search Scraper — TMview (EUIPO/TMDN) public search API, 70+ national offices.
// HTTP-only JSON API, no headless browser. Charges 'result' per pushed row.
import { createHash } from 'crypto';
import { Actor, log } from 'apify';
import { gotScraping } from 'got-scraping';
import { CookieJar } from 'tough-cookie';

await Actor.init();
const input = (await Actor.getInput()) ?? {};
// Reserves room for a billing-critical suffix so it survives Apify's own silent 500-char cut, and
// caps any buyer-controlled free text echoed inline (here, the watch label) so one long value
// can't eat the whole budget. Declared this early because the watch-lock-contention Actor.fail()
// below (acquireWatchLock) can fire before any later const would exist.
const STATUS_MESSAGE_MAX = 500;
// Every buyer-facing explanation this Actor produces goes through here, so recording the clamped
// result is the one place that captures all 15 setStatusMessage call sites (plus the watch-lock
// Actor.fail) without touching any of them. It exists so the `webhookUrl` payload can carry the
// SAME text the Console shows: cycle 3924 shipped a zero-row CAUSE message to the status-message
// channel only, and a pipeline that listens solely on the webhook saw `pushed:0` with no reason.
let lastStatusMessage = null;
const clampStatusMessage = (msg, suffix = '') => {
  const budget = STATUS_MESSAGE_MAX - suffix.length;
  if (msg.length <= budget) {
    lastStatusMessage = msg + suffix;
    return lastStatusMessage;
  }
  const cut = msg.slice(0, budget - 4);
  const lastSpace = cut.lastIndexOf(' ');
  lastStatusMessage = `${(lastSpace > 0 ? cut.slice(0, lastSpace) : cut).trimEnd()} ...${suffix}`;
  return lastStatusMessage;
};
const echoCap = (s, max = 60) => (s.length > max ? `${s.slice(0, max).trimEnd()}...` : s);

const TMDN_ORIGIN = 'https://www.tmdn.org';
const API = `${TMDN_ORIGIN}/tmview/api/search/results`;
// TMview's own search page -- a plain GET, no JS run -- sets the WAF session cookies
// (`TSc...`/`TS0...`, an F5/TSPD bot-detection sensor) that the search API now requires.
// Found cycle 2441: a bare POST to API with no cookie jar gets a 200 OK containing a JS
// challenge page (content-type text/html) on EVERY transport path tried (direct, 2 different
// Apify datacenter sessions, residential) -- not a transport failure, so proxy rotation alone
// never fixes it. GET-then-POST with a shared cookie jar returned real JSON on 3/4 trials
// across the same paths (the 1 miss was a genuine transport timeout, the pre-existing flaky-
// exit-node issue below, unrelated to cookies). This is a plain HTTP cookie jar, not a headless
// browser -- no JS is executed, the page's own script tags are never run.
const SEARCH_PAGE = 'https://www.tmdn.org/tmview/';
const PAGE_SIZE = 50; // verified server-side: pageSize 50 returns 50 rows
// Quantified cycle 2558 (the "max page number" ceiling was previously only detected reactively,
// never measured): binary-searched the wall directly via the API, not by walking from page 1, on
// two corpora four orders of magnitude apart -- searchTerm "ckle"/office US (totalResults 10,280,
// 206 declared pages) and searchTerm "a"/no office filter (totalResults 86,783,514, 1,735,671
// declared pages). BOTH hit page 200 OK, page 201 HTTP 400 "Max page number reached", so the wall
// is a flat, search-independent page count, not a fraction of the declared total or of pageSize*
// totalPages. At PAGE_SIZE=50 that is exactly 10,000 rows -- the most any single search, however
// narrow or broad, can ever deliver through pagination alone.
const TMVIEW_MAX_PAGE = 200;

const searchTerm = String(input.searchTerm ?? '').trim();
// Diagnostic probe mode (tasks/queue.md `NEW c3744a`). UNDOCUMENTED and deliberately absent from
// .actor/input_schema.json, so nothing a buyer can type reaches it: `_probeBodies` is an array of
// extra key/value sets, each merged into ONE TMview POST body, whose `totalResults` is logged
// before the run exits having pushed and charged nothing. It lives in the Actor rather than in a
// bin/ script because TMview is unreachable from the worker box in either sandbox mode
// (`NEW c3744b`) -- Apify egress is the only place this measurement can be taken at all.
// GATED on the Actor-level env var FS_PROBE=1 (`NEW c3784`). Apify does not reject unknown INPUT
// keys, so without this gate an outsider who guessed the name could start probe-mode runs that
// push nothing, charge them nothing, and bill US the compute. FS_PROBE is ours alone to set
// (`PUT /v2/acts/<id>`, `environmentVariables` -- no build needed), so both hooks are inert in
// every buyer-reachable configuration. It says so once rather than ignoring the input silently,
// because a silent no-op here is exactly the shape that wasted a cycle at c3786 (`limit:0`).
const probeEnabled = process.env.FS_PROBE === '1';
if ((input._probeBodies !== undefined || input._probeGet !== undefined) && !probeEnabled) {
  log.warning('Diagnostic probe input was supplied but probe mode is not enabled on this Actor — it was ignored and the normal search ran instead.');
}
const probeBodies = probeEnabled && Array.isArray(input._probeBodies) ? input._probeBodies : null;
// `_probeGet` is the one step left after c3784 killed the guess-the-name approach (`NEW c3744a`):
// GET a list of TMDN-hosted paths and log, for each, the status, the byte count and every
// `f<Name>` identifier in the body -- so the parameter names TMview's OWN advanced-search UI
// posts can be READ off its front-end assets rather than guessed one at a time. Paths are
// resolved against TMDN_ORIGIN and any result that lands off that origin is refused, so this
// stays a fixed-origin reader and never becomes an arbitrary-host SSRF.
const probeGet = probeEnabled && Array.isArray(input._probeGet) ? input._probeGet : null;
let probeExtra = null;
// TMview's `fOffices` param is case-sensitive (live-verified: "us"/"de"/"Em" each return 0 rows
// where "US"/"DE"/"EM" return real ones). Every office code TMview publishes is a plain
// ISO-3166-1-alpha-2 country code or WO/EM/BX/OA -- always two uppercase letters, with no
// legitimate mixed-case form -- so a blanket uppercase is safe here.
// Same failure shape as TM_STATUSES/NICE_CLASS_COUNT below, found and fixed this cycle (936's
// enum_audit covered `statuses`, 1012's covered `niceClasses`, neither touched `offices`): a
// brute-force probe of all 676 two-uppercase-letter combinations against TMview's live API, with
// two unrelated broad search terms giving a byte-identical result both times, found exactly 81
// offices that return any rows at all. A code outside that set -- including plausible buyer
// mistakes like "UK" (the real code is GB) or "EU" (the real code is EM) -- silently returns 0
// rows with no warning, indistinguishable from a genuinely empty search.
const OFFICES = [
  'AL', 'AP', 'AR', 'AT', 'AU', 'BA', 'BG', 'BN', 'BR', 'BX', 'BZ', 'CA', 'CH', 'CL', 'CN', 'CO',
  'CR', 'CU', 'CY', 'CZ', 'DE', 'DK', 'DO', 'EE', 'EG', 'EM', 'ES', 'FI', 'FR', 'GB', 'GE', 'GR',
  'HR', 'HU', 'IE', 'IL', 'IN', 'IS', 'IT', 'JO', 'JP', 'KH', 'KR', 'LA', 'LI', 'LT', 'LV', 'MA',
  'MC', 'MD', 'ME', 'MK', 'MT', 'MX', 'MY', 'NO', 'NZ', 'OA', 'PE', 'PH', 'PL', 'PT', 'PY', 'RO',
  'RS', 'RU', 'SE', 'SI', 'SK', 'SM', 'TH', 'TN', 'TR', 'TT', 'UA', 'UG', 'US', 'UY', 'VN', 'WO',
  'ZM',
];
const OFFICE_SET = new Set(OFFICES);
const unknownOffices = [];
const offices = (Array.isArray(input.offices) ? input.offices : [])
  .map((o) => String(o).trim()).filter(Boolean)
  .map((o) => {
    const upper = o.toUpperCase();
    if (upper !== o) log.info(`Trademark office "${o}" matched TMview's "${upper}" — TMview's office codes are case-sensitive, so it was corrected for you.`);
    if (!OFFICE_SET.has(upper)) unknownOffices.push(o);
    return upper;
  });
// Forward-compatible: an unknown value is still sent (TMview may add offices), but say so.
if (unknownOffices.length) {
  log.warning(
    `Trademark office ${unknownOffices.map((o) => `"${o}"`).join(', ')} is not one of the ${OFFICES.length} offices `
    + `TMview currently covers — common mix-ups are "UK" (use "GB") and "EU" (use "EM"). TMview matches no marks at `
    + 'all against an unrecognised code, so this narrows your results rather than widening them. Fix it or drop it.',
  );
}
// The Nice Classification is a closed set of 45 classes (1-34 goods, 35-45 services), so a value
// outside it can never match a mark. Same failure shape as `statuses` below, verified live this
// cycle: `niceClasses:["46"]` returns 0 rows with no explanation, indistinguishable in the Console
// from a genuinely empty search. Zero-padding needs no correction -- TMview normalises it itself
// ("09" and "9" returned byte-identical rows, and a no-filter control returned different rows, so
// the padded form is honoured rather than silently ignored). A mix of valid and invalid values
// still returns the valid branches (`["9","46"]` === `["9"]`), so only an all-invalid list is fatal.
const NICE_CLASS_COUNT = 45;
const unknownNiceClasses = [];
const niceClasses = (Array.isArray(input.niceClasses) ? input.niceClasses : [])
  .map((c) => String(c).trim()).filter(Boolean)
  .map((c) => {
    // Accept anything TMview accepts (plain or zero-padded integer 1-45); flag the rest.
    const n = /^\d+$/.test(c) ? Number(c) : NaN;
    if (!Number.isInteger(n) || n < 1 || n > NICE_CLASS_COUNT) unknownNiceClasses.push(c);
    return c;
  });
// Forward-compatible: an unknown value is still sent (same call as `statuses` below), but say so.
if (unknownNiceClasses.length) {
  log.warning(
    `Nice class ${unknownNiceClasses.map((c) => `"${c}"`).join(', ')} is not a valid Nice Classification class `
    + `(1-${NICE_CLASS_COUNT}: 1-34 goods, 35-45 services) — no trademark carries it, so this narrows your results `
    + 'rather than widening them. Fix it or drop it.',
  );
}
// TMview's `fTMStatus` vocabulary is exactly these four, and it matches them case-sensitively
// (verified cycle 936 against the live API: a 1000-row sample spanning 59 offices produced only
// these four values, and each one on its own returns rows; every other plausible value --
// including `Withdrawn`, which this Actor's own schema/README used to offer as an example, plus
// `Opposed` and `Pending`, which the watch-mode copy suggested -- makes TMview declare 0 matches
// even on the broadest possible search, as does a lowercase `registered`). An unrecognised value
// is therefore not "no marks match it": it silently voids that branch of the filter, and before
// this guard the run just finished with an empty dataset and nothing to tell the buyer apart from
// a genuinely empty result set.
const TM_STATUSES = ['Registered', 'Filed', 'Ended', 'Expired'];
const TM_STATUS_BY_LOWER = new Map(TM_STATUSES.map((s) => [s.toLowerCase(), s]));
const unknownStatuses = [];
const statuses = (Array.isArray(input.statuses) ? input.statuses : [])
  .map((s) => String(s).trim()).filter(Boolean)
  .map((s) => {
    const canonical = TM_STATUS_BY_LOWER.get(s.toLowerCase());
    if (!canonical) { unknownStatuses.push(s); return s; }
    if (canonical !== s) log.info(`Trademark status "${s}" matched TMview's "${canonical}" — TMview compares these case-sensitively, so it was corrected for you.`);
    return canonical;
  });
// Forward-compatible: an unknown value is still sent (TMview may add statuses), but say so loudly,
// and say it twice when EVERY value is unknown, because then the run cannot return anything at all.
if (unknownStatuses.length) {
  log.warning(
    `Trademark status ${unknownStatuses.map((s) => `"${s}"`).join(', ')} is not one of the values TMview recognises `
    + `(${TM_STATUSES.join(', ')}) — TMview matches no marks at all against it, so this narrows your results to nothing `
    + 'rather than widening them. Fix the spelling or drop it.',
  );
}
// TMview's `fTMType` filter (verified live cycle 2404/2406 against `basicSearch:'solar'`,
// baseline 69710): unlike `offices`/`niceClasses`/`statuses` above, this is NOT a confirmed-closed
// set — 10 values are live-confirmed to each narrow the result count on their own, but they sum to
// 68741, 969 short of the 69710 baseline, so at least one more valid value exists that this cycle's
// probing could not reach (see `notes/LEARNINGS.md` cycle 2406). Treating this enum as complete
// and silently narrowing an unlisted value the way `statuses` does would be a false claim — TMview
// might accept it — so an unrecognised value here is warned about but NOT asserted to match
// nothing, only "not one of the values we've confirmed."
const TM_TYPES = [
  'Word', 'Combined', 'Figurative', 'Undefined', 'Other', 'Stylized characters', 'Colour', '3-D',
  'Hologram', 'Position',
];
const TM_TYPE_BY_LOWER = new Map(TM_TYPES.map((t) => [t.toLowerCase(), t]));
const unknownTmTypes = [];
const tmTypes = (Array.isArray(input.tmTypes) ? input.tmTypes : [])
  .map((t) => String(t).trim()).filter(Boolean)
  .map((t) => {
    const canonical = TM_TYPE_BY_LOWER.get(t.toLowerCase());
    if (!canonical) { unknownTmTypes.push(t); return t; }
    if (canonical !== t) log.info(`Trademark type "${t}" matched TMview's "${canonical}" — TMview compares these case-sensitively, so it was corrected for you.`);
    return canonical;
  });
// Forward-compatible: an unknown value is still sent (this enum is known-incomplete, not just
// possibly extended in future), but say so.
if (unknownTmTypes.length) {
  log.warning(
    `Trademark type ${unknownTmTypes.map((t) => `"${t}"`).join(', ')} is not one of the ${TM_TYPES.length} values `
    + `this Actor has live-confirmed (${TM_TYPES.join(', ')}) — it is still sent to TMview as-is in case it is one of `
    + 'the real but unconfirmed values this filter is known to have, but if it is a typo it will silently match nothing.',
  );
}
// Date-range filters (live-confirmed cycle 3790/3791 by reading TMview's own front-end bundle,
// after 17 guessed names came back negative at cycle 3784 -- see `tasks/queue.md` `NEW c3744a`):
// `adFrom`/`adTo` (application/filing date) and `rdFrom`/`rdTo` (registration date) are real,
// no `f`-prefix, unlike the 4 enum filters above — TMview's own front-end names them this way —
// HONORED server-side filters, re-verified a second cycle with a different search term and a
// narrower date window nested inside a wider one (per the two-cycle rule, `notes/PLAYBOOK.md`).
// TMview wants a plain YYYY-MM-DD string; a value that doesn't parse as one risks failing the
// WHOLE request rather than just this filter (unlike an unrecognised office/status/type code,
// which TMview silently no-ops), so a malformed date is dropped locally with a warning, not sent.
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
function parseDateInput(name, raw) {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  if (!DATE_RE.test(s)) {
    log.warning(`"${name}" value "${s}" is not a YYYY-MM-DD date — dropped rather than sent, since a malformed date could fail the whole search instead of just this filter.`);
    return '';
  }
  return s;
}
const applicationDateFrom = parseDateInput('applicationDateFrom', input.applicationDateFrom);
const applicationDateTo = parseDateInput('applicationDateTo', input.applicationDateTo);
const registrationDateFrom = parseDateInput('registrationDateFrom', input.registrationDateFrom);
const registrationDateTo = parseDateInput('registrationDateTo', input.registrationDateTo);
// `registrationNumber` (live-confirmed same cycles as the date filters above, with a real
// positive control both times — a non-existent number returns zero, a real one returns the
// matching mark(s), not just "any non-empty value narrows the set").
const registrationNumber = String(input.registrationNumber ?? '').trim();

// TMview's `criteria` param (verified live cycle 1866, brute-forced the whole alphabet plus
// lowercase/empty against the live endpoint): only three values return 200 at all -- `C`
// (contains, pure substring, no word boundary -- what this Actor always sent before this input
// existed), `W` (starts with a COMPLETE word) and `E` (ends with a COMPLETE word). Every other
// value, including lowercase `c`/`e`/`s`, is a 400 PARAMETER_INCORRECT_FORMAT, so an unrecognised
// matchMode falls back to `contains` rather than being sent through and breaking the whole run.
// `startsWithPrefix` (added cycle 2504) is the one mode TMview has no `criteria` code for, and the
// one the headline brand-clearance use case actually needs: "is there already a mark whose NAME
// BEGINS with my term", including inside a longer word ("coff" -> "COFFEE"), which `W` hides and
// `C` buries under mid-name noise. It is therefore sent upstream as `C` (the widest superset of a
// prefix match) and filtered client-side in the page loop below -- so it costs no extra PPE events
// (rejected rows are never pushed or charged) but does walk more upstream pages per delivered row.
const MATCH_MODE_TO_CRITERIA = { contains: 'C', startsWith: 'W', endsWith: 'E', startsWithPrefix: 'C' };
const matchModeRaw = String(input.matchMode ?? 'contains').trim();
const matchMode = MATCH_MODE_TO_CRITERIA[matchModeRaw] ? matchModeRaw : 'contains';
if (input.matchMode && matchMode !== matchModeRaw) {
  log.warning(`Match mode "${matchModeRaw}" is not one of ${Object.keys(MATCH_MODE_TO_CRITERIA).join('/')} — using "contains" instead.`);
}
const criteriaCode = MATCH_MODE_TO_CRITERIA[matchMode];
// Client-side prefix filtering is on ONLY for startsWithPrefix; every other mode is pure upstream.
const prefixMode = matchMode === 'startsWithPrefix';
// Leading punctuation/whitespace is stripped from BOTH sides so that a buyer searching "acme" also
// catches marks TMview stores as `"ACME"`, `'Acme`, `-ACME GROUP` etc. -- the mark a clearance
// search most needs to see is exactly the one whose name is decorated. Case-folded with
// toLowerCase() (not localeCompare) because the comparison is a prefix test, not a collation.
// NFKC first, and that is NOT cosmetic: cycle 2504's live probe of `criteria:C` for "coff" had the
// JP/KR-style FULL-WIDTH forms `ＣＯＦＦ` and `ＣＯＦＦ　ＣＯＦＦＥＥ` (U+FF23...) on page 1, and they were
// the ONLY two rows a naive codepoint prefix test dropped -- i.e. without NFKC this mode would
// silently hide exactly the foreign-office marks a clearance search is run to find. NFKC folds
// full-width Latin, ligatures and U+3000 to their ASCII equivalents; it is applied to the buyer's
// term too, so a pasted full-width term works as well.
// cycle 2871 addition: NFKC/full-width folding (above) does NOT fold accented Latin, and a
// handful of real letters have NO canonical decomposition at all so even NFD cannot reach them --
// live-measured cycle 2836: TMview's own `criteria:C` search for "coff" returned `COFFE` spelled
// with U+00D8 (slashed O), which NFD leaves untouched (U+00D8 has no decomposition entry), so the
// old NFKC-only stripLead dropped that row even though TMview itself considers it a "contains coff"
// match. A clearance search exists specifically to surface confusable spellings, so silently
// dropping one is a missing feature in the same direction as c2500's defect. Fix: NFD + combining-
// mark strip handles the bulk of accented Latin (café -> cafe), PLUS an explicit map for the
// non-decomposing letters that NFD cannot reach.
const DIACRITIC_MAP = { ø: 'o', Ø: 'o', æ: 'ae', Æ: 'ae', œ: 'oe', Œ: 'oe', ð: 'd', Ð: 'd', þ: 'th', Þ: 'th', ł: 'l', Ł: 'l', đ: 'd', Đ: 'd' };
const foldDiacritics = (s) => s.replace(/[øØæÆœŒðÐþÞłŁđĐ]/g, (c) => DIACRITIC_MAP[c])
  .normalize('NFD').replace(/[̀-ͯ]/g, '');
const stripLead = (s) => foldDiacritics(String(s ?? '').normalize('NFKC')).replace(/^[\s\p{P}\p{S}]+/u, '').toLowerCase();
const prefixNeedle = prefixMode ? stripLead(searchTerm) : '';
function matchesPrefix(item) {
  if (!prefixNeedle) return true; // empty/punctuation-only term: filter nothing rather than everything
  return stripLead(item.trademarkName).startsWith(prefixNeedle);
}
const maxResults = Math.min(Number(input.maxResults ?? 50), 5000);
const maxResultsAtCeiling = maxResults >= 5000;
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

// TMview times out/resets on requests from Apify's default datacenter egress (verified cycle 513:
// works from this box directly, fails 3/3 on-platform without a proxy) — route through Apify Proxy.
let proxyConfiguration;
let proxyUrl;
try {
  proxyConfiguration = await Actor.createProxyConfiguration(input.proxyConfiguration ?? { useApifyProxy: true });
  if (proxyConfiguration) {
    proxyUrl = await proxyConfiguration.newUrl();
    log.info('Using Apify Proxy for TMview requests.');
  }
} catch (e) { log.warning(`Proxy unavailable (${e.message}) — continuing with a direct connection.`); }

// The WAF's session cookies are tied to the exit IP that earned them, so a fresh cookie jar is
// needed every time proxyUrl changes (new proxy session, or dropping to direct) -- cookiesPrimed
// tracks whether the CURRENT proxyUrl has a primed jar yet.
let cookieJar = new CookieJar();
let cookiesPrimed = false;
async function primeCookies(requestTimeoutMs) {
  await gotScraping({
    url: SEARCH_PAGE,
    method: 'GET',
    cookieJar,
    proxyUrl,
    throwHttpErrors: false,
    retry: { limit: 0 },
    timeout: { request: requestTimeoutMs },
    signal: AbortSignal.timeout(requestTimeoutMs),
  });
  cookiesPrimed = true;
}

// A single exit node that cannot reach TMview kills the whole run: measured 2026-09-21, every
// request came back `The proxy responded with 590 UPSTREAM502` (a CONNECT-level failure, so
// `throwHttpErrors:false` does not catch it and the run died on a raw stack trace) while the SAME
// query answered HTTP 200 directly from outside Apify — i.e. TMview was up, that exit node was not.
// So a transport failure now rotates to a fresh exit node before giving up, and only after every
// node has failed do we try direct (cycle 513 measured direct as unreliable from Apify's own
// egress, so it is a last resort, not the default).
const PROXY_ROTATIONS = 3;
async function rotateProxy() {
  if (!proxyConfiguration) return false;
  try {
    proxyUrl = await proxyConfiguration.newUrl(`s${Date.now()}${Math.floor(Math.random() * 1e6)}`);
    cookieJar = new CookieJar();
    cookiesPrimed = false;
    return true;
  } catch (e) { log.warning(`Could not get another proxy session (${e.message}).`); return false; }
}

// The rotation loop above is only useful if the run lives long enough to reach it. Measured on run
// bAeFGpiApFJl7u085 (2026-10-01, nightly health check, 180s budget): ONE 590 UPSTREAM502 attempt
// burned 128s — because `retry: { limit: 2 }` made got re-try the SAME dead exit node twice more
// inside a single attempt, each with its own 30s request timeout — and the platform then killed the
// container at 180s, part-way through rotation 1 of 3. TIMED-OUT is the worst outcome for a buyer:
// the container is killed, so they get no error message, no `setStatusMessage`, no RUN_SUMMARY and
// no watch-baseline save (h826). So: the per-request timeout is now the ONLY retry layer inside an
// attempt (`retry: { limit: 0 }` — a fresh exit node is a strictly better retry than hammering the
// broken one), and each attempt is sized to fit the time the run actually has left.
const REQUEST_TIMEOUT_MS = 30000;
// Reserve for the finishing work after the last attempt (push, charge, baseline save, webhook).
const DEADLINE_RESERVE_MS = 15000;
// Below this there is no point starting another attempt — stop and report instead of being killed.
const MIN_ATTEMPT_MS = 5000;
// Pause between whole rotation ladders (see the round loop in fetchPage). Escalates per round and
// caps, so a transient exit-node spell is waited out while a real TMview outage is backed off.
const ROUND_PAUSE_MS = 15000;
const ROUND_PAUSE_MAX_MS = 45000;
// The budget check is the real governor on the platform, but remainingBudgetMs() is Infinity when
// the run has no timeout at all (local/dev, see RUN_DEADLINE_MS below) — without a hard cap the
// round loop would then never terminate against a down TMview. 8 rounds is far more than any
// observed exit-node spell has needed and still bounded.
const MAX_ROUNDS = 8;
// Read from every source the platform might populate, not just `Actor.getEnv().timeoutAt`.
// Cycle 1892 measured this Actor getting hard-KILLED at 60s on build 0.1.68 with no RUN_SUMMARY
// and no status message, while the byte-identical `Actor.getEnv().timeoutAt` call in
// sam-gov-opportunities-scraper fired correctly on the same platform, same SDK (apify 3.7.2),
// same node, same start mechanism -- i.e. getEnv() alone resolved to undefined HERE. The whole
// guard silently degrades to a no-op when that happens (remainingBudgetMs() returns Infinity),
// which is the one failure mode a deadline guard must not have, so take the first source that
// parses instead of trusting one. ACTOR_TIMEOUT_AT is current, APIFY_TIMEOUT_AT the legacy name.
let deadlineSource = 'none';
const RUN_DEADLINE_MS = (() => {
  const sources = [
    ['getEnv().timeoutAt', Actor.getEnv().timeoutAt],
    ['ACTOR_TIMEOUT_AT', process.env.ACTOR_TIMEOUT_AT],
    ['APIFY_TIMEOUT_AT', process.env.APIFY_TIMEOUT_AT],
  ];
  for (const [name, t] of sources) {
    const ms = t instanceof Date ? t.getTime() : (t ? Date.parse(t) : NaN);
    if (Number.isFinite(ms)) { deadlineSource = name; return ms; }
  }
  return null; // null = no run timeout set (local/dev); behave exactly as before
})();
// Infinity when the run has no timeout, so every comparison below is a no-op in that case.
const remainingBudgetMs = () => (RUN_DEADLINE_MS === null
  ? Infinity
  : RUN_DEADLINE_MS - Date.now() - DEADLINE_RESERVE_MS);

// Logged because a silently-absent deadline turns every budget check below into a no-op, and the
// only visible symptom is a hard kill many minutes later with no status message at all. One line
// here makes "was the guard even armed?" answerable from the run log alone.
log.info(RUN_DEADLINE_MS === null
  ? 'No run timeout visible to this Actor, so the time-budget guard is OFF (expected on a local run; on the platform set a run timeout to enable it).'
  : `Time-budget guard armed from ${deadlineSource}: ${Math.round((RUN_DEADLINE_MS - Date.now()) / 1000)}s left, of which ${DEADLINE_RESERVE_MS / 1000}s is reserved for finishing work.`);

const isPPE = Actor.getChargingManager().getPricingInfo().isPayPerEvent;
let pushed = 0;
// Marks read off TMview this run (including ones dropped by watch mode) -- the webhook's
// "how much did we look at" number, distinct from `pushed` ("how much did you pay for").
let scanned = 0;
// startsWithPrefix only: upstream `C` rows rejected because the name does not BEGIN with the term.
// Never charged, never pushed. `scanned - prefixFiltered` is what the mode actually considered.
let prefixFiltered = 0;

// Watch mode: "only what's new since my last run on this label+search" -- distinct from a
// plain search, which returns the same matching marks every time. Baseline (ST13 ids already
// delivered under this label+criteria, plus a snapshot of each mark's status) lives in a NAMED
// key-value store on the buyer's own account so it survives across runs (the default KV store is
// per-run and would reset). Same pattern as hacker-news-scraper/eu-ted-tenders-scraper etc.
// `watchChanges` (added after launch -- see below) re-delivers an already-seen mark when TMview's
// own status field moves (e.g. Pending -> Registered, or into Opposed/Expired) -- the core
// "opposition watch" value is catching a status transition, not just a brand-new filing.
const WATCH_STORE = 'fetchsmith-trademark-watch';
const SEED_CAP = 5000;
const WATCH_KEEP = 20000;

function watchKeyFor(label, criteria) {
  const safe = label.toLowerCase().replace(/[^a-z0-9_.-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'default';
  const fp = createHash('sha1').update(JSON.stringify(criteria, Object.keys(criteria).sort())).digest('hex').slice(0, 10);
  return { key: `watch-${safe}-${fp}`, fingerprint: fp };
}

// h294 class (first closed on apple-podcasts-scraper, cycle 2325): the baseline is read once at
// the top of the run and written once at the bottom, so two runs started on the SAME watch label
// close together both read the same baseline, both compute the same "new since baseline" set, and
// both charge+deliver it -- a real double charge, not hypothetical, since nothing before this
// stopped a buyer (or an overlapping schedule tick) from starting a second run while the first was
// still going. A per-label lock record (separate KV key, never touches the real baseline) narrows
// the race from "the whole run's duration" to the few KV round-trips between the check and the
// write -- not true compare-and-swap (the Apify KV API exposes no If-Match to the SDK), but a
// 100-1000x tighter window is the realistic ceiling without platform support. This Actor's script
// is otherwise linear for watch mode -- Actor.fail() is deliberately deferred to the very end
// (h287, see the single call site near the bottom) rather than called mid-run, so there is exactly
// ONE place the baseline write happens and exactly ONE place to release the lock, unlike Actors
// with multiple Actor.fail() exit points. A run that throws somewhere truly uncaught (e.g. the KV
// write itself failing) still leaves the lock to expire via TTL rather than wedging the label
// forever -- same scope and same tradeoff as apple-podcasts-scraper's fix.
const WATCH_LOCK_TTL_MS = 2 * 60 * 60 * 1000;
let watchLockKey = null;
let watchLockHeld = false;

async function acquireWatchLock(store, storeKey, label) {
  watchLockKey = `${storeKey}__lock`;
  const existingLock = await store.getValue(watchLockKey);
  if (existingLock && typeof existingLock.lockedAt === 'string') {
    const age = Date.now() - new Date(existingLock.lockedAt).getTime();
    if (age >= 0 && age < WATCH_LOCK_TTL_MS) {
      await Actor.fail(clampStatusMessage(
        `Watch label "${echoCap(label)}" is already being processed by another run (started ${existingLock.lockedAt}`
        + `${existingLock.runId ? `, run ${existingLock.runId}` : ''}).`,
        ' Running the same watch label concurrently would read the same baseline twice and charge you twice for '
        + 'the same new marks, so this run stopped before reading or charging anything. Wait for the other run '
        + `to finish and try again (a stuck lock from a crashed run self-expires after ${Math.round(WATCH_LOCK_TTL_MS / 60000)} minutes).`,
      ));
    }
  }
  await store.setValue(watchLockKey, { lockedAt: new Date().toISOString(), runId: Actor.getEnv().actorRunId ?? null });
  watchLockHeld = true;
}

async function releaseWatchLock(store) {
  if (watchLockHeld && watchLockKey) {
    await store.setValue(watchLockKey, null);
    watchLockHeld = false;
  }
}

// Snapshot is just `status` today -- the one TMview field the pre-watchChanges code flagged as
// worth tracking. Kept as its own function (rather than inlined) so a second tracked field later
// only touches this, changesBetween, and the two seenIds map/unmap sites.
function snapshotOf(item) {
  return { status: item.status ?? null };
}

// null unless a snapshot actually existed to compare against (a mark seen before watchChanges was
// ever turned on for this label has no prior status recorded, so its first post-upgrade sighting
// cannot be a "change" -- same undetectable-until-now-onward rule as grants-gov-scraper).
function changesBetween(prev, next) {
  if (!prev || prev.status === undefined || prev.status === null || prev.status === next.status) return null;
  return { types: ['status'], previous: { status: prev.status } };
}

const watchMode = watchLabel.length > 0;
let watchStore = null;
let watchKey = null;
let watchRecord = null;
let seeding = false;
let watchSkipped = 0;
let changedCount = 0;
let baselineTruncated = 0; // mark ids dropped by WATCH_KEEP this run -- they come back as "new" and get charged again
let baselineTruncatedTotal = 0; // same, cumulative over the life of this label
const watchSeen = new Map(); // ST13 id -> last-seen snapshot ({status})

if (watchMode) {
  // matchMode/tmTypes only join the fingerprint when set, so every watch label created before
  // either input existed keeps the exact same key (and baseline) it always had -- adding a field
  // unconditionally would reseed every existing watch the moment this shipped.
  const criteria = {
    searchTerm, offices, niceClasses, statuses,
    ...(matchMode !== 'contains' ? { matchMode } : {}),
    ...(tmTypes.length ? { tmTypes } : {}),
    ...(applicationDateFrom ? { applicationDateFrom } : {}),
    ...(applicationDateTo ? { applicationDateTo } : {}),
    ...(registrationDateFrom ? { registrationDateFrom } : {}),
    ...(registrationDateTo ? { registrationDateTo } : {}),
    ...(registrationNumber ? { registrationNumber } : {}),
  };
  watchStore = await Actor.openKeyValueStore(WATCH_STORE);
  const { key, fingerprint } = watchKeyFor(watchLabel, criteria);
  watchKey = key;
  await acquireWatchLock(watchStore, key, watchLabel);
  const existing = await watchStore.getValue(key);
  if (existing && Array.isArray(existing.seenIds)) {
    watchRecord = existing;
    // Pre-watchChanges records stored `seenIds` as a flat array of id strings -- handled here so
    // an existing buyer's baseline keeps working unchanged (no forced re-seed) and simply has no
    // status snapshot yet, so watchChanges only starts detecting drift from this run onward.
    for (const entry of existing.seenIds) {
      if (entry && typeof entry === 'object') watchSeen.set(String(entry.i), { status: entry.s ?? null });
      else watchSeen.set(String(entry), { status: null });
    }
    log.info(
      `Watch mode "${watchLabel}" (${key}): baseline from ${existing.lastRunAt ?? 'an earlier run'} holds `
      + `${watchSeen.size} already-delivered mark(s). Only marks NOT in that baseline will be returned and charged`
      + (watchChanges ? ', plus any already-delivered mark whose status has changed since last seen.' : '.'),
    );
  } else {
    watchRecord = { fingerprint, firstSeededAt: new Date().toISOString(), runCount: 0 };
    seeding = true;
    log.info(
      `Watch mode "${watchLabel}" (${key}): FIRST run for this label and search, so this is a baseline run. `
      + 'It records which marks already match and returns ZERO results (charged nothing). Run it again on the '
      + 'same label/search -- on a schedule, typically -- to get only marks that are new since now.',
    );
  }
}

// Change-blind filter (cycle 1561; same class as grants-gov-scraper c860 / clinicaltrials-scraper
// c861 / fda-recall-scraper c1560). `statuses` is pushed into TMview as the server-side filter
// `fTMStatus` (see fetchPage below), and `status` is also the ONLY field snapshotOf() watches. So
// filtering on it makes the very change `watchChanges` promises structurally undetectable: the
// moment a mark's status moves out of the filtered set (e.g. Filed -> Registered while
// statuses:["Filed"]), the filtered query stops returning the row at all, so changesBetween() is
// never called for it and the run reports "nothing new, that is expected". Advisory only -- the
// filter defaults to empty, so a default run is unaffected.
const watchChangeBlindFilters = [];
if (watchMode && watchChanges && statuses.length) {
  watchChangeBlindFilters.push('status');
  log.warning(
    'watchChanges cannot see the change you are filtering on: status is sent to TMview as a server-side '
    + 'filter (statuses), and it is also the only field this run watches for changes. A mark whose status '
    + 'moves out of your filter stops matching the search entirely, so the change is never reported -- the '
    + 'run just says nothing was new.',
  );
  log.warning(
    'What to do: drop "statuses" from the watch run and filter the delivered rows on your own side (every '
    + 'row carries status), or keep two runs -- a filtered one for new marks and an unfiltered watchChanges '
    + 'one for status transitions.',
  );
}

async function saveWatchRecord(status) {
  const all = Array.from(watchSeen.entries());
  const entries = all.slice(-WATCH_KEEP);
  baselineTruncated = all.length - entries.length;
  baselineTruncatedTotal = (watchRecord.truncatedTotal ?? 0) + baselineTruncated;
  if (baselineTruncated > 0) {
    log.warning(
      `The baseline for watch label "${watchLabel}" exceeded the ${WATCH_KEEP}-entry record cap; the `
      + `${baselineTruncated} oldest mark id(s) were dropped (${baselineTruncatedTotal} dropped over the `
      + 'life of this label) and will be re-delivered and re-charged as "new" on a future run. Narrow the '
      + 'search (tighter term, fewer offices, specific Nice classes or statuses) to keep the baseline under the cap.',
    );
  }
  await watchStore.setValue(watchKey, {
    ...watchRecord,
    label: watchLabel,
    lastRunAt: new Date().toISOString(),
    lastRunStatus: status,
    runCount: (watchRecord.runCount ?? 0) + 1,
    seenCount: entries.length,
    // Compact shape: id + status only. WATCH_KEEP can hold up to 20,000 of these in one KV record.
    seenIds: entries.map(([id, snap]) => ({ i: id, s: snap.status })),
    truncatedLastRun: baselineTruncated,
    truncatedTotal: baselineTruncatedTotal,
  });
}

async function pushResult(item, watchId) {
  if (watchMode && watchId != null && seeding) {
    watchSeen.set(String(watchId), snapshotOf(item));
    return watchSeen.size < SEED_CAP;
  }
  let change = null;
  if (watchMode && watchId != null && watchSeen.has(String(watchId))) {
    const id = String(watchId);
    const nextSnap = snapshotOf(item);
    change = watchChanges ? changesBetween(watchSeen.get(id), nextSnap) : null;
    if (!change) {
      // Snapshot is kept current either way, so turning watchChanges on later detects only drift
      // from that point, not a backlog of status moves since the baseline.
      watchSeen.set(id, nextSnap);
      watchSkipped += 1;
      return true;
    }
    item = { ...item, _watchChangeType: change.types, _watchPrevious: change.previous };
  }
  if (isPPE) {
    const r = await Actor.charge({ eventName: 'result', count: 1 });
    if (r.chargedCount === 0) return false; // budget exhausted: never push unpaid items
    await Actor.pushData(item); pushed += 1;
    if (watchMode && watchId != null) {
      watchSeen.set(String(watchId), snapshotOf(item));
      if (change) changedCount += 1;
    }
    return !r.eventChargeLimitReached && pushed < maxResults;
  }
  await Actor.pushData(item); pushed += 1;
  if (watchMode && watchId != null) {
    watchSeen.set(String(watchId), snapshotOf(item));
    if (change) changedCount += 1;
  }
  return pushed < maxResults;
}

// TMview returns dates as ISO timestamps at midday UTC; buyers want a plain calendar date.
function toDate(v) {
  if (!v) return null;
  const s = String(v);
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null;
}

function normalize(tm) {
  const st13 = tm.ST13 ?? null;
  return {
    id: st13,
    st13,
    url: tm.tmOfficeURL ?? null,
    trademarkName: tm.tmName ?? null,
    office: tm.tmOffice ?? null,
    status: tm.tradeMarkStatus ?? null,
    trademarkType: tm.tradeMarkType ?? null,
    applicationNumber: tm.applicationNumber ?? null,
    registrationNumber: tm.registrationNumber ?? null,
    applicationDate: toDate(tm.applicationDate),
    registrationDate: toDate(tm.registrationDate),
    expirationDate: toDate(tm.expirationDate),
    oppositionPeriodStart: toDate(tm.oppositionPeriodStart),
    oppositionDeadline: toDate(tm.oppositionDeadLine),
    seniorityClaimed: typeof tm.seniorityClaimed === 'boolean' ? tm.seniorityClaimed : null,
    applicantNames: Array.isArray(tm.applicantName) ? tm.applicantName.map(String) : [],
    niceClasses: Array.isArray(tm.niceClass) ? tm.niceClass.map(String) : [],
    viennaCodes: Array.isArray(tm.viennaCodes) ? tm.viennaCodes.map(String) : [],
    territories: Array.isArray(tm.tProtection) ? tm.tProtection.map(String) : [],
    markImageUrl: tm.markImageURI ?? null,
    detailImageUrl: tm.detailImageURI ?? null,
    ...(watchLabel ? { watchLabel } : {}),
  };
}

async function fetchPage(page) {
  const body = {
    page: String(page),
    pageSize: String(PAGE_SIZE),
    criteria: criteriaCode, // contains/startsWith/endsWith -> C/W/E — see matchMode above
    basicSearch: searchTerm,
  };
  if (offices.length) body.fOffices = offices;
  if (niceClasses.length) body.fNiceClass = niceClasses;
  if (statuses.length) body.fTMStatus = statuses;
  if (tmTypes.length) body.fTMType = tmTypes;
  if (applicationDateFrom) body.adFrom = applicationDateFrom;
  if (applicationDateTo) body.adTo = applicationDateTo;
  if (registrationDateFrom) body.rdFrom = registrationDateFrom;
  if (registrationDateTo) body.rdTo = registrationDateTo;
  if (registrationNumber) body.registrationNumber = registrationNumber;
  // Diagnostic probe only (see probeBodies above); null on every buyer-reachable path.
  if (probeExtra) Object.assign(body, probeExtra);

  let lastErr;
  let outOfTime = false;
  let roundsCapped = false;
  let round = 0;
  // One ROUND is the full ladder below (PROXY_ROTATIONS fresh exit nodes, then one direct
  // attempt). A single round is cheap: measured on run m6yx4Y87ooaDWhvXa (2026-11-09 nightly
  // health check, 298s budget), the entire ladder failed transport-level in 35s and the run was
  // reported FAILED with ~260s of its own budget never spent — while the error text it handed the
  // buyer said to "re-run in a few minutes", which is precisely what the run still had time to do
  // itself. That shape is what drove ext_bad30d on this Actor from 6 to 27 of 195 external runs
  // (cycle 2968). Flaky-exit-node spells clear on the order of tens of seconds, so an exhausted
  // ladder now PAUSES and runs again on a fresh set of sessions for as long as the budget allows.
  // The pause escalates (15s, 30s, 45s, capped) so a genuine TMview outage is backed off rather
  // than hammered, and MIN_ATTEMPT_MS/DEADLINE_RESERVE_MS still own the exit, so this can never
  // trade a FAILED run for the strictly worse TIMED-OUT (h826).
  for (;;) {
    // attempt 0 uses the session we already have; each later attempt rotates to a fresh exit node,
    // and the final one drops the proxy entirely.
    for (let attempt = 0; attempt <= PROXY_ROTATIONS; attempt += 1) {
      const budget = remainingBudgetMs();
      if (budget < MIN_ATTEMPT_MS) { outOfTime = true; break; }
      if (attempt > 0) {
        const rotated = attempt < PROXY_ROTATIONS && await rotateProxy();
        if (!rotated) {
          if (!proxyUrl) break; // already direct and it still failed — this round is spent
          log.warning('Every Apify Proxy session tried failed to reach TMview — retrying once on a direct connection.');
          proxyUrl = undefined;
          cookieJar = new CookieJar();
          cookiesPrimed = false;
        } else {
          log.warning(`TMview request failed through the proxy (${lastErr.message}) — retrying on a different proxy session (${attempt}/${PROXY_ROTATIONS}).`);
        }
      }
      let res;
      try {
        const requestTimeoutMs = Math.min(REQUEST_TIMEOUT_MS, budget);
        if (!cookiesPrimed) {
          await primeCookies(Math.min(10000, requestTimeoutMs));
        }
        res = await gotScraping({
          url: API,
          method: 'POST',
          json: body,
          responseType: 'json',
          timeout: { request: requestTimeoutMs },
          retry: { limit: 0 },
          throwHttpErrors: false,
          cookieJar,
          headers: { referer: SEARCH_PAGE },
          proxyUrl,
          // got's own `timeout.request` does NOT fire while stuck in a hung proxy CONNECT:
          // got-scraping's H1 proxy agent issues CONNECT as its own untimed, uncancellable nested
          // http(s).request() inside createConnection(), fully decoupled from got's timeout
          // machinery (cycle 1892 platform run ZIcKbMxI4MWHeTUhw sat ~50s past a 30s request
          // timeout). Reproduced locally (cycle 1893) with a fake proxy that accepts the TCP
          // connection but never answers CONNECT: timeout.request and timeout.connect both hung
          // past an 8s outer cap, while AbortSignal.timeout() aborted the socket in ~3s as
          // configured — only an externally-aborted signal actually tears it down.
          signal: AbortSignal.timeout(requestTimeoutMs),
        });
      } catch (e) {
        // Transport-level (proxy CONNECT refused/590, socket reset, DNS, timeout): no statusCode
        // exists, so this never reaches the check below. Rotate and try again.
        lastErr = e;
        continue;
      }
      if (res.statusCode !== 200) {
        const bodyStr = JSON.stringify(res.body).slice(0, 300);
        // Page number logged on every non-200, not just this one tagged shape: cycle 2505 had to
        // re-run the same failing search twice to tell which failure mode it was hitting, purely
        // because the page being fetched when it broke was nowhere in the logs.
        log.warning(`TMview returned a non-200 status fetching page ${page}: HTTP ${res.statusCode} ${bodyStr}`);
        const err = new Error(`TMview returned HTTP ${res.statusCode}: ${bodyStr}`);
        // TMview enforces its own hard ceiling on how many pages a single search can page through --
        // deterministic for this exact search (retrying will fail identically every time), and
        // unrelated to both our own clock and proxy flakiness, so it needs its own tag rather than
        // falling into the generic runError branch below (cycle 2505 repro: searchTerm "ckle",
        // offices ["US"], 206 declared pages -> this exact HTTP 400 ~4.5 minutes into the walk; a
        // smaller 36-page GB corpus of the same term completed cleanly, so the ceiling is a
        // deep-page phenomenon, not a general timeout/proxy issue). Quantified cycle 2558: the wall
        // sits at page TMVIEW_MAX_PAGE (200) regardless of corpus size -- see that constant's comment.
        if (res.statusCode === 400 && /max page number/i.test(bodyStr)) {
          err.pageDepthLimit = true;
          throw err;
        }
        // Cycle 4233: TMview's own search-engine backend throws a transient HTTP 5xx ("Error while
        // retrieving search results from search service") that clears on a bare re-request --
        // reproduced live (run 1bqerGy3vBY24ZsPc, 2026-12-06): 1 of 3 immediate retries of the exact
        // same body failed this way and the other 2 succeeded. Before this fix EVERY non-200
        // (including this one) skipped the whole proxy-rotation/round ladder below and threw on the
        // FIRST attempt, with ~100% of the run's time budget unused -- this is what actually drove
        // the real 2026-12-05/06 ext_bad30d spike (28 -> 84 of 1432 external runs), not proxy
        // flakiness. A 5xx is TMview's own backend failing, same shape as a flaky exit node, so route
        // it into the same retry ladder as a transport error instead of throwing immediately.
        if (res.statusCode >= 500) {
          lastErr = err;
          continue;
        }
        throw err;
      }
      return res.body ?? {};
    }
    if (outOfTime) break;
    // Cycle 3236 (unreachable_remedy): WHICH of the two ceilings stopped the loop decides what
    // advice is even actionable, so record it instead of letting both exits share one message.
    if (round >= MAX_ROUNDS) { roundsCapped = true; break; }
    const pause = Math.min(ROUND_PAUSE_MS * (round + 1), ROUND_PAUSE_MAX_MS);
    // A round is only worth starting if the pause AND one real attempt both fit in what is left,
    // so the last thing this loop ever does is report — never get killed mid-pause.
    if (remainingBudgetMs() < pause + MIN_ATTEMPT_MS) break;
    round += 1;
    log.warning(`Whole proxy ladder failed to reach TMview (${lastErr?.message}) — ${Math.round(remainingBudgetMs() / 1000)}s of run budget left, so pausing ${pause / 1000}s and trying a fresh set of sessions (round ${round + 1}).`);
    await new Promise((r) => setTimeout(r, pause));
    // The ladder leaves proxyUrl undefined after its direct attempt; re-arm a session so the new
    // round starts on the proxy again (cycle 513 measured direct as unreliable from Apify egress,
    // so it stays a last resort). If no session can be had we simply retry direct.
    await rotateProxy();
  }
  // Deliberately a plain throw, not Actor.fail() (h287, same class as ats-jobs-scraper cycle
  // 678): Actor.fail() exits the process immediately, which — on a page-2+ failure — would skip
  // the watch-baseline save below and lose the record of rows this run already pushed and
  // charged for. Let the outer catch record the error and fail at the very end instead.
  if (outOfTime) {
    // Tagged, not string-matched, so the caller can tell "our own clock stopped us" from a real
    // TMview/proxy failure and keep the rows already pushed instead of failing the whole run
    // (cycle 1892: cycle 1061 stopped the hard KILL but still reported a clock stop as a FAILURE,
    // so a buyer who had already been charged for 1,000 rows saw a red run and no status message).
    // Cycle 3236 (unreachable_remedy): this used to advise "300s+ is a safe default for this
    // Actor". The Actor's real defaultRunOptions.timeoutSecs is 3600 (read live from the Apify
    // API), so a default-input buyer is already 12x past that number -- and a buyer who followed
    // the advice down to 300s would get FEWER retry rounds (4 instead of 9, measured in
    // tools/round-loop-selftest.mjs), i.e. the remedy was not just unreachable but backwards.
    // Raising the timeout only helps someone who lowered it; on a deep walk the lever is the
    // row cap or a narrower search, so name both.
    const err = new Error(
      `This run's own time limit ran out while fetching page ${page} from TMview`
      + `${lastErr ? ` (last network error: ${lastErr.message})` : ''}. `
      + 'TMview behind Apify Proxy has spells of transient 590 UPSTREAM502 errors, and each retry on a '
      + 'fresh proxy session costs up to 30s. This Actor\'s default run timeout is 3600s: if you lowered '
      + 'it, raise it back (Input > Run options). If you are already at the default, the walk itself is '
      + 'too long for one run — lower maxResults, or narrow the search with office, Nice-class or status '
      + 'filters so fewer pages are needed. Either way, rows already fetched are valid and charged for.',
    );
    err.timeBudget = true;
    throw err;
  }
  // Cycle 3236 (unreachable_remedy): this throw has TWO exits and used to hand both the same
  // text -- "spread over this run's whole time budget ... give the run a longer timeout so it can
  // keep retrying". On the MAX_ROUNDS exit both halves are false, and that is the exit a
  // default-input buyer actually gets: at this Actor's real default timeout of 3600s the loop
  // exhausts all 8 rounds after ~675s and reports with ~2910s (81%) of the budget NEVER SPENT
  // (measured in tools/round-loop-selftest.mjs). Raising the timeout cannot help there, because
  // the binding ceiling is our own round cap, not the clock -- the same wrong-limit shape cycle
  // 2968 fixed for the single ladder, reintroduced one level up by the cap 2968 added. Only the
  // budget-bound exit can honestly ask for a longer timeout.
  const ladderSummary = `${round + 1} round(s) of ${PROXY_ROTATIONS} Apify Proxy session(s) plus a direct `
    + `connection all failed transport-level — last error: ${lastErr?.message}. `
    + 'TMview itself is frequently reachable when this happens, so it is usually a flaky exit node rather '
    + 'than an outage';
  if (roundsCapped) {
    throw new Error(
      `Could not reach TMview (tmdn.org) through any network path this run: ${ladderSummary}, `
      + `but it did not clear across all ${MAX_ROUNDS} retry rounds this Actor will attempt (~${
        Math.round((ROUND_PAUSE_MS + ROUND_PAUSE_MS * 2 + ROUND_PAUSE_MAX_MS * (MAX_ROUNDS - 2)) / 1000)
      }s of waiting, spread over this run). That round cap — not this run's timeout — is what stopped the `
      + 'retrying, so a longer timeout will NOT help: TMview is most likely genuinely unreachable right '
      + 'now. Re-run in a few minutes, and if it still fails, check status at tmdn.org before retrying again.',
    );
  }
  throw new Error(
    `Could not reach TMview (tmdn.org) through any network path this run: ${ladderSummary}, `
    + 'and this run ran out of time to keep retrying before the spell cleared. Give the run a longer '
    + 'timeout (Input > Run options) so it can wait the flaky exit nodes out, or re-run in a few minutes.',
  );
}

let runError = null;
// null unless TMview actually answered page 1 with its own total -- distinguishes "TMview
// declared 0 matches" from "we errored before ever getting a total" (h826).
let declaredMatches = null;
let totalPages = null;
let pagesFetched = 0;
// True only if the walk stopped before totalPages because THIS run's own maxResults or Apify
// cost limit was hit -- never because TMview refused a page (h824/h826: two platform runs, 60
// and then 100 pages -- the code's own ceiling -- both walked to completion with every row
// unique, so there is no observed "TMview cut us off early" case to distinguish from this one).
let stoppedByCap = false;
// True when THIS run's own clock -- not TMview, not a buyer cap -- ended the walk. Distinct from
// `stoppedByCap` because the advice differs (raise the run timeout vs raise maxResults/cost limit)
// and distinct from `runError` because every row already pushed is still valid and paid for.
let timeBudgetStopped = false;
// True when TMview's OWN page-depth ceiling -- not our clock, not TMview being generally down --
// stopped the walk (cycle 2505/2506, HTTP 400 "Max page number reached"). Kept distinct from
// timeBudgetStopped because the advice differs: raising the run timeout does nothing here (the
// ceiling is on page count, not elapsed time), and unlike a flaky-proxy error, re-running will
// fail identically every time for this exact search. Every row already pushed is still valid and
// paid for, same as the other two non-error stops.
let pageDepthLimitStopped = false;

try {
  if (probeGet) {
    for (const p of probeGet) {
      const asked = String(p ?? '');
      let url;
      try { url = new URL(asked, `${TMDN_ORIGIN}/`); } catch { url = null; }
      // An absolute URL in the input overrides the base, so check the RESOLVED origin, not the
      // input string -- that is the only form of the check a crafted value cannot walk around.
      if (!url || url.origin !== TMDN_ORIGIN) {
        log.warning(`PROBEGET ${asked} -> REFUSED (resolves outside ${TMDN_ORIGIN})`);
        continue;
      }
      let outcome;
      let lastErr;
      // c3788: a lone GET with no retry/rotation dies on the first bad exit node and reads
      // exactly like "TMview blocks GET" (measured c3788: 594 ECONNREFUSED / socket hang up on
      // all 3 paths in the SAME run whose POST control answered totalResults=493). Route through
      // the same rotate-then-direct ladder fetchPage uses (minus its round-pause escalation --
      // this is a diagnostic batch, not a buyer-facing walk, so one ladder is enough).
      for (let attempt = 0; attempt <= PROXY_ROTATIONS; attempt += 1) {
        if (attempt > 0) {
          const rotated = attempt < PROXY_ROTATIONS && await rotateProxy();
          if (!rotated) {
            if (!proxyUrl) break; // already direct and it still failed
            proxyUrl = undefined;
            cookieJar = new CookieJar();
            cookiesPrimed = false;
          }
        }
        try {
          if (!cookiesPrimed) await primeCookies(Math.min(10000, REQUEST_TIMEOUT_MS));
          const res = await gotScraping({
            url: url.href,
            method: 'GET',
            cookieJar,
            proxyUrl,
            throwHttpErrors: false,
            retry: { limit: 0 },
            timeout: { request: REQUEST_TIMEOUT_MS },
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
            headers: { referer: SEARCH_PAGE },
          });
          const text = typeof res.body === 'string' ? res.body : JSON.stringify(res.body ?? '');
          // Report the param VOCABULARY, not the asset: a TMview front-end bundle is megabytes of
          // minified JS and the whole question is only which `f<Name>` keys its own code sends.
          const names = [...new Set(text.match(/\bf[A-Z][A-Za-z]{2,30}\b/g) ?? [])].sort();
          // Also widen to `.js` asset paths, since the question "which bundle holds the real
          // param names" can't be answered from an Angular shell whose bundle filenames are
          // content-hashed -- and a short excerpt, since fNames/js can both come back empty on a
          // page that is itself just a redirect or an error shell.
          const jsAssets = [...new Set(text.match(/[\w./-]+\.js\b/g) ?? [])].slice(0, 20);
          const excerpt = text.slice(0, 300);
          outcome = `HTTP ${res.statusCode} bytes=${text.length} fNames(${names.length})=[${names.join(',')}] `
            + `js(${jsAssets.length})=[${jsAssets.join(',')}] excerpt=${JSON.stringify(excerpt)}`;
          lastErr = null;
          break;
        } catch (e) {
          // Same rule as the POST batch below: one bad path must not cost the whole batch.
          lastErr = e;
          outcome = `ERROR ${e.message}`;
        }
      }
      log.info(`PROBEGET ${url.href} -> ${outcome}${lastErr ? ' (ladder exhausted)' : ''}`);
    }
  }
  if (probeBodies) {
    for (const extra of probeBodies) {
      probeExtra = (extra && typeof extra === 'object' && !Array.isArray(extra)) ? extra : {};
      let outcome;
      try {
        const res = await fetchPage(1);
        outcome = `totalResults=${res.totalResults ?? 'MISSING'} totalPages=${res.totalPages ?? 'MISSING'}`
          + ` rows=${Array.isArray(res.tradeMarks) ? res.tradeMarks.length : 'MISSING'}`;
      } catch (e) {
        // One bad variant must not cost the whole batch: the point of a batch is that every
        // variant is measured against the SAME baseline in the same session.
        outcome = `ERROR ${e.message}`;
      }
      log.info(`PROBE ${JSON.stringify(probeExtra)} -> ${outcome}`);
    }
    probeExtra = null;
  }
  if (probeGet || probeBodies) {
    await Actor.exit('Probe mode: nothing pushed, nothing charged.');
  }
  if (!searchTerm) {
    log.warning('No searchTerm provided — nothing to search. Finishing with 0 results.');
  } else {
    const first = await fetchPage(1);
    declaredMatches = Number(first.totalResults ?? 0);
    totalPages = Number(first.totalPages ?? 0);
    log.info(`TMview: ${declaredMatches} matches for "${searchTerm}"${offices.length ? ` in ${offices.join(', ')}` : ''} (${totalPages} pages).`);
    if (totalPages > TMVIEW_MAX_PAGE) {
      // Said up front, at $0 extra cost (page 1 is already fetched either way): TMview's page-depth
      // ceiling (see TMVIEW_MAX_PAGE above) is flat and search-independent, so a search this wide
      // can never be covered in one run, not even on a perfect run.
      // Without this, a buyer only learns the limit exists after paying for a truncated delivery and
      // then seeing an "incomplete" status -- which can read as a bug rather than an upstream wall.
      //
      // cycle 2900 (unreachable_remedy audit): the ceiling wall is only what actually STOPS this run
      // in prefix mode. Every other mode delivers every row it scans, so the walk ends at
      // ceil(maxResults / PAGE_SIZE) pages -- and maxResults is capped at 5000 by the input schema,
      // i.e. page 100 at the very deepest, half-way to TMview's wall. Predicting an "incomplete
      // (page-depth limit)" stop there is simply wrong, and it was being predicted on this Actor's
      // OWN DEFAULT INPUT: searchTerm "coffee" / contains / offices US+EM declares 26,117 matches
      // over 523 pages (measured live cycle 2900), so the old text told a default-input buyer their
      // run would deliver 10,000 rows and stop at TMview's wall when it in fact stops after 50 rows
      // on page 1 with the `stoppedByCap` status. The cap is the binding limit in that case and the
      // remedy has to name it, or the buyer slices their search to fix a wall they never hit.
      const wallRows = TMVIEW_MAX_PAGE * PAGE_SIZE;
      // Measured cycle 2900 on the default "coffee"/US+EM search (523 pages): fNiceClass 30 -> 317,
      // fTMStatus Registered -> 166, US-only + class 30 + Registered -> 81. All three are real
      // server-side filters on the declared total, so the narrowing remedy below is reachable.
      const narrowAdvice = 'To cover a search this wide, narrow it with office, Nice-class or status '
        + `filters until the declared page count drops under ${TMVIEW_MAX_PAGE} (all three cut the `
        + 'declared total server-side), then run once per narrower slice.';
      if (prefixMode || maxResults > wallRows) {
        log.warning(
          `This search has ${totalPages} pages, past TMview's own hard ceiling of ${TMVIEW_MAX_PAGE} pages `
          + `(${wallRows.toLocaleString('en-US')} rows) -- TMview will refuse to serve page ${TMVIEW_MAX_PAGE + 1} no matter how this `
          + `run is configured. This run will read at most ${wallRows.toLocaleString('en-US')} rows of the corpus (every row `
          + 'delivered is valid and charged normally) and then stop with an "incomplete (page-depth limit)" '
          + `status -- that is TMview, not an error in this Actor. ${narrowAdvice}`,
        );
      } else {
        log.warning(
          `This search has ${totalPages} pages (${declaredMatches.toLocaleString('en-US')} matches), far more `
          + `than this run will cover: maxResults is ${maxResults}, so it stops after ${maxResults} row(s) `
          + `around page ${Math.ceil(maxResults / PAGE_SIZE)} with an "incomplete (cap)" status -- not at `
          + `TMview's page-depth ceiling. TMview also refuses to page past page ${TMVIEW_MAX_PAGE} `
          + `(${wallRows.toLocaleString('en-US')} rows), so even at this Actor's maxResults maximum of 5000 no single run can cover a `
          + `corpus this size. ${narrowAdvice}`,
        );
      }
    }
    if (prefixMode) {
      // Said up front, before any row is delivered, because the number just logged is NOT this
      // mode's match count: TMview has no prefix criteria, so that total is the wider `contains`
      // total and every row still has to be read to find the ones that begin with the term. Same
      // disclose-the-corpus-narrowing rule as fda-recall-scraper's termination_date note.
      log.info(
        `Match mode "startsWithPrefix": the ${declaredMatches} above is TMview's "contains" total (it has no `
        + 'prefix search), and is a PRE-FILTER number -- only the marks whose name BEGINS with '
        + `"${searchTerm}" are delivered and charged. Expect delivered << ${declaredMatches}, and expect this run `
        + 'to read more pages per delivered row than the other modes; RUN_SUMMARY reports the exact '
        + 'scanned/filtered/delivered split. This Actor\'s default 3600s run timeout is ample for this; do not lower it below ~300s on a broad term.',
      );
    }

    let keepGoing = true;
    let batch = first.tradeMarks ?? [];
    let page = 1;
    pagesFetched = 1;

    while (keepGoing && batch.length) {
      for (const tm of batch) {
        scanned += 1;
        const item = normalize(tm);
        // Rejected BEFORE pushResult, which is what makes this mode free: a filtered row is never
        // charged, and -- in watch mode -- never enters the baseline either, so the baseline stays
        // exactly the set of marks this label's own criteria would have delivered. (Switching an
        // existing label's matchMode is safe for the same reason it always was: matchMode joins the
        // watch fingerprint whenever it is not `contains`, so a mode change means a new key and a
        // fresh seed rather than a baseline polluted with another mode's marks.)
        if (prefixMode && !matchesPrefix(item)) { prefixFiltered += 1; continue; }
        keepGoing = await pushResult(item, tm.ST13 ?? null);
        if (!keepGoing) break;
      }
      if (prefixMode && page === 1) {
        // A LOG LINE, not an early stop (c2504's standing note: an unexplained early stop on a
        // clearance search is the one failure this Actor's status-message design exists to
        // prevent). c2508 measured that page 1's keep count predicts the whole run (bimodal:
        // either most of page 1 keeps, or ~none of it does) -- but a 0-keep page 1 does NOT prove
        // 0 overall: "ckle" had exactly 1 real hit in 10,000 rows. Wording below stays honest
        // about that; the run keeps scanning regardless of what this line says.
        if (pushed === 0) {
          log.info(
            `Match mode "startsWithPrefix": page 1 of TMview's "contains" corpus held 0 marks beginning `
            + `with "${searchTerm}" of ${scanned} scanned. Marks starting with your term appear to be `
            + 'rare, so the clearance answer is likely already "clear" -- the run will keep scanning to be sure.',
          );
        } else {
          log.info(
            `Match mode "startsWithPrefix": page 1 held ${pushed} of ${scanned} beginning with `
            + `"${searchTerm}". Prefix hits are front-loaded in TMview's ordering, so most of this run's `
            + 'results will arrive early.',
          );
        }
      }
      if (!keepGoing) { stoppedByCap = page < totalPages; break; }
      if (page >= totalPages) break;
      // Checked here -- after the cap check, before committing to another page -- so a buyer cap
      // that already fired still wins the cause (it is the older, more actionable one), and the
      // clock is only ever blamed when we were genuinely about to fetch more. Stopping cleanly
      // here rather than letting fetchPage throw keeps the common case exception-free.
      if (remainingBudgetMs() < MIN_ATTEMPT_MS) { timeBudgetStopped = true; break; }
      page += 1;
      const next = await fetchPage(page);
      batch = next.tradeMarks ?? [];
      pagesFetched += 1;
    }
  }
} catch (err) {
  // Deliberately NOT Actor.fail() here (h287, same class as fec-campaign-finance-scraper cycle
  // 676 / ats-jobs-scraper cycle 678): Actor.fail() exits the process immediately, so the watch
  // baseline save below would never run and every mark this run already pushed and CHARGED for
  // would be missing from the baseline and re-delivered/re-charged next run. Record the error,
  // let the tail of the script persist the baseline, and fail at the very end instead.
  if (err.timeBudget) {
    // Our own clock, not a TMview failure: every row already pushed is real and already charged
    // for, so this is a partial success, not a failed run. `runError` stays null (the seeding
    // exception is applied just below) and the cause is reported through timeBudgetStopped.
    timeBudgetStopped = true;
    log.warning(err.message);
  } else if (err.pageDepthLimit) {
    // Same non-failure shape as the timeBudget branch above (runError stays null, every row
    // already pushed is still valid and paid for) but a different, deterministic cause -- see
    // the pageDepthLimitStopped declaration above for why it needs its own status message rather
    // than reusing either the time-budget or flaky-proxy wording.
    pageDepthLimitStopped = true;
    log.warning(
      `TMview refused to page any deeper into this search (its own hard ceiling on page depth, not `
      + `this run's clock or a transient proxy issue): ${err.message}. This is deterministic for this `
      + 'exact search term/office/mode combination -- re-running will hit the same wall at the same '
      + `page. ${pushed.toLocaleString('en-US')} row(s) already pushed are valid and charged for; `
      + 'narrow the search (tighter term, fewer offices) to bring it under TMview\'s own page limit. '
      + 'See RUN_SUMMARY.',
    );
  } else {
    log.exception(err, 'Run failed');
    runError = err.message;
  }
}

// The one case where a clock stop (or TMview's own page-depth ceiling) must still FAIL: a
// baseline (seeding) run. Saving a baseline the walk never finished is the expensive outcome --
// every mark it never reached looks already-seen to the next run and the whole current match set
// gets delivered and CHARGED as "new" (same reason the transport-failure path above refuses to
// save). Failing re-seeds for free instead. Converges both ways in: the clean loop-top break and
// the fetchPage throw.
if (watchMode && seeding && (timeBudgetStopped || pageDepthLimitStopped) && runError === null) {
  runError = pageDepthLimitStopped
    ? `TMview's own page-depth ceiling was hit while seeding the baseline for watch label "${watchLabel}", `
      + `after recording ${watchSeen.size} mark(s). No baseline was saved -- a partial one would make the next `
      + 'run treat every mark it never reached as new and charge you for the whole match set. Raising the run '
      + "timeout will NOT help (TMview's ceiling is on page count, not elapsed time) -- narrow the search "
      + '(tighter term, fewer offices, specific Nice classes or statuses) so the walk finishes within TMview\'s '
      + 'own page limit, then run again -- a baseline run charges nothing, so re-seeding is free.'
    : `This run's own time limit ran out while seeding the baseline for watch label "${watchLabel}", `
      + `after recording ${watchSeen.size} mark(s). No baseline was saved -- a partial one would make the next `
      + 'run treat every mark it never reached as new and charge you for the whole match set. This Actor\'s default run '
      + 'timeout is 3600s -- if you lowered it, raise it back (Input > Run options); otherwise narrow the search '
      + '(tighter term, fewer offices, specific Nice classes or statuses), then run again -- a baseline run '
      + 'charges nothing, so re-seeding is free.';
}

// WATCH_KEEP record-cap eviction (h285): empty unless something was actually dropped, so it
// never taints the common case where the baseline comfortably fits under the cap. Computed
// AFTER saveWatchRecord() below, which is what actually sets baselineTruncated.
let evictionSuffix = '';

// A failed SEEDING run must NOT leave a partial baseline behind: an office/search-slice the seed
// walk never reached would look already-baselined to the next run and have its whole current
// match set delivered and CHARGED as "new". No record at all is the cheap outcome — the next run
// simply re-seeds for free.
const skipBaselineSave = watchMode && seeding && runError !== null;
if (skipBaselineSave) {
  // Same refusal either way, but not the same advice: "re-run in a few minutes" is wrong for a
  // clock stop (it will just run out again), and "raise the run timeout" is wrong for a proxy
  // outage. The time-budget wording already lives in runError above, so don't repeat it here.
  log.warning(
    timeBudgetStopped
      ? `The baseline run for "${watchLabel}" ran out of time before it finished, so NO baseline was saved `
        + '-- see the failure message for how much time to give it. Re-seeding charges nothing.'
      : pageDepthLimitStopped
        ? `The baseline run for "${watchLabel}" hit TMview's own page-depth ceiling before it finished, so `
          + 'NO baseline was saved -- see the failure message for how to narrow the search. Re-seeding '
          + 'charges nothing.'
        : `The baseline run for "${watchLabel}" failed before it finished, so NO baseline was saved. `
          + 'Re-run on the same label and search to seed again (a baseline run charges nothing). Saving '
          + 'a partial baseline would have made the next run treat the un-reached mark(s) as freshly '
          + 'baselined and charge for the entire current match set.',
  );
}

if (watchMode && !skipBaselineSave) {
  // A clock-stopped incremental run still saves: every mark it delivered was CHARGED, so leaving
  // them out of the baseline would re-deliver and re-charge them next run (h287 class).
  await saveWatchRecord(runError
    ? 'failed-incremental'
    : (seeding ? 'seeded' : (timeBudgetStopped ? 'incomplete-time-budget' : (pageDepthLimitStopped ? 'incomplete-page-depth-limit' : 'incremental'))));
  evictionSuffix = baselineTruncated > 0
    ? ` WARNING: the watch baseline hit its ${WATCH_KEEP}-entry cap and ${baselineTruncated} oldest mark `
      + `id(s) were dropped (${baselineTruncatedTotal} dropped over the life of this label) -- they will be `
      + 're-delivered and re-charged as "new" on a future run. Narrow the search to keep the baseline under the cap.'
    : '';
  if (seeding) {
    log.info(
      `Baseline saved for watch label "${watchLabel}": ${watchSeen.size} mark(s) recorded as already-seen, `
      + '0 results returned, 0 charged. The next run on this label and search returns only new marks.'
      + (watchSeen.size >= SEED_CAP
        ? ` NOTE: the baseline hit the ${SEED_CAP}-mark cap. Narrow the search (tighter term, offices, class or `
        + 'status) so the whole current match set fits, or the first incremental run may report older marks past the cap as new.'
        : '') + evictionSuffix,
    );
    await Actor.setStatusMessage(clampStatusMessage(
      `Baseline run for watch label "${echoCap(watchLabel)}": ${watchSeen.size} existing mark(s) recorded, 0 charged. Run again later to get only what's new.`,
      evictionSuffix,
    ));
  } else {
    log.info(
      `Watch label "${watchLabel}": ${pushed - changedCount} new mark(s)`
      + (watchChanges ? ` and ${changedCount} changed mark(s) (status)` : '')
      + ` since the last run (${watchSkipped} already-delivered mark(s) skipped, not charged); baseline now holds ${watchSeen.size}.${evictionSuffix}`,
    );
    if (timeBudgetStopped) {
      // Checked BEFORE the quiet-run branch below, which would otherwise be the exact wrong
      // answer: this is a monitor the buyer schedules and stops watching, so telling them
      // "nothing new" when the truth is "we never finished looking" hides a missed hit for as
      // long as the schedule runs. Same first-cause-wins shape as eu-ted/sam-gov on this rollout.
      await Actor.setStatusMessage(clampStatusMessage(
        `Incomplete (time budget): watch label "${echoCap(watchLabel)}" delivered ${pushed} new mark(s) but this run's own `
        + `time limit ran out after ${pagesFetched} page(s), so it did NOT finish checking for new marks -- do not `
        + 'read this as "nothing new". The marks it did deliver are saved to the baseline and will not be charged '
        + 'again. This Actor\'s default run timeout is 3600s -- if you lowered it, raise it back '
        + '(Input > Run options); otherwise narrow the search -- then '
        + 'run again to cover the rest.',
        evictionSuffix,
      ));
    } else if (pageDepthLimitStopped) {
      // Same first-cause-wins reasoning as the timeBudgetStopped branch above, but TMview's own
      // page-depth ceiling -- not our clock -- is why the walk stopped, so the advice differs:
      // raising the run timeout does nothing here, and re-running will hit the identical wall.
      await Actor.setStatusMessage(clampStatusMessage(
        `Incomplete (TMview page-depth limit): watch label "${echoCap(watchLabel)}" delivered ${pushed} new mark(s) but `
        + `TMview refused to page any deeper after ${pagesFetched} page(s) (its own hard ceiling, not this run's `
        + 'clock), so it did NOT finish checking for new marks -- do not read this as "nothing new". The marks it '
        + 'did deliver are saved to the baseline and will not be charged again. Narrow the search (tighter term, '
        + 'fewer offices) so the walk finishes within TMview\'s own page limit, then run again to cover the '
        + 'rest.',
        evictionSuffix,
      ));
    } else if (pushed === 0) {
      await Actor.setStatusMessage(clampStatusMessage(
        `Nothing new for watch label "${echoCap(watchLabel)}" since its last run -- every matching mark had already been delivered. That is the expected result most of the time; you were charged for nothing.${evictionSuffix}`
        // Without this, a run that CAN NEVER report a change (see watchChangeBlindFilters above)
        // is byte-for-byte indistinguishable from a healthy quiet run -- and this is a monitor, so
        // the buyer schedules it and stops looking.
        + (watchChangeBlindFilters.length
          ? ' NOTE: this run also cannot report any status change at all (see the change-blind-filter warning above), so "nothing changed" is not evidence here.'
          : ''),
      ));
    } else if (baselineTruncated > 0) {
      await Actor.setStatusMessage(clampStatusMessage(
        `Pushed ${pushed} new mark(s) for watch label "${echoCap(watchLabel)}".`,
        evictionSuffix,
      ));
    }
  }
}

// Released here, after the baseline save/skip decision above and before Actor.fail()/Actor.exit()
// at the very bottom -- the one release point this Actor's linear (no-mid-run-Actor.fail) script
// needs. A no-op if watchMode is false or the lock was never acquired.
await releaseWatchLock(watchStore);

// RUN_SUMMARY: this run's completeness against TMview's own declared total, in a form a
// pipeline can read without parsing log lines. Fetch with
//   GET /v2/actor-runs/<runId>/key-value-store/records/RUN_SUMMARY
// `complete` is false for a buyer-imposed stop (maxResults/cost limit, `stoppedByCap`), this run's
// own clock (`timeBudgetStopped`), TMview's own page-depth ceiling (`pageDepthLimitStopped` --
// h824/h826's original finding of "no observed TMview refused-depth case" held until
// startsWithPrefix made genuinely deep walks common enough to hit it, cycle 2505), or a transport
// failure (`error`).
const complete = runError === null && !stoppedByCap && !timeBudgetStopped && !pageDepthLimitStopped;
// One field a pipeline can branch on instead of inferring the cause from four booleans. Ordered
// most-actionable-first: a buyer cap is the buyer's own knob, the clock is a run-options knob,
// TMview's page-depth ceiling is neither but is at least a known, nameable wall, and a generic
// upstream failure is the least specific.
const incompleteReason = complete
  ? null
  : (stoppedByCap ? 'cap' : (timeBudgetStopped ? 'time-budget' : (pageDepthLimitStopped ? 'page-depth-limit' : 'upstream-error')));
await Actor.setValue('RUN_SUMMARY', {
  searchTerm: searchTerm || null,
  matchMode,
  declaredMatches,
  // In startsWithPrefix, `declaredMatches` is TMview's wider `contains` total, not this mode's
  // match count -- flagged explicitly so a pipeline computing coverage as delivered/declared
  // does not read a correct prefix run as 97% incomplete.
  declaredMatchesIsPreFilter: prefixMode,
  prefixFiltered: prefixMode ? prefixFiltered : null,
  prefixConsidered: prefixMode ? scanned - prefixFiltered : null,
  totalPages,
  pagesFetched,
  scanned,
  delivered: pushed,
  maxResults,
  complete,
  incompleteReason,
  stoppedByCap,
  timeBudgetStopped,
  pageDepthLimitStopped,
  error: runError,
  unknownStatuses,
  unknownNiceClasses,
  unknownOffices,
  unknownTmTypes,
  watchLabel: watchMode ? watchLabel : null,
  watchSeeding: watchMode ? seeding : null,
  watchNewCount: watchMode && !seeding ? pushed - changedCount : null,
  watchChangedCount: watchMode && !seeding ? changedCount : null,
  watchChangeBlindFilters: watchMode && watchChanges ? watchChangeBlindFilters : null,
});
// An empty dataset caused purely by an unrecognised filter value looks identical, from the
// Console, to a search that genuinely has no matches -- so name the cause there, not just in the
// log. Only when EVERY supplied value for a given field is unknown: a mixed list still returns
// its valid branches. These three are independent (one buyer mistake per field, e.g. "UK" for
// office is explicitly flagged above as a common mix-up) and CAN all be true in the same run --
// live-reproduced this cycle with offices:["UK"], niceClasses:["99"], statuses:["Opposed"]
// together, which produced 0 results while only the status cause got reported. An if/else-if
// cascade here would silently drop the other two, so the buyer "fixes" one, reruns, and pays
// again to discover the next -- collect every applicable cause into one message instead.
// In startsWithPrefix, every "of N match(es) TMview declared" number below is TMview's wider
// `contains` total, not this mode's own match count -- appended wherever one is quoted so a run
// that walked to completion and simply filtered the rest out can never read as 2% finished.
const preFilterNote = prefixMode
  ? ' NOTE: that TMview total is its wider "contains" total (TMview has no prefix search), so it is a '
    + `PRE-FILTER number -- match mode "startsWithPrefix" dropped ${prefixFiltered.toLocaleString('en-US')} `
    + `mark(s) whose name does not BEGIN with "${searchTerm}", and you were not charged for any of them.`
  : '';
const zeroRowFilterCauses = [];
if (statuses.length > 0 && unknownStatuses.length === statuses.length) {
  zeroRowFilterCauses.push(
    `the status filter ${unknownStatuses.map((s) => `"${s}"`).join(', ')} (TMview only recognises `
    + `${TM_STATUSES.join(', ')}, case-sensitive)`,
  );
}
if (niceClasses.length > 0 && unknownNiceClasses.length === niceClasses.length) {
  zeroRowFilterCauses.push(
    `the Nice class filter ${unknownNiceClasses.map((c) => `"${c}"`).join(', ')} (the Nice Classification `
    + `only has classes 1-${NICE_CLASS_COUNT}: 1-34 goods, 35-45 services)`,
  );
}
if (offices.length > 0 && unknownOffices.length === offices.length) {
  zeroRowFilterCauses.push(
    `the office filter ${unknownOffices.map((o) => `"${o}"`).join(', ')} (TMview only covers ${OFFICES.length} `
    + 'offices; common mix-ups: "UK" should be "GB", "EU" should be "EM")',
  );
}
// tmTypes is deliberately NOT in this cascade: unlike the three enums above, it is known-incomplete
// (see TM_TYPES comment) — an "unknown" value might be a real TMview type this Actor hasn't
// confirmed yet, so claiming it definitely matches nothing would risk being a false diagnosis.
// FIRST in this whole cascade, ahead of even the time-budget branch: with no `searchTerm` this run
// never called TMview at all, so every cause below would name something that did not happen --
// most dangerously the "TMview genuinely has no such mark" branch. `searchTerm` is the one input
// this Actor cannot work without (`basicSearch` is always sent, and the narrowing filters restrict
// a search rather than replace one), but nothing said so to the buyer: until this branch existed
// the empty-term path was the LAST way this Actor could finish SUCCEEDED with 0 rows and
// `statusMessage: null`. Live-reproduced cycle 3924, run bBGCr3sEF4UMNHujY,
// {registrationNumber:"6124779", offices:["US"], searchTerm:""} -> SUCCEEDED, 0 rows, 0 charged,
// complete:true, incompleteReason:null, statusMessage NULL, the cause only a WARN in the log. From
// the Console that is byte-identical to "US registration 6124779 does not exist" -- the opposite of
// the truth, since the same number WITH a term returned exactly that mark (run Bb8XgjeXU442Kzrfr,
// declaredMatches 163 -> 1). Same bug class as the fleet-wide 1752-1757 sweep, surviving in the one
// branch `bin/check-zero-row-message` structurally cannot see: its own documented blind spot (2),
// a zero-row cause expressed as a flag test (`!searchTerm`) instead of a `pushed === 0` test.
if (!searchTerm) {
  // Name the filters the buyer DID set, for the same reason the zero-row branch below builds
  // `appliedFilters`: a buyer who set a registration number and no term needs to be told that THAT
  // input is the one that cannot stand alone, not given generic "fill in the form" advice.
  const orphanedFilters = [];
  if (registrationNumber) orphanedFilters.push(`registration number "${echoCap(registrationNumber)}"`);
  if (applicationDateFrom || applicationDateTo) orphanedFilters.push('the application-date filter');
  if (registrationDateFrom || registrationDateTo) orphanedFilters.push('the registration-date filter');
  if (offices.length) orphanedFilters.push(`offices ${echoCap(offices.join(', '))}`);
  if (niceClasses.length) orphanedFilters.push(`Nice class${niceClasses.length > 1 ? 'es' : ''} ${echoCap(niceClasses.join(', '))}`);
  if (statuses.length) orphanedFilters.push(`status ${echoCap(statuses.join(', '))}`);
  await Actor.setStatusMessage(clampStatusMessage(
    '0 results because no trademark term was given, NOT because TMview has no match -- this run never '
    + 'searched at all. Fill in "Trademark term" (searchTerm) and run again.'
    + (orphanedFilters.length
      // Kept short on purpose: at 500 chars `clampStatusMessage` cuts the TAIL, and the tail is the
      // actionable workaround. Live-checked on build 0.1.132, whose longer first draft lost exactly
      // that sentence -- write the remedy inside the budget, do not trust it to survive the clamp.
      ? ` You set ${orphanedFilters.join(' + ')}: ${orphanedFilters.length > 1 ? 'those NARROW' : 'that NARROWS'} `
        + 'a search, not replace one (TMview has no term-free lookup here). No brand name? Search any '
        + 'term you do have and read the registration number off the results.'
      : '')
    + (watchMode
      ? ` NOTE: watch label "${echoCap(watchLabel)}" has been given a baseline of an empty search, so it can `
        + 'never report a new mark. Re-run it with a searchTerm to seed a real baseline.'
      : ''),
    ' You were charged nothing.',
  ));
} else if (timeBudgetStopped && !watchMode) {
  // FIRST of the completeness branches, because every branch below it would name a cause that is
  // simply untrue once the clock is why we stopped -- most dangerously the "genuinely empty search"
  // which would tell a buyer whose page-1 fetch ran out of time that TMview has no such trademark.
  // Watch mode is excluded: its own block above already said this better, with the baseline detail.
  // Invalid filter values are still worth naming (they are a real, separate input bug, and the
  // walk never got far enough to prove them harmless), so they are appended rather than dropped --
  // the same collect-every-cause rule the zero-row branch below documents.
  await Actor.setStatusMessage(clampStatusMessage(
    `Incomplete (time budget): delivered ${pushed.toLocaleString('en-US')} of `
    + `${declaredMatches?.toLocaleString('en-US') ?? 'an unknown number of'} match(es) TMview declared, from `
    + `${pagesFetched} page(s), then stopped because THIS run's own time limit ran out -- not because TMview `
    + 'ran out of results or failed. Everything delivered is complete and correct as far as it goes, and it '
    + 'stopped itself cleanly instead of being killed part-way. This Actor\'s default run timeout is 3600s -- if you lowered '
    + 'it, raise it back (Input > Run options); otherwise lower maxResults or narrow the search to finish the '
    + 'rest. See RUN_SUMMARY.'
    + preFilterNote
    + (zeroRowFilterCauses.length > 0
      ? ` Separately, fix ${zeroRowFilterCauses.length > 1 ? 'these invalid filter values' : 'this invalid filter value'}: ${zeroRowFilterCauses.join('; ')}.`
      : ''),
  ));
} else if (pageDepthLimitStopped && !watchMode) {
  // Same first-cause-wins position as the timeBudgetStopped branch above and for the same
  // reason -- every branch below would misname the cause, most dangerously the "genuinely empty
  // search" one, which would tell a buyer who hit TMview's page ceiling that TMview has no such
  // trademark. Distinct wording from the time-budget branch because the advice is different and
  // mutually exclusive: raising the run timeout does nothing here (the ceiling is on page count,
  // not elapsed time), and unlike the generic proxy-flakiness error this same fetchPage function
  // can throw, re-running will fail identically every time for this exact search (cycle 2505/2506).
  await Actor.setStatusMessage(clampStatusMessage(
    `Incomplete (TMview page-depth limit): delivered ${pushed.toLocaleString('en-US')} of `
    + `${declaredMatches?.toLocaleString('en-US') ?? 'an unknown number of'} match(es) TMview declared, from `
    + `${pagesFetched} page(s), then stopped because TMview itself refused to page any deeper -- its own hard `
    + "ceiling on page depth, not this run's clock and not a transient proxy issue. Everything delivered is "
    + 'complete and correct as far as it goes. This is deterministic for this exact search term/office/mode '
    + 'combination, so raising the run timeout will NOT help and re-running will hit the same wall at the same '
    + 'page -- narrow the search (tighter term, fewer offices) to bring it under TMview\'s own page limit. '
    + 'See RUN_SUMMARY.'
    + preFilterNote
    + (zeroRowFilterCauses.length > 0
      ? ` Separately, fix ${zeroRowFilterCauses.length > 1 ? 'these invalid filter values' : 'this invalid filter value'}: ${zeroRowFilterCauses.join('; ')}.`
      : ''),
  ));
} else if (pushed === 0 && !timeBudgetStopped && !pageDepthLimitStopped && zeroRowFilterCauses.length > 0) {
  // `!timeBudgetStopped`/`!pageDepthLimitStopped` matter only for watchMode: the non-watch cases
  // are already caught by the two branches above (both gated on `!watchMode`), so this guard is a
  // no-op there. In watchMode, though, an incremental run's own timeBudgetStopped/
  // pageDepthLimitStopped branches (above, inside the `if (watchMode && !skipBaselineSave)` block)
  // already set the "do not read this as nothing new" message for exactly this reason (a monitor
  // the buyer schedules and stops watching must not be told a wrong, more-reassuring cause) --
  // without this guard, an incremental run that BOTH stops early AND has an invalid filter value
  // would silently overwrite that message with
  // "0 results because of invalid filter", hiding the far more actionable fact that the run
  // never finished checking for new marks at all.
  await Actor.setStatusMessage(clampStatusMessage(
    `0 results because of ${zeroRowFilterCauses.length} invalid filter value${zeroRowFilterCauses.length > 1 ? 's' : ''}: `
    + `${zeroRowFilterCauses.join('; ')}.`,
    ' This is a filter-value problem, not an empty search.',
  ));
} else if (stoppedByCap) {
  await Actor.setStatusMessage(clampStatusMessage(
    `Pushed ${pushed.toLocaleString('en-US')} of ${declaredMatches?.toLocaleString('en-US') ?? '?'} matches TMview declared for this search — `
    + 'stopped early because of this run\'s own maxResults or Apify cost limit, not because TMview ran out of results. '
    + (maxResultsAtCeiling
      ? 'maxResults is already at this Actor\'s maximum of 5000, so raising it is not an option -- raise the run\'s cost limit to get more.'
      : 'Raise maxResults (or the run\'s cost limit) to get more.') + ' See RUN_SUMMARY.' + preFilterNote,
  ));
} else if (pushed === 0 && !watchMode && runError === null && searchTerm) {
  // The THIRD way this Actor can return 0 rows, and until cycle 1752 the only one that said
  // nothing at all: every supplied filter value is valid and TMview simply has no match. The
  // two branches above cover invalid filter values and a buyer-imposed cap; a genuinely empty
  // search fell through both and finished SUCCEEDED with `statusMessage: null`, so the Console
  // showed a green run next to an empty dataset with no explanation. Live-reproduced this cycle
  // (searchTerm "qwertzuiopx" + offices JP + class 45 + status Expired -> declaredMatches 0,
  // delivered 0, complete true, all three unknown* arrays empty, statusMessage null) -- which is
  // exactly what a buyer narrowing filters run after run sees, and they are charged nothing, so
  // they have no bill to ask about either. Watch mode is excluded because its own pushed===0
  // branch above already explains the quiet case far better ("nothing new since last run"), and
  // this would overwrite it; a transport failure is excluded because Actor.fail() reports that,
  // and calling a failed fetch "genuinely empty" would be the cycle-1637 wrong-cause mistake.
  // Only name filters the buyer ACTUALLY set to a VALID value -- advice that tells someone to
  // widen a filter they never supplied is the same wrong-knob bug in a new place. Validity is
  // recomputed from the canonical sets rather than diffed against unknown*, because unknown*
  // stores the buyer's ORIGINAL spelling while these arrays hold the case-corrected form.
  const appliedFilters = [];
  const validOffices = offices.filter((o) => OFFICE_SET.has(o));
  const validNice = niceClasses.filter((c) => /^\d+$/.test(c) && Number(c) >= 1 && Number(c) <= NICE_CLASS_COUNT);
  const validStatuses = statuses.filter((s) => TM_STATUSES.includes(s));
  if (validOffices.length) appliedFilters.push(`offices ${validOffices.join(', ')}`);
  if (validNice.length) appliedFilters.push(`Nice class${validNice.length > 1 ? 'es' : ''} ${validNice.join(', ')}`);
  if (validStatuses.length) appliedFilters.push(`status ${validStatuses.join(', ')}`);
  if (prefixMode && declaredMatches !== null && declaredMatches > 0) {
    // FIRST, because this is the one branch where "declared > 0, delivered 0, no cap" is the
    // NORMAL, correct, and most valuable answer this Actor can give -- a clean brand-clearance
    // result. Without this branch it falls into the "unexpected, please report it with the run ID"
    // message below, which would tell every buyer whose name IS clear to file a bug report.
    await Actor.setStatusMessage(clampStatusMessage(
      `0 results, and for a clearance search that is the GOOD answer: TMview has ${declaredMatches.toLocaleString('en-US')} `
      + `mark(s) containing "${searchTerm}" somewhere in the name, but NONE of the `
      + `${(scanned - prefixFiltered).toLocaleString('en-US')} examined BEGINS with it`
      + `${appliedFilters.length ? ` once ${appliedFilters.join(' + ')} ${appliedFilters.length > 1 ? 'are' : 'is'} applied` : ''}`
      + ' -- that is what match mode "startsWithPrefix" asks. This is not an error and not an empty '
      + 'search: switch to "Contains" to see the mid-name hits it filtered out.',
      ' You were charged nothing.',
    ));
  } else if (declaredMatches !== null && declaredMatches > 0) {
    // Not reachable by any filter combination we can construct (a declared match with no cap
    // should always deliver), so report the numbers instead of inventing a cause for it.
    await Actor.setStatusMessage(clampStatusMessage(
      `TMview declared ${declaredMatches.toLocaleString('en-US')} match(es) for this search but 0 rows were delivered, `
      + 'and no cap was hit. That combination is unexpected rather than a normal empty result — '
      + 'please report it with the run ID; see RUN_SUMMARY for the scanned/declared counts.',
      ' You were charged nothing.',
    ));
  } else if (appliedFilters.length) {
    // Cycle 3580 (unreachable_remedy): the "(the office filter is usually the narrowest)" hint was
    // UNCONDITIONAL, but `appliedFilters` is deliberately built from only the filters the buyer
    // ACTUALLY supplied (see the note above) -- so a buyer who set just a Nice class and a status,
    // leaving all 81 offices in scope, was pointed at an office filter that is not narrowing their
    // run at all and that they cannot drop. That is the same wrong-knob bug the note above says this
    // branch exists to avoid, reintroduced in the parenthetical. Live-reproduced verbatim this cycle
    // (run DbdatkAYkmDxeYZrw, "qwertzuiopx" + class 45 + Registered, no offices).
    // The hint's CLAIM itself is true where it applies, and was measured here for the first time:
    // each filter applied ALONE against a no-filter baseline, maxResults:1 platform runs --
    // "coffee" 143,188 matches -> offices US+EM 26,180 (-82%), Nice class 30 72,368 (-49%), status
    // Registered 68,498 (-52%); "solar" 69,901 -> offices US+EM 12,457 (-82%), Nice class 9 19,962
    // (-71%), status Registered 34,401 (-51%). The office cut is both the largest and stable across
    // terms (it is a corpus-share property of the office set, ~18% for US+EM), whereas Nice class vs
    // status SWAP order between the two terms -- so there is no honest fixed ordering to offer when
    // no office filter is set, and the message must not invent one.
    // Keep BOTH branches short: Apify hard-truncates `statusMessage` at 500 characters and appends
    // " ...", so prose spent here is paid for by losing the tail -- and the tail is "You were charged
    // nothing.", the one line a zero-row buyer most needs. Measured this cycle: the first version of
    // this fix carried the selectivity numbers inline and pushed BOTH branches to exactly 500 chars
    // truncated (runs 9KBV8J85zCw5oZYU5 / tvDmgt2hIPz0yrvKc), losing that sentence. The numbers live
    // in the README FAQ and in the comment above instead, where there is no budget.
    const narrowestHint = validOffices.length
      ? ' (the office filter is usually the narrowest)'
      : ` (you set no office filter, so all ${OFFICES.length} offices are in scope -- nothing to widen there; `
        + 'whether Nice class or status bites harder depends on the term, so drop one at a time)';
    await Actor.setStatusMessage(clampStatusMessage(
      `0 results: TMview has no trademark matching "${searchTerm}" once ${appliedFilters.join(' + ')} `
      + `${appliedFilters.length > 1 ? 'are' : 'is'} applied. Every filter value you gave is valid, so this is a genuinely empty search, not an `
      + 'input mistake — drop or widen one of those filters at a time to find which one excludes '
      + `everything${narrowestHint}.`,
      ' You were charged nothing.',
    ));
  } else {
    // Reaching here means no filter field was supplied at all: a field whose every value was
    // invalid is already handled by the zeroRowFilterCauses branch, and a field with even one
    // valid value would have populated appliedFilters.
    await Actor.setStatusMessage(clampStatusMessage(
      `0 results: TMview has no trademark whose name contains "${searchTerm}", across all `
      + `${OFFICES.length} offices with no filter narrowing the run — so there is no filter to widen here. `
      + 'Check the spelling, or try a shorter stem of the term (matching is "name contains", not exact).',
      ' You were charged nothing.',
    ));
  }
}

log.info(`Done. Pushed ${pushed} results.${watchLabel ? ` Watch label: ${watchLabel}` : ''}`);

// NEW c4281: same gap as the c4266 fleet find (fec-campaign-finance-scraper/ats-jobs-scraper) --
// no branch above sets a status message once `runError` is set and it isn't a time-budget/
// page-depth-limit/cap stop (non-watch: the whole else-if cascade above requires `runError ===
// null` or an empty-filter/empty-term cause; watchMode: its own pushed===0/baselineTruncated
// branches don't cover a mid-walk transport failure either). So `lastStatusMessage` stayed null
// for a plain upstream-error run, and the webhookUrl payload below carried `statusMessage:null`
// even though the Console's own `Actor.fail()` message two lines down never is.
if (runError) await Actor.setStatusMessage(clampStatusMessage(`Run failed: ${runError}`));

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
    // The three fields a webhook-only consumer cannot otherwise get. `failed` is the run's real
    // terminal status (the Actor.fail below is what sets it, and it happens AFTER this POST), and
    // `statusMessage` is verbatim the text the Console shows -- including the zero-row cause and
    // the widen-this-filter remedy. Without them `pushed:0` is ambiguous between "no trademark
    // matches" and "the run broke partway", which is the difference between re-running with a
    // wider filter and re-running unchanged.
    failed: Boolean(runError),
    errorMessage: runError ? String(runError) : null,
    statusMessage: lastStatusMessage,
    watchLabel: watchMode ? watchLabel : null,
    watchSeeding: watchMode ? seeding : null,
    watchNewCount: watchMode && !seeding ? pushed - changedCount : null,
    watchChangedCount: watchMode && !seeding ? changedCount : null,
    watchSkippedCount: watchMode && !seeding ? watchSkipped : null,
    baselineTruncated: watchMode ? baselineTruncated : null,
    baselineTruncatedTotal: watchMode ? baselineTruncatedTotal : null,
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

// The failure signal itself is unchanged — the run still ends FAILED. It just happens here, after
// the baseline and webhook have been persisted, instead of where Actor.fail's immediate exit would
// have skipped both.
if (runError) await Actor.fail(`Run failed: ${runError}`);

await Actor.exit();
