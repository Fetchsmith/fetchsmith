import { Actor, log } from 'apify';
import { gotScraping } from 'got-scraping';
import { createHash } from 'node:crypto';

await Actor.init();
// Soft-deadline guard (same pattern as sam-gov-opportunities-scraper, 22nd Actor on the
// rollout) adapted to this Actor's own shape: it has no RUN_SUMMARY/incompleteReason
// framework at all, so this adds only what the shape actually needs rather than porting
// that machinery wholesale. Two places do real network work and can approach the platform
// run timeout: the main paged search walk (up to maxResults/PAGE_SIZE pages, each with up
// to 4 retries x 2-30s) and the id-only baseline walk in seedBaseline() (up to SEED_CAP/
// PAGE_SIZE = 80 pages). Getting hard-killed there is not a billing loss (pushResult charges
// per row as it goes) -- it is the skipped write AFTER the walk: watchStore.setValue, so a
// watch-mode buyer whose run is killed loses their baseline and gets re-charged for the whole
// result set on the next run. Stop proactively with a margin and flush instead.
const timeoutAt = Actor.getEnv().timeoutAt?.getTime() ?? null;
const TIME_BUDGET_MARGIN_MS = 45_000;
let timeBudgetStopped = false; // set when the MAIN (non-seed) walk stops itself for this reason
function remainingMs() { return timeoutAt == null ? Infinity : timeoutAt - Date.now() - TIME_BUDGET_MARGIN_MS; }
function timeBudgetOk() { return remainingMs() > 0; }
const input = (await Actor.getInput()) ?? {};

const STATUS_MESSAGE_MAX = 500;
// Apify silently truncates `statusMessage` (and the message passed to `Actor.fail()`, which sets
// the same field) at 500 chars -- fleet-wide clamp-reservation sweep, cycle 2428 onward. `suffix`
// is RESERVED out of the budget rather than appended after clamping: every fail branch below
// carries a billing-critical disclosure (nothing was charged / rows already charged are kept and
// not re-billed) that must never be the part silently dropped, so it goes in `suffix` while the
// upstream-error prose (now capped at 120 chars above, but still potentially the longest part)
// goes in `msg` and absorbs any further cut. Reference impl: fec-campaign-finance-scraper
// main.js (same name, same shape).
// Hoisted here (cycle 4278) from its original position just above the status arms, so the early
// input-validation guards below can call it via `Actor.fail()` instead of a bare `throw` that
// would crash the process before `statusMessage` is ever set (fleet-wide bare-throw sweep,
// `NEW c4269a`).
let lastStatusMessage = null;
const clampStatusMessage = (msg, suffix = '') => {
  const budget = Math.max(STATUS_MESSAGE_MAX - suffix.length, 0);
  let out;
  if (msg.length <= budget) out = msg + suffix;
  else {
    const cut = msg.slice(0, Math.max(budget - 4, 0));
    const lastSpace = cut.lastIndexOf(' ');
    out = `${(lastSpace > 0 ? cut.slice(0, lastSpace) : cut).trimEnd()} ...${suffix}`;
  }
  lastStatusMessage = out;
  return out;
};

const countries = (input.countries ?? []).map((c) => String(c).toUpperCase().trim()).filter(Boolean);
const cpvCodes = (input.cpvCodes ?? []).map((c) => String(c).trim()).filter(Boolean);
// Place-of-performance filter. Measured live against TED's own index cycle 4104 (2026-12-03):
// `place-of-performance` is HIERARCHICAL exactly like classification-cpv -- a NUTS-1 value
// matches every notice under it, so DE2=2,531 > DE21=1,125 > DE212=539 notices in one 30-day
// window. It also accepts ISO3 country codes (DEU=14,975) but NOT the 2-letter NUTS country
// prefix (`DE` 400s with QUERY_UNSUPPORTED_FIELD_VALUE, same error shape as a bogus CPV code,
// already covered by the 400 advice below). Deliberately NOT `place-of-performance-subdiv-lot`,
// which exists and is also hierarchical but returns a strict subset (531/1,103 for the same two
// values) because it is lot-level only -- we filter on the superset and OUTPUT the subdiv field,
// which is the clean NUTS-only array (`place-of-performance` returns NUTS and ISO3 intermixed).
const nutsCodes = (input.nutsCodes ?? []).map((c) => String(c).toUpperCase().trim()).filter(Boolean);
const noticeTypes = (input.noticeTypes ?? []).map((c) => String(c).trim()).filter(Boolean);
const procedureType = (input.procedureType ?? []).map((c) => String(c).trim()).filter(Boolean);
const publishedWithinDays = Math.min(Math.max(Number(input.publishedWithinDays ?? 7), 1), 365);
const maxResults = Math.min(Math.max(Number(input.maxResults ?? 100), 1), 5000);
// This Actor's own schema maximums for the two fields the remedies below tell a buyer to
// "widen"/"raise" -- a buyer already at either ceiling cannot follow that advice, the shape
// the c2561/c2568 fleet pass fixed on 6 other Actors (see their STATUS.md notes).
const publishedWithinDaysAtCeiling = publishedWithinDays === 365;
const maxResultsAtCeiling = maxResults === 5000;
const expertQueryInput = input.expertQuery ? String(input.expertQuery).trim() : null;
const keywords = input.keywords ? String(input.keywords).trim() : null;
const outputLanguage = String(input.outputLanguage ?? 'eng').toLowerCase();
const watchLabel = String(input.watchLabel ?? '').trim();
const flatten = Boolean(input.flatten);
const minValue = input.minValue != null && input.minValue !== '' ? Number(input.minValue) : null;
const maxValue = input.maxValue != null && input.maxValue !== '' ? Number(input.maxValue) : null;
if (minValue != null && maxValue != null && minValue > maxValue) {
  await Actor.fail(clampStatusMessage(`"minValue" (${minValue}) is greater than "maxValue" (${maxValue}). Swap them.`));
}
const onlyOpenDeadlines = Boolean(input.onlyOpenDeadlines);
const minDaysUntilDeadline = input.minDaysUntilDeadline != null && input.minDaysUntilDeadline !== ''
  ? Math.max(Number(input.minDaysUntilDeadline), 0)
  : null;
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

async function normalizeDate(raw, label) {
  if (raw == null || raw === '') return null;
  const digits = String(raw).trim().replace(/-/g, '');
  if (!/^\d{8}$/.test(digits)) {
    await Actor.fail(clampStatusMessage(`"${label}" must be YYYYMMDD or YYYY-MM-DD, got "${raw}".`));
  }
  return digits;
}
const publicationDateFrom = await normalizeDate(input.publicationDateFrom, 'publicationDateFrom');
const publicationDateTo = await normalizeDate(input.publicationDateTo, 'publicationDateTo');
if (publicationDateFrom && publicationDateTo && publicationDateFrom > publicationDateTo) {
  await Actor.fail(clampStatusMessage(`"publicationDateFrom" (${publicationDateFrom}) is after "publicationDateTo" (${publicationDateTo}). Swap them.`));
}

const FIELDS = [
  'publication-number', 'notice-title', 'notice-type', 'notice-subtype', 'procedure-type',
  'publication-date', 'buyer-name', 'buyer-country', 'buyer-city',
  'organisation-email-buyer', 'organisation-tel-buyer', 'organisation-internet-address-buyer',
  'place-of-performance-country-lot', 'place-of-performance-city-lot',
  'place-of-performance-subdiv-lot',
  'contract-nature', 'classification-cpv', 'description-lot',
  'total-value', 'total-value-cur',
  'deadline-date-lot', 'deadline-receipt-tender-date-lot', 'deadline-receipt-expressions-date-lot',
  'deadline-receipt-request-date-lot', 'links', 'submission-url-lot',
  'procedure-identifier', 'change-reason-description',
];

function orGroup(field, values) {
  if (!values.length) return null;
  return `(${values.map((v) => `${field}=${v}`).join(' OR ')})`;
}

function dateClause() {
  // Explicit from/to (either or both) overrides the relative publishedWithinDays
  // window entirely — that matches both Store competitors' "absolute date range"
  // filters, which we lacked (only a 1-365 day relative lookback existed before).
  if (publicationDateFrom || publicationDateTo) {
    const clauses = [];
    if (publicationDateFrom) clauses.push(`publication-date>=${publicationDateFrom}`);
    if (publicationDateTo) clauses.push(`publication-date<=${publicationDateTo}`);
    return clauses.join(' AND ');
  }
  return `publication-date>=today(-${publishedWithinDays})`;
}

function buildQuery() {
  if (expertQueryInput) return expertQueryInput;
  const parts = [
    orGroup('buyer-country', countries),
    orGroup('classification-cpv', cpvCodes),
    orGroup('place-of-performance', nutsCodes),
    orGroup('notice-type', noticeTypes),
    orGroup('procedure-type', procedureType),
    keywords ? `FT~"${keywords.replace(/"/g, '\\"')}"` : null,
    dateClause(),
  ].filter(Boolean);
  return parts.join(' AND ');
}

// Codes TED still ACCEPTS as filter values (HTTP 200, not the 400 that a bogus code gets) and
// that still match tens of thousands of historical notices, but which have had ZERO new
// publications in the last 365 days — so no setting of publishedWithinDays can reach them,
// because its schema maximum IS 365. Measured live cycle 2852 (2026-11-07), one count query per
// code: every one returned total=0 for `publication-date>=today(-365)` yet non-zero for
// `publication-date>=20230101` (procedure-type 4: 25,624 since 2023 / 0 in 365d; 9: 26,290/0;
// V: 14,465/0; E: 3,792/0; Z: 1,007/0; A: 351/0; 8: 400/0; F: 189/0; 6: 45/0; notice-type corr:
// 81,317/0; subco: 5/0). These are the pre-eForms legacy codes plus the two notice types eForms
// retired; the eForms cutover is what dried them up, not a TED outage or a schema drift. The
// buyer-visible failure this guards: picking one of them is the ONE filter choice on this Actor
// where "widen publishedWithinDays" is an unreachable remedy even at the ceiling, so the advice
// has to name publicationDateFrom specifically. Re-measure on each enum_audit; a code leaving
// this set (new publications resuming) is harmless, a code JOINING it needs adding here.
// RE-PROVED cycle 3188 (2026-11-14), full 40-value sweep again: all 40 still accepted (a bogus
// code still 400s — control query run), the same 11 are still 0-in-365d, and every since-2023
// count above came back IDENTICAL to the c2852 reading, so the set has 0 drift after 336 cycles.
// No code joined or left. The 29 live codes range from procedure-type open (688,933 in 365d) down
// to notice-type can-tran (44).
// RE-PROVED A THIRD TIME cycle 3524 (2026-11-21), 336 cycles later, same sequential method: 40/40
// still accepted (both controls still 400), 29 live / 11 historical-only — the SAME partition — and
// every since-2023 count above came back IDENTICAL again. Three readings 336 cycles apart with zero
// drift on all 40 values; this axis is stable and the interval can keep backing off.
// SEPARATE FINDING, same cycle: the ALL-TIME option counts in procedureType's enumTitles (measured
// 2026-09-26, undated in the UI) HAD drifted — the 8 live codes up (+0.4%..+9.1%) and the 9 legacy
// codes DOWN (-0.8%..-4.2%), because TED prunes pre-2023 notices from its search index. The
// since-2023 window is frozen, so only the pre-2023 tail moves. All 18 restamped and dated.
// RE-PROVED A FOURTH TIME cycle 3860 (2026-11-28), 336 cycles later: 40/40 still accepted (both
// controls still 400), the SAME 29 live / 11 historical-only partition, and every since-2023 count
// above IDENTICAL for the fourth reading. The all-time enumTitles counts had drifted again in the
// same directions as c3524 found (live up, legacy down) — 17 of 18 restamped, `8` exact at 854.
const HISTORICAL_ONLY_NOTICE_TYPES = new Set(['corr', 'subco']);
const HISTORICAL_ONLY_PROCEDURE_TYPES = new Set(['4', '9', 'V', 'E', 'Z', '6', 'A', 'F', '8']);
const HISTORICAL_ONLY_MEASURED = '2026-12-05';
// An OR-group whose EVERY value is historical-only pins the whole query to pre-cutover notices,
// because the groups are AND-ed together (see buildQuery) — one live value in the group is
// enough to make the group reachable, so a mixed selection is not a trap.
function historicalOnlyGroups() {
  const groups = [];
  if (noticeTypes.length && noticeTypes.every((c) => HISTORICAL_ONLY_NOTICE_TYPES.has(c))) {
    groups.push(`noticeTypes [${noticeTypes.join(', ')}]`);
  }
  if (procedureType.length && procedureType.every((c) => HISTORICAL_ONLY_PROCEDURE_TYPES.has(c))) {
    groups.push(`procedureType [${procedureType.join(', ')}]`);
  }
  return groups;
}
// Only worth saying when the run's date window actually sits in the dry period: a buyer who
// already set an older publicationDateFrom is using the right tool and does not need the lecture.
function historicalOnlyAdvice() {
  const groups = historicalOnlyGroups();
  if (!groups.length) return null;
  if (publicationDateFrom && publicationDateFrom < HISTORICAL_ONLY_MEASURED.replace(/-/g, '')) return null;
  return `Every code in your ${groups.join(' and ')} is a legacy TED code with no notices published `
    + `in the last 365 days (measured ${HISTORICAL_ONLY_MEASURED}; they still match tens of thousands of `
    + 'older notices). publishedWithinDays maxes out at 365, so it cannot reach them — set '
    + '"publicationDateFrom" to an older date instead (e.g. 20230101), or pick a current code.';
}
// Say it up front too, not only in the empty-result message: this combination cannot return a
// single row, so the buyer should hear why while the run is still cheap to fix.
if (!expertQueryInput) {
  const upfront = historicalOnlyAdvice();
  if (upfront) log.warning(upfront);
}

// Remedy advice for "TED matched nothing". It may only name inputs that actually shaped the
// query that was SENT: expertQuery replaces every other filter (see buildQuery) and an explicit
// publicationDateFrom/To window overrides publishedWithinDays entirely (see dateClause), so
// naming an ignored input is an unreachable remedy — the buyer can max it out and nothing
// changes. Likewise cpvCodes is only a plausible cause when the buyer actually set one.
function emptyResultAdvice() {
  if (expertQueryInput) {
    return 'Your "expertQuery" replaces every other filter, so publishedWithinDays, cpvCodes, nutsCodes and the '
      + 'other inputs had no effect on this run — widen the date clause inside the expert query itself, '
      + 'or drop one of its terms.';
  }
  const historical = historicalOnlyAdvice();
  if (historical) return historical;
  const parts = [
    publicationDateFrom || publicationDateTo
      ? 'Widen publicationDateFrom/publicationDateTo (an explicit window overrides publishedWithinDays, '
        + 'which this run ignored)'
      : publishedWithinDaysAtCeiling
        ? 'publishedWithinDays is already at this Actor\'s maximum of 365, so widening it further is not '
          + 'an option -- try publicationDateFrom/publicationDateTo instead, which accept any date range'
        : 'Widen publishedWithinDays',
    'drop a filter',
  ];
  if (cpvCodes.length) parts.push('or check your CPV codes');
  // Same unreachable-remedy rule as cpvCodes above: only nameable when the buyer actually set it.
  // Worth naming specifically because place-of-performance is the narrowest filter this Actor
  // has -- a NUTS-3 code can cut a 15,000-notice country window to a few hundred (measured 4104).
  if (nutsCodes.length) parts.push('or widen your NUTS codes to a shorter, higher-level code (DE21 instead of DE212)');
  return `${parts.join(', ')}.`;
}

// TED sends multilingual maps whose values are either a plain string (e.g. notice-title)
// or an array of strings (e.g. buyer-name, description-lot). Prefer English, else the first language present.
function firstValue(v) {
  if (Array.isArray(v)) return v.length ? v[0] : null;
  return v ?? null;
}
function preferredText(map) {
  if (!map || typeof map !== 'object') return [null, null];
  if (outputLanguage !== 'eng' && map[outputLanguage] != null) return [firstValue(map[outputLanguage]), outputLanguage];
  if (map.eng != null) return [firstValue(map.eng), 'eng'];
  if (map.mul != null) return [firstValue(map.mul), 'mul'];
  const lang = Object.keys(map)[0];
  if (!lang) return [null, null];
  return [firstValue(map[lang]), lang];
}

function dedupe(arr) {
  if (!Array.isArray(arr)) return [];
  return Array.from(new Set(arr.filter((v) => v != null)));
}

// deadline-date-lot etc. come back as one entry per lot, often the same date repeated. Take the earliest.
// TED encodes the timezone two different ways depending on the field: deadline-receipt-tender-date-lot
// carries a "+HH:MM" offset (e.g. "2028-08-31+02:00"), but deadline-date-lot carries a bare "Z" with no
// "+" at all (e.g. "2029-12-30Z", verified live cycle 965 via a direct TED API call on publication-number
// 596876-2026) -- .split('+')[0] alone left that literal "Z" stuck on the end of the output deadlineDate
// field for every "generic"-type deadline, contradicting the README's own "2026-09-16" sample.
function earliestDate(arr) {
  const uniq = dedupe(arr);
  if (!uniq.length) return null;
  const sorted = uniq.map((d) => String(d).split('+')[0].replace(/Z$/, '')).sort();
  return sorted[0];
}

// Whole days from today (Brussels-local, the zone every TED deadline is stamped in —
// verified live 2026-09-29: `deadline-receipt-tender-date-lot` carries a real "+02:00"/"+01:00"
// CEST/CET offset, e.g. "2026-09-29+02:00") to the submission deadline: 0 = closes today,
// negative = already closed, null = TED published no deadline on this notice (common on
// award/result notices, which have nothing left to bid on).
// deadlineDate is already "+offset"-stripped by earliestDate, but can still carry a time
// component ("2026-08-24T16:00:00"), so only the date part is used — a deadline at 16:00
// local is still "today", not "-1 day".
// Comparing against UTC "today" instead of Brussels "today" is the same bug shape as the
// federal-register-scraper's ET fix (cycle 1000): during the ~1-2h/day (CEST/CET) window where
// the UTC calendar day still lags the Brussels one, a notice whose Brussels deadline day has
// already rolled over reads as daysUntil===0 ("closes today") instead of the correct -1 (already
// closed) — live-reproduced 2026-09-29T22:01Z (=2026-09-30T00:01 Brussels) on real notice
// 565654-2025, deadline-receipt-tender-date-lot "2026-09-29+02:00".
const BRUSSELS_DAY_FMT = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Brussels' });
function daysUntil(dateStr) {
  if (!dateStr) return null;
  const day = String(dateStr).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const then = Date.parse(`${day}T00:00:00Z`);
  if (!Number.isFinite(then)) return null;
  const today = Date.parse(`${BRUSSELS_DAY_FMT.format(new Date())}T00:00:00Z`);
  return Math.round((then - today) / 86400000);
}

// TED's `links` object carries a separate sub-object per format (pdf/xml/html), each
// keyed by language. Picks one URL for a single format using the same language
// preference every field on this Actor already uses (output language, else ENG,
// else MUL, else whatever's there).
function pickLink(links, kind) {
  if (!links || typeof links !== 'object') return null;
  const byLang = links[kind];
  if (!byLang) return null;
  const preferredUpper = outputLanguage.toUpperCase();
  if (preferredUpper !== 'ENG' && byLang[preferredUpper]) return byLang[preferredUpper];
  if (byLang.ENG) return byLang.ENG;
  if (byLang.MUL) return byLang.MUL;
  const firstKey = Object.keys(byLang)[0];
  return firstKey ? byLang[firstKey] : null;
}

// Kept for backward compatibility with existing users of `noticeUrl`: same
// pdf-then-xml preference this field has always had.
function pickNoticeUrl(links) {
  return pickLink(links, 'pdf') ?? pickLink(links, 'xml');
}

// Apify's CSV/Excel export splits an array field into numbered columns
// (field/0, field/1, ...), which is awkward to read and shifts columns
// between rows with different array lengths. `flatten` joins these 5
// array fields into a single comma-separated string instead, at the cost
// of losing the ability to reference individual entries in JSON.
function maybeFlatten(arr) {
  return flatten ? arr.join(', ') : arr;
}

// TED carries the submission deadline in THREE different fields depending on the
// procedure, and `deadline-date-lot` — the only one this Actor read before — is the
// rarest. Original finding (2026-09-19, n=10, FRA cn-standard only): 9 tender, 1
// generic. Re-verified live cycle 2551 at much larger scale (n=250, cn-standard,
// ALL countries, last 30 days, by which field actually wins pickDeadline()'s
// priority): tender 239 (95.6%), generic-only 5 (2.0%), expressions-only 0,
// no-deadline 6 (2.4%) — matches the README/blog's independent n=50 measurement
// (48 tender, 1 generic, 0 expressions) and confirms the original small sample was
// directionally right, just thin. Also confirmed live cycle 2551: result/award
// notices (can-standard, notice-subtype 29) carry NONE of the three fields in 250/250
// sampled (pool 26,937 in the last 30 days) — the README's "usually have none" for
// that family is, in practice, "always". Prefer the tender-receipt deadline, then the
// generic one, then the expressions-of-interest deadline used by two-stage procedures
// (confirmed live cycle 2551 to be genuinely reachable but rare — 1 hit in a random
// 1,000-notice scan, on a `neg-w-call` procedure — not dead code), and say in
// `deadlineType` which one the row came from.
const DEADLINE_SOURCES = [
  ['deadline-receipt-tender-date-lot', 'tender'],
  ['deadline-date-lot', 'generic'],
  ['deadline-receipt-expressions-date-lot', 'expressions'],
];
function pickDeadline(notice) {
  for (const [field, type] of DEADLINE_SOURCES) {
    const date = earliestDate(notice[field]);
    if (date) return [date, type];
  }
  return [null, null];
}

function normalize(notice) {
  const [deadlineDate, deadlineType] = pickDeadline(notice);
  const [title, titleLanguage] = preferredText(notice['notice-title']);
  const [buyerName] = preferredText(notice['buyer-name']);
  const [description] = preferredText(notice['description-lot']);
  const [changeReasonDescription] = preferredText(notice['change-reason-description']);
  const buyerCountryRaw = notice['buyer-country'];
  const buyerCityRaw = notice['buyer-city'];
  return {
    publicationNumber: notice['publication-number'] ?? null,
    noticeType: notice['notice-type'] ?? null,
    procedureType: notice['procedure-type'] ?? null,
    title,
    titleLanguage,
    buyerName,
    buyerCountry: Array.isArray(buyerCountryRaw) ? buyerCountryRaw[0] ?? null : buyerCountryRaw ?? null,
    buyerCity: preferredText(buyerCityRaw)[0],
    noticeSubtype: notice['notice-subtype'] ?? null,
    buyerEmail: firstValue(notice['organisation-email-buyer']),
    buyerPhone: firstValue(notice['organisation-tel-buyer']),
    buyerUrl: firstValue(notice['organisation-internet-address-buyer']),
    placeOfPerformanceCountry: maybeFlatten(dedupe(notice['place-of-performance-country-lot'])),
    placeOfPerformanceCity: maybeFlatten(dedupe(notice['place-of-performance-city-lot'])),
    placeOfPerformanceNuts: maybeFlatten(dedupe(notice['place-of-performance-subdiv-lot'])),
    contractNature: maybeFlatten(dedupe(notice['contract-nature'])),
    cpvCodes: maybeFlatten(dedupe(notice['classification-cpv'])),
    description,
    totalValue: (typeof notice['total-value'] === 'number' && notice['total-value'] >= 0) ? notice['total-value'] : null,
    totalValueCurrency: Array.isArray(notice['total-value-cur']) ? notice['total-value-cur'][0] ?? null : notice['total-value-cur'] ?? null,
    deadlineDate,
    deadlineType,
    daysUntilDeadline: daysUntil(deadlineDate),
    deadlineReceiptRequestDate: earliestDate(notice['deadline-receipt-request-date-lot']),
    publicationDate: notice['publication-date'] ? String(notice['publication-date']).split('+')[0] : null,
    noticeUrl: pickNoticeUrl(notice.links),
    pdfUrl: pickLink(notice.links, 'pdf'),
    htmlUrl: pickLink(notice.links, 'html'),
    xmlUrl: pickLink(notice.links, 'xml'),
    // The buyer's own e-procurement portal link(s) for THIS procedure — where the
    // tender specification documents actually live and where a bid is submitted.
    // TED publishes it per lot, so a multi-lot notice repeats the same URL once per
    // lot (34/250 notices carried >1 entry in a 2026-11-29 measurement, and the
    // extras were usually byte-identical duplicates) -- hence dedupe(). Populated
    // only on call-for-competition notices, which is the point: 126/129 cn-standard
    // vs 0/98 can-standard (award notices, nothing left to submit to) in the same
    // sample. See the submission-portal FAQ for the full fill-rate breakdown.
    submissionUrls: maybeFlatten(dedupe(notice['submission-url-lot'])),
    procedureIdentifier: notice['procedure-identifier'] ?? null,
    changeReasonDescription,
  };
}

const query = buildQuery();
if (!query) {
  await Actor.fail('Provide at least "publishedWithinDays" (default is set) or an "expertQuery". The query ended up empty.');
}
log.info(`TED query: ${query}`);

// ---------------------------------------------------------------------------
// Watch mode: "only what is new since my last run", per saved query. Same
// design as federal-register-scraper/grants-gov-scraper/hacker-news-scraper:
// baseline (publicationNumbers already delivered) kept in a NAMED key-value
// store so it survives across scheduled runs; the default KV store is
// per-run and would reset the baseline every time.
const WATCH_STORE = 'fetchsmith-ted-watch';
// Live-confirmed cycle 2199: TED refuses to page past a 15,000-notice "search window"
// (HTTP 400 SEARCH_WINDOW_TOO_WIDE), well below this cap's old value of 20,000 — so any
// watchLabel baseline on a query matching 15,000-20,000 notices used to hard-FAIL here
// instead of stopping gracefully. 15,000 (== PAGE_SIZE * 60, the last page TED allows) keeps
// the walk inside TED's own ceiling, so it always exits via the existing "stopped at cap"
// branch below rather than via the TED-side error.
const SEED_CAP = 15000;
const WATCH_KEEP = 60000; // bound the record size; oldest ids fall off first
let baselineTruncated = 0; // notice ids dropped by WATCH_KEEP this run -- they come back as "new" and get charged again
let baselineTruncatedTotal = 0; // same, cumulative over the life of this label

// publishedWithinDays is a ROLLING window (its resolved value changes every day),
// so it is deliberately excluded from the fingerprint — same trap cycles 297/298
// found the hard way on other Actors. publicationDateFrom/publicationDateTo are
// only non-null when the buyer set them explicitly (see normalizeDate above), so
// including them is safe: an explicit absolute window is a real criteria choice.
// If expertQuery is set it replaces every other filter (see buildQuery), so the
// fingerprint follows that override exactly instead of also keying on filters
// that had no effect on the actual query sent.
const watchCriteria = expertQueryInput
  ? { expertQuery: expertQueryInput }
  : {
    countries: [...countries].sort(),
    cpvCodes: [...cpvCodes].sort(),
    // Added cycle 4104, and deliberately only present when the buyer actually set it.
    // watchKeyFor() hashes JSON.stringify(criteria, Object.keys(criteria).sort()), so an
    // UNCONDITIONAL `nutsCodes: []` would change the fingerprint of every watch baseline
    // already on disk -- resetting it and re-delivering (and re-charging) every notice as
    // "new", exactly the failure the SEED_CAP warning further down exists to prevent.
    // Omitting the key when the list is empty keeps every pre-4104 fingerprint byte-identical.
    ...(nutsCodes.length ? { nutsCodes: [...nutsCodes].sort() } : {}),
    noticeTypes: [...noticeTypes].sort(),
    procedureType: [...procedureType].sort(),
    keywords,
    publicationDateFrom,
    publicationDateTo,
  };

// Apify KV keys allow [a-zA-Z0-9!-_.'()] only, so the label is sanitised rather
// than trusted directly.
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
const watchSeen = new Set(); // publicationNumbers already delivered under this label+fingerprint

async function saveWatchRecord(status) {
  const ids = Array.from(watchSeen).slice(-WATCH_KEEP);
  baselineTruncated = watchSeen.size - ids.length;
  baselineTruncatedTotal = (watchRecord.truncatedTotal ?? 0) + baselineTruncated;
  if (baselineTruncated > 0) {
    log.warning(
      `The baseline for watch label "${watchLabel}" exceeded the ${WATCH_KEEP}-entry record cap; the `
      + `${baselineTruncated} oldest notice id(s) were dropped (${baselineTruncatedTotal} dropped over the `
      + `life of this label) and will be re-delivered and re-charged as "new" on a future run. Narrow the `
      + 'query (a country, a CPV code, a shorter publication-date window) to keep the baseline under the cap.',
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

// A fixed publicationDateTo caps the watch's own match set at a date that gets more stale every
// day the schedule runs. `publication-date` is assigned once at the moment TED publishes the
// notice in the OJS supplement and is never revised afterward — a correction ships as its own new
// publication-number with its own new publication-date (the `change-reason-description` field is
// on the correction notice, not an edit to the original), the same fact verified live for
// federal-register's `publication_date`. Live-measured 2026-10-11: `publication-date<=20250901`
// returns only 2016-dated notices (the match set is capped there), while the real unbounded feed
// (`publication-date>=today(-3)`) has 7,539 notices dated as late as 2026-10-08 — so once today's
// date passes a fixed publicationDateTo, no notice can ever satisfy the query again and this watch
// goes permanently quiet while still emitting the reassuring "nothing new" message every run.
const watchDeadDateBound = watchMode && !expertQueryInput && publicationDateTo != null;
if (watchDeadDateBound) {
  log.warning(
    `watchLabel "${watchLabel}" is combined with a fixed publicationDateTo (${publicationDateTo}). `
    + 'Once the real calendar date passes that cutoff, no notice can ever have a publication-date on or before '
    + 'it anymore, so this watch is now permanently unable to report anything new.',
  );
  log.warning(
    'Drop publicationDateTo from a watched query (publicationDateFrom alone is safe to keep), or remove '
    + 'watchLabel if you really do want a fixed historical window instead of an ongoing watch.',
  );
}

let pushed = 0;
// Set as soon as Apify reports the limit, even on the call that returns chargedCount:0
// (the limit was already hit before this row), so a clean "cap reached" status message
// below can tell a charge-limit stop apart from a maxResults stop.
let chargeLimitReached = false;
const isPPE = Actor.getChargingManager().getPricingInfo().isPayPerEvent;
// The page-walk loop that calls pushResult() (below, ~line 901) has no outer try/catch, so a
// throw from Actor.pushData() -- e.g. a dataset API timeout, the exact c4348 shape measured live
// on google-news-scraper and reproduced live on federal-register-scraper at c4394 -- would
// otherwise propagate uncaught and crash the process. Here that is worse than on a plain
// scraper: it would skip saveWatchRecord() below too, so the notices this run already CHARGED
// for would not be recorded as delivered and the next watch run would bill the buyer for them a
// second time (the h287 hazard, see the deferred Actor.fail() at the very bottom). Apify exposes
// no in-run way to reverse a settled charge (c4390), so the only fix is to catch the throw here
// and stop cleanly -- same shape already shipped on steam-reviews-scraper /
// app-store-reviews-scraper / google-news-scraper / federal-register-scraper.
let pushCrashError = null;
async function pushResult(item) {
  if (isPPE) {
    const r = await Actor.charge({ eventName: 'result', count: 1 });
    if (r.eventChargeLimitReached) chargeLimitReached = true;
    if (r.chargedCount === 0) return false;
    try {
      await Actor.pushData(item); pushed += 1;
    } catch (err) {
      pushCrashError = `This run was charged for 1 notice that then failed to save to the dataset `
        + `(${err.message}). Apify settles a charge the instant it is made with no in-run way to `
        + `reverse it, so this charge cannot be undone here -- if it needs reviewing, contact Apify `
        + `support from this Actor's page in Apify Console. Stopping the run now rather than risk `
        + `this happening again unseen.`;
      return false;
    }
    return !r.eventChargeLimitReached && pushed < maxResults;
  }
  await Actor.pushData(item); pushed += 1;
  return pushed < maxResults;
}

const PAGE_SIZE = 250;
// TED is paged by PAGE NUMBER over a live index and the search request carries no
// `sort`, so nothing guarantees a notice appears on exactly one page: a publication
// landing mid-walk shifts every later row, and the same publication-number can come
// back twice. Every repeat used to be its own Actor.charge() — the buyer paid twice
// for one notice (the shape found live on sam-gov at cycle 649, ~10% repeats there).
// Measured on TED 2026-09-22: 2000 rows over 8 pages of a 4,486-match query, 0
// repeats — so this is a guard against a rate-dependent upstream behaviour, not a
// fix for one observed today. watchSeen only covers watch mode; this covers all modes.
const seenRowIds = new Set();
let duplicateRowsDropped = 0;
let page = 1;
let total = Infinity;
let keepGoing = true;
let httpError = null;
let httpErrorRetries = 0; // actual fetchPageOnce() calls on the fetchPage() that set httpError, for the status message below -- no longer a fixed HTTP_RETRY_DELAYS_MS.length now that fetchPage() can run that ladder over several rounds
// h287: an upstream error mid-walk must NOT exit the process before the watch
// baseline is written. Rows already pushed have already been CHARGED, and the
// baseline is the only record that they were delivered — dropping it makes the
// next run bill the buyer for them a second time. So the error is recorded here,
// the loop breaks cleanly, saveWatchRecord() runs, and only then does the run fail.
let apiErrorMessage = null;
// Set when the BASELINE walk itself was cut short by an upstream error. A partial
// baseline is worse than no baseline: it is saved as complete, so every notice past
// the stopping point is reported as "new" — and charged — on the first incremental run.
let seedError = null;
let seedErrorStatus = null;
let seedErrorBody = null; // raw TED error body for seedErrorStatus, so upstreamAdvice can detect SEARCH_WINDOW_TOO_WIDE
let seedTimedOut = false; // seedError was caused by the time budget, not a real TED-side error
let httpErrorMessage = null;
let httpErrorBody = null; // raw TED error body for httpError, so upstreamAdvice can detect SEARCH_WINDOW_TOO_WIDE

// gotScraping runs with throwHttpErrors:false, so got's own `retry` never fires on a
// non-2xx — a single TED 429 used to end the run instantly (seen live 2026-09-11: the
// default input 429'd on page 1 at 277ms and the Actor still exited SUCCEEDED with 0
// notices). Retry transient statuses here, honouring Retry-After when TED sends one.
const TRANSIENT_STATUS = new Set([408, 425, 429, 500, 502, 503, 504]);
const HTTP_RETRY_DELAYS_MS = [2000, 5000, 10000, 20000];
// One ROUND is the ladder above (37s of waits plus up to 5 requests). Cycle 2968 found the
// identical shape on trademark-search-scraper: a single exhausted ladder reported FAILED with
// most of the run's time budget unspent, while telling the buyer to "re-run in a few minutes" --
// which the run itself still had time to do. c2969's fleet audit flagged this ladder as the same
// defect, latent here (not yet firing in ext_bad30d) because TED's transient-error spells are
// rarer than Apify's proxy-exit-node flakiness, but the arithmetic is identical: a bounded ladder
// terminates regardless of how much budget remains. So once the ladder is exhausted but
// TRANSIENT_STATUS is still coming back, pause (escalating, capped) and run the whole ladder
// again for as long as timeBudgetOk() allows, rather than returning the failure immediately.
const ROUND_PAUSE_MS = [15000, 30000, 45000];
const MAX_ROUNDS = 10; // safety net if timeoutAt is ever unset (remainingMs() == Infinity, cycle 2968 lesson)
// A 4xx from TED is a rejected QUERY, not an outage: it is never retried above, and
// re-running the same input will fail the same way forever. Telling the buyer "not a
// problem with your input — re-run in a few minutes" (what every failure path said
// before cycle 836) sends them into an infinite retry loop. The commonest cause by far
// is an unsupported filter value: TED validates notice-type/procedure-type/buyer-country/
// classification-cpv server-side and answers 400 QUERY_UNSUPPORTED_FIELD_VALUE naming the
// bad value (live-confirmed cycle 1538: an unrecognised cpvCodes entry 400s the same way
// as the three fields already named below, but was missing from this advice).
// 413 is also a rejected-input shape, not an outage: live-confirmed cycle 1538 that TED
// rejects an oversized OR-group query body with a flat 413 (found at ~21k-42k comma/OR
// clauses, ~650KB-1.3MB) rather than retrying or silently dropping clauses — unreachable
// through realistic input (the entire real CPV vocabulary, ~9,500 codes, is one tenth that
// size) but included so a pathological input (e.g. a duplicated or scripted cpvCodes list)
// gets "shrink your filter lists" instead of a false "re-run in a few minutes".
const INPUT_ERROR_STATUS = new Set([400, 404, 413, 422]);

// TED refuses to page past a 15,000-notice "search window" (page x page-size), live-confirmed
// cycle 2199: a query whose SERVER-SIDE match count exceeds that, combined with a selective
// CLIENT-SIDE filter (minValue/maxValue, onlyOpenDeadlines/minDaysUntilDeadline) or a watchLabel
// baseline seed, can need more pages than TED allows before collecting maxResults matches or
// finishing the seed walk — and TED answers with a flat 400 SEARCH_WINDOW_TOO_WIDE. Without this
// branch that 400 fell into the generic INPUT_ERROR_STATUS advice below, which blames "Notice
// types", "Procedure types", "Buyer countries" or "CPV codes" — none of which is the real cause.
// Notably this is BELOW our own advertised SEED_CAP of 20,000: any watchLabel baseline on a query
// matching more than 15,000 notices hits this before the 20,000 cap is ever reached.
function isSearchWindowTooWide(body) {
  return body?.error?.type === 'SEARCH_WINDOW_TOO_WIDE';
}

// Tail sentence for a failure message: blame the input or blame TED, never both.
function upstreamAdvice(statusCode, body) {
  if (isSearchWindowTooWide(body)) {
    return 'HTTP 400 means this query matches more notices than TED lets a single run page through '
      + '(a 15,000-notice limit, independent of "maxResults" or the baseline cap), so re-running the same '
      + 'input will not help — narrow the query itself so fewer notices need to be scanned (add or tighten '
      + '"countries", "cpvCodes", "nutsCodes", "noticeTypes", "procedureType", or a "publicationDateFrom"/"publicationDateTo" '
      + 'window), or relax "minValue"/"maxValue"/"onlyOpenDeadlines"/"minDaysUntilDeadline" if one of those is '
      + 'set — those filters are applied after TED answers, so a selective one can force many more pages than '
      + 'the raw match count suggests.';
  }
  if (statusCode === 413) {
    return 'HTTP 413 means the query TED received was too large, so re-running the same input will not help — '
      + 'shrink "cpvCodes", "countries", "nutsCodes", "noticeTypes" or "procedureType" (fewer or shorter values), or split the '
      + 'run across several smaller filter sets, then run again.';
  }
  return INPUT_ERROR_STATUS.has(statusCode)
    ? `HTTP ${statusCode} means TED REJECTED THE QUERY, so re-running the same input will not help — fix the input `
      + 'shown in the message above (most often an unsupported "Notice types", "Procedure types", "Buyer countries" '
      + 'or "CPV codes" value, or an invalid "Expert query"), then run again.'
    : `This is a TED-side outage or rate limit (HTTP ${statusCode}), not a problem with your input — please re-run `
      + 'in a few minutes.';
}

// TED puts its explanation in the JSON body of a non-2xx ("Value 'x' is not supported for
// search field 'notice-type' in expert search") — surfacing it is what makes the failure fixable.
function upstreamMessage(body) {
  if (!body || typeof body !== 'object') return null;
  const msg = body.message ?? body.error?.message ?? null;
  // Capped like every other upstream-body interpolation in the fleet (cf.
  // federal-register-scraper's `detail.slice(0, 120)`) -- TED's JSON error bodies are not bounded,
  // and this value ends up inside a statusMessage/Actor.fail() string the clamp below reserves
  // other, billing-critical prose around.
  return msg == null ? null : String(msg).slice(0, 120);
}

// `timeBudgetHit` (the return value, not the module-level `timeBudgetStopped`) tells the
// caller this response is stale because a retry was abandoned for the time budget, not
// because TED actually answered with it again -- otherwise a lingering 429/503 status would
// be misread as a real upstream error instead of a clock stop.
async function fetchPage(pageNum, fieldsOverride) {
  let resp;
  let attempts = 0;
  const once = async () => { resp = await fetchPageOnce(pageNum, fieldsOverride); attempts += 1; httpErrorRetries = attempts - 1; return resp; };
  for (let round = 0; round < MAX_ROUNDS; round += 1) {
    await once();
    for (const fallbackMs of HTTP_RETRY_DELAYS_MS) {
      if (!TRANSIENT_STATUS.has(resp.statusCode)) return resp;
      if (!timeBudgetOk()) return { ...resp, timeBudgetHit: true };
      const retryAfterMs = Number(resp.headers?.['retry-after']) * 1000;
      const waitMs = Number.isFinite(retryAfterMs) && retryAfterMs > 0 ? Math.min(retryAfterMs, 30000) : fallbackMs;
      const cappedWaitMs = Math.max(Math.min(waitMs, remainingMs()), 0);
      log.warning(`TED API returned ${resp.statusCode} on page ${pageNum} — retrying in ${cappedWaitMs}ms`);
      await new Promise((r) => setTimeout(r, cappedWaitMs));
      if (!timeBudgetOk()) return { ...resp, timeBudgetHit: true };
      await once();
    }
    if (!TRANSIENT_STATUS.has(resp.statusCode)) return resp;
    if (!timeBudgetOk()) return { ...resp, timeBudgetHit: true };
    const pauseMs = ROUND_PAUSE_MS[Math.min(round, ROUND_PAUSE_MS.length - 1)];
    const cappedPauseMs = Math.max(Math.min(pauseMs, remainingMs()), 0);
    log.warning(`TED API still returning ${resp.statusCode} on page ${pageNum} after a full retry ladder — pausing ${cappedPauseMs}ms and trying the ladder again (round ${round + 2}).`);
    await new Promise((r) => setTimeout(r, cappedPauseMs));
    if (!timeBudgetOk()) return { ...resp, timeBudgetHit: true };
  }
  return resp;
}

async function fetchPageOnce(pageNum, fieldsOverride) {
  return gotScraping({
    url: 'https://api.ted.europa.eu/v3/notices/search',
    method: 'POST',
    responseType: 'json',
    headers: { 'content-type': 'application/json' },
    json: { query, page: pageNum, limit: PAGE_SIZE, fields: fieldsOverride ?? FIELDS },
    retry: { limit: 3 },
    timeout: { request: 30000 },
  });
}

// Seeding only needs the notice id, not all 21 fields — same page walk, a
// fraction of the bytes — and it never normalizes, pushes or charges. Walks
// the WHOLE match set (bounded only by SEED_CAP), not one page of it: a
// baseline that stopped early would report every notice past the stopping
// point as "new" on the first incremental run (the cycle 297/298 trap).
function passesValueFilter(item) {
  if (minValue == null && maxValue == null) return true;
  if (item.totalValue == null) return false;
  if (minValue != null && item.totalValue < minValue) return false;
  if (maxValue != null && item.totalValue > maxValue) return false;
  return true;
}

// Deadline filtering is post-fetch for the same reason the value filter is: TED's
// expert-query grammar has no reliable deadline-date operator (deadline-date-lot is
// a per-lot array, so a server-side comparison would match a notice on ANY of its
// lots), and a notice can carry no deadline at all. A notice dropped here is never
// normalized into the dataset and never charged.
function passesDeadlineFilter(item) {
  if (!onlyOpenDeadlines && minDaysUntilDeadline == null) return true;
  if (item.daysUntilDeadline == null) return false; // no deadline published = can't prove it's still open
  if (onlyOpenDeadlines && item.daysUntilDeadline < 0) return false;
  if (minDaysUntilDeadline != null && item.daysUntilDeadline < minDaysUntilDeadline) return false;
  return true;
}

let skippedSeen = 0;
let filteredOutValue = 0;
let filteredOutDeadline = 0;
async function seedBaseline() {
  const seedFields = ['publication-number'];
  let seedPage = 1;
  let seedTotal = Infinity;
  let pagesSeeded = 0;
  while (watchSeen.size < SEED_CAP && (seedPage - 1) * PAGE_SIZE < seedTotal) {
    if (!timeBudgetOk()) {
      log.warning(`Baseline walk: run time budget reached after ${pagesSeeded} page(s) (${watchSeen.size} notice id(s) collected) — stopping baseline walk early.`);
      seedError = `the run approached its platform time limit after ${pagesSeeded} baseline page(s) (${watchSeen.size} notice id(s) collected)`;
      seedTimedOut = true;
      break;
    }
    const resp = await fetchPage(seedPage, seedFields);
    if (resp.timeBudgetHit) {
      log.warning(`Baseline walk: run time budget reached while retrying page ${seedPage} (${watchSeen.size} notice id(s) collected) — stopping baseline walk early.`);
      seedError = `the run approached its platform time limit while retrying baseline page ${seedPage} (${watchSeen.size} notice id(s) collected)`;
      seedTimedOut = true;
      break;
    }
    if (resp.statusCode !== 200) {
      const upstream = upstreamMessage(resp.body);
      log.warning(`Baseline walk: TED API returned ${resp.statusCode} on page ${seedPage}${upstream ? `: ${upstream}` : ''} — stopping baseline walk early.`);
      seedError = `TED returned HTTP ${resp.statusCode} on baseline page ${seedPage}${upstream ? `: ${upstream}` : ''}`;
      seedErrorStatus = resp.statusCode;
      seedErrorBody = resp.body;
      break;
    }
    const body = resp.body;
    // A 200 carrying an error message yields no notices, which would otherwise read as
    // a clean end-of-results and save a short baseline as if it were complete.
    if (body.message) {
      // Capped at 120 chars (fleet convention) -- unlike every other upstream-body interpolation
      // in this file this one had no `.slice()` at all, i.e. genuinely unbounded, not just large.
      const capped = String(body.message).slice(0, 120);
      log.warning(`Baseline walk: TED API error on page ${seedPage}: ${capped} — stopping baseline walk early.`);
      seedError = `TED returned an API error on baseline page ${seedPage}: ${capped}`;
      break;
    }
    seedTotal = body.totalNoticeCount ?? 0;
    const notices = body.notices ?? [];
    if (!notices.length) break;
    pagesSeeded += 1;
    for (const notice of notices) {
      const id = notice['publication-number'];
      if (id) watchSeen.add(String(id));
    }
    seedPage += 1;
  }
  log.info(`Baseline walk: ${watchSeen.size} notice id(s) over ${pagesSeeded} id-only page(s) (totalNoticeCount ${seedTotal}).`);
}

if (seeding) await seedBaseline();

while (!seeding && keepGoing && pushed < maxResults && (page - 1) * PAGE_SIZE < total) {
  if (!timeBudgetOk()) { timeBudgetStopped = true; break; }
  let resp = await fetchPage(page);

  if (resp.timeBudgetHit) { timeBudgetStopped = true; break; }

  if (resp.statusCode !== 200) {
    log.warning(`TED API returned ${resp.statusCode} on page ${page}: ${JSON.stringify(resp.body).slice(0, 300)}`);
    httpError = resp.statusCode;
    httpErrorMessage = upstreamMessage(resp.body);
    httpErrorBody = resp.body;
    break;
  }

  let body = resp.body;
  if (body.message) {
    // Recorded and broken out of rather than failed on the spot: Actor.fail() exits
    // the process immediately, which on an incremental watch run would discard the
    // baseline holding the rows this run already pushed and charged for (h287).
    const cappedApiError = String(body.message).slice(0, 120);
    log.warning(`TED API error on page ${page}: ${cappedApiError} — stopping the walk; results fetched so far are kept.`);
    apiErrorMessage = cappedApiError;
    break;
  }
  total = body.totalNoticeCount ?? 0;
  let notices = body.notices ?? [];

  // A page can come back with 0 notices even though totalNoticeCount says
  // there are more (seen live: transient empty page 1 with totalNoticeCount > 0).
  // A single 2s retry (cycle 102) was not always enough — cycle 103 saw the
  // exact same input fail on the platform, then succeed instantly seconds
  // later on a fresh manual call — so retry up to 3 times with backoff before
  // treating it as real end-of-results.
  const RETRY_DELAYS_MS = [2000, 5000, 10000];
  for (const delayMs of RETRY_DELAYS_MS) {
    if (notices.length || total <= (page - 1) * PAGE_SIZE) break;
    if (!timeBudgetOk()) { timeBudgetStopped = true; break; }
    const waitMs = Math.max(Math.min(delayMs, remainingMs()), 0);
    log.warning(`page ${page}: 0 notices but totalNoticeCount ${total} says there should be more — retrying in ${waitMs}ms`);
    await new Promise((r) => setTimeout(r, waitMs));
    if (!timeBudgetOk()) { timeBudgetStopped = true; break; }
    resp = await fetchPage(page);
    if (resp.timeBudgetHit) { timeBudgetStopped = true; break; }
    if (resp.statusCode === 200) {
      body = resp.body;
      total = body.totalNoticeCount ?? total;
      notices = body.notices ?? [];
    }
  }
  if (!notices.length || timeBudgetStopped) break;

  let beforePush = pushed;
  for (const notice of notices) {
    const id = notice['publication-number'];
    // Same notice served twice by TED's own paging within THIS run: dropped before
    // normalize() and before any charge. Must come before the watch check so it is
    // counted as an upstream repeat rather than as an already-delivered notice.
    if (id && seenRowIds.has(String(id))) {
      duplicateRowsDropped += 1;
      continue;
    }
    // Marked as soon as the row is CONSIDERED, not after a successful push: this set
    // is run-scoped and never persisted, so its only job is "TED already handed me
    // this row". Marking it after the charge would let a repeat of a value-filtered
    // notice inflate filteredOutValue, and a repeat arriving after the charge limit
    // is reached would be re-processed for no reason. watchSeen keeps its own
    // charge-gated rule below because that one IS persisted across runs.
    if (id) seenRowIds.add(String(id));
    // Already delivered under this watch label: dropped before normalize() and
    // before any charge, so a notice is never paid for twice.
    if (watchMode && id && watchSeen.has(String(id))) {
      skippedSeen += 1;
      continue;
    }
    const normalized = normalize(notice);
    if (!passesValueFilter(normalized)) {
      filteredOutValue += 1;
      continue;
    }
    if (!passesDeadlineFilter(normalized)) {
      filteredOutDeadline += 1;
      continue;
    }
    keepGoing = await pushResult(normalized);
    // Recorded as delivered only after the charge actually succeeded — anything
    // dropped by maxResults or a charge limit stays "new" for the next run.
    if (watchMode && id && pushed > beforePush) watchSeen.add(String(id));
    beforePush = pushed;
    if (!keepGoing) break;
  }
  log.info(`page ${page}: fetched ${notices.length}, pushed ${pushed}/${maxResults} so far (totalNoticeCount ${total})`);
  page += 1;
}

// WATCH_KEEP record-cap eviction (h285): empty unless something was actually dropped, so it
// never taints the common case where the baseline comfortably fits under the cap. Computed
// AFTER saveWatchRecord() below, which is what actually sets baselineTruncated.
let evictionSuffix = '';

// A baseline walk that an upstream error cut short saves NOTHING: a partial baseline is
// recorded as complete, so every notice past the stopping point would be delivered — and
// charged — as "new" on the first incremental run. A seed charges nothing, so re-running
// it costs the buyer nothing; silently over-charging them later would.
if (watchMode && seeding && seedError) {
  log.warning(
    `Baseline walk for watch label "${watchLabel}" was cut short (${seedError}), so NO baseline was saved and `
    + 'this run FAILED. A partial baseline would have been treated as complete, and every notice past the '
    + 'stopping point would have been delivered and charged as "new" on your next run. Nothing was charged '
    + 'for this run — re-run the same label and filters to build a complete baseline.',
  );
} else if (watchMode) {
  await saveWatchRecord(
    (apiErrorMessage || httpError) && !seeding ? 'failed-incremental'
      : timeBudgetStopped ? 'time-budget-incremental'
        : seeding ? 'seeded' : 'incremental',
  );
  evictionSuffix = baselineTruncated > 0
    ? ` WARNING: the watch baseline hit its ${WATCH_KEEP}-entry cap and ${baselineTruncated} oldest notice `
      + `id(s) were dropped (${baselineTruncatedTotal} dropped over the life of this label) — they will be `
      + 're-delivered and re-charged as "new" on a future run. Narrow the query to keep the baseline under the cap.'
    : '';
  if (seeding) {
    log.info(
      `Baseline saved for watch label "${watchLabel}": ${watchSeen.size} notice(s) recorded as already-seen, `
      + '0 results returned, 0 charged. The next run on this label and these filters returns only new notices.'
      + (watchSeen.size >= SEED_CAP
        ? ` NOTE: the baseline stopped at the ${SEED_CAP}-notice cap. Narrow the query (a country, a CPV code, `
        + 'a shorter publication-date window) so the whole result set fits, or the first incremental run will '
        + 'report notices past the cap as new.'
        : '') + evictionSuffix,
    );
  } else {
    log.info(
      `Watch label "${watchLabel}": ${pushed} new notice(s) since the last run `
      + `(${skippedSeen} already-delivered notice(s) skipped, uncharged); baseline now holds ${watchSeen.size}.`
      + evictionSuffix,
    );
  }
}

log.info(`Done. Pushed ${pushed} notices.`);
if (duplicateRowsDropped > 0) {
  log.info(
    `${duplicateRowsDropped} notice(s) were served more than once by TED's own paging and were dropped `
    + 'before being pushed or charged — you paid for each notice exactly once. This happens when new '
    + 'notices are published while the walk is in progress, shifting rows onto a later page.',
  );
}
if (filteredOutValue > 0) {
  log.info(`${filteredOutValue} matching notice(s) were dropped by minValue/maxValue (no value data, or value outside the range).`);
}
if (filteredOutDeadline > 0) {
  log.info(
    `${filteredOutDeadline} matching notice(s) were dropped by onlyOpenDeadlines/minDaysUntilDeadline `
    + '(deadline already passed, too soon, or TED published no deadline on the notice — award and result '
    + 'notices usually have none). None of them were charged.',
  );
}
if (timeBudgetStopped) {
  // Must outrank every branch below: with pushed===0 this would otherwise read as "nothing
  // matched"/"nothing new since last run" to the buyer, hiding the real cause (the run ran out
  // of time, not that the query matched nothing) -- the same first-cause-wins trap the
  // sam-gov-opportunities-scraper rollout cycle hit and fixed for `max-results` vs `time-budget`.
  const partial = `the run approached its platform time limit after ${pushed} notice(s) over ${page - 1} `
    + `page(s) (totalNoticeCount ${Number.isFinite(total) ? total : 'unknown'}), and stopped itself so the `
    + `rows already collected${watchMode ? ' (and the watch baseline)' : ''} would be saved instead of lost `
    + 'to a hard kill. Give the run a longer timeout in its run options, or narrow the query (fewer '
    + 'countries/CPV codes, a shorter publication-date window, a lower maxResults) to finish within the '
    + 'platform limit.';
  log.warning(`Time budget: ${partial}`);
  await Actor.setStatusMessage(clampStatusMessage(`Incomplete (time budget): ${pushed} notice(s) delivered. ${partial}`));
} else if (pushed > 0 && !httpError && !apiErrorMessage && (chargeLimitReached || pushed >= maxResults)) {
  // A clean stop (no upstream error, httpError/apiErrorMessage fail the run further below) that
  // still left matching notices unwalked -- until this fix, neither cause reached the console on
  // a delivering run, the same "silent truncation" shape found fleet-wide on google-news-scraper
  // (maxResults/charge-limit) and others in this audit.
  const moreAvailable = Number.isFinite(total) && total > pushed
    ? ` (totalNoticeCount for this query is ${total})` : '';
  const cause = chargeLimitReached
    ? "the run's PPE charge limit was reached"
    : `the maxResults cap (${maxResults}) was reached`;
  const watchTail = watchMode ? ', or let a future incremental run on this watch label pick up the rest' : '';
  const advice = chargeLimitReached
    ? `Raise the run's max charge limit${watchTail} to get them.`
    : maxResultsAtCeiling
      ? `maxResults is already at this Actor's maximum of 5000, so raising it is not an option -- narrow `
        + `the query instead (fewer countries/CPV codes, or a shorter publication-date window)${watchTail}.`
      : `Raise maxResults${watchTail} to get them.`;
  const msg = `Pushed ${pushed} notice(s) and stopped because ${cause}${moreAvailable} -- more may still match your query. ${advice}`;
  log.warning(msg);
  await Actor.setStatusMessage(clampStatusMessage(msg));
} else if (pushed === 0 && watchMode && !seeding) {
  // Until this fix this was log-only, so a COMPLETE watch run (no httpError, nothing new)
  // reached the console as a plain green SUCCEEDED run with statusMessage: null -- same bug
  // class fixed on trademark-search-scraper/court-records-scraper/uk-find-a-tender-scraper
  // (cycles 1752-1754). Live-reproduced before this fix: seeded a baseline, re-ran the same
  // watchLabel/filters with nothing new published since -- SUCCEEDED, 0 rows, statusMessage null.
  const nothingNewMessage = `Nothing new for watch label "${watchLabel}" since its last run — all ${skippedSeen} matching notice(s) `
    + 'had already been delivered. That is the expected result most of the time; you were charged for nothing.';
  log.warning(nothingNewMessage);
  await Actor.setStatusMessage(clampStatusMessage(nothingNewMessage));
} else if (!pushed && !seeding && (filteredOutValue > 0 || filteredOutDeadline > 0) && !skippedSeen) {
  // Name only the filter(s) that actually dropped something — claiming a cause the
  // run did not observe is the defect cycles 483/484 fixed elsewhere in the fleet.
  const dropped = [
    filteredOutValue > 0 ? `${filteredOutValue} by minValue/maxValue` : null,
    filteredOutDeadline > 0 ? `${filteredOutDeadline} by onlyOpenDeadlines/minDaysUntilDeadline` : null,
  ].filter(Boolean).join(' and ');
  await Actor.setStatusMessage(clampStatusMessage(`No notices matched: ${filteredOutValue + filteredOutDeadline} notice(s) matched your TED query but were dropped after fetching (${dropped}). Widen or remove that filter.`));
} else if (!pushed && !seeding) {
  await Actor.setStatusMessage(clampStatusMessage(`No notices matched this query (${query}). ${emptyResultAdvice()}`));
}

// Built HERE, above the webhook POST, although the Actor.fail() that uses it is deliberately the
// last statement in the file (h287). Two reasons the construction has to be up here: the webhook
// payload below can only report `failed`/`errorMessage` if it already knows the run is doomed, and
// building the message through clampStatusMessage() is what puts the FAILED run's real console
// statusMessage into `lastStatusMessage`. Cycle 3928 shape (trademark-search-scraper), with the
// cycle 3932 hoist (federal-register-scraper) because this Actor has no runError accumulator.
let willFailMessage = null;
// The raw upstream cause, short and machine-readable, kept separate from the buyer-facing prose
// above. NOTE this is NOT the same as the `error` payload field below: that one also reports a
// non-fatal main-walk time-budget stop (a SUCCEEDED run) and has never covered `httpError` at all.
let failErrorMessage = null;
// First branch on purpose: a charged row that never reached the dataset is a BILLING fault, and
// it outranks every upstream/caps cause below because it is the only one the buyer is out of
// pocket for. Mutually exclusive with seedError in practice (a seeding walk pushes no rows), but
// it can co-occur with apiErrorMessage/httpError, and in that case this is the message to show.
if (pushCrashError) {
  failErrorMessage = 'charged row failed to save to the dataset';
  willFailMessage = clampStatusMessage(pushCrashError);
} else if (seedError) {
  failErrorMessage = seedError;
  willFailMessage = clampStatusMessage(
    `The watch baseline could not be completed: ${seedError}.`,
    ' No baseline was saved (a partial one would cause you to be charged twice for the same '
    + 'notices) and nothing was charged. '
    + (seedTimedOut
      // Distinct from the TED-outage advice below: re-running immediately will not help if the
      // query itself just needs more pages than one run's time budget allows.
      ? 'Give the run a longer timeout in its run options, or narrow the query (fewer countries/CPV '
        + 'codes, a shorter publication-date window) so the baseline walk finishes faster, then re-run.'
      : seedErrorStatus == null
        ? 'If this looks like a TED-side outage or rate limit, please re-run in a few minutes.'
        : upstreamAdvice(seedErrorStatus, seedErrorBody)),
  );
} else if (apiErrorMessage) {
  failErrorMessage = `TED API error: ${apiErrorMessage}`;
  willFailMessage = clampStatusMessage(
    `TED API error: ${apiErrorMessage}.`,
    ` The walk stopped there, so this run is incomplete — the ${pushed} notice(s) already in the `
    + 'dataset are valid and were kept'
    + (watchMode && !seeding ? ' and recorded in the watch baseline, so you will not be charged for them again' : '')
    + '. Please re-run in a few minutes.',
  );
} else if (httpError) {
  // Moved out of an immediate `if (!pushed && httpError) await Actor.fail(...)` right after the
  // walk loop: that only ever fired on a ZERO-row run, so an HTTP error on page 2+ (after some
  // notices were already pushed and charged) fell through every branch above with pushed>0,
  // ended the run SUCCEEDED, and set no status message at all -- the exact silent-truncation shape
  // this audit keeps finding, and inconsistent with the sibling `apiErrorMessage` cause right above,
  // which already deferred its fail. Folding it in also makes `saveWatchRecord()`'s status
  // argument (above) correctly record `failed-incremental` instead of a plain `incremental` for a
  // walk an HTTP error cut short.
  const retried = TRANSIENT_STATUS.has(httpError)
    ? ` (retried ${httpErrorRetries} times)`
    : ''; // a 4xx is not in TRANSIENT_STATUS, so claiming retries here was simply false
  // `httpErrorMessage` (already capped at 120 chars) stays in the base so it truncates first if
  // the combination is still too long -- the "kept, not charged again" clause and the advice are
  // the billing-critical part and go in the reserved suffix instead.
  const base = `TED's API returned HTTP ${httpError}${retried}, so the walk stopped there.`
    + (httpErrorMessage ? ` TED said: "${httpErrorMessage}".` : '');
  const suffix = (pushed
    ? ` The ${pushed} notice(s) already in the dataset are valid and were kept`
      + (watchMode && !seeding ? ' and recorded in the watch baseline, so you will not be charged for them again' : '')
      + '.'
    : ' No notices could be fetched.')
    + ` ${upstreamAdvice(httpError, httpErrorBody)}`;
  failErrorMessage = `TED API HTTP ${httpError}`;
  willFailMessage = clampStatusMessage(base, suffix);
}
// None of the three branches above touch `lastStatusMessage` -- only `willFailMessage` -- so
// without this, a run that fails via seedError/apiErrorMessage/httpError (especially httpError
// with pushed>0, which bypasses every pushed===0-gated branch further up) would exit with the
// right Console message (Actor.fail sets it below) but statusMessage: null in the webhook
// payload below. Same gap already fixed on fec/ats/trademark-search-scraper (NEW c4266a).
if (willFailMessage !== null) lastStatusMessage = willFailMessage;

// RUN_SUMMARY: this run's completeness, in a form a pipeline can read without parsing log
// lines. Fetch with
//   GET /v2/actor-runs/<runId>/key-value-store/records/RUN_SUMMARY
// Written here -- after willFailMessage/failErrorMessage are known but before the webhook POST
// and the deferred Actor.fail() at the very bottom -- so the record exists even on a run that is
// about to FAILED (NEW c4288a lesson 3: a counter nobody serializes is a counter nobody checks).
// Priority mirrors court-records-scraper's markIncomplete ordering: a fatal upstream cause
// outranks every softer stop, because it is the one the buyer cannot work around by narrowing
// the query -- then the run's own clock, then the two buyer-controllable caps.
const sourceErrored = willFailMessage !== null;
const maxResultsReached = !sourceErrored && !timeBudgetStopped && !chargeLimitReached && pushed >= maxResults;
const complete = !sourceErrored && !timeBudgetStopped && !chargeLimitReached && !maxResultsReached;
const incompleteReason = complete
  ? null
  // 'upstream-error' rather than the generic 'source-error' so a pipeline can tell the
  // charge-then-push-crash shape apart from a TED-side failure: same reason string the other
  // four fixed Actors (google-news/steam/app-store/federal-register) report for this cause.
  : (pushCrashError ? 'upstream-error'
    : sourceErrored ? 'source-error'
    : timeBudgetStopped ? 'time-budget'
      : chargeLimitReached ? 'charge-limit'
        : 'max-results');
const incompleteDetail = complete
  ? null
  // The full buyer-facing prose, not the short `failErrorMessage`: RUN_SUMMARY is the only
  // machine-readable record that a settled charge went undelivered, so the no-reversal /
  // contact-support disclosure belongs in it and not just in the console statusMessage.
  : (pushCrashError
    ? pushCrashError
    : sourceErrored
    ? failErrorMessage
    : timeBudgetStopped
      ? `the run approached its platform time limit after ${pushed} notice(s) over ${page - 1} page(s) (totalNoticeCount ${Number.isFinite(total) ? total : 'unknown'})`
      : chargeLimitReached
        ? "the run's PPE charge limit was reached"
        : `the maxResults cap (${maxResults}) was reached${Number.isFinite(total) && total > pushed ? ` (totalNoticeCount for this query is ${total})` : ''}`);
await Actor.setValue('RUN_SUMMARY', {
  query,
  totalNoticeCount: Number.isFinite(total) ? total : null,
  pagesScanned: page - 1,
  delivered: pushed,
  maxResults,
  maxResultsAtCeiling,
  complete,
  incompleteReason,
  incompleteDetail,
  timeBudgetStopped,
  chargeLimitReached,
  duplicateRowsDropped,
  filteredOutValue,
  filteredOutDeadline,
  skippedSeen,
  error: failErrorMessage,
  watchLabel: watchMode ? watchLabel : null,
  watchSeeding: watchMode ? seeding : null,
  watchNewCount: watchMode && !seeding ? pushed : null,
  baselineTruncated: watchMode ? baselineTruncated : null,
  baselineTruncatedTotal: watchMode ? baselineTruncatedTotal : null,
});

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
    pagesScanned: page - 1,
    duplicateRowsDropped,
    totalNoticeCount: Number.isFinite(total) ? total : null,
    watchLabel: watchMode ? watchLabel : null,
    watchNewCount: watchMode && !seeding ? pushed : null,
    watchSeeding: watchMode ? seeding : null,
    // >0 means the baseline lost ids to the WATCH_KEEP cap and a future run will re-deliver and
    // re-charge for rows already paid for once.
    baselineTruncated: watchMode ? baselineTruncated : null,
    baselineTruncatedTotal: watchMode ? baselineTruncatedTotal : null,
    // Non-null means the walk was cut short (by TED or the run's own time budget) and, unless
    // it was only a non-fatal main-walk time-budget stop, this run will exit FAILED. The rows
    // in the dataset are real and were charged for; there are simply more that were not reached.
    // pushCrashError first, same priority as the willFailMessage chain and RUN_SUMMARY above:
    // a charged-but-undelivered row is the cause a webhook consumer most needs to see.
    error: (pushCrashError ? 'charged row failed to save to the dataset' : null)
      ?? seedError ?? (apiErrorMessage ? `TED API error: ${apiErrorMessage}` : null)
      ?? (timeBudgetStopped ? 'run approached its platform time limit; results are partial' : null),
    timeBudgetStopped,
    // The run OUTCOME, which `error` above does not give you: `error` is non-null on a
    // time-budget-stopped run that still ends SUCCEEDED, and is null on an httpError run that
    // ends FAILED. `failed` is true if and only if this run is about to exit FAILED.
    failed: willFailMessage !== null,
    errorMessage: failErrorMessage,
    // The verbatim text this run's console statusMessage ends up showing (truncation cause,
    // "nothing new" notice, or the failure reason) -- null only if no arm above set one.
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

// Deferred to the very last statement on purpose (h287): Actor.fail() exits the process, so
// failing any earlier would skip the watch-baseline save above — throwing away the record that
// the rows this run already CHARGED for were delivered, and billing the buyer for them again on
// the next run — and would skip the completion webhook for those same charged rows. The MESSAGE
// is built above the webhook block (into `willFailMessage`) so the webhook can report the outcome;
// only the exit itself is deferred to here.
if (willFailMessage !== null) await Actor.fail(willFailMessage);

await Actor.exit();
