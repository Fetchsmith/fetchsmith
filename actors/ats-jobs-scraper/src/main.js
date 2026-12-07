// ATS Jobs Scraper: pulls live job postings from Greenhouse, Ashby, Lever, Recruitee, Workable,
// SmartRecruiters, Workday, Teamtailor, Personio, Breezy, Rippling and BambooHR company boards and
// normalizes them into one cross-ATS schema. No headless browser — every source is a documented,
// no-auth, no-login JSON endpoint.
import { createHash } from 'crypto';
import { Actor, log } from 'apify';
import * as cheerio from 'cheerio';
import { gotScraping } from 'got-scraping';
import { parseLocation } from './location.js';

await Actor.init();

// Apify silently hard-cuts any statusMessage past 500 chars, so every setStatusMessage call must go
// through this. `suffix` is RESERVED out of the budget rather than appended after clamping, so a
// billing-critical trailing phrase survives even when the unbounded part ahead of it (an echoed
// watchLabel, or a joined dump of ats:slug pairs whose company list has no maxItems) is long enough
// to hit the cliff on its own.
const STATUS_MESSAGE_MAX = 500;
// Recording the clamped result here is the one place that captures every setStatusMessage call
// site without touching any of them, so the `webhookUrl` payload can carry the SAME text the
// Console shows (cf. trademark-search-scraper/fec-campaign-finance-scraper, cycle 3928/3929).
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
// watchLabel is a free-text field with no maxLength in the input schema, and it is echoed raw into
// 6 status messages below -- cap it independently so one giant label cannot by itself exhaust the
// clamp's budget before any real content is written.
const echoCap = (s, max = 60) => (s.length > max ? `${s.slice(0, max)}...` : s);

const input = (await Actor.getInput()) ?? {};

const SUPPORTED_ATS = ['greenhouse', 'ashby', 'lever', 'recruitee', 'workable', 'smartrecruiters', 'workday', 'teamtailor', 'personio', 'breezy', 'rippling', 'bamboohr'];
// Workday's slug is "<host>/<site>", not a bare company name, so it can't be guessed from a slug
// alone and is excluded from auto-detection. Order is a fixed priority for the rare case where the
// same slug string happens to exist as a real, populated board on more than one platform.
// Rippling slugs are bare company names just like the other auto-detectable ATSes (verified live,
// cycle 3250: findhelp/joinroot/nocd/capacity/skillable-careers all resolve), and a collision check
// across the other 9 auto-detected slugs turned up no overlap, so it is included here too.
// BambooHR slugs are also bare company names (the subdomain in `<slug>.bamboohr.com/careers`,
// verified live cycle 3263 on acino/californiaclosets/prentkeromich), and a non-existent tenant
// 302-redirects to www.bamboohr.com rather than returning a 200 — see getJsonStrict below — so a
// collision with another platform's slug fails cleanly instead of being mistaken for a real board.
const AUTO_DETECT_ATS = ['greenhouse', 'ashby', 'lever', 'recruitee', 'workable', 'smartrecruiters', 'teamtailor', 'personio', 'breezy', 'rippling', 'bamboohr'];
const DEFAULT_COMPANIES = [
  { ats: 'greenhouse', slug: 'airbnb' },
  { ats: 'ashby', slug: 'ramp' },
  { ats: 'lever', slug: 'leverdemo' },
  { ats: 'recruitee', slug: 'vandebron' },
  { ats: 'workable', slug: 'getresponse' },
  { ats: 'smartrecruiters', slug: 'ElasticBandCompany' },
  { ats: 'workday', slug: 'okgov.wd1.myworkdayjobs.com/okgovjobs' },
  { ats: 'teamtailor', slug: 'oatly' },
  { ats: 'personio', slug: 'ottonova' },
  { ats: 'breezy', slug: 'the-san-francisco-standard' },
  { ats: 'rippling', slug: 'findhelp' },
  { ats: 'bamboohr', slug: 'californiaclosets' },
];
const seenCompanies = new Set();
const companies = (Array.isArray(input.companies) && input.companies.length ? input.companies : DEFAULT_COMPANIES)
  // Omitted/blank `ats` means "auto" — the buyer doesn't have to know which of the 7 platforms a
  // company uses, only its slug. Workday is excluded from auto-detection (see AUTO_DETECT_ATS).
  .map((c) => ({ ats: String(c.ats || 'auto').toLowerCase().trim(), slug: String(c.slug || '').trim() }))
  .filter((c) => c.slug && (c.ats === 'auto' || SUPPORTED_ATS.includes(c.ats)))
  // dedup exact (ats, slug) repeats — slug case is left as-is (some ATS slugs are case-sensitive
  // in their API URL), so this only catches literal duplicates, not near-duplicates.
  .filter((c) => {
    // Separator is a literal ':' — `ats` always comes from the SUPPORTED_ATS whitelist (lowercase
    // letters only), so the text before the first ':' is unambiguously the ats and no two distinct
    // (ats, slug) pairs can collide. Do NOT use a raw NUL byte here: it is legal in a JS string and
    // the dedup works, but it makes grep/ugrep classify this whole file as binary and silently skip
    // it in every fleet-wide source audit (found cycle 336).
    const key = `${c.ats}:${c.slug}`;
    if (seenCompanies.has(key)) return false;
    seenCompanies.add(key);
    return true;
  });
if (!companies.length) await Actor.fail(`Provide at least one company as {"ats": "auto|${SUPPORTED_ATS.join('|')}", "slug": "<company-slug>"} — omit "ats" or set it to "auto" to auto-detect the platform.`);

const titleKeyword = (input.titleKeyword ?? '').toLowerCase().trim();
const titleExcludeKeyword = (input.titleExcludeKeyword ?? '').toLowerCase().trim();
const locationKeyword = (input.locationKeyword ?? '').toLowerCase().trim();
const locationExcludeKeyword = (input.locationExcludeKeyword ?? '').toLowerCase().trim();
// employmentType's own spelling varies by separator style, not just casing -- Ashby sends
// camelCase with none at all ("FullTime"), Lever/Workable/SmartRecruiters use a hyphen
// ("Full-time"), Recruitee uses an underscore ("fulltime_permanent"). A `.toLowerCase()`-only
// match left the single most natural query, "full-time", silently 0-matching every Ashby
// row that a bare "fulltime" or "full" query found -- verified live on `ashby:ramp` (155 jobs,
// all FullTime/Intern/Temporary): "full-time" -> 0 rows, "fulltime" -> 5/5, "full" -> 5/5.
// Stripping spaces/hyphens/underscores from both sides before matching makes the filter
// separator-style-agnostic without touching the raw `employmentType` value shown on the row.
const stripSep = (s) => s.replace(/[\s\-_]/g, '');
const employmentTypeKeyword = stripSep((input.employmentTypeKeyword ?? '').toLowerCase().trim());
const departmentKeyword = (input.departmentKeyword ?? '').toLowerCase().trim();
const descriptionKeyword = (input.descriptionKeyword ?? '').toLowerCase().trim();
const descriptionExcludeKeyword = (input.descriptionExcludeKeyword ?? '').toLowerCase().trim();
const hasSalary = !!input.hasSalary;
// Range-overlap on the salaryMin/salaryMax already emitted on every job (same shape as
// shopify-products-scraper's minPrice/maxPrice): a job posting $80k-$120k matches both
// minSalary:100000 and maxSalary:90000. Deliberately NOT normalized across currency or pay
// interval (salaryCurrency/salaryInterval vary — year/month/week/day/hour, see normalizeInterval
// below) — same "compare what's actually posted, no FX" caveat as shopify's price filters.
// A job with neither bound (no salary posted at all) never matches either filter.
const minSalary = input.minSalary != null && input.minSalary !== '' ? Number(input.minSalary) : null;
const maxSalary = input.maxSalary != null && input.maxSalary !== '' ? Number(input.maxSalary) : null;
const remoteOnly = !!input.remoteOnly;
// A date bound that fails to parse must STOP the run, never be dropped. `new Date("2024-13-01")`
// is an Invalid Date, which is TRUTHY, and every comparison against its NaN time is false — so
// `if (postedAfter && d < postedAfter) return false` never rejects anything and the whole date
// filter silently disappears while the buyer pays per row for the unfiltered set. Same
// widening-vs-narrowing rule as court-records-scraper's normDate (cycle 589): a parse failure
// that WIDENS the result set is the worst possible behaviour under per-result pricing.
// `new Date()` also rolls over out-of-range days (2024-02-30 -> 2024-03-01) even in ISO form,
// so date-only bounds are calendar-checked by ISO round-trip rather than trusted.
function parseDateBound(raw, label, endOfDay) {
  if (raw == null || String(raw).trim() === '') return null;
  const s = String(raw).trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (m) {
    // Date-only bounds are whole days in UTC: "posted after" starts at 00:00:00.000 and
    // "posted before" ends at 23:59:59.999, so both bounds are INCLUSIVE of the day named,
    // which is what both schema descriptions promise ("on or after" / "on or before").
    const d = new Date(`${s}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z`);
    if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) {
      throw new Error(`"${label}" is not a real calendar date: ${JSON.stringify(raw)}. Use YYYY-MM-DD, e.g. 2026-08-01.`);
    }
    return d;
  }
  // Also accept a full ISO datetime (same as uk-find-a-tender-scraper's parseBound) for buyers
  // who want a sub-day bound. Anything else — "06/15/2024", "last week", "2026-8-1" — throws
  // rather than being silently reinterpreted or dropped.
  const d = new Date(s);
  if (!/^\d{4}-\d{2}-\d{2}T/.test(s) || Number.isNaN(d.getTime())) {
    throw new Error(`"${label}" is not a valid date: ${JSON.stringify(raw)}. Use YYYY-MM-DD (e.g. 2026-08-01) or a full ISO datetime (e.g. 2026-08-01T12:00:00Z). US-style and partial dates are rejected on purpose — accepting them would silently change or delete your date filter and you would be billed for the rows it should have removed.`);
  }
  return d;
}
// Bare throws here would crash the process before Actor.fail() ever runs, leaving the Console
// statusMessage null on a FAILED run (fleet-wide bare-throw sweep, cycle 4269+) -- caught and
// routed through Actor.fail()/clampStatusMessage so the buyer sees the real reason instead.
let postedAfter, postedBefore;
try {
  postedAfter = parseDateBound(input.postedAfter, 'postedAfter', false);
  postedBefore = parseDateBound(input.postedBefore, 'postedBefore', true);
  if (postedAfter && postedBefore && postedAfter > postedBefore) {
    throw new Error(`postedAfter (${input.postedAfter}) is after postedBefore (${input.postedBefore}); no posting can match that window.`);
  }
} catch (err) {
  await Actor.fail(clampStatusMessage(err.message));
}
const includeDescriptions = input.includeDescriptions !== false;
// A description filter needs the description text even when the buyer does not want it in the
// output, so the fetchers key off this and the description fields are stripped at push time
// instead. Free for the five ATSes that carry the description in the list payload; for
// SmartRecruiters/Workday it means the same per-job detail call includeDescriptions already makes.
const needDescriptions = includeDescriptions || !!descriptionKeyword || !!descriptionExcludeKeyword;
// Workday's per-job detail call is the only source of employmentType, department and publishedAt
// (its list payload has none of them), so a filter on any of those needs the detail call even when
// nobody asked for descriptions — without it the main-loop filter would match against nulls and
// return zero rows for every Workday board. SmartRecruiters' detail call adds the description, the
// referral-tagged apply URL, AND (cycle 3901, see smartRecruitersNeedsDetail below) the only place
// its own pay-transparency prose can be read from, so `needDescriptions` alone is no longer the
// right gate there — see smartRecruitersNeedsDetail.
// hasSalary/minSalary/maxSalary added cycle 2573: the detail call is also the only place Workday's
// pay-in-prose text (workdaySalary, see greenhouseSalary's neighbor above) can be read from, so a
// salary filter needs it exactly like employmentType/department/postedAfter/postedBefore/location.
const workdayNeedsDetail = needDescriptions
  || !!employmentTypeKeyword || !!departmentKeyword || !!postedAfter || !!postedBefore
  || !!locationKeyword || !!locationExcludeKeyword
  || hasSalary || minSalary != null || maxSalary != null;
// Rippling's list payload already carries department AND a usable location (workLocation.label,
// see fetchRippling) — unlike Workday, where almost nothing is on the list row — so, unlike
// workdayNeedsDetail above, this deliberately does NOT include departmentKeyword/locationKeyword/
// locationExcludeKeyword. Only employmentType, description, published-date and salary are
// detail-only on Rippling (verified live cycle 3250/3251: list rows carry exactly
// uuid/name/department/url/workLocation and nothing else).
const ripplingNeedsDetail = needDescriptions
  || !!employmentTypeKeyword || !!postedAfter || !!postedBefore
  || hasSalary || minSalary != null || maxSalary != null;
// BambooHR's list row carries department, employmentStatusLabel and city/state already, but NOT
// country (`location.addressCountry` is detail-only, verified live cycle 3263 — the list's
// `atsLocation` sibling is null on every row seen) or the posting date/compensation prose, so a
// location/date/salary filter needs the detail call even though employmentType/department do not.
const bambooHrNeedsDetail = needDescriptions
  || !!locationKeyword || !!locationExcludeKeyword || !!postedAfter || !!postedBefore
  || hasSalary || minSalary != null || maxSalary != null;
// SmartRecruiters' list row carries employmentType already (`typeOfEmployment.label`, see
// fetchSmartRecruiters), so unlike Workday/Rippling/BambooHR above, only description and salary are
// detail-only here. Added cycle 3901: live-verified a real US tenant (`BMWDealerCareers`, a
// Southampton NY posting) prints "Average automotive technician salary in South Hampton, NY
// $65,211 and $82,404" straight in `jobAd.sections.jobDescription` — the same pay-transparency-law
// prose shape workdaySalary() was built to parse for Workday, reused unchanged here (confirmed it
// correctly extracts {min:65211, max:82404, currency:'USD'} from that exact string). Before this,
// a salary filter against SmartRecruiters always returned the generic "compensation is never
// published" warning even on boards that genuinely carry a parseable figure — see
// SMARTRECRUITERS_DEFERRED/SALARY_BLIND_ATS below.
const smartRecruitersNeedsDetail = needDescriptions
  || hasSalary || minSalary != null || maxSalary != null;
const maxJobsPerCompany = Math.min(Number(input.maxJobsPerCompany ?? 50), 5000);
const maxResults = Math.min(Number(input.maxResults ?? 300), 100000);
const watchLabel = String(input.watchLabel ?? '').trim();

// Convenience completion ping (same shape as grants-gov-scraper, cycle 421). A bad value is
// warned and ignored rather than thrown — this is a notification nicety, not core function.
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

// Watch mode: a stateful "only postings that are new since my last run" filter — the job-alert
// shape. A plain run returns the same open roles every time; a watched run returns only what
// appeared on those boards since the previous run under the same label and filters. The baseline
// (per-posting ids already delivered) lives in a NAMED key-value store on the buyer's own account
// so it survives across runs — the default KV store is per-run and would reset every time.
// Same pattern as nih-reporter/federal-register/grants-gov/fda-recall/clinicaltrials/hacker-news.
const WATCH_STORE = 'fetchsmith-ats-watch';
const SEED_CAP = 5000; // bound the cost of a baseline run against a very broad company list
// Raw-paging ceiling shared by Workday, Lever and SmartRecruiters (c3692, generalised c3694).
// All three fetchers had a hard 2000, which silently overrode an explicit `maxJobsPerCompany`
// above ~666 even though the schema and README both sell "up to 5000" — a rival
// (`scrapemint/workday-jobs-scraper`) markets "past the 2,000 cap" against exactly that gap.
// Measured live c3692: Workday's public `/wday/cxs/.../jobs` endpoint has NO platform-side offset
// limit — `cvshealth.wd1` paged cleanly to its full `total` of 18,621 (offset 18,620 returned the
// last 1 row, 18,640 returned 0) and `pwc.wd3` to 3,652. Measured live c3694: Lever's
// `/v0/postings` (single unpaged call) returned all 3,323 of `jobgether`'s postings at
// `limit=15000` with no error and no duplicates; SmartRecruiters' `/postings` (offset-paged,
// `totalFound`-bearing) paged `BoschGroup`'s 5,178 postings cleanly to the end with 0 overlap
// between any two pages. So 2000 was purely our own ceiling on all three. 15000 = the schema's
// own max `maxJobsPerCompany` (5000) times the same x3 pre-filter headroom the rawCap formula
// already uses, so the buyer's documented ask is now reachable and the real bound is
// `timeBudgetOk()`. Default runs are unaffected: at the default cap of 50 the formula yields 150
// either way.
const ATS_RAW_CAP = 15000;
const WATCH_KEEP = 20000; // bound the record size; oldest ids fall off first
let baselineTruncated = 0; // posting ids dropped by WATCH_KEEP this run -- they come back as "new" and get charged again
let baselineTruncatedTotal = 0; // same, cumulative over the life of this label

// A posting id is only unique within one board, so the baseline key is (ats, company, jobId).
// Workday's list payload can omit the requisition id, so fall back to the job URL, which is
// always built deterministically from the board host + externalPath.
function watchIdFor(job) {
  const id = job.jobId ?? job.jobUrl;
  return id ? `${job.atsSource}:${job.company}:${id}` : null;
}

function watchKeyFor(label, criteria) {
  const safe = label.toLowerCase().replace(/[^a-z0-9_.-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'default';
  const fp = createHash('sha1').update(JSON.stringify(criteria, Object.keys(criteria).sort())).digest('hex').slice(0, 10);
  return { key: `watch-${safe}-${fp}`, fingerprint: fp };
}

// The watch baseline was jobId-only for a long time — the strictest possible subset of a job's own
// filterable fields. Greenhouse/Ashby/Lever/Recruitee postings commonly gain a salary AFTER first
// publish (added later for a pay-transparency requirement, or a plain edit) with the jobId unchanged,
// so that edit was invisible forever — same subset-of-filterable-fields gap already fixed on
// shopify-products-scraper (h843), google-play-reviews-scraper (h844), app-store-reviews-scraper
// (h845), steam-reviews-scraper (h846). Workable/Teamtailor/Personio never carry a salary at all
// (SALARY_BLIND_ATS, verified in their own mappers above), so `salaryAdded` simply never fires for
// those three — harmless, not worth excluding. Workday and SmartRecruiters (cycle 3901) are NOT in
// that set — both can gain pay-transparency prose after first publish the same way the five
// structured-field ATSes above gain a structured range, so `salaryAdded` fires for them too.
//
// `closed` (added cycle 3484) is the third event: a posting that WAS in this label's baseline and
// is no longer on its board at all — "the req you were tracking was filled or pulled", the
// recruiting/competitive-intel job `lepidata/career-site-jobs` sells and we could not answer. It is
// **OPT-IN ONLY and deliberately breaks the "empty = every event" convention the other two share**:
// an existing watch would otherwise silently start emitting — and billing for — a brand-new row
// class on its very next run, which is the same surprise-rebilling shape as the
// watch-baseline-eviction bug. So DEFAULT_WATCH_EVENTS, not WATCH_EVENTS, fills an empty input.
const WATCH_EVENTS = ['new', 'salaryAdded', 'closed'];
const DEFAULT_WATCH_EVENTS = ['new', 'salaryAdded'];
const watchEventsInput = (input.watchEvents ?? []).map((e) => String(e).trim()).filter(Boolean);
const unknownWatchEvents = watchEventsInput.filter((e) => !WATCH_EVENTS.includes(e));
if (unknownWatchEvents.length) log.warning(`Ignoring unknown watchEvents value(s): ${unknownWatchEvents.join(', ')}. Valid values: ${WATCH_EVENTS.join(', ')}.`);
const watchEvents = new Set(watchEventsInput.filter((e) => WATCH_EVENTS.includes(e)));
if (!watchEvents.size) for (const e of DEFAULT_WATCH_EVENTS) watchEvents.add(e);
let watchEventsFiltered = 0; // a real salaryAdded (or brand-new posting) excluded by watchEvents
let watchChanged = 0; // already-delivered postings re-delivered this run because a salary appeared
let watchClosed = 0; // baseline postings delivered this run as `closed` (gone from their board)
let closureCompaniesChecked = 0; // companies whose board listing was complete enough to diff
let closureCompaniesSuppressed = 0; // companies deliberately NOT diffed (see closureEligibility)
// watchId -> hasSalary the posting carried when last delivered, or null if unknown (a record written
// before this feature existed). Parallel to seenIds on disk, same order/length.
const watchMeta = new Map();
const META_UNKNOWN = 0;
function encodeMeta(hasSalary) {
  if (hasSalary === true) return 1;
  if (hasSalary === false) return 2;
  return META_UNKNOWN;
}
function decodeMeta(code) {
  if (code === 1) return true;
  if (code === 2) return false;
  return null;
}

const watchMode = watchLabel.length > 0;
// A fixed UPPER date bound kills a watch dead (8th instance of this fleet class — grants-gov,
// fda-recall, eu-ted, apple-podcasts, fec, federal-register, app-store-reviews, steam-reviews).
// A newly-published posting's `publishedAt` IS its post time, so once the real calendar date
// passes a fixed `postedBefore`, nothing new can ever be dated on or before it again — the watch
// reports "nothing new" forever while still looking healthy. Measured live on this Actor
// (greenhouse:airbnb / ashby:ramp / smartrecruiters:ElasticBandCompany, 52/52 rows carried a
// `publishedAt`), so passesFilters' `&& job.publishedAt` truthiness gate does NOT soften it in
// practice — it only spares postings whose board omits the field entirely.
// Gated on the schema's literal input name, not the parsed `postedBefore` local, so the static
// check-change-blind checker can see the guard (cycle 1577's lesson).
const watchDeadDateBound = watchMode && !!input.postedBefore;
if (watchDeadDateBound) {
  log.warning(
    `watchLabel "${watchLabel}" is combined with a fixed postedBefore (${input.postedBefore}). `
    + 'Once the real calendar date passes that cutoff, no newly-published posting can ever be dated on or '
    + 'before it anymore, so this watch is now permanently unable to report anything new.',
  );
  log.warning(
    'Drop postedBefore from a watched query (postedAfter alone is safe to keep), or remove '
    + 'watchLabel if you really do want a fixed historical window instead of an ongoing watch.',
  );
}
let watchStore = null;
let watchKey = null;
let watchRecord = null;
let seeding = false;
let watchSkipped = 0;
const watchSeen = new Set(); // ats:company:jobId already delivered under this label+fingerprint

if (watchMode) {
  // Fingerprint the buyer's own filter inputs, never a resolved/derived value: none of these
  // has a computed default (postedAfter is an explicit ISO string or absent), so the rolling-
  // default trap that bit federal-register in cycle 297 doesn't apply here. maxJobsPerCompany /
  // maxResults are deliberately excluded — they are cost caps, not match criteria.
  const criteria = {
    companies: companies.map((c) => `${c.ats}:${c.slug}`).sort(),
    titleKeyword, titleExcludeKeyword, locationKeyword, locationExcludeKeyword,
    employmentTypeKeyword, hasSalary, remoteOnly, includeDescriptions,
    postedAfter: input.postedAfter ?? null,
  };
  // The filters added in cycle 408 join the fingerprint ONLY when actually set, so every baseline
  // saved before them keeps its existing key instead of silently resetting to a fresh seed run
  // (same rule as steam-reviews-scraper's includeOffTopic). A run that does set one of them is a
  // different match set and correctly gets its own baseline.
  if (departmentKeyword) criteria.departmentKeyword = departmentKeyword;
  if (descriptionKeyword) criteria.descriptionKeyword = descriptionKeyword;
  if (descriptionExcludeKeyword) criteria.descriptionExcludeKeyword = descriptionExcludeKeyword;
  if (input.postedBefore) criteria.postedBefore = input.postedBefore;
  if (minSalary != null) criteria.minSalary = minSalary;
  if (maxSalary != null) criteria.maxSalary = maxSalary;
  watchStore = await Actor.openKeyValueStore(WATCH_STORE);
  const { key, fingerprint } = watchKeyFor(watchLabel, criteria);
  watchKey = key;
  const existing = await watchStore.getValue(key);
  if (existing && Array.isArray(existing.seenIds)) {
    watchRecord = existing;
    const meta = Array.isArray(existing.seenMeta) ? existing.seenMeta : [];
    existing.seenIds.forEach((id, i) => {
      watchSeen.add(String(id));
      // A record written before watchEvents existed has no seenMeta at all; a shorter-than-ids
      // array decodes the missing tail as unknown rather than misaligning ids with the wrong flags.
      watchMeta.set(String(id), decodeMeta(meta[i] ?? META_UNKNOWN));
    });
    const known = [...watchMeta.values()].filter((v) => v != null).length;
    if (known === 0 && watchSeen.size > 0) {
      log.info(
        `Watch baseline for "${watchLabel}" predates change detection, so it holds no salary state: `
        + 'this run reports new postings only and records that state; salaryAdded starts working from the next run onwards.',
      );
    }
    log.info(
      `Watch mode "${watchLabel}" (${key}): baseline from ${existing.lastRunAt ?? 'an earlier run'} holds `
      + `${watchSeen.size} already-delivered posting(s). Only postings NOT in that baseline, or already-delivered `
      + `ones that gained a salary (events: ${[...watchEvents].join(', ')}), will be returned and charged.`,
    );
  } else {
    watchRecord = { fingerprint, firstSeededAt: new Date().toISOString(), runCount: 0 };
    seeding = true;
    log.info(
      `Watch mode "${watchLabel}" (${key}): FIRST run for this label and filter set, so this is a baseline `
      + 'run. It records which postings are already open and returns ZERO results (you are charged nothing). '
      + 'Run it again on the same label and filters — on a schedule, typically — to get only the new postings since now.',
    );
  }
}

// Watch mode splits the one per-company cap into two, because they stop meaning the same thing:
//  - the SCAN cap bounds how many matching postings a run looks at. A seeding run must record the
//    WHOLE current match set, not just the buyer's usual page of it, or every posting it missed
//    comes back as "new" (and billable) next run (cycles 297/298). An incremental run needs the
//    same reach: most of what it scans is already-delivered, so a scan cap of, say, 5 would let a
//    board with 40 open roles surface a new one only if it happened to sort into the first 5.
//  - the DELIVERY cap bounds what the buyer actually receives and pays for, and stays theirs.
const scanCapPerCompany = watchMode ? SEED_CAP : maxJobsPerCompany;
const deliverCapPerCompany = maxJobsPerCompany;

async function saveWatchRecord(status) {
  const ids = Array.from(watchSeen).slice(-WATCH_KEEP);
  baselineTruncated = watchSeen.size - ids.length;
  baselineTruncatedTotal = (watchRecord.truncatedTotal ?? 0) + baselineTruncated;
  if (baselineTruncated > 0) {
    log.warning(
      `The baseline for watch label "${watchLabel}" exceeded the ${WATCH_KEEP}-entry record cap; the `
      + `${baselineTruncated} oldest posting id(s) were dropped (${baselineTruncatedTotal} dropped over the `
      + 'life of this label) and will be re-delivered and re-charged as "new" on a future run. Narrow the '
      + 'filters (title/location keyword, fewer companies) to keep the baseline under the cap.',
    );
  }
  await watchStore.setValue(watchKey, {
    ...watchRecord,
    label: watchLabel,
    lastRunAt: new Date().toISOString(),
    lastRunStatus: status,
    runCount: (watchRecord.runCount ?? 0) + 1,
    seenCount: ids.length,
    seenIds: ids,
    // Parallel to seenIds, same order/length: hasSalary each posting had when last delivered.
    // Written even for ids carried over from a pre-watchEvents record (as 0/unknown) so the two
    // arrays never misalign.
    seenMeta: ids.map((id) => encodeMeta(watchMeta.get(id))),
    truncatedLastRun: baselineTruncated,
    truncatedTotal: baselineTruncatedTotal,
  });
}

// Same reasoning as shopify-products-scraper (cycle 176) and google-news-scraper (cycle 191):
// route through Apify Proxy when available, but never fail a run just because the account has
// no proxy access — fall back to a direct connection.
let proxyUrlFor = async () => undefined;
try {
  const proxyConfiguration = await Actor.createProxyConfiguration(input.proxyConfiguration ?? { useApifyProxy: true });
  if (proxyConfiguration) {
    proxyUrlFor = (sessionId) => proxyConfiguration.newUrl(sessionId);
    log.info('Using Apify Proxy for ATS board requests.');
  }
} catch (e) {
  log.warning(`Proxy unavailable (${e.message}) — continuing with a direct connection.`);
}

// Sequential per-company loop over an unbounded company list, same risk class as the
// shopify/google-news multi-target loops (cycles 173-176, 191): stop proactively before the
// platform kills the run so partial results are still flushed.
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

// Cycle 2924 (the fleet-wide follow-up filed by uk-find-a-tender-scraper c2815): the run budget
// above is SHARED by every company in the list, and nothing stopped the company being fetched
// right now from spending all of it. One unreachable board is worth up to 3 outer attempts x a
// 30s first-byte timeout, so on a default 180s run a single dead company starves every company
// after it -- measured on this Actor before the fix, with `greenhouse:airbnb` pointed at a
// blackhole: `ashby:ramp` (healthy, answers in ~1s, data sitting right there) was NEVER ASKED
// and the run delivered 0 rows. Hold back a reserve for each company that has not been tried
// yet and cut the current company off once it has spent down to that reserve. Scoped to
// NOT-YET-TRIED companies only, and never more than half of what is left, so the reserve cannot
// starve the current company instead (the same bug pointed the other way) and the last company
// in the list still gets the whole remainder.
const SIBLING_RESERVE_MS = 30_000;
let siblingReserveMs = 0;
// What the CURRENT company is allowed to spend. Every request clamp below reads this instead of
// remainingMs(); the two are identical once no untried company is left (siblingReserveMs === 0).
function fetchBudgetMs() { return remainingMs() - siblingReserveMs; }
function setSiblingReserve(untried) {
  // Math.floor is NOT cosmetic: the half-of-what-is-left cap below produces a fractional
  // millisecond count, and both `timeout.request` and `AbortSignal.timeout()` reject a
  // non-integer delay by THROWING SYNCHRONOUSLY ("The value of \"delay\" is out of range")
  // instead of timing out -- i.e. an un-floored reserve fails every request of every board
  // instantly. Caught by the forced-starvation test on the first draft of this fix (c2924).
  siblingReserveMs = Math.floor(Math.min(Math.max(untried, 0) * SIBLING_RESERVE_MS, Math.max(remainingMs(), 0) / 2));
}
// A company cut off to protect its siblings is NOT the same failure as a board that did not
// answer: the board may be perfectly healthy and simply never got asked in time. Tagged so the
// per-company catch can report it as its own cause instead of blaming the board.
function siblingCutError() {
  const e = new Error('cut off to protect the remaining companies\' share of the run time budget');
  e.siblingCut = true;
  return e;
}

let pushed = 0;
// Set when the platform refuses a charge (the run's pay-per-event budget is already spent), which
// produces a zero-row run on a perfectly healthy board — a cause the zero-row status message below
// has no other way to tell apart from "nothing matched".
let chargeBlocked = false;
const isPPE = Actor.getChargingManager().getPricingInfo().isPayPerEvent;
// Charges and pushes with no "already delivered" guard — used both by pushResult (a genuinely new
// id, never seen before) and directly by the salaryAdded branch below (an id that IS already in
// watchSeen on purpose, because it's a real change on an already-delivered posting).
async function chargeAndPush(item) {
  if (isPPE) {
    const r = await Actor.charge({ eventName: 'job', count: 1 });
    if (r.chargedCount === 0) { chargeBlocked = true; return false; } // user's budget exhausted: never push unpaid items
    await Actor.pushData(item); pushed += 1;
    return !r.eventChargeLimitReached && pushed < maxResults;
  }
  await Actor.pushData(item); pushed += 1;
  return pushed < maxResults;
}
async function pushResult(item, watchId) {
  if (!watchMode || watchId == null) return chargeAndPush(item);
  const idStr = String(watchId);
  const hasSalary = item.salaryMin != null || item.salaryMax != null;
  // Seeding: record the id + its current salary state, push and charge nothing.
  if (seeding) {
    watchSeen.add(idStr);
    watchMeta.set(idStr, hasSalary);
    return watchSeen.size < SEED_CAP;
  }
  if (watchSeen.has(idStr)) {
    // Not automatically a harmless repeat: Greenhouse/Ashby/Lever/Recruitee postings commonly gain
    // a salary after first publish with the same jobId (pay-transparency add-on, or a plain edit),
    // so a returning id must be diffed against its recorded salary state rather than skipped
    // unconditionally — see the WATCH_EVENTS comment above.
    const previous = watchMeta.get(idStr) ?? null;
    const salaryAdded = previous === false && hasSalary === true;
    // Resync regardless of delivery: an excluded change must not be re-reported later as a change
    // from the stale pre-change state.
    watchMeta.set(idStr, hasSalary);
    if (salaryAdded && watchEvents.has('salaryAdded')) {
      item.watchEvent = 'salaryAdded';
      item.previousHasSalary = false;
      watchChanged += 1;
      return chargeAndPush(item);
    }
    if (salaryAdded) watchEventsFiltered += 1;
    watchSkipped += 1;
    return true;
  }
  // Brand-new id.
  if (!watchEvents.has('new')) {
    // "new" deselected: record it (and its salary state) in the baseline so a later salaryAdded
    // can still be detected, but do not deliver or charge for it.
    watchSeen.add(idStr);
    watchMeta.set(idStr, hasSalary);
    watchEventsFiltered += 1;
    watchSkipped += 1;
    return true;
  }
  item.watchEvent = 'new';
  item.previousHasSalary = null;
  const before = pushed;
  const keepGoing = await chargeAndPush(item);
  // Recorded as delivered only after the charge succeeded.
  if (pushed > before) { watchSeen.add(idStr); watchMeta.set(idStr, hasSalary); }
  return keepGoing;
}

// got's own `retry` only fires for a fixed errorCodes list that does not include the
// connection-establishment faults (ERR_HTTP2_ERROR / HPE_INVALID_CONSTANT) measured live on
// this same got-scraping version in cycle 616 (remote-jobs-scraper, ~1 in 4 fresh connections).
// Without an outer retry, one blip on any ATS request skips that whole company for the run
// (see the per-company catch below) — the same "silently emptier dataset" class fixed on
// hacker-news-scraper (617) and shopify-products-scraper (618). Retry connection-level throws
// a handful of times before letting the company-level catch report it as errored.
// The between-company budget check above is necessary but NOT sufficient on its own: it can pass
// with ~45s of margin left and then hand control to a call chain worth minutes (got's own
// `retry.limit` x a 30s per-attempt `timeout.request`, x this outer 3-attempt loop), overshooting
// the deadline many times over and getting the whole run hard-killed as TIMED-OUT instead of
// returning what was already collected (same defect class fixed on google-news-scraper cycle 712,
// substack-scraper cycle 713, apple-podcasts-scraper cycle 714). Clamp every request to the time
// actually left, including got's internal retries, so no single call can outlive the run.
const MIN_REQUEST_MS = 3000; // below this a request is not worth starting; stop instead
async function requestWithRetry(opts) {
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    // `fetchBudgetMs()`, not `remainingMs()`: what is left for THIS company, after the reserve
    // held back for companies that have not been tried at all yet (c2924).
    const left = fetchBudgetMs();
    if (left <= MIN_REQUEST_MS) {
      if (remainingMs() <= MIN_REQUEST_MS) {
        timeBudgetExceeded = true;
        throw lastErr ?? new Error('run time budget exhausted before the request could be made');
      }
      // Time is left in the run, just not for this company: stop it, keep the rest for the
      // untried companies. Reported as its own cause, never as a board that failed to answer.
      throw lastErr ?? siblingCutError();
    }
    const wantedMs = opts.timeout?.request ?? 30000;
    const wantedRetries = opts.retry?.limit ?? 2;
    // Floored for the same reason as the sibling reserve: a fractional delay throws instead of
    // timing out, so every ms figure that reaches got or AbortSignal must be an integer (c2924).
    const perRequest = Math.floor(Math.max(MIN_REQUEST_MS, Math.min(wantedMs, left)));
    // got applies `timeout.request` per attempt, so `limit: 2` is worth 3x that wall-clock.
    // Allow only as many attempts as fit in what's left.
    const retryLimit = Math.max(0, Math.min(wantedRetries, Math.floor(left / perRequest) - 1));
    try {
      return await gotScraping({
        ...opts,
        timeout: { ...(opts.timeout ?? {}), request: perRequest },
        retry: { ...(opts.retry ?? {}), limit: retryLimit },
        // got's own `timeout.request` never fires on a hanging proxy CONNECT — got-scraping's H1
        // proxy agent issues that tunnel as its own untimed, uncancellable nested http(s).request()
        // (cycle 1893 repro on trademark-search-scraper). AbortSignal tears the socket down
        // externally instead, so it still fires.
        signal: AbortSignal.timeout(perRequest),
      });
    } catch (e) {
      lastErr = e;
      if (attempt < 3 && fetchBudgetMs() > MIN_REQUEST_MS) {
        log.warning(`${opts.url}: attempt ${attempt}/3 failed (${e.message}) — retrying.`);
        await new Promise((r) => setTimeout(r, Math.floor(Math.min(attempt * 1000, Math.max(0, fetchBudgetMs() - MIN_REQUEST_MS)))));
      }
    }
  }
  throw lastErr;
}

// A flat 30s `request` budget was killing the biggest boards outright: none of these six ATSes
// paginate, so one board is one response, and the largest measured (Recruitee `dpgmedia`,
// 41,935,464 bytes for 86 postings) takes 1.0s direct but could not finish inside 30s through
// Apify Proxy — three attempts, three timeouts, board silently skipped (verified on build 0.1.95,
// cycle 1944). Splitting the budget fixes that without making dead boards slow: `response` caps
// the wait for the first byte (an unresponsive host still fails in ~30s per attempt), while
// `request` gives a healthy-but-huge body up to 150s to finish streaming.
const BOARD_TIMEOUT = { request: 150000, response: 30000 };

async function getJson(url) {
  const res = await requestWithRetry({ url, timeout: BOARD_TIMEOUT, retry: { limit: 2 }, proxyUrl: await proxyUrlFor(), responseType: 'json' });
  return { status: res.statusCode, body: res.body };
}

async function getText(url) {
  const res = await requestWithRetry({ url, timeout: BOARD_TIMEOUT, retry: { limit: 2 }, proxyUrl: await proxyUrlFor(), responseType: 'text' });
  return { status: res.statusCode, body: res.body };
}

// A non-existent BambooHR tenant 302s to www.bamboohr.com instead of 404ing (verified live cycle
// 3263 on a made-up subdomain) — plain `getJson`'s default redirect-following would land on that
// HTML page and throw a JSON-parse error there instead of surfacing a clean "not found" the way
// every other fetcher's 404 does, so this disables redirects and reads the status directly.
async function getJsonStrict(url) {
  const res = await requestWithRetry({ url, timeout: BOARD_TIMEOUT, retry: { limit: 2 }, proxyUrl: await proxyUrlFor(), responseType: 'text', followRedirect: false });
  if (res.statusCode !== 200) return { status: res.statusCode, body: null };
  try {
    return { status: res.statusCode, body: JSON.parse(res.body) };
  } catch {
    return { status: res.statusCode, body: null };
  }
}

// Greenhouse's `content` field comes back HTML-entity-encoded (e.g. "&lt;div&gt;") rather than
// raw HTML — decode it once so descriptionHtml is actually usable HTML, not escaped text.
function decodeEntities(s) {
  if (!s) return s;
  return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
}
function textOf(html) {
  if (!html) return null;
  return cheerio.load(html).text().replace(/\s+/g, ' ').trim() || null;
}

// Recruitee's description editor inlines pasted screenshots into the description HTML as base64
// data URIs. Measured live on the `dpgmedia` board (cycle 1944): 20.15 MB of base64 inside
// 20.65 MB of description HTML (97.6%) across 86 postings, 10 of them affected, the worst single
// posting 2,436,168 bytes of which 99.6% was one PNG — against a 6,150-byte median description.
// That is binary image data, not job data: it makes one row ~400x the median, is far past Excel's
// 32,767-character cell limit, and the buyer pays dataset storage for it on every run. Keep the
// <img> tag (so the HTML still records that an image was there, with its type and size) and drop
// only the payload. Applied for every source, not just Recruitee — Greenhouse/Lever/Workable
// boards sampled the same cycle carried none, but the same editor habit can land on any of them.
// descriptionText needs no equivalent: cheerio's .text() already drops attributes.
const BASE64_DATA_URI_RE = /data:([\w.+-]+\/[\w.+-]+);base64,([A-Za-z0-9+/=]+)/g;
let strippedImages = 0;
let strippedBytes = 0;
function stripInlineDataUris(html) {
  if (!html || !html.includes(';base64,')) return html;
  return html.replace(BASE64_DATA_URI_RE, (_m, mime, payload) => {
    strippedImages += 1;
    strippedBytes += payload.length;
    return `data-uri-stripped:${mime}:${payload.length}`;
  });
}

// The three ATSes that expose a pay period each spell it differently — Ashby "1 YEAR"/"1 HOUR",
// Recruitee "yearly"/"monthly", Lever "per-year-salary" (all four observed live, cycle 212).
// A normalized schema should not hand the buyer three vocabularies, so collapse to a bare unit.
function normalizeInterval(raw) {
  if (!raw) return null;
  const s = String(raw).toLowerCase();
  for (const unit of ['year', 'month', 'week', 'day', 'hour']) {
    if (s.includes(unit)) return unit;
  }
  return s === 'none' ? null : s;
}

// Lever, Recruitee and SmartRecruiters each expose `country` as a raw structured API field (not
// free text to parse — see location.js for that harder problem), but the raw values are not
// consistent English country names: Lever sends bare ISO-ish codes ("US"/"GB"/"CA"), SmartRecruiters
// sends a lowercase code ("us"), Recruitee sends the board's own locale name ("Nederland"). This
// silently broke the exact example the README/schema promise (`locationKeyword: "United States"`
// matches the normalized breakdown) for every one of those three ATSes — live-verified cycle 887:
// leverdemo's 10 US postings and ElasticBandCompany's 2 US postings all vanished from a
// "United States" search, 0/13 rows, with no warning. Unlike location.js's prose parser, a value
// arriving in a dedicated `country` API field is unambiguous, so short codes are safe to expand here.
const COUNTRY_CODE_ALIASES = {
  us: 'United States', usa: 'United States', gb: 'United Kingdom', uk: 'United Kingdom',
  ca: 'Canada', au: 'Australia', nz: 'New Zealand', de: 'Germany', fr: 'France', es: 'Spain',
  it: 'Italy', pt: 'Portugal', nl: 'Netherlands', nederland: 'Netherlands', be: 'Belgium',
  ch: 'Switzerland', at: 'Austria', se: 'Sweden', no: 'Norway', dk: 'Denmark', fi: 'Finland',
  ie: 'Ireland', pl: 'Poland', in: 'India', sg: 'Singapore', jp: 'Japan', cn: 'China',
  hk: 'Hong Kong', br: 'Brazil', mx: 'Mexico', za: 'South Africa', ae: 'United Arab Emirates',
  il: 'Israel',
};
function normalizeCountry(raw) {
  if (!raw) return raw ?? null;
  return COUNTRY_CODE_ALIASES[String(raw).trim().toLowerCase()] ?? raw;
}

// Pay figures arrive as display strings on the boards that print rather than publish them, and the
// thousands separator is not a constant: airbnb's euro ranges read "€71.000" (dot = thousands) while
// its dollar ranges read "$123,000" (comma = thousands), and an hourly range reads "$32.50". So the
// separator character cannot decide — the size of the group after the LAST separator does: exactly
// three digits is a thousands group, one or two is a decimal fraction.
function parseMoney(raw) {
  const m = String(raw ?? '').replace(/\s+/g, '').match(/\d[\d.,]*\d|\d/);
  if (!m) return null;
  const s = m[0];
  const last = Math.max(s.lastIndexOf(','), s.lastIndexOf('.'));
  const tail = last < 0 ? '' : s.slice(last + 1);
  const n = tail.length > 0 && tail.length < 3
    ? Number(`${s.slice(0, last).replace(/[.,]/g, '')}.${tail}`)
    : Number(s.replace(/[.,]/g, ''));
  return Number.isFinite(n) ? n : null;
}

// A pay period is only ever read from a word the board itself printed — never inferred from the
// magnitude of the numbers, which is the false-claim class cycles 583-591 kept having to undo.
function periodWord(text) {
  // /yr, /hr and "an hour" added cycle 2573 for Workday's prose pay windows (workdaySalary below),
  // which print those forms where the five structured-field ATSes never do.
  const m = String(text ?? '').match(/annualiz\w*|annual|yearly|per\s+year|\/\s?yr|hourly|per\s+hour|an\s+hour|\/\s?hr|monthly|per\s+month|weekly|per\s+week|daily|per\s+day/i);
  if (!m) return null;
  const w = m[0].toLowerCase();
  if (w.startsWith('annual')) return 'year';
  if (w.startsWith('daily')) return 'day';
  if (/^\/\s?yr$/.test(w)) return 'year';
  if (/^\/\s?hr$/.test(w)) return 'hour';
  return normalizeInterval(w);
}

// Greenhouse's board API carries no salary field at all, but a board with pay transparency switched
// on renders the range as structured markup inside `content`:
//   div.content-pay-transparency > div.pay-input
//     > div.description  (the employer's boilerplate; sometimes states the period)
//     > div.title        ("Pay Range" | "Canada Annual Pay Range" | "Mexico Monthly Pay Range")
//     > div.pay-range    > span(min) + span.divider + span(max + trailing ISO code)
// Measured live on boards-api airbnb (cycle 605): 139 of 166 postings carry exactly one such block,
// none carried two, so the data was fetched on every run since cycle 212 and then thrown away.
// The trailing ISO code is authoritative and must beat the symbol — 17 of those postings pay in CAD
// and still print "$", so reading the symbol alone would mislabel them USD.
function greenhouseSalary(html) {
  const none = { min: null, max: null, currency: null, interval: null };
  if (!html || !html.includes('pay-range')) return none;
  const $ = cheerio.load(html);
  const block = $('.pay-input').filter((_, el) => $(el).find('.pay-range').length > 0).first();
  if (!block.length) return none;
  const spans = block.find('.pay-range span').filter((_, el) => !$(el).hasClass('divider'));
  const minText = spans.eq(0).text().trim();
  // A board that publishes a single figure rather than a range renders one span; report it as both
  // bounds rather than half a range, which is what the ATSes with numeric fields do too.
  const maxText = spans.length > 1 ? spans.eq(1).text().trim() : minText;
  const min = parseMoney(minText);
  const max = parseMoney(maxText);
  if (min == null && max == null) return none;
  const isoCode = (t) => (t.match(/\b([A-Z]{3})\b/) || [])[1] ?? null;
  // "$" (USD/CAD/AUD/...) and "¥" (JPY/CNY) are shared by several currencies: when the board prints
  // no ISO code, those stay null rather than becoming a guess the buyer would have to re-check.
  const bySymbol = { '£': 'GBP', '€': 'EUR', '₹': 'INR' };
  const currency = isoCode(maxText) || isoCode(minText)
    || bySymbol[(maxText.match(/[^\d\s.,]/) || [])[0]] || null;
  const interval = periodWord(block.find('.title').first().text())
    || periodWord(block.find('.description').first().text());
  return { min, max, currency, interval };
}

// Workday carries no structured compensation field at any depth (measured cycle 2557 on 3 tenants,
// re-confirmed cycle 2572 on 5 more — `jobPostingInfo` has no pay-ish key at any depth), but many
// employers write a real pay figure into the free-text job description anyway, driven by
// pay-transparency law rather than by the API. Validated offline against 50 live postings across 5
// tenants (`corpus/workday-salary-prose.json`, cycle 2572): 24/24 correct, 26/26 correctly null,
// zero false positives — see that corpus and the superseded `corpus/workday-salary-draft.js` for
// the measurement this function was promoted from unchanged.
// A labeled pay anchor. Only text the employer itself marked as pay for THIS job counts; a bare
// "$N" anywhere in a description is never evidence of salary — sign-on bonuses, benefits
// allowances and shift differentials all appear as bare figures on the same boards, sometimes in
// the same posting as the real pay (measured live, okgov).
const WD_PAY_LABEL = /(?:\bcompensation\b(?!\s+for\s+this\s+role)|\bsalary\b|\bpay\s+range\b|\brange\s+of\s+pay\b|\bpayrate\b|\bpay\s+rate\b|\bannual\s+rate\s+of\b|\bhourly\s+rate\b)/gi;
// Words that mean the money nearby is NOT base pay. A forward window is cut at the first of these.
const WD_NOT_PAY = /\b(?:bonus|benefits?\s+allowance|allowance|differential|401|relocation|stipend|reimburs\w*|incentive|equity|overtime|per\s+diem|tuition|additional\s+compensation)\b/i;
const WD_MONEY = /(?:USD|CAD|\$)\s?\d[\d,.]*|\d[\d,.]*\s?(?:USD|CAD)\b/gi;
const WD_WINDOW = 260;

function workdaySalary(text) {
  const none = { min: null, max: null, currency: null, interval: null };
  if (!text) return none;
  const t = String(text);
  const figures = [];
  let intervalText = '';
  let sawUsd = false;
  let sawCad = false;
  WD_PAY_LABEL.lastIndex = 0;
  let lab;
  while ((lab = WD_PAY_LABEL.exec(t)) !== null) {
    let win = t.slice(lab.index, lab.index + WD_WINDOW);
    const bad = win.search(WD_NOT_PAY);
    if (bad >= 0) win = win.slice(0, bad);
    WD_MONEY.lastIndex = 0;
    let m;
    while ((m = WD_MONEY.exec(win)) !== null) {
      const v = parseMoney(m[0]);
      if (v == null) continue;
      if (/USD/i.test(m[0]) || m[0].includes('$')) sawUsd = true;
      if (/CAD/i.test(m[0])) sawCad = true;
      figures.push(v);
    }
    if (win.length) intervalText += ` ${win}`;
  }
  if (!figures.length) return none;
  const interval = periodWord(intervalText);
  // Plausibility gate, keyed to the interval the board itself printed — never to magnitude alone,
  // which is the false-claim class cycles 583-591 kept having to undo.
  const lo = interval === 'hour' ? 2 : 1000;
  const hi = interval === 'hour' ? 2000 : 10000000;
  const ok = figures.filter((v) => v >= lo && v <= hi);
  if (!ok.length) return none;
  // Widest span across every labeled pay figure found, because minSalary/maxSalary filter by RANGE
  // OVERLAP (passesFilters below): a posting paying 168k at Level 4 and 322k at Level 5, or 160k in
  // Chicago and 262k in NYC, genuinely can pay anywhere in the outer band, and narrowing to one
  // level/city would wrongly exclude it from an overlapping filter.
  return {
    min: Math.min(...ok),
    max: Math.max(...ok),
    currency: sawCad && !sawUsd ? 'CAD' : (sawUsd ? 'USD' : null),
    interval,
  };
}

// BambooHR's `compensation` detail field is a short, employer-typed free-text string, not a prose
// description to search inside like Workday's — measured live cycle 3263 on 20 populated postings
// across californiaclosets/prentkeromich: "$50,000-$80,000 per year", "$18-$22 Hourly DOE",
// "$100k - $150k", "$20-$24/hr", always exactly one range (never more than two figures). The ONLY
// unit seen on every sample is "k" meaning thousands (e.g. "$100k" = 100000) — parseMoney alone
// would misread that as 100.
const BAMBOOHR_MONEY = /\$?\s?\d[\d,.]*\s?[kK]?/g;
const BAMBOOHR_CURRENCY_SYMBOLS = { $: 'USD', '£': 'GBP', '€': 'EUR', '₹': 'INR' };
function bambooHrSalary(raw) {
  const none = { min: null, max: null, currency: null, interval: null };
  if (!raw) return none;
  const text = String(raw);
  const figures = (text.match(BAMBOOHR_MONEY) ?? [])
    .map((tok) => {
      const isK = /[kK]\s*$/.test(tok);
      const n = parseMoney(tok.replace(/[kK]\s*$/, ''));
      return n == null ? null : (isK ? n * 1000 : n);
    })
    .filter((n) => n != null);
  if (!figures.length) return none;
  const symbol = (text.match(/[$£€₹]/) ?? [])[0];
  return {
    min: figures[0],
    max: figures.length > 1 ? figures[figures.length - 1] : figures[0],
    currency: symbol ? BAMBOOHR_CURRENCY_SYMBOLS[symbol] : null,
    interval: periodWord(text),
  };
}

// Ashby publishes structured pay when a board turns compensation on: `compensation.summaryComponents[]`
// (and the same shape nested under `compensationTiers[].components[]`) carries real numeric
// `minValue`/`maxValue` plus `currencyCode` and `interval`. Several component types share the array
// (`EquityPercentage`, `Commission`, ...) with null values — only the `Salary` one is a pay range.
// Measured live on jobs.ashbyhq.com/ramp (cycle 212): 138 of 145 postings carried a Salary component.
function ashbySalary(comp) {
  const pools = [comp?.summaryComponents, ...(comp?.compensationTiers ?? []).map((t) => t?.components)];
  for (const pool of pools) {
    if (!Array.isArray(pool)) continue;
    const salary = pool.find((c) => c?.compensationType === 'Salary' && (c.minValue != null || c.maxValue != null));
    if (salary) {
      return {
        min: salary.minValue ?? null,
        max: salary.maxValue ?? null,
        currency: salary.currencyCode ?? null,
        interval: normalizeInterval(salary.interval),
      };
    }
  }
  return { min: null, max: null, currency: null, interval: null };
}

// Greenhouse's job payload carries only the LEAF department -- on a big board that is a
// cost-centre node like "8611 Security Analytics" (Stripe) or "Delivery Solutions Architects"
// (Databricks), not a department anyone would filter on. Measured over 1,907 live postings on
// 5 boards (cycle 611): 76% sit at depth >= 1 in the board's own department tree, up to depth 3
// on Stripe. The board-level /departments endpoint returns every node FLAT with a `parent_id`,
// so one extra call per company (not per job) rebuilds the chain and lets us report the
// top-level department in `department` and the leaf in `team`. Cached per board per run.
const ghDeptCache = new Map();
async function greenhouseDepartments(slug) {
  if (ghDeptCache.has(slug)) return ghDeptCache.get(slug);
  let flat = new Map();
  try {
    const { status, body } = await getJson(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}/departments`);
    if (status === 200) for (const d of body?.departments ?? []) flat.set(d.id, d);
  } catch {
    // A missing/failed tree is not a run failure: we fall back to the leaf name in `department`
    // exactly as every build before 0.1.36 did.
    flat = new Map();
  }
  ghDeptCache.set(slug, flat);
  return flat;
}

// Root-first chain of department names for a leaf id. Guards against a self- or cyclic
// parent_id (seen on hand-edited boards) with a visited set rather than a depth cap.
function greenhouseDeptPath(flat, leafId) {
  const names = [];
  const seen = new Set();
  let cur = flat.get(leafId);
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    if (cur.name) names.push(cur.name);
    cur = cur.parent_id ? flat.get(cur.parent_id) : null;
  }
  return names.reverse();
}

async function fetchGreenhouse(slug) {
  const { status, body } = await getJson(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}/jobs?content=true`);
  if (status === 404) return { jobs: [], notFound: true };
  const jobs = body?.jobs ?? [];
  const deptTree = await greenhouseDepartments(slug);
  return {
    jobs: jobs.map((j) => {
      // Decoded on every run, not only when descriptions are requested: the pay-transparency block
      // lives in `content`, so salary would otherwise be null for anyone scraping without them.
      const html = decodeEntities(j.content);
      const pay = greenhouseSalary(html);
      const workplaceType = j.metadata?.find((m) => /workplace type/i.test(m.name || ''))?.value ?? null;
      // Greenhouse has no structured geography: `location.name` is hand-typed free
      // text, and `offices[]` is NOT used as a fallback because it contradicts the
      // posting on some boards (see src/location.js).
      const geo = parseLocation(j.location?.name);
      const leaf = j.departments?.[0];
      const deptPath = leaf ? greenhouseDeptPath(deptTree, leaf.id) : [];
      // Fall back to the leaf name when the tree is unavailable or the id is not in it, so
      // `department` is never emptier than it was before this field existed.
      const department = deptPath[0] ?? leaf?.name ?? null;
      const team = deptPath.length > 1 ? deptPath[deptPath.length - 1] : null;
      return {
        company: slug, atsSource: 'greenhouse', jobId: String(j.id), title: j.title?.trim() ?? null,
        department, team, departmentPath: deptPath.length ? deptPath : null, employmentType: null,
        workplaceType, isRemote: /remote/i.test(j.location?.name ?? '') || (workplaceType ? /remote/i.test(workplaceType) : false),
        location: j.location?.name ?? null, secondaryLocations: (j.offices ?? []).slice(1).map((o) => o.name),
        country: geo.country, region: geo.region, city: geo.city,
        salaryMin: pay.min, salaryMax: pay.max, salaryCurrency: pay.currency, salaryInterval: pay.interval,
        publishedAt: j.first_published ?? null, updatedAt: j.updated_at ?? null,
        jobUrl: j.absolute_url ?? null, applyUrl: j.absolute_url ?? null,
        descriptionHtml: needDescriptions ? html : null, descriptionText: needDescriptions ? textOf(html) : null,
      };
    }),
  };
}

async function fetchAshby(slug) {
  const { status, body } = await getJson(`https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(slug)}?includeCompensation=true`);
  if (status === 404 || !body?.jobs) return { jobs: [], notFound: true };
  return {
    jobs: body.jobs.map((j) => {
      const pay = ashbySalary(j.compensation);
      return {
      company: slug, atsSource: 'ashby', jobId: j.id, title: j.title?.trim() ?? null,
      department: j.department ?? null, team: j.team ?? null, departmentPath: null,
      employmentType: j.employmentType ?? null, workplaceType: j.workplaceType ?? null, isRemote: j.isRemote ?? null,
      location: j.location ?? null,
      secondaryLocations: (j.secondaryLocations ?? []).map((l) => l.location).filter(Boolean),
      country: j.address?.postalAddress?.addressCountry ?? null,
      region: j.address?.postalAddress?.addressRegion ?? null,
      city: j.address?.postalAddress?.addressLocality ?? null,
      salaryMin: pay.min, salaryMax: pay.max, salaryCurrency: pay.currency, salaryInterval: pay.interval,
      publishedAt: j.publishedAt ?? null, updatedAt: null,
      jobUrl: j.jobUrl ?? null, applyUrl: j.applyUrl ?? null,
      descriptionHtml: needDescriptions ? (j.descriptionHtml ?? null) : null,
      descriptionText: needDescriptions ? textOf(j.descriptionHtml) : null,
      };
    }),
  };
}

async function fetchLever(slug) {
  // Unlike Greenhouse (no pagination at all, confirmed cycle 1940), Lever's postings endpoint
  // honors `skip`/`limit` for real (confirmed this cycle: skip=5&limit=5 returns the NEXT 5
  // postings, not the same 5 again) and raises no error at limit=5000 on a 4,200+-posting board.
  // Fetching the whole board unconditionally therefore wastes bandwidth/memory on large boards
  // for no reason a buyer with a small maxJobsPerCompany would ever need — one real board
  // (`jobgether`) is 4,225 postings / 50 MB in a single response. Apply the same
  // scanCapPerCompany*3 raw-fetch buffer already used by fetchWorkday/fetchSmartRecruiters (the
  // buffer, not the exact scan cap, because filters run after the fetch and need headroom to
  // still find enough matching rows within the capped window). The ceiling used to be a hard
  // 2000 (same self-imposed bug c3692 fixed on Workday) — c3694 measured live that `limit=15000`
  // against `jobgether` (3,323 postings at the time) returns the full board with 0 duplicate ids
  // and no error, so the cap is raised to `ATS_RAW_CAP` with no dedup needed: this is a single
  // unpaged call, not a paging loop, so there is no repeat-page hazard to guard against.
  const rawCap = Math.min(Math.max(scanCapPerCompany * 3, 100), watchMode ? SEED_CAP : ATS_RAW_CAP);
  const res = await requestWithRetry({ url: `https://api.lever.co/v0/postings/${encodeURIComponent(slug)}?mode=json&skip=0&limit=${rawCap}`, timeout: BOARD_TIMEOUT, retry: { limit: 2 }, proxyUrl: await proxyUrlFor(), throwHttpErrors: false, responseType: 'json' });
  // Most well-known "Lever companies" have migrated to another ATS and now 404 here — that is
  // expected, not a failure, and must not fail the whole run (confirmed cycle 196: plaid, brex,
  // ramp, figma, huggingface, cohere, eventbrite, kickstarter all 404).
  if (res.statusCode === 404 || !Array.isArray(res.body)) return { jobs: [], notFound: true };
  return {
    jobs: res.body.map((j) => ({
      company: slug, atsSource: 'lever', jobId: j.id, title: j.text?.trim() ?? null,
      department: j.categories?.department ?? null, team: j.categories?.team ?? null, departmentPath: null,
      employmentType: j.categories?.commitment ?? null, workplaceType: j.workplaceType ?? null,
      isRemote: j.workplaceType ? /remote/i.test(j.workplaceType) : (j.categories?.location ? /remote/i.test(j.categories.location) : null),
      location: j.categories?.location ?? null, secondaryLocations: (j.categories?.allLocations ?? []).slice(1),
      country: normalizeCountry(j.country), region: null, city: null,
      salaryMin: j.salaryRange?.min ?? null, salaryMax: j.salaryRange?.max ?? null, salaryCurrency: j.salaryRange?.currency ?? null,
      salaryInterval: normalizeInterval(j.salaryRange?.interval),
      publishedAt: j.createdAt ? new Date(j.createdAt).toISOString() : null, updatedAt: null,
      jobUrl: j.hostedUrl ?? null, applyUrl: j.applyUrl ?? j.hostedUrl ?? null,
      descriptionHtml: needDescriptions ? (j.description ?? null) : null,
      descriptionText: needDescriptions ? (j.descriptionPlain ?? textOf(j.description)) : null,
    })),
  };
}

async function fetchRecruitee(slug) {
  const res = await requestWithRetry({ url: `https://${encodeURIComponent(slug)}.recruitee.com/api/offers/`, timeout: BOARD_TIMEOUT, retry: { limit: 2 }, proxyUrl: await proxyUrlFor(), throwHttpErrors: false, responseType: 'json' });
  if (res.statusCode !== 200 || !Array.isArray(res.body?.offers)) return { jobs: [], notFound: true };
  return {
    jobs: res.body.offers.map((o) => ({
      company: slug, atsSource: 'recruitee', jobId: String(o.id), title: o.title?.trim() ?? null,
      department: o.department ?? null, team: null, departmentPath: null, employmentType: o.employment_type_code ?? null,
      workplaceType: o.remote ? 'remote' : (o.on_site ? 'onsite' : (o.hybrid ? 'hybrid' : null)), isRemote: !!o.remote,
      location: o.location ?? null,
      secondaryLocations: (Array.isArray(o.locations) ? o.locations : []).slice(1).map((l) => (typeof l === 'string' ? l : (l?.city ?? l?.name))).filter(Boolean),
      country: normalizeCountry(o.country), region: o.state_name ?? null, city: o.city ?? null,
      // Recruitee serves salary.min/max as numeric strings (e.g. "2600"), not numbers — coerce or
      // the dataset schema's declared `number` type rejects the push (found live, cycle 197).
      salaryMin: o.salary?.min != null ? Number(o.salary.min) : null,
      salaryMax: o.salary?.max != null ? Number(o.salary.max) : null,
      salaryCurrency: o.salary?.currency ?? null,
      // Recruitee's `salary.period` ("yearly"/"monthly"/...) was being dropped, so a monthly
      // EUR 2600 and an annual USD 211400 landed in the same column with nothing to tell them
      // apart. Surface it (cycle 212).
      salaryInterval: normalizeInterval(o.salary?.period),
      publishedAt: o.published_at ?? null, updatedAt: o.updated_at ?? null,
      jobUrl: o.careers_url ?? null, applyUrl: o.careers_apply_url ?? o.careers_url ?? null,
      descriptionHtml: needDescriptions ? (o.description ?? null) : null,
      descriptionText: needDescriptions ? textOf(o.description) : null,
    })),
  };
}

async function fetchWorkable(slug) {
  // `details=true` is the ONLY thing it adds: measured live across 8 real boards, the response
  // grows 4.4x-11.3x (avg ~7.6x) and the only new key is `description` — no salary/compensation
  // field is ever derived from it (see the null block below), unlike Greenhouse's `content=true`
  // (needed for salary parsing even when descriptions aren't output) or Ashby's
  // `includeCompensation` (needed for compensation fields). So unlike those two, Workable's detail
  // fetch is pure waste whenever `needDescriptions` is false.
  const detailParam = needDescriptions ? '?details=true' : '';
  const { status, body } = await getJson(`https://apply.workable.com/api/v1/widget/accounts/${encodeURIComponent(slug)}${detailParam}`);
  if (status === 404 || !Array.isArray(body?.jobs)) return { jobs: [], notFound: true };
  return {
    jobs: body.jobs.map((j) => ({
      company: slug, atsSource: 'workable', jobId: j.shortcode ?? null, title: j.title?.trim() ?? null,
      department: j.department ?? null, team: null, departmentPath: null, employmentType: j.employment_type ?? null,
      workplaceType: j.telecommuting ? 'remote' : null, isRemote: !!j.telecommuting,
      location: [j.city, j.state, j.country].filter(Boolean).join(', ') || null,
      secondaryLocations: (j.locations ?? []).slice(1)
        .map((l) => [l.city, l.region, l.country].filter(Boolean).join(', ')).filter(Boolean),
      country: j.country || null, region: j.state || null, city: j.city || null,
      // No compensation field anywhere in the widget payload across the boards checked cycle 198
      // (getresponse, automattic) — same "leave null, don't guess" call as ashby's compensation.
      salaryMin: null, salaryMax: null, salaryCurrency: null, salaryInterval: null,
      publishedAt: j.published_on ? new Date(j.published_on).toISOString() : null, updatedAt: null,
      jobUrl: j.url ?? null, applyUrl: j.application_url ?? j.url ?? null,
      descriptionHtml: needDescriptions ? (j.description ?? null) : null,
      descriptionText: needDescriptions ? textOf(j.description) : null,
    })),
  };
}

// Teamtailor's board is a JSON Feed 1.1 document (`{version,title,items[]}`), not a bespoke shape.
// Each item carries an embedded schema.org JobPosting (`_jobposting`) with `jobLocation`/
// `datePosted`/`hiringOrganization` already resolved — no per-job detail call needed, unlike
// Workday. Measured live (cycle 1952, re-confirmed 1953) on career.teamtailor.com and
// oatly.teamtailor.com: `jobLocation[].address.addressRegion` is NOT a sub-country region — it is
// either a continent name ("Oceania", "North America") or, on single-country boards, a repeat of
// the country name ("Sweden") — never a real state/province, so it is left null rather than
// mislabeled as `region`. `addressCountry` is already an ISO code (normalizeCountry handles it).
// `employmentType` was null on every item sampled across both boards but is read anyway since the
// schema.org field exists — a board that does populate it costs nothing extra to support.
async function fetchTeamtailor(slug) {
  const { status, body } = await getJson(`https://${encodeURIComponent(slug)}.teamtailor.com/jobs.json`);
  if (status === 404 || !Array.isArray(body?.items)) return { jobs: [], notFound: true };
  return {
    jobs: body.items.map((it) => {
      const jp = it._jobposting ?? {};
      const places = Array.isArray(jp.jobLocation) ? jp.jobLocation : [];
      const addr = (p) => p?.address ?? {};
      const primary = addr(places[0]);
      const location = primary.addressLocality ?? null;
      return {
        company: slug, atsSource: 'teamtailor', jobId: it.id, title: it.title?.trim() ?? jp.title?.trim() ?? null,
        department: null, team: null, departmentPath: null, employmentType: jp.employmentType ?? null,
        workplaceType: null, isRemote: /remote/i.test(location ?? ''),
        location, secondaryLocations: places.slice(1).map((p) => addr(p).addressLocality).filter(Boolean),
        country: normalizeCountry(primary.addressCountry), region: null, city: primary.addressLocality ?? null,
        salaryMin: null, salaryMax: null, salaryCurrency: null, salaryInterval: null,
        publishedAt: jp.datePosted ?? it.date_published ?? null, updatedAt: null,
        jobUrl: it.url ?? null, applyUrl: it.url ?? null,
        descriptionHtml: needDescriptions ? (it.content_html ?? null) : null,
        descriptionText: needDescriptions ? textOf(it.content_html) : null,
      };
    }),
  };
}

// Personio's board is `<workzag-jobs><position>` XML, not JSON — no XML dependency exists in this
// Actor yet, so it is parsed with cheerio in xmlMode (already a dependency for Greenhouse's HTML).
// Measured live (cycle 1952, re-confirmed 1953): the title field is `name`, not `title`; `office`
// is free text ("München") parsed the same way Greenhouse's `location.name` is; an empty
// `<workzag-jobs>` (72 B, seen on `holidu`) is a normal zero-posting board, not an error. There is
// no job-URL field in the feed at all — `<tenant>.jobs.personio.de/job/<id>` is a separately
// measured, live-verified pattern (this cycle: fetched it directly, 200, page <title> matches the
// feed's `name`), not a guess.
function personioDescription(pos, $) {
  const sections = pos.children('jobDescriptions').children('jobDescription')
    .map((_, el) => {
      const sec = $(el);
      const name = sec.children('name').first().text().trim();
      const value = sec.children('value').first().html() ?? '';
      return name ? `<h3>${name}</h3>${value}` : value;
    }).get();
  return sections.join('') || null;
}
async function fetchPersonio(slug) {
  const { status, body } = await getText(`https://${encodeURIComponent(slug)}.jobs.personio.de/xml`);
  if (status === 404) return { jobs: [], notFound: true };
  const $ = cheerio.load(body, { xmlMode: true });
  return {
    jobs: $('position').map((_, el) => {
      const p = $(el);
      const text = (tag) => p.children(tag).first().text().trim() || null;
      const office = text('office');
      const additionalOffices = p.children('additionalOffices').children('office').map((__, o) => $(o).text().trim()).get().filter(Boolean);
      const geo = parseLocation(office);
      const id = text('id');
      const descHtml = needDescriptions ? personioDescription(p, $) : null;
      return {
        company: slug, atsSource: 'personio', jobId: id, title: text('name'),
        department: text('department'), team: null, departmentPath: null, employmentType: text('employmentType'),
        workplaceType: null, isRemote: /remote/i.test(office ?? '') || additionalOffices.some((o) => /remote/i.test(o)),
        location: office, secondaryLocations: additionalOffices,
        country: geo.country, region: geo.region, city: geo.city,
        salaryMin: null, salaryMax: null, salaryCurrency: null, salaryInterval: null,
        publishedAt: text('createdAt'), updatedAt: null,
        jobUrl: id ? `https://${encodeURIComponent(slug)}.jobs.personio.de/job/${encodeURIComponent(id)}` : null,
        applyUrl: id ? `https://${encodeURIComponent(slug)}.jobs.personio.de/job/${encodeURIComponent(id)}` : null,
        descriptionHtml: descHtml, descriptionText: needDescriptions ? textOf(descHtml) : null,
      };
    }).get(),
  };
}

// Breezy's board is a flat JSON array, title field `name` again (not `title`), `url` prebuilt. The
// vendor's own demo tenant (breezy.breezy.hr) is the only one sampled in cycle 1952 — this cycle
// confirmed a REAL customer tenant (`the-san-francisco-standard`, pulled from a rival Actor's
// `exampleRunInput` rather than guessed) and found two fields the demo tenant's minimal rows did
// not show: `location` is a STRUCTURED object (country/state/city, not free text — no parseLocation
// needed) with a real `is_remote` boolean, and a free-text `salary` field ("$25 / hour") that
// parses with the same parseMoney/periodWord helpers built for Greenhouse's pay-transparency block.
// The `?location=`/`?department=` query params are confirmed silently ignored on the real tenant
// (byte-identical response with both params set) — same fails-open shape as Greenhouse/Workable.
function breezySalary(raw) {
  const none = { min: null, max: null, currency: null, interval: null };
  if (!raw || !String(raw).trim()) return none;
  const min = parseMoney(raw);
  if (min == null) return none;
  const currency = /€/.test(raw) ? 'EUR' : /£/.test(raw) ? 'GBP' : /\$/.test(raw) ? 'USD' : null;
  return { min, max: min, currency, interval: periodWord(raw) };
}
async function fetchBreezy(slug) {
  const { status, body } = await getJson(`https://${encodeURIComponent(slug)}.breezy.hr/json`);
  if (status === 404 || !Array.isArray(body)) return { jobs: [], notFound: true };
  return {
    jobs: body.map((j) => {
      const loc = j.location ?? {};
      const secondary = (Array.isArray(j.locations) ? j.locations : []).slice(1);
      const pay = breezySalary(j.salary);
      return {
        company: slug, atsSource: 'breezy', jobId: j.id, title: j.name?.trim() ?? null,
        department: j.department ?? null, team: null, departmentPath: null, employmentType: j.type?.name ?? null,
        workplaceType: loc.is_remote ? 'remote' : null, isRemote: !!loc.is_remote,
        location: loc.name ?? null, secondaryLocations: secondary.map((l) => l?.name).filter(Boolean),
        country: loc.country?.name ?? null, region: loc.state?.name ?? null, city: loc.city ?? null,
        salaryMin: pay.min, salaryMax: pay.max, salaryCurrency: pay.currency, salaryInterval: pay.interval,
        publishedAt: j.published_date ?? null, updatedAt: null,
        jobUrl: j.url ?? null, applyUrl: j.url ?? null,
        descriptionHtml: null, descriptionText: null,
      };
    }),
  };
}

// Rippling's board API is public and keyless, confirmed cross-tenant live (cycle 3248/3250/3251 on
// `rippling` itself plus 5 third-party boards found via WebSearch — findhelp, joinroot, nocd,
// capacity, skillable-careers): `GET /platform/api/ats/v1/board/<slug>/jobs` returns a bare JSON
// array, each row carrying exactly `uuid`/`name`/`department.label`/`url`/`workLocation.label` and
// nothing else — no pagination observed up to 717 rows. The per-job detail call
// (`.../jobs/<uuid>`) is the only source of the description (`description.company` +
// `description.role`, both HTML — the "company" block is boilerplate, the "role" block is the
// actual posting body, confirmed on 5 live tenants), `employmentType` (its `.id` is the
// human-readable string, e.g. "Salaried, full-time" — `.label` is Rippling's own internal enum
// code like "SALARIED_FT", the REVERSE of every other ATS this Actor reads), `createdOn`
// (publication date, full ISO-8601 with a numeric offset), the full `workLocations[]` array, and
// `payRangeDetails[]` (structured salary: `location`/`currency`/`frequency`/`rangeStart`/
// `rangeEnd`/`isRemote` per geo tier — `frequency` is an upper-case word like "YEAR" that
// normalizeInterval already lower-cases and matches). Same shape-split as SmartRecruiters/Workday
// below, so the pre-filter + per-company cap runs BEFORE the detail call.
//
// `workLocation.label` wraps remote/hybrid postings as `"Remote (<place>)"` / `"Hybrid (<place>)"`
// (e.g. "Hybrid (Chicago, Illinois, US)") or, with no place at all, a bare `"Remote"` — a format
// `parseLocation` does not recognise on its own (verified live: both forms parse to three nulls).
// Stripped here, not in location.js, since it is this one ATS's own convention, not a cross-board
// one — see the "Remote (...)"/"Hybrid (...)" open gap c3248 flagged.
function ripplingLocation(label) {
  if (!label) return { place: null, workplaceType: null, isRemote: false };
  const m = String(label).match(/^(remote|hybrid|on-?site)\s*(?:\(([^)]*)\))?$/i);
  if (!m) return { place: label, workplaceType: null, isRemote: /remote/i.test(label) };
  const workplaceType = m[1].toLowerCase().replace(/-/g, '');
  return { place: m[2] || null, workplaceType, isRemote: workplaceType === 'remote' };
}
// `detail.workLocations[]` is the UNORDERED set of every location the posting group covers, NOT a
// primary-first list: Rippling's list endpoint emits one row per (job x location), each row with
// its own uuid and its own `workLocation.label`, and every row of the group returns the SAME
// `workLocations` array (measured live cycle 3252 on findhelp: both "Customer Success Associate"
// rows return `["Austin, TX", "Madison, WI"]`, one row labelled Austin and the other Madison). So
// the primary must be removed BY VALUE, not by index — a `.slice(1)` reports the row's own primary
// back as a secondary location whenever the primary is not element 0, and drops the real other
// location in the same move (hit 2 of 25 live detail rows, cycle 3252).
// Exact string removal covers 23 of those 25; the other 2 are the abbreviation disagreement c3251
// measured (list "Remote (Atlanta, Georgia, US)" vs detail "Remote (Atlanta, GA, US)", same for
// Chicago/Illinois vs IL), which is why there is a loose fallback on the city token alone. The
// fallback only runs when exact removal found nothing, so a genuinely-extra location is never
// dropped by it; if neither pass matches, every entry really is additional and all are kept.
function ripplingPlaceKey(label) {
  const place = ripplingLocation(label).place ?? '';
  return place.split(',')[0].toLowerCase().replace(/[^a-z0-9]/g, '');
}
function ripplingSecondaryLocations(primaryLabel, workLocations) {
  const all = (workLocations ?? []).map((l) => String(l));
  if (!primaryLabel) return all;
  const exact = all.filter((l) => l !== primaryLabel);
  if (exact.length < all.length) return exact;
  const key = ripplingPlaceKey(primaryLabel);
  const loose = key ? all.filter((l) => ripplingPlaceKey(l) !== key) : all;
  return loose.length < all.length ? loose : all;
}
async function fetchRipplingDetail(slug, uuid) {
  try {
    const { status, body } = await getJson(`https://api.rippling.com/platform/api/ats/v1/board/${encodeURIComponent(slug)}/jobs/${encodeURIComponent(uuid)}`);
    return status === 200 ? body : null;
  } catch {
    return null;
  }
}
async function fetchRippling(slug) {
  const { status, body } = await getJson(`https://api.rippling.com/platform/api/ats/v1/board/${encodeURIComponent(slug)}/jobs`);
  if (status === 404 || !Array.isArray(body)) return { jobs: [], notFound: true };
  const raw = body;

  const mapped = raw.map((j) => {
    const loc = ripplingLocation(j.workLocation?.label ?? null);
    const geo = parseLocation(loc.place);
    return {
      company: slug, atsSource: 'rippling', jobId: j.uuid ?? null, title: j.name?.trim() ?? null,
      department: j.department?.label ?? null, team: null, departmentPath: null, employmentType: null,
      workplaceType: loc.workplaceType, isRemote: loc.isRemote,
      location: j.workLocation?.label ?? null, secondaryLocations: [],
      country: geo.country, region: geo.region, city: geo.city,
      salaryMin: null, salaryMax: null, salaryCurrency: null, salaryInterval: null,
      publishedAt: null, updatedAt: null,
      jobUrl: j.url ?? null, applyUrl: j.url ?? null,
      descriptionHtml: null, descriptionText: null,
      _uuid: j.uuid,
    };
  });

  const kept = [];
  // NEW c3292: true only when the cap actually cut the scan short (more of `mapped` was left
  // unlooked-at), not when `mapped` simply ran out at the same count -- same distinction the
  // outer per-company loop makes for the fetchers that don't pre-filter internally.
  let cappedByScan = false;
  for (const job of mapped) {
    if (!passesFilters(job, RIPPLING_DEFERRED)) continue;
    kept.push(job);
    if (kept.length >= scanCapPerCompany) { cappedByScan = true; break; }
  }
  if (ripplingNeedsDetail) {
    for (const job of kept) {
      if (!timeBudgetOk()) break;
      // An already-delivered posting is dropped before any push/charge, so a detail request on
      // it is pure waste — same skip SmartRecruiters/Workday already make on an incremental watch
      // run above.
      if (watchMode && !seeding && watchSeen.has(String(watchIdFor(job)))) continue;
      const detail = await fetchRipplingDetail(slug, job._uuid);
      if (detail) {
        const html = [detail.description?.company, detail.description?.role].filter(Boolean).join('');
        job.descriptionHtml = html || null;
        job.descriptionText = textOf(html);
        job.publishedAt = detail.createdOn ? new Date(detail.createdOn).toISOString() : null;
        job.employmentType = detail.employmentType?.id ?? null;
        // NOT Greenhouse's `offices.slice(1)` / Breezy's `locations.slice(1)` convention —
        // Rippling's array is unordered, so the primary is removed by value. See
        // ripplingSecondaryLocations above for the live measurement behind that.
        job.secondaryLocations = ripplingSecondaryLocations(job.location, detail.workLocations);
        // Pick the pay tier matching this job's own remote-ness when more than one geo tier is
        // published and it's ambiguous which applies; otherwise the first entry. Never average or
        // sum across tiers — that would invent a number no tier actually posted.
        const ranges = detail.payRangeDetails ?? [];
        const pay = ranges.find((r) => r.isRemote === job.isRemote) ?? ranges[0];
        if (pay) {
          job.salaryMin = pay.rangeStart ?? null;
          job.salaryMax = pay.rangeEnd ?? null;
          job.salaryCurrency = pay.currency ?? null;
          job.salaryInterval = normalizeInterval(pay.frequency);
        }
      }
    }
  }
  kept.forEach((j) => { delete j._uuid; });
  return { jobs: kept, rawCount: raw.length, cappedByScan };
}

// BambooHR's careers-widget API is public and keyless, confirmed live cycle 3263 on 3 real tenants
// (acino, californiaclosets, prentkeromich): `GET /careers/list` returns `{meta:{totalCount},
// result:[{id,jobOpeningName,departmentId,departmentLabel,employmentStatusLabel,employmentType,
// location:{city,state},atsLocation:{...always null},isRemote,locationType}]}`, no pagination seen
// up to 43 rows. `employmentStatusLabel` is NOT a reliable employment-type field — on acino it
// reads "Active" (a job-open/closed status), while on californiaclosets/prentkeromich it reads
// "Full-Time"/"Full Time" (an actual employment type); `employmentType` itself was null on every
// row checked on all 3 tenants. Passed through as-is (same honest-disclosure call as Rippling's
// reversed label/id convention above) rather than guessed at. `isRemote`/`locationType` were null
// or an unexplained small integer on every row seen, so no workplaceType/isRemote is derived from
// them here — a wrong remote flag is worse than a missing one.
// The per-job detail call (`/careers/{id}/detail`) is the only source of the description
// (`description`, HTML), the posting date (`datePosted`, `YYYY-MM-DD`), the compensation prose
// (see bambooHrSalary above) and — unlike Rippling — the COUNTRY: `location.addressCountry` is
// detail-only; the list's own `location` has city/state but no country at all, and `atsLocation`
// is null on every row seen. See bambooHrNeedsDetail/BAMBOOHR_DEFERRED for how that is handled.
async function fetchBambooHrDetail(slug, id) {
  const { status, body } = await getJsonStrict(`https://${encodeURIComponent(slug)}.bamboohr.com/careers/${encodeURIComponent(id)}/detail`);
  return status === 200 ? body?.result?.jobOpening ?? null : null;
}
async function fetchBambooHr(slug) {
  const { status, body } = await getJsonStrict(`https://${encodeURIComponent(slug)}.bamboohr.com/careers/list`);
  if (status !== 200 || !Array.isArray(body?.result)) return { jobs: [], notFound: true };
  const raw = body.result;

  const mapped = raw.map((j) => {
    const place = [j.location?.city, j.location?.state].filter(Boolean).join(', ') || null;
    const geo = parseLocation(place);
    return {
      company: slug, atsSource: 'bamboohr', jobId: j.id != null ? String(j.id) : null,
      title: j.jobOpeningName?.trim() ?? null,
      department: j.departmentLabel ?? null, team: null, departmentPath: null,
      employmentType: j.employmentType ?? j.employmentStatusLabel ?? null,
      workplaceType: null, isRemote: j.isRemote === true,
      location: place, secondaryLocations: [],
      country: geo.country, region: geo.region ?? j.location?.state ?? null, city: geo.city ?? j.location?.city ?? null,
      salaryMin: null, salaryMax: null, salaryCurrency: null, salaryInterval: null,
      publishedAt: null, updatedAt: null,
      jobUrl: `https://${slug}.bamboohr.com/careers/${j.id}`, applyUrl: `https://${slug}.bamboohr.com/careers/${j.id}`,
      descriptionHtml: null, descriptionText: null,
      _id: j.id,
    };
  });

  const kept = [];
  let cappedByScan = false; // NEW c3292: true only when the cap cut the scan short, see Rippling's fetcher above
  for (const job of mapped) {
    if (!passesFilters(job, BAMBOOHR_DEFERRED)) continue;
    kept.push(job);
    if (kept.length >= scanCapPerCompany) { cappedByScan = true; break; }
  }
  if (bambooHrNeedsDetail) {
    for (const job of kept) {
      if (!timeBudgetOk()) break;
      if (watchMode && !seeding && watchSeen.has(String(watchIdFor(job)))) continue;
      const detail = await fetchBambooHrDetail(slug, job._id);
      if (detail) {
        job.descriptionHtml = detail.description ?? null;
        job.descriptionText = textOf(detail.description);
        job.publishedAt = detail.datePosted ? new Date(detail.datePosted).toISOString() : null;
        const country = detail.location?.addressCountry ?? null;
        if (country) job.country = country;
        job.region ??= detail.location?.state ?? null;
        job.city ??= detail.location?.city ?? null;
        const pay = bambooHrSalary(detail.compensation);
        job.salaryMin = pay.min;
        job.salaryMax = pay.max;
        job.salaryCurrency = pay.currency;
        job.salaryInterval = pay.interval;
      }
    }
  }
  kept.forEach((j) => { delete j._id; });
  return { jobs: kept, rawCount: raw.length, cappedByScan };
}

// SmartRecruiters' list endpoint (`/postings`) does not carry the job description — that only
// comes back from a per-job detail call (`/postings/<id>`, `jobAd.sections`). To avoid one HTTP
// request per posting on large boards (BMWDealerCareers alone has 194), filter on the cheap
// list-level fields first and only fetch full detail for the jobs that already pass and are
// within maxJobsPerCompany.
async function fetchSmartRecruitersDetail(slug, id) {
  try {
    const { status, body } = await getJson(`https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(slug)}/postings/${encodeURIComponent(id)}`);
    return status === 200 ? body : null;
  } catch {
    return null;
  }
}

async function fetchSmartRecruiters(slug) {
  const pageSize = 100;
  // Ceiling was a hard 2000 (same self-imposed bug c3692 fixed on Workday). Measured live c3694
  // against `BoschGroup` (5,178 postings): paging to the very end with `offset`/`totalFound` had
  // 0 overlap between any two pages, so no clamp-and-repeat trap was observed on this tenant —
  // unlike Workday's `nvidia.wd5`. The dedup/no-progress guard below is still added as the same
  // cheap insurance Workday needed, since raising the cap is exactly the change that would turn
  // an unobserved clamping tenant into a silent double-charge if one exists.
  const rawCap = Math.min(Math.max(scanCapPerCompany * 3, pageSize), watchMode ? SEED_CAP : ATS_RAW_CAP);
  const raw = [];
  const seenIds = new Set(); // c3694 no-progress guard, see the repeat-page note in the loop below
  let offset = 0;
  let total = null;
  let notFoundFlag = false;
  // c3484: paging that stops on the raw cap or the run clock leaves pages UNREAD, which is not the
  // same as an exhausted board. Only the `closed` event cares (a board read short looks like every
  // unread posting came down), so it is reported as its own flag rather than folded into
  // `partial`, which already means something narrower (a page that failed after retries).
  let pagingCutShort = false;
  for (;;) {
    if (raw.length >= rawCap) { pagingCutShort = true; break; }
    if (!timeBudgetOk()) { pagingCutShort = true; break; }
    const { status, body } = await getJson(`https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(slug)}/postings?limit=${pageSize}&offset=${offset}`);
    if (status === 404) { notFoundFlag = true; break; }
    if (offset === 0) total = body?.totalFound ?? null;
    const content = body?.content ?? [];
    if (!content.length) break;
    // c3694: dedup on the posting id and stop as soon as a page adds nothing new, same guard
    // c3692 added to fetchWorkday for a tenant that clamped its own result set and then served
    // the same page forever past that clamp instead of an empty one. A repeat page here is an
    // exhausted DISTINCT set, so it only counts as "cut short" if `totalFound` was never reached.
    const fresh = content.filter((p) => {
      const key = p.id != null ? String(p.id) : null;
      if (!key) return true; // unkeyable row: keep it rather than silently dropping a real posting
      if (seenIds.has(key)) return false;
      seenIds.add(key);
      return true;
    });
    if (!fresh.length) { if (total == null || raw.length < total) pagingCutShort = true; break; }
    raw.push(...fresh);
    offset += pageSize;
    if (total != null && total > 0 && offset >= total) break;
  }
  if (notFoundFlag) return { jobs: [], notFound: true };

  const mapped = raw.map((p) => {
    const loc = p.location ?? {};
    return {
      company: slug, atsSource: 'smartrecruiters', jobId: String(p.id), title: p.name?.trim() ?? null,
      department: p.department?.label ?? p.function?.label ?? null, team: null, departmentPath: null,
      employmentType: p.typeOfEmployment?.label ?? null,
      workplaceType: loc.remote ? 'remote' : (loc.hybrid ? 'hybrid' : (loc.city ? 'onsite' : null)),
      isRemote: !!loc.remote,
      location: [loc.city, loc.region, loc.country].filter(Boolean).join(', ') || (loc.remote ? 'Remote' : null),
      secondaryLocations: [],
      country: normalizeCountry(loc.country), region: loc.region || null, city: loc.city || null,
      // No compensation field observed on any real posting checked cycle 198 — leave null.
      salaryMin: null, salaryMax: null, salaryCurrency: null, salaryInterval: null,
      publishedAt: p.releasedDate ?? null, updatedAt: null,
      // The list endpoint (`/postings`) never carries postingUrl/applyUrl — confirmed live cycle
      // 198 (both fields absent on every raw posting checked). The URL format is deterministic
      // (`jobs.smartrecruiters.com/<company>/<id>`, slug suffix optional, confirmed 200 without
      // it), so build it rather than leave it null; the detail call below overwrites applyUrl
      // with the real referral-tagged link when includeDescriptions fetches it anyway.
      jobUrl: `https://jobs.smartrecruiters.com/${encodeURIComponent(slug)}/${encodeURIComponent(p.id)}`,
      applyUrl: `https://jobs.smartrecruiters.com/${encodeURIComponent(slug)}/${encodeURIComponent(p.id)}`,
      descriptionHtml: null, descriptionText: null,
      _rawId: p.id,
    };
  });

  const kept = [];
  let cappedByScan = false; // NEW c3292: true only when the cap cut the scan short, see Rippling's fetcher above
  for (const job of mapped) {
    if (!passesFilters(job, SMARTRECRUITERS_DEFERRED)) continue;
    kept.push(job);
    if (kept.length >= scanCapPerCompany) { cappedByScan = true; break; }
  }
  if (smartRecruitersNeedsDetail) {
    for (const job of kept) {
      if (!timeBudgetOk()) break;
      // An already-delivered posting will be dropped before any push/charge, so spending a
      // detail request on it is pure waste — most of an incremental watch run is exactly that.
      if (watchMode && !seeding && watchSeen.has(String(watchIdFor(job)))) continue;
      const detail = await fetchSmartRecruitersDetail(slug, job._rawId);
      if (detail?.applyUrl) job.applyUrl = detail.applyUrl;
      if (detail?.postingUrl) job.jobUrl = detail.postingUrl;
      const sections = detail?.jobAd?.sections;
      if (sections) {
        const order = ['companyDescription', 'jobDescription', 'qualifications', 'additionalInformation'];
        const html = order.filter((k) => sections[k]?.text).map((k) => `<h3>${sections[k].title}</h3>${sections[k].text}`).join('');
        job.descriptionHtml = html || null;
        job.descriptionText = textOf(html);
      }
      // Reuses workdaySalary() unchanged (cycle 3901) — same labeled-pay-anchor prose shape, same
      // pay-transparency-law origin, just a different ATS's free text. `job.descriptionText` is
      // set above whenever `sections` exists, independent of whether the buyer asked for
      // descriptions in the output (stripped later at push time if `includeDescriptions` is off —
      // see the SALARY_BLIND_ATS comment below), so this runs off the same text either way.
      const pay = workdaySalary(job.descriptionText);
      job.salaryMin = pay.min;
      job.salaryMax = pay.max;
      job.salaryCurrency = pay.currency;
      job.salaryInterval = pay.interval;
    }
  }
  kept.forEach((j) => { delete j._rawId; });
  // `rawCount` is the board's size BEFORE passesFilters ran above. fetchAuto uses it (not
  // jobs.length) to decide whether the board exists at all — see the note there.
  return { jobs: kept, rawCount: raw.length, cappedByScan, pagingCutShort };
}

// Workday's slug is not a single company identifier like the other five ATSes — its public
// career-board API is namespaced by tenant *and* wdN host *and* site (e.g. Walmart's board lives
// at `walmart.wd5.myworkdayjobs.com/WalmartExternal`), so the slug format here is
// `"<host>/<site>"`, e.g. `"okgov.wd1.myworkdayjobs.com/okgovjobs"`. Verified live (cycle 262):
// `POST https://<host>/wday/cxs/<tenant>/<site>/jobs` with body `{appliedFacets:{}, limit, offset,
// searchText:""}` returns `{total, jobPostings:[...]}`, no auth needed — `tenant` is the host's
// first label. `limit` caps at 20 per page (21+ returns HTTP 400); `total` is only meaningful on
// the offset-0 page (later pages return `total: 0` on some tenants — a real, reproducible quirk,
// not a bug in this code), so it's captured once and reused as the pagination stop condition.
async function fetchWorkdayDetail(host, tenant, site, externalPath) {
  try {
    const { status, body } = await getJson(`https://${host}/wday/cxs/${tenant}/${site}${externalPath}`);
    return status === 200 ? body : null;
  } catch {
    return null;
  }
}

async function fetchWorkday(slug) {
  const slashAt = slug.indexOf('/');
  const host = slashAt === -1 ? slug : slug.slice(0, slashAt);
  const site = slashAt === -1 ? '' : slug.slice(slashAt + 1);
  if (!site || !/\.myworkdayjobs\.com$/i.test(host)) return { jobs: [], notFound: true };
  const tenant = host.split('.')[0];
  const pageSize = 20;
  const rawCap = Math.min(Math.max(scanCapPerCompany * 3, pageSize), watchMode ? SEED_CAP : ATS_RAW_CAP);
  const raw = [];
  const seenKeys = new Set(); // c3692 no-progress guard, see the repeat-page note in the loop below
  let offset = 0;
  let total = null;
  let notFoundFlag = false;
  let partial = false;
  let pagingCutShort = false; // c3484, see fetchSmartRecruiters' own note: cap/clock != exhausted board
  for (;;) {
    if (raw.length >= rawCap) { pagingCutShort = true; break; }
    if (!timeBudgetOk()) { pagingCutShort = true; break; }
    let res;
    try {
      res = await requestWithRetry({
        url: `https://${host}/wday/cxs/${tenant}/${site}/jobs`, method: 'POST',
        json: { appliedFacets: {}, limit: pageSize, offset, searchText: '' },
        timeout: BOARD_TIMEOUT, retry: { limit: 2 }, proxyUrl: await proxyUrlFor(),
        throwHttpErrors: false, responseType: 'json',
      });
    } catch (e) {
      // Page 0 failing means we have nothing at all for this company -- let it propagate so the
      // caller marks the whole company errored, same as before. A LATER page failing after 3
      // retries used to also throw here, which discarded every posting already collected from
      // earlier pages in `raw` -- return what was fetched instead of nothing (h243).
      if (offset === 0) throw e;
      log.warning(`${host}/${site}: page fetch at offset ${offset} failed after retries (${e.message}) -- returning the ${raw.length} posting(s) already fetched from earlier pages instead of discarding them.`);
      partial = true;
      break;
    }
    if (res.statusCode !== 200) { if (offset === 0) notFoundFlag = true; break; }
    if (offset === 0) total = res.body?.total ?? null;
    const postings = res.body?.jobPostings ?? [];
    if (!postings.length) break;
    // c3692 no-progress guard, REQUIRED by raising rawCap above 2000 — not cosmetic. Some tenants
    // clamp their own result set and then serve the SAME page for every deeper offset instead of
    // an empty one: `nvidia.wd5` returns byte-identical postings at offsets 2000/2400/3000/5000
    // (measured live c3692, and it reports `total: 0` on non-zero-offset pages, so the clamp is
    // not always readable from `total` either). The old `offset >= total` stop only hides that by
    // luck — with `total` absent or clamped, paging past the clamp would spin to the cap pushing
    // duplicate postings, which `passesFilters`/`kept` would then PUSH AND CHARGE as real rows.
    // Dedup on the requisition id (bulletFields[0], same key `jobId` uses) with externalPath as
    // the fallback, and stop as soon as a page adds nothing new. `offset` still advances by
    // pageSize because it indexes the API's own list, not our kept set.
    const fresh = postings.filter((p) => {
      const key = (p.bulletFields ?? [])[0] || p.externalPath || null;
      if (!key) return true; // unkeyable row: keep it rather than silently dropping a real posting
      if (seenKeys.has(key)) return false;
      seenKeys.add(key);
      return true;
    });
    // A repeat page means the tenant stopped giving us new data. That is an exhausted DISTINCT set,
    // so it only counts as "cut short" if we never reached the size the board declared — matching
    // this fetcher's existing rule that a cap/clock stop is not the same as an exhausted board.
    if (!fresh.length) { if (total == null || raw.length < total) pagingCutShort = true; break; }
    raw.push(...fresh);
    offset += pageSize;
    if (total != null && total > 0 && offset >= total) break;
  }
  if (notFoundFlag) return { jobs: [], notFound: true };

  // List-level fields only (title, locationsText, a relative "Posted N Days Ago" string, and the
  // requisition id in bulletFields) — no department, employment type, exact date or description
  // without a per-job detail call, same tradeoff `fetchSmartRecruiters` already makes above.
  // Workday publishes NO structured geography in the list payload — `locationsText` is the only
  // place field there (measured cycle 609 across 5 live boards: the list keys are exactly title,
  // externalPath, locationsText, postedOn, bulletFields). But its text follows board conventions
  // `parseLocation` already handles ("US, CA, Santa Clara", "France - Paris", "Canada, Toronto"),
  // so city/region/country fill here WITHOUT the per-job detail call. Strings that are not places
  // — Workday's "3 Locations" multi-site placeholder, "Statewide", and okgov's county names —
  // parse to null by design rather than becoming a bogus city.
  const mapped = raw.map((p) => {
    const geo = parseLocation(p.locationsText);
    return {
      company: tenant, atsSource: 'workday', jobId: (p.bulletFields ?? [])[0] || p.externalPath || null,
      title: p.title?.trim() ?? null,
      department: null, team: null, departmentPath: null, employmentType: null, workplaceType: null,
      isRemote: /remote/i.test(p.locationsText ?? ''),
      location: p.locationsText ?? null, secondaryLocations: [],
      country: geo.country, region: geo.region, city: geo.city,
      salaryMin: null, salaryMax: null, salaryCurrency: null, salaryInterval: null,
      publishedAt: null, updatedAt: null,
      jobUrl: `https://${host}/${site}${p.externalPath}`, applyUrl: `https://${host}/${site}${p.externalPath}`,
      descriptionHtml: null, descriptionText: null,
      _externalPath: p.externalPath,
    };
  });

  const kept = [];
  let cappedByScan = false; // NEW c3292: true only when the cap cut the scan short, see Rippling's fetcher above
  for (const job of mapped) {
    if (!passesFilters(job, WORKDAY_DEFERRED)) continue;
    kept.push(job);
    if (kept.length >= scanCapPerCompany) { cappedByScan = true; break; }
  }
  if (workdayNeedsDetail) {
    for (const job of kept) {
      if (!timeBudgetOk()) break;
      if (watchMode && !seeding && watchSeen.has(String(watchIdFor(job)))) continue;
      const detail = await fetchWorkdayDetail(host, tenant, site, job._externalPath);
      const info = detail?.jobPostingInfo;
      if (info) {
        job.descriptionHtml = info.jobDescription ?? null;
        job.descriptionText = textOf(info.jobDescription);
        // Read from the cheerio-stripped text, not the raw HTML — the corpus this was validated
        // against (cycle 2572) was itself textOf'd, and the raw HTML still carries literal `&#xa;`
        // that textOf turns into a space, which the label/window regexes assume.
        const pay = workdaySalary(job.descriptionText);
        job.salaryMin = pay.min;
        job.salaryMax = pay.max;
        job.salaryCurrency = pay.currency;
        job.salaryInterval = pay.interval;
        job.employmentType = info.timeType ?? null;
        // `info.location` is Workday's own resolved single place for this requisition (it already
        // turns a list-level "2 Locations" into a real single value, e.g. okgov's
        // "Muskogee County") and is preferred over `jobRequisitionLocation.descriptor`, which on
        // county-government boards is a specific facility's street address, not a place name
        // ("Muskogee - 3031 N 32nd St" for that same posting) — measured live on okgov, h229(d).
        // Falling back to the descriptor only when `info.location` is absent keeps the "3
        // Locations" -> single-place resolution this line exists for, without downgrading a clean
        // county/city name to a street address on boards that publish one.
        job.location = info.location ?? info.jobRequisitionLocation?.descriptor ?? job.location;
        // The detail call is the ONE place Workday publishes structured geography, and only for
        // country — there is no city/region field at any depth (measured cycle 609). Two rules:
        // (1) normalise the descriptor through the same vocabulary the parsed sources use, because
        // Workday writes "United States of America" where Greenhouse/Ashby rows say "United
        // States" — shipping both spellings would silently break the cross-source country grouping
        // the listing sells; (2) never let it blank a country the list text already gave us, and
        // never touch city/region, which only `locationsText` can supply.
        const descriptor = info.country?.descriptor ?? null;
        const structured = descriptor ? parseLocation(descriptor).country : null;
        job.country = structured ?? descriptor ?? job.country;
        // The detail call also RESOLVES the list-level placeholder: a posting listed as
        // "3 Locations" carries its real single place here ("California - San Francisco"),
        // and the line above has just moved it into `job.location`. Re-parse that better
        // string to fill city/region the placeholder could never yield. Fills nulls only,
        // so a value already derived from the list text is never overwritten, and okgov's
        // street-address descriptors ("Stringtown - 13001 N Highway 69") still parse to
        // null rather than inventing a city.
        if (!job.city || !job.region) {
          const fromDetail = parseLocation(job.location);
          job.city ??= fromDetail.city;
          job.region ??= fromDetail.region;
        }
        job.publishedAt = info.startDate ? new Date(info.startDate).toISOString() : null;
        job.jobUrl = info.externalUrl ?? job.jobUrl;
        job.applyUrl = info.externalUrl ?? job.applyUrl;
        // Workday has no dedicated "department" field in the public postings API; the hiring
        // organization name (e.g. "131 DEPARTMENT OF CORRECTIONS") is the closest real substitute
        // and matches what boards actually render as the owning org — verified live, cycle 262.
        job.department = detail?.hiringOrganization?.name ?? null;
      }
    }
  }
  kept.forEach((j) => { delete j._externalPath; });
  // `rawCount` is the board's size BEFORE the `passesFilters` pre-filter above ran, same shape as
  // SmartRecruiters' `rawCount` (h928) — Workday pre-filters internally too, so `jobs.length` alone
  // is already post-filter and cannot answer "does this board exist" or label a log line honestly.
  return { jobs: kept, partial, rawCount: raw.length, cappedByScan, pagingCutShort };
}

const FETCHERS = {
  greenhouse: fetchGreenhouse, ashby: fetchAshby, lever: fetchLever, recruitee: fetchRecruitee,
  workable: fetchWorkable, smartrecruiters: fetchSmartRecruiters, workday: fetchWorkday,
  teamtailor: fetchTeamtailor, personio: fetchPersonio, breezy: fetchBreezy, rippling: fetchRippling,
  bamboohr: fetchBambooHr,
};

// Tries every auto-detectable platform for one slug in parallel and keeps the largest populated
// board (in AUTO_DETECT_ATS priority order as the tie-break only). A slug existing as an empty
// board on one platform and a populated one on another (rare, but real — generic slugs like "demo")
// resolves to whichever platform has jobs; if none do, the first non-404 board wins so an existing-
// but-currently-empty board is still reported honestly rather than as "not found anywhere".
async function fetchAuto(slug) {
  const settled = await Promise.allSettled(AUTO_DETECT_ATS.map((ats) => FETCHERS[ats](slug)));
  const hits = AUTO_DETECT_ATS
    .map((ats, i) => ({ ats, outcome: settled[i] }))
    .filter((h) => h.outcome.status === 'fulfilled' && !h.outcome.value.notFound);
  // SmartRecruiters' postings endpoint returns 200 with an empty page for a company slug that
  // doesn't exist at all (no 404, unlike the other 5) — so an empty SmartRecruiters hit alone isn't
  // trustworthy evidence the slug is a real board there versus not on any platform. Only count it
  // when it actually has jobs; the other 5 fetchers all 404/non-200 on a truly unknown slug, so an
  // empty hit from one of those is a genuine (real board, zero current openings) signal.
  // Board size BEFORE any filtering. SmartRecruiters is the only auto-detect fetcher that runs
  // passesFilters inside itself (it must, to avoid one detail request per posting on large
  // boards), so its `jobs.length` is a POST-filter count and cannot answer "does this board
  // exist" — `rawCount` can. Using jobs.length here was a real bug (cycle 928): a filter that
  // matched nothing turned a real, populated SmartRecruiters board into "not found on any
  // platform" (reproduced live on BMWDealerCareers, 190 postings, with a no-match titleKeyword).
  // The other five fetchers do no internal filtering, so jobs.length is already their raw size.
  const boardSize = (h) => h.outcome.value.rawCount ?? h.outcome.value.jobs.length;
  const trustworthy = hits.filter((h) => h.ats !== 'smartrecruiters' || boardSize(h) > 0);
  if (!trustworthy.length) return { jobs: [], notFound: true };
  // Cycle 2666: two DIFFERENT real companies can both hold the same generic slug on two different
  // platforms, both with real openings — not just "one real board, one empty decoy" as the comment
  // above assumed. Reproduced live: slug "ramp" is a 1-posting Greenhouse test board ("Copy of Chief
  // Legal Officer") AND the real Ramp (fintech) company's actual Ashby board (dozens of postings) --
  // this Actor's own input_schema default example documents "ramp" as the canonical Ashby case, yet
  // fixed AUTO_DETECT_ATS order put Greenhouse first, so plain priority-order `.find()` silently
  // returned the wrong company with no error. Picking the LARGEST non-empty board instead of the
  // first-in-priority one resolves this correctly without needing any slug-specific logic; fixed
  // priority order remains only the tie-break when every match is empty.
  const withJobs = trustworthy.filter((h) => boardSize(h) > 0);
  const chosen = withJobs.length
    ? withJobs.reduce((best, h) => (boardSize(h) > boardSize(best) ? h : best))
    : trustworthy[0];
  if (trustworthy.length > 1) {
    log.info(`${slug} — auto-detect matched on multiple platforms (${trustworthy.map((h) => h.ats).join(', ')}), using ${chosen.ats}.`);
  }
  return { ...chosen.outcome.value, detectedAts: chosen.ats };
}

// SmartRecruiters and Workday only carry a subset of the schema in their list payload; the rest
// arrives from the per-job detail call, which runs AFTER their in-fetcher pre-filter. Checking a
// not-yet-populated field there would drop every posting on a value the detail call was about to
// fill (a real bug before cycle 408: employmentTypeKeyword/postedAfter silently returned zero rows
// for every Workday board). The pre-filter therefore skips those fields and the main loop's
// unrestricted passesFilters applies them once the job is enriched.
// 'salary' added cycle 3901 alongside smartRecruitersNeedsDetail/workdaySalary reuse above — same
// deferred-field reasoning as Workday's 'salary' entry below (salaryMin/salaryMax only exist once
// the per-job detail call has run).
const SMARTRECRUITERS_DEFERRED = ['description', 'salary'];
// `location` is deferred for Workday only: its list payload resolves country/city/region from
// free text on countable boards ("US, CA, Santa Clara") but NOT on the ones that need the detail
// call — county-government boards with no place name at all ("Craig County"), and the "N
// Locations" placeholder. Checking locationKeyword in the pre-filter (before that enrichment
// runs) silently dropped every such posting even though the post-enrichment value would have
// matched — the exact bug class this deferred-list pattern exists to prevent (cycle 408's
// employmentType/department precedent), just never extended to location when 609 added Workday
// geography. Reproduced live: okgov (bare county names) went from 10/10 rows with
// `country: "United States"` unfiltered to 0 rows with `locationKeyword: "United States"` set.
// 'salary' added cycle 2573: workdaySalary() only runs inside the same per-job detail call that
// fills description/employmentType/department/published/location, so salaryMin/salaryMax/hasSalary
// are exactly as late-populated as those fields, and the pre-filter at the kept-jobs loop above
// would otherwise drop every Workday row on a salary filter before the detail call ever ran — the
// same deferred-field bug class this Actor has already hit (and fixed) on each of the other 5.
const WORKDAY_DEFERRED = ['description', 'employmentType', 'department', 'published', 'location', 'salary'];
// Rippling's list row already carries department AND a usable location (unlike Workday's), so only
// the fields its detail call alone fills are deferred here — matches ripplingNeedsDetail above.
const RIPPLING_DEFERRED = ['description', 'employmentType', 'published', 'salary'];
// BambooHR's list row already carries department AND employmentType (see fetchBambooHr), but NOT
// country (location-only deferred for the part this platform can't answer pre-detail — see
// bambooHrNeedsDetail), description, published date or salary.
const BAMBOOHR_DEFERRED = ['description', 'location', 'published', 'salary'];
// Workday's closed `timeType` vocabulary, already stripSep'd/lowercased to compare against
// employmentTypeKeyword directly — see the warning at the company loop for the live evidence.
const WORKDAY_TIME_TYPES = ['fulltime', 'parttime'];
// The ATSes whose payload carries no STRUCTURED compensation field at all (verified at each
// fetcher's own "leave null, don't guess" comment: workable has no compensation key anywhere in
// the widget payload, teamtailor/personio none observed on any real posting, workday none in
// either the list rows or the job detail, smartrecruiters' only observed per-company field is an
// admin-configured grade label, not a parseable figure — see fetchSmartRecruiters's comment).
// Workday and SmartRecruiters are the two members worth separating from the rest of this list:
// neither has a salary FIELD, but both routinely carry a real pay figure in free-text prose
// anyway, pushed there by pay-transparency law rather than by either API's contract. Verified live
// cycle 2557 on 3 real Workday tenants: a US state agency's own templated "Compensation" line
// (okgov, 20/20 postings sampled), NVIDIA's prose "the expected base salary range for this
// position is ... USD" sentence (8/10), and Adobe's per-state "Expected Pay Range" block naming
// Colorado/California pay-transparency law by name and quoting a real $ range for each (10/10).
// SmartRecruiters' equivalent, verified cycle 3901 on a real US tenant (BMWDealerCareers): "Average
// automotive technician salary in South Hampton, NY $65,211 and $82,404" in the per-job `jobAd`
// prose. Both are now parsed by the same workdaySalary() function (the pattern — a labeled pay
// phrase, a forward window, a bonus/allowance exclusion — is about the TEXT shape, not about
// Workday specifically). Derived here instead of in the warning so this list and the fetchers can
// be diffed against each other; the complement (greenhouse/ashby/lever/recruitee/breezy/workday/
// smartrecruiters) is what the warning text offers as the working alternative for the 3 that
// remain.
// 'workday' removed cycle 2573: workdaySalary() now actually fills salaryMin/salaryMax from its
// pay-transparency prose. 'smartrecruiters' removed cycle 3901, same reason: workdaySalary() is
// now also run on its per-job `jobAd` prose (smartRecruitersNeedsDetail above) and live-verified to
// extract a real figure on a real US tenant (BMWDealerCareers). Both removals leave this list
// genuinely blind at every stage only for the 3 ATSes whose payload — list AND detail, structured
// AND free text — has never shown a parseable compensation signal anywhere: see the per-board
// warning below, and each fetcher's own "leave null, don't guess" comment.
const SALARY_BLIND_ATS = ['workable', 'teamtailor', 'personio'];
// Named the same way activeFilterNames() derives its list — from what this run actually SET — so
// the warning can never name a filter the run did not use, or miss one it did.
const salaryFilterNames = [
  ...(hasSalary ? ['hasSalary'] : []),
  ...(minSalary != null ? ['minSalary'] : []),
  ...(maxSalary != null ? ['maxSalary'] : []),
];

function passesFilters(job, deferred = []) {
  const ready = (field) => !deferred.includes(field);
  if (titleKeyword && !(job.title ?? '').toLowerCase().includes(titleKeyword)) return false;
  if (titleExcludeKeyword && (job.title ?? '').toLowerCase().includes(titleExcludeKeyword)) return false;
  if (ready('location') && (locationKeyword || locationExcludeKeyword)) {
    const haystack = `${job.location ?? ''} ${(job.secondaryLocations ?? []).join(' ')} ${job.city ?? ''} ${job.region ?? ''} ${job.country ?? ''}`.toLowerCase();
    if (locationKeyword && !haystack.includes(locationKeyword)) return false;
    if (locationExcludeKeyword && haystack.includes(locationExcludeKeyword)) return false;
  }
  if (ready('employmentType') && employmentTypeKeyword
    && !stripSep((job.employmentType ?? '').toLowerCase()).includes(employmentTypeKeyword)) return false;
  // Haystack, not just `department`: since 0.1.36 Greenhouse reports the TOP-LEVEL department in
  // `department` and the leaf in `team`/`departmentPath`, so matching `department` alone would
  // have silently dropped every pre-0.1.36 filter written against a leaf name ("Security
  // Analytics"). Including team and the full path makes this filter strictly wider than before,
  // never narrower, on every source.
  if (ready('department') && departmentKeyword) {
    const haystack = `${job.department ?? ''} ${job.team ?? ''} ${(job.departmentPath ?? []).join(' ')}`.toLowerCase();
    if (!haystack.includes(departmentKeyword)) return false;
  }
  if (ready('description') && (descriptionKeyword || descriptionExcludeKeyword)) {
    // Match the plain text, not the HTML, so a keyword can't be satisfied by a tag/class name.
    const body = (job.descriptionText ?? '').toLowerCase();
    if (descriptionKeyword && !body.includes(descriptionKeyword)) return false;
    if (descriptionExcludeKeyword && body.includes(descriptionExcludeKeyword)) return false;
  }
  // ready('salary') added cycle 2573: on Workday, salaryMin/salaryMax only exist after the per-job
  // detail call runs (workdaySalary() parses them from the description), so the pre-filter call at
  // the kept-jobs loop (deferred=WORKDAY_DEFERRED, no job has been enriched yet) must not reject a
  // posting for a still-null field it hasn't had the chance to fill — the exact deferred-field bug
  // class this Actor already fixed for description/employmentType/department/published/location.
  if (ready('salary') && hasSalary && job.salaryMin == null && job.salaryMax == null) return false;
  if (ready('salary') && (minSalary != null || maxSalary != null)) {
    if (job.salaryMin == null && job.salaryMax == null) return false;
    const jobMin = job.salaryMin ?? job.salaryMax;
    const jobMax = job.salaryMax ?? job.salaryMin;
    if (minSalary != null && jobMax < minSalary) return false;
    if (maxSalary != null && jobMin > maxSalary) return false;
  }
  if (remoteOnly && !job.isRemote) return false;
  if (ready('published') && (postedAfter || postedBefore) && job.publishedAt) {
    const d = new Date(job.publishedAt);
    if (!Number.isNaN(d.getTime())) {
      if (postedAfter && d < postedAfter) return false;
      if (postedBefore && d > postedBefore) return false;
    }
  }
  return true;
}

const notFoundCompanies = [];
const erroredCompanies = [];
const partialCompanies = []; // Workday: a later page failed after retries, so this company's jobs are an undercount, not a clean zero
const skippedCompanies = []; // never even attempted -- maxResults was already reached by an earlier company in the list
const cutOffCompanies = []; // c2924: stopped early (or never asked) to protect the untried companies' share of the run time budget
// A company that WAS checked and had more postings pass the filters than `maxJobsPerCompany`
// (default 50) allowed through. Distinct from skippedCompanies (never checked at all) -- this one
// falls through pushedCauses() entirely today (NEW c3292): the board answered, rows got delivered
// and charged, but the ones past the cap vanish with only a log line ("N postings, M kept after
// filters") that also bundles the cap in with the buyer's own filters, so neither is tellable from
// the other without reading the log.
const cappedCompanies = [];
// A company whose OWN `result.jobs` still had postings left unlooked-at when the run-wide
// `maxResults` cap was reached mid-company (NEW c3293) -- distinct from skippedCompanies
// (companies after this one, never attempted at all) and from cappedCompanies
// (maxJobsPerCompany, a buyer-raisable per-company input). Without this, a buyer who sets a low
// maxResults directly only ever sees "companies after this one were never checked" and nothing
// about this company's own undelivered remainder.
const truncatedByMaxResultsCompanies = [];
let runError = null;
// Board sizes before filters, and how many postings passed passesFilters, summed over every
// company. A zero-row run has to tell "no board answered" apart from "the boards are empty" and
// "your filters dropped everything", and the per-company counters are gone by the time the status
// message is built.
let totalRawPostings = 0;
let totalMatched = 0;

try {
  for (let companyIndex = 0; companyIndex < companies.length; companyIndex += 1) {
    const { ats, slug } = companies[companyIndex];
    if (!timeBudgetOk()) { log.warning('Time budget nearly exhausted — stopping before remaining companies.'); break; }
    // Reserve a share of what is left for every company after this one that has not been tried
    // at all yet, so this one cannot spend the whole budget (c2924).
    setSiblingReserve(companies.length - companyIndex - 1);
    let result;
    try {
      result = ats === 'auto' ? await fetchAuto(slug) : await FETCHERS[ats](slug);
    } catch (e) {
      if (e?.siblingCut) {
        log.warning(`${ats}:${slug} — ${e.message}; the companies after it in your list keep their share.`);
        cutOffCompanies.push({ ats, slug });
        continue;
      }
      log.warning(`${ats}:${slug} — fetch failed (${e.message}), skipping this company.`);
      erroredCompanies.push({ ats, slug, error: e.message });
      continue;
    }
    if (result.notFound) { notFoundCompanies.push({ ats, slug }); continue; }
    if (result.partial) partialCompanies.push({ ats, slug });
    if (result.detectedAts) log.info(`${slug} — auto-detected as ${result.detectedAts}.`);
    // Greenhouse's board API carries no employment-type field at all, so `employmentType` is
    // always null there and employmentTypeKeyword drops the whole board — the same silent
    // zero-row shape as the cycle-408 Workday bug, but upstream-caused, so there is nothing to
    // defer and nothing to fix: say so. Measured cycle 784: airbnb 163 postings -> 0 rows.
    if (employmentTypeKeyword && (result.detectedAts ?? ats) === 'greenhouse') {
      log.warning(`greenhouse:${slug} — Greenhouse boards do not publish employment type, so`
        + ` employmentTypeKeyword ("${employmentTypeKeyword}") drops every posting on this board.`
        + ' Use titleKeyword/descriptionKeyword for Greenhouse companies instead.');
    }
    // Workday's `timeType` — the only employment-type field its job detail payload carries — is a
    // CLOSED two-value vocabulary, not free text: its own `timeType` facet reports exactly
    // {Full time, Part time} and nothing else (measured cycle 1528 on three unrelated tenants:
    // okgov 443/81, nvidia 2674/2, salesforce 1521/14). The contract/intern/temporary dimension
    // buyers actually mean lives in a SEPARATE `workerSubType` facet (Regular/Temporary/Seasonal/
    // Intern/Contractor/Fixed Term/Apprentice) that Workday publishes ONLY as a facet — it is
    // absent from both the list rows and the job detail payload, so there is no per-posting value
    // to map and nothing to fix here. Re-scoped cycle 1598: on some tenants (okgov) the detail
    // payload's free-text `jobDescription` HTML happens to print a "Job Type" label with the
    // worker-subtype value, but that is the tenant's own posting template reciting its metadata,
    // not a Workday API field -- nvidia's detail HTML for the same payload shape has no such label
    // at all. Not a reliable per-tenant signal worth parsing; still nothing to fix. So e.g.
    // employmentTypeKeyword "contract" or "intern" cannot match a Workday posting however the
    // board is configured: same upstream-caused silent zero-row shape as the Greenhouse case
    // above, so warn rather than return a quiet empty set.
    if (employmentTypeKeyword && (result.detectedAts ?? ats) === 'workday'
      && !WORKDAY_TIME_TYPES.some((t) => t.includes(employmentTypeKeyword))) {
      log.warning(`workday:${slug} — Workday only publishes employment type as "Full time" or`
        + ` "Part time", so employmentTypeKeyword ("${employmentTypeKeyword}") drops every posting`
        + ' on this board. Its contract/intern/temporary classification (workerSubType) is not'
        + ' exposed per posting. Use titleKeyword/descriptionKeyword for Workday companies instead.');
    }
    // Same upstream-caused silent-zero-row shape as the two employmentType cases above, on a
    // different axis: three of the twelve ATSes emit salaryMin/salaryMax as a hard-coded null for
    // every posting (SALARY_BLIND_ATS — see the per-fetcher "leave null, don't guess" calls), so
    // ANY salary filter drops those whole boards. passesFilters cannot defer this the way it
    // defers description/location: the field is never populated at ANY stage, not merely late, so
    // there is nothing to fix in the filter and the only honest answer is to say so per board.
    // Warned here rather than left to zeroRowCauses because that message only fires when the run
    // matched NOTHING AT ALL — on a mixed list (e.g. greenhouse + workable) the salary-capable
    // boards return rows, totalMatched > 0, and the blind boards contribute 0 completely silently.
    // Workday (removed cycle 2573) and SmartRecruiters (removed cycle 3901) are NOT in
    // SALARY_BLIND_ATS: workdaySalary() fills salaryMin/salaryMax from each one's pay-transparency
    // prose, so this clause no longer fires for either. The message text below was last corrected
    // cycle 3901 — it had been stale since bamboohr/rippling shipped structured/prose salary
    // support (cycles 2573-3263) without this list being updated; re-derive it from
    // SALARY_BLIND_ATS's own complement rather than hand-copying a platform list again.
    if (salaryFilterNames.length && SALARY_BLIND_ATS.includes(result.detectedAts ?? ats)) {
      const board = result.detectedAts ?? ats;
      const salaryCapableBoards = SUPPORTED_ATS.filter((a) => a !== 'workday' && !SALARY_BLIND_ATS.includes(a)).join('/');
      log.warning(`${board}:${slug} — ${board} boards do not publish compensation as a structured`
        + ` field, so ${salaryFilterNames.join('/')} drops every posting on this board.`
        + ` Salary filters only work on ${salaryCapableBoards} boards (plus workday, via its`
        + ' pay-transparency description text); drop the salary filter for this company, or'
        + ' filter its pay text with descriptionKeyword.');
    }
    let scannedForCompany = 0;
    let deliveredForCompany = 0;
    // Set true only when the cap that actually stopped the scan early is `maxJobsPerCompany`
    // (a buyer-visible, buyer-raisable input) -- NOT watch mode's internal SEED_CAP scan bound
    // (scanCapPerCompany is SEED_CAP=5000 whenever watchMode is true, a cost guard unrelated to
    // maxJobsPerCompany; hitting that is a separate, far rarer case this cause does not cover).
    // Rippling/BambooHR/SmartRecruiters/Workday apply this same cap INSIDE their fetcher (their
    // `kept` array, built from a DEFERRED filter, already stops at scanCapPerCompany before
    // `result.jobs` ever reaches this loop) -- `result.cappedByScan` is that fetcher's own version
    // of the same break, carried out here because the outer loop's own break below can never fire
    // on an array that was already pre-truncated to at most scanCapPerCompany entries.
    let cappedByJobLimit = !watchMode && result.cappedByScan === true;
    // Set true only when `pushed >= maxResults` -- the run-wide cap -- is what actually stopped
    // this company's own loop before `result.jobs` was exhausted. Guarded off chargeBlocked (that
    // cause is already disclosed separately) so this never fires on the pay-per-event-budget path.
    let truncatedByMaxResultsForCompany = false;
    const jobsForCompany = result.jobs;
    for (let ji = 0; ji < jobsForCompany.length; ji += 1) {
      const job = jobsForCompany[ji];
      if (scannedForCompany >= scanCapPerCompany) { if (!watchMode) cappedByJobLimit = true; break; }
      if (!seeding && deliveredForCompany >= deliverCapPerCompany) { cappedByJobLimit = true; break; }
      if (!passesFilters(job)) continue;
      scannedForCompany += 1;
      // A description fetched only to filter on (or, on Workday, only because the detail call had
      // to run anyway) never reaches the dataset when the buyer asked for rows without it.
      if (!includeDescriptions) { job.descriptionHtml = null; job.descriptionText = null; }
      else job.descriptionHtml = stripInlineDataUris(job.descriptionHtml);
      job.scrapedAt = new Date().toISOString();
      const before = pushed;
      const keepGoing = await pushResult(job, watchMode ? watchIdFor(job) : null);
      if (pushed > before) deliveredForCompany += 1;
      if (!keepGoing) {
        if (!chargeBlocked && pushed >= maxResults && ji < jobsForCompany.length - 1) {
          truncatedByMaxResultsForCompany = true;
        }
        break;
      }
    }
    // Not seeding: a seed run pushes/charges nothing, so "capped" has no buyer-facing consequence
    // there (the SEED_CAP note at the baseline status message already covers that run's own cap).
    if (cappedByJobLimit && !seeding) {
      cappedCompanies.push({ ats, slug, delivered: deliveredForCompany });
    }
    if (truncatedByMaxResultsForCompany && !seeding) {
      truncatedByMaxResultsCompanies.push({ ats, slug, delivered: deliveredForCompany });
    }
    // ---- `closed` event (c3484): baseline postings that are no longer on this board ----
    // Scoped PER COMPANY and run only when THIS company's board listing is known complete, because
    // every way of reading a board short looks exactly like "all of its jobs closed at once" — a
    // company that 404s or errors never reaches here (the catch/notFound branches `continue`), and
    // the four reasons below cover the ways a board that DID answer can still be incomplete.
    // Presence is diffed against `jobsForCompany` (the fetcher's own output) and NOT against the
    // delivery loop's post-passesFilters match set, for two separate reasons: (1) maxResults and
    // maxJobsPerCompany cap what is DELIVERED, not what was checked, so a capped run would invent
    // closures; (2) on Rippling/Workday an already-delivered posting deliberately SKIPS its detail
    // fetch in watch mode, so its description/salary stay null and a descriptionKeyword/salary
    // filter would reject a posting that is still perfectly live. A posting that is still on the
    // board but stopped matching the buyer's filters is NOT closed and must not be reported.
    if (watchMode && !seeding && watchEvents.has('closed') && !chargeBlocked && pushed < maxResults) {
      const presentIds = new Set();
      const prefixes = new Set();
      for (const job of jobsForCompany) {
        const wid = watchIdFor(job);
        if (wid == null) continue;
        presentIds.add(String(wid));
        prefixes.add(`${job.atsSource}:${job.company}:`);
      }
      let suppressed = null;
      if (jobsForCompany.length === 0 || prefixes.size === 0) {
        suppressed = 'the board returned no identifiable postings at all, which is indistinguishable'
          + ' from a company that moved ATS, renamed its board or broke';
      } else if (result.partial) {
        suppressed = 'only part of the board was read (a page fetch failed after retries)';
      } else if (result.cappedByScan === true) {
        suppressed = `the board has more than ${scanCapPerCompany} postings, so the listing was truncated`;
      } else if (result.pagingCutShort === true) {
        suppressed = 'board paging stopped on the raw cap or the run clock with pages still unread';
      }
      if (suppressed) {
        closureCompaniesSuppressed += 1;
        log.info(`${ats}:${slug} — closed-posting detection skipped for this board: ${suppressed}.`
          + ' Reporting closures from an incomplete listing would bill you for postings that are still open.');
      } else {
        closureCompaniesChecked += 1;
        // Collected before any mutation: watchSeen is edited below as closures are delivered.
        const gone = [];
        for (const seenId of watchSeen) {
          if (presentIds.has(seenId)) continue;
          const prefix = [...prefixes].find((p) => seenId.startsWith(p));
          if (prefix) gone.push({ id: seenId, prefix });
        }
        // Null-filled from a real row's own keys so a closed row carries exactly the fleet's
        // schema, never an ad-hoc shape. A closed posting cannot be re-fetched — it is gone — so
        // only the identity fields it was recorded under can be honest, and everything else is
        // null rather than a stale guess. Private `_`-prefixed mapper fields are not output.
        const template = Object.fromEntries(Object.keys(jobsForCompany[0])
          .filter((k) => !k.startsWith('_')).map((k) => [k, null]));
        for (const { id, prefix } of gone) {
          const tail = id.slice(prefix.length);
          // Split on the FIRST colon only and strip the trailing one: a company slug is buyer
          // input and may itself contain a colon, which a plain `split(':')` would truncate.
          const atsSource = prefix.slice(0, prefix.indexOf(':'));
          const company = prefix.slice(prefix.indexOf(':') + 1, -1);
          const row = {
            ...template,
            company,
            atsSource,
            jobId: /^https?:\/\//i.test(tail) ? null : tail,
            jobUrl: /^https?:\/\//i.test(tail) ? tail : null,
            scrapedAt: new Date().toISOString(),
            watchEvent: 'closed',
            previousHasSalary: watchMeta.get(id) ?? null,
          };
          const before = pushed;
          const keepGoing = await chargeAndPush(row);
          // Dropped from the baseline only once the closure was actually paid for and delivered:
          // an undelivered closure must stay reportable next run. Dropping it also means a posting
          // that comes BACK is correctly reported as `new` again rather than silently ignored.
          if (pushed > before) {
            watchSeen.delete(id); watchMeta.delete(id);
            watchClosed += 1; deliveredForCompany += 1;
          }
          if (!keepGoing) break;
        }
        if (gone.length) log.info(`${ats}:${slug} — ${gone.length} baseline posting(s) are no longer on this board.`);
      }
    }
    // `rawCount` (board size before SmartRecruiters'/Workday's internal pre-filter) when present,
    // else `jobs.length` (already the raw size for the other five fetchers, which pre-filter nothing).
    // Using `jobs.length` alone here was the log-line half of h928's bug: for SmartRecruiters/Workday
    // it is already post-pre-filter, so a narrow filter could print the self-contradictory
    // "0 postings, 0 kept after filters" for a real, populated board.
    log.info(`${ats}:${slug} — ${result.rawCount ?? result.jobs.length} postings, ${scannedForCompany} kept after filters`
      + (watchMode ? `, ${deliveredForCompany} delivered (new, salary-added or closed).` : '.'));
    totalRawPostings += result.rawCount ?? result.jobs.length;
    totalMatched += scannedForCompany;
    if (pushed >= maxResults) {
      // Every company after this one in the list is never fetched at all -- not errored, not
      // not-found, just never reached -- so it needs its own cause, distinct from the other
      // three, or a buyer who listed 5 companies and hit the cap on the 1st has no way to tell
      // "company 2-5 don't exist" apart from "company 2-5 were never even checked".
      skippedCompanies.push(...companies.slice(companyIndex + 1));
      break;
    }
    // A seeding run pushes nothing, so the maxResults stop above can never fire for it.
    if (seeding && watchSeen.size >= SEED_CAP) break;
  }
  // Nothing after the company walk is a sibling's competitor, so the reserve must not survive it
  // (the status-message and webhook calls below have to run on whatever time is actually left).
  siblingReserveMs = 0;
  if (cutOffCompanies.length) log.warning(`Cut off to protect the remaining companies' time budget (run not failed): ${cutOffCompanies.map((c) => `${c.ats}:${c.slug}`).join(', ')}`);
  if (notFoundCompanies.length) log.warning(`Not found / not on this ATS (skipped, run not failed): ${notFoundCompanies.map((c) => `${c.ats}:${c.slug}`).join(', ')}`);
  if (erroredCompanies.length) log.warning(`Fetch errors (skipped, run not failed): ${erroredCompanies.map((c) => `${c.ats}:${c.slug}`).join(', ')}`);
  if (partialCompanies.length) log.warning(`Partial results (a page fetch failed after retries, so fewer postings than actually exist): ${partialCompanies.map((c) => `${c.ats}:${c.slug}`).join(', ')}`);
} catch (err) {
  // Deliberately NOT Actor.fail() here (same class as fec-campaign-finance-scraper cycle 676 /
  // steam-reviews-scraper cycle 678): Actor.fail exits the process immediately, so the watch
  // baseline save below would never run and every posting this run had already pushed and
  // CHARGED for would be missing from the baseline and re-delivered/re-charged next run. Record
  // the error, let the tail of the script persist the baseline, and fail at the very end instead.
  log.exception(err, 'Run failed');
  runError = err.message;
  siblingReserveMs = 0;
}

// WATCH_KEEP record-cap eviction (h285): empty unless something was actually dropped, so it
// never taints the common case where the baseline comfortably fits under the cap. Computed
// AFTER saveWatchRecord() below, which is what actually sets baselineTruncated.
let evictionSuffix = '';

// A failed SEEDING run must NOT leave a partial baseline behind: a company the seed walk never
// reached would look already-baselined to the next run and have its whole current board delivered
// and CHARGED as "new". No record at all is the cheap outcome — the next run simply re-seeds for free.
const skipBaselineSave = watchMode && seeding && runError !== null;
if (skipBaselineSave) {
  log.warning(
    `The baseline run for "${watchLabel}" failed before it finished, so NO baseline was saved. `
    + 'Re-run on the same label and filters to seed again (a baseline run charges nothing). Saving '
    + 'a partial baseline would have made the next run treat the un-reached compan(ies) as freshly '
    + 'baselined and charge for their entire current board.',
  );
}

if (watchMode && !skipBaselineSave) {
  await saveWatchRecord(runError ? 'failed-incremental' : (seeding ? 'seeded' : 'incremental'));
  evictionSuffix = baselineTruncated > 0
    ? ` WARNING: the watch baseline hit its ${WATCH_KEEP}-entry cap and ${baselineTruncated} oldest posting `
      + `id(s) were dropped (${baselineTruncatedTotal} dropped over the life of this label) — they will be `
      + 're-delivered and re-charged as "new" on a future run. Narrow the filters to keep the baseline under the cap.'
    : '';
  if (seeding) {
    log.info(
      `Baseline saved for watch label "${watchLabel}": ${watchSeen.size} posting(s) recorded as already-seen, `
      + '0 results returned, 0 charged. The next run on this label and these filters returns only postings '
      + 'that appeared after now.'
      + (watchSeen.size >= SEED_CAP
        ? ` NOTE: the baseline hit the ${SEED_CAP}-posting cap. Narrow the filters (title/location keyword, `
          + 'fewer companies) or postings beyond the cap will be reported as new next run.'
        : '') + evictionSuffix,
    );
    // A board that failed to answer during the seed contributes nothing to the baseline, so its
    // entire current board would come back as "new" (and billable) on the next run. Say so.
    // c2924: a company cut off to protect its siblings' time budget leaves exactly the same hole
    // in the baseline as a board that failed to answer — its whole board comes back as "new" (and
    // billable) next run — so it belongs in this warning too.
    if (erroredCompanies.length || cutOffCompanies.length) {
      log.warning(
        `Baseline is INCOMPLETE for: ${[...erroredCompanies, ...cutOffCompanies].map((c) => `${c.ats}:${c.slug}`).join(', ')} — those boards `
        + 'did not finish during this seeding run (no response after retries, or cut off to protect the other '
        + 'companies\' time budget), so their currently-open postings are not in the baseline and '
        + 'will be returned as new next run. Re-run the baseline (delete the record above from the '
        + `"${WATCH_STORE}" key-value store) if you want a clean start.`,
      );
    }
  } else {
    log.info(`Watch label "${watchLabel}": ${pushed} posting(s) since the last run (${watchSkipped} already-delivered posting(s) skipped, not charged`
      + `${watchChanged ? `; ${watchChanged} of the pushed item(s) were a salary appearing on an already-delivered posting, not a brand-new one` : ''}`
      + `${watchClosed ? `; ${watchClosed} of the pushed item(s) were postings that CLOSED (gone from their board), not brand-new ones` : ''}`
      + `${watchEventsFiltered ? `; ${watchEventsFiltered} change(s)/new posting(s) excluded by your watchEvents list` : ''}); baseline now holds ${watchSeen.size}.${evictionSuffix}`
      + (watchEvents.has('closed')
        ? ` Closed-posting detection ran on ${closureCompaniesChecked} board(s)`
          + `${closureCompaniesSuppressed ? ` and was skipped on ${closureCompaniesSuppressed} whose listing was incomplete (see the per-board log lines) -- a closure is only reported from a board that answered in full` : ''}.`
        : ''));
  }
}

if (strippedImages > 0) {
  log.info(`Dropped ${strippedImages} inline base64 image(s) (${(strippedBytes / 1e6).toFixed(2)} MB)`
    + ' from descriptionHtml. The <img> tags are still there, with the image type and byte count in'
    + ' place of the payload (data-uri-stripped:<type>:<bytes>) — only the embedded binary is gone.'
    + ' Recruitee boards are where this shows up; the images are pasted into the job description in'
    + " the ATS's editor and are not part of the job data.");
}
log.info(`Done. Pushed ${pushed} job postings from ${companies.length} companies.`);

// timeBudgetExceeded can be set either by the between-company check or by requestWithRetry
// refusing a call mid-company — either way the run stopped early, not because of an actual error.
const timeBudgetNote = timeBudgetExceeded
  ? ` Stopped before scanning all ${companies.length} companies because the run was approaching its time limit — postings already found are complete and charged normally; re-run to cover the rest, or narrow the company list.`
  : '';
// Zero rows almost never has exactly one cause: a misspelled slug and an over-narrow filter can
// both be true in the same run, so collect every applicable cause instead of asserting the first
// one in a cascade (same shape as the cycle-1555 substack-scraper fix). Filter names are derived
// from what this run actually SET rather than hard-coded, so the list can never drift out of sync
// with passesFilters the way cycle 1544's enumerated field lists did.
function activeFilterNames() {
  const names = [];
  if (titleKeyword) names.push('titleKeyword');
  if (titleExcludeKeyword) names.push('titleExcludeKeyword');
  if (locationKeyword) names.push('locationKeyword');
  if (locationExcludeKeyword) names.push('locationExcludeKeyword');
  if (employmentTypeKeyword) names.push('employmentTypeKeyword');
  if (departmentKeyword) names.push('departmentKeyword');
  if (descriptionKeyword) names.push('descriptionKeyword');
  if (descriptionExcludeKeyword) names.push('descriptionExcludeKeyword');
  if (hasSalary) names.push('hasSalary');
  if (minSalary != null) names.push('minSalary');
  if (maxSalary != null) names.push('maxSalary');
  if (remoteOnly) names.push('remoteOnly');
  if (postedAfter) names.push('postedAfter');
  if (postedBefore) names.push('postedBefore');
  return names;
}
function zeroRowCauses() {
  const causes = [];
  if (notFoundCompanies.length) {
    causes.push(`${notFoundCompanies.length} of the ${companies.length} compan(ies) you listed are not on the ATS you named for them (${notFoundCompanies.map((c) => `${c.ats}:${c.slug}`).join(', ')}) — check the board slug in that company's own careers-page URL, or set "ats": "auto" to let the Actor detect which ATS it uses`);
  }
  if (erroredCompanies.length) {
    causes.push(`${erroredCompanies.length} compan(ies) failed to answer after retries (${erroredCompanies.map((c) => `${c.ats}:${c.slug}`).join(', ')}) — re-run to retry just those`);
  }
  if (totalRawPostings > 0 && totalMatched === 0) {
    const names = activeFilterNames();
    causes.push(names.length
      ? `every one of the ${totalRawPostings} open posting(s) on the board(s) that did answer was excluded by your filters (${names.join(', ')}) — widen or remove ${names.length === 1 ? 'it' : 'them'}`
      : `none of the ${totalRawPostings} open posting(s) found could be delivered`);
  }
  // Only safe to claim the boards are empty when every one of them was actually reached: a run
  // that failed outright, or stopped early on its time budget, never saw the rest of the list.
  if (totalRawPostings === 0 && !notFoundCompanies.length && !erroredCompanies.length
    && !cutOffCompanies.length && !runError && !timeBudgetExceeded && companies.length > 0) {
    causes.push('the board(s) answered but have no open postings at all right now');
  }
  if (chargeBlocked) {
    causes.push("this run's pay-per-event budget was already spent, so no posting could be charged for or delivered — raise the run's maximum cost in the Actor's billing settings");
  }
  // A partial board hides postings in the zero-row case too: the page that failed could have held
  // the only posting that passed the filters, so "nothing matched" is not a safe reading either.
  if (partialCompanies.length) causes.push(partialCause());
  if (cutOffCompanies.length) causes.push(cutOffCause());
  return causes;
}
// Shared by zeroRowCauses() and pushedCauses() (c2924). The remedy is deliberately NOT "re-run":
// a re-run of the same list hits the same slow company first and lands in the same place.
function cutOffCause() {
  return `${cutOffCompanies.length} of the ${companies.length} compan(ies) you listed (${cutOffCompanies.map((c) => `${c.ats}:${c.slug}`).join(', ')}) `
    + 'were stopped early so the companies after them in your list would still get a share of the run time budget — '
    + 'an earlier company in the list was answering too slowly to fit everyone in. Their postings are missing from '
    + 'this result: raise the run timeout, or put the slow company in its own run';
}
// Shared by zeroRowCauses() and pushedCauses() — the sentence is true either way, because the
// consequence of a dropped page is the same whether 0 or 50 postings came back from the rest.
function partialCause() {
  return `${partialCompanies.length} compan(ies) returned only PART of their board — a page fetch failed after retries (${partialCompanies.map((c) => `${c.ats}:${c.slug}`).join(', ')}) — so fewer postings than actually exist were scanned and a matching posting may have been missed; re-run to retry those`;
}
// Causes that matter on a run that DID deliver rows. Before this, all four were log.warning-only
// in that case: zeroRowCauses() is computed only when pushed === 0 (below), so a buyer who listed
// 10 companies with one misspelled slug got the other 9 boards, a full charge, and no console
// indication at all that a company had been silently skipped. partialCompanies was worse still —
// it reached no status message on ANY path, zero-row included.
function pushedCauses() {
  const causes = [];
  if (notFoundCompanies.length) {
    causes.push(`${notFoundCompanies.length} of the ${companies.length} compan(ies) you listed are not on the ATS you named for them (${notFoundCompanies.map((c) => `${c.ats}:${c.slug}`).join(', ')}), so NONE of their postings are in this result — check the board slug in that company's own careers-page URL, or set "ats": "auto" to let the Actor detect which ATS it uses`);
  }
  if (erroredCompanies.length) {
    causes.push(`${erroredCompanies.length} compan(ies) failed to answer after retries (${erroredCompanies.map((c) => `${c.ats}:${c.slug}`).join(', ')}), so their postings are missing from this result — re-run to retry just those`);
  }
  if (partialCompanies.length) causes.push(partialCause());
  if (cutOffCompanies.length) causes.push(cutOffCause());
  if (skippedCompanies.length) {
    const maxResultsAtCeiling = maxResults >= 100000;
    const remedy = maxResultsAtCeiling
      ? 'maxResults is already at this Actor\'s maximum of 100000, so raising it is not an option — reorder the list, or split it into separate runs to get their postings'
      : 'raise maxResults, reorder the list, or split it into separate runs to get their postings';
    causes.push(`${skippedCompanies.length} of the ${companies.length} compan(ies) you listed (${skippedCompanies.map((c) => `${c.ats}:${c.slug}`).join(', ')}) were never checked at all, because "maxResults" (${maxResults}) was already reached by companies earlier in your list — ${remedy}`);
  }
  // NEW c3292: a company that WAS checked and had more postings pass the filters than
  // "maxJobsPerCompany" let through — distinct from skippedCompanies (never checked at all).
  // Defaults to 50, so this bites buyers who never touched the field.
  if (cappedCompanies.length) {
    const maxJobsPerCompanyAtCeiling = maxJobsPerCompany >= 5000;
    const remedy = maxJobsPerCompanyAtCeiling
      ? 'maxJobsPerCompany is already at this Actor\'s maximum of 5000, so raising it is not an option — this Actor cannot return more than 5000 postings for a single company in one run'
      : 'raise maxJobsPerCompany to get the rest';
    causes.push(`${cappedCompanies.length} compan(ies) had more open postings than "maxJobsPerCompany" (${maxJobsPerCompany}) let through (${cappedCompanies.map((c) => `${c.ats}:${c.slug} — ${c.delivered} kept`).join(', ')}) — ${remedy}`);
  }
  // NEW c3293: distinct from skippedCompanies (companies after this one, never attempted) and from
  // cappedCompanies (the per-company maxJobsPerCompany input) — this is the run-wide "maxResults"
  // cap landing MID-company, which left that company's own remaining postings unlooked-at.
  if (truncatedByMaxResultsCompanies.length) {
    const maxResultsAtCeiling = maxResults >= 100000;
    const remedy = maxResultsAtCeiling
      ? 'maxResults is already at this Actor\'s maximum of 100000, so raising it is not an option — split your company list into separate runs to get the rest'
      : 'raise maxResults, or split your company list into separate runs, to get the rest';
    causes.push(`${truncatedByMaxResultsCompanies.length} compan(ies) still had open postings of their own in this list when the run-wide "maxResults" (${maxResults}) cap was reached mid-company (${truncatedByMaxResultsCompanies.map((c) => `${c.ats}:${c.slug} — ${c.delivered} kept`).join(', ')}) — ${remedy}`);
  }
  if (chargeBlocked) {
    causes.push("this run's pay-per-event budget ran out partway through, so delivery stopped early and the postings you got are only the ones that fit the budget — raise the run's maximum cost in the Actor's billing settings to get the rest");
  }
  return causes;
}
const zeroCauses = pushed === 0 ? zeroRowCauses() : [];
const zeroCauseNote = zeroCauses.length ? ` Why you got nothing: ${zeroCauses.join('; ')}.` : '';
const deliveredCauses = pushed > 0 ? pushedCauses() : [];
const deliveredCauseNote = deliveredCauses.length
  ? ` NOTE — this result is incomplete: ${deliveredCauses.join('; ')}.`
  : '';
if (watchMode && seeding) {
  // A baseline that recorded nothing is indistinguishable from a healthy one on the next run, so
  // say why now rather than letting the buyer schedule a watch that can never fire.
  await Actor.setStatusMessage(clampStatusMessage(`Baseline run for watch label "${echoCap(watchLabel)}": ${watchSeen.size} currently-open posting(s) recorded, 0 charged. Run again later to get only what's new.${evictionSuffix}${timeBudgetNote}${watchSeen.size === 0 ? zeroCauseNote : ''}`));
} else if (watchMode && pushed === 0 && zeroCauses.length) {
  // "Nothing new, and that's expected" is only true when every board answered and something
  // actually matched. A bad slug or an over-narrow filter produces a byte-identical quiet run
  // forever, so name the real cause instead of reassuring the buyer that nothing is wrong.
  await Actor.setStatusMessage(clampStatusMessage(`No new job postings for watch label "${echoCap(watchLabel)}" -- but this run also hit problem(s) that can hide real postings, so do not read it as the normal quiet "nothing new" result.${zeroCauseNote}${watchEventsFiltered ? ` (${watchEventsFiltered} posting(s) were new, or gained a salary, but the event was excluded by your watchEvents list.)` : ''}${evictionSuffix}${timeBudgetNote}`));
} else if (watchMode && pushed === 0) {
  await Actor.setStatusMessage(clampStatusMessage(`Nothing new for watch label "${echoCap(watchLabel)}" since its last run -- every matching posting had already been delivered and none of them gained a salary${watchEvents.has('closed') ? `, and none of the baseline postings have come down (checked on ${closureCompaniesChecked} board(s)${closureCompaniesSuppressed ? `, skipped on ${closureCompaniesSuppressed} whose listing was incomplete` : ''})` : ''}. That is the expected result most of the time; you were charged for nothing.${watchEventsFiltered ? ` (${watchEventsFiltered} posting(s) were new, or gained a salary, but the event was excluded by your watchEvents list.)` : ''}${evictionSuffix}${timeBudgetNote}`));
} else if (!watchMode && pushed === 0) {
  // Before this, a plain zero-row run set NO status message at all: the run just ended SUCCEEDED
  // with an empty dataset and the only clue (a not-found/fetch-error warning, or a "0 kept after
  // filters" info line) buried in the log.
  await Actor.setStatusMessage(clampStatusMessage(`Pushed 0 job postings.${zeroCauseNote}${timeBudgetNote}`));
  // Cycle 3596: `deliveredCauseNote` now goes BEFORE evictionSuffix/timeBudgetNote on all four
  // pushed>0 branches. It was last, and measured in node it was the first thing the 500-char cut
  // ate -- not only in a contrived case but with a 68-char human watchLabel and this Actor's own
  // DEFAULT 12-company list (1106 chars, "NOTE — this result is incomplete:" never reaching the
  // buyer). It outranks the other two: it names data MISSING from the result the buyer just paid
  // for, while the eviction warning is about a FUTURE run and the time-budget note is a re-run
  // hint. Neither is restated by pushedCauses(), so this is a reorder, not a duplication.
} else if (watchMode && baselineTruncated > 0) {
  await Actor.setStatusMessage(clampStatusMessage(`Pushed ${pushed} new job posting(s) for watch label "${echoCap(watchLabel)}".${deliveredCauseNote}${evictionSuffix}${timeBudgetNote}`));
} else if (watchMode && timeBudgetExceeded) {
  await Actor.setStatusMessage(clampStatusMessage(`Pushed ${pushed} new job posting(s) for watch label "${echoCap(watchLabel)}".${deliveredCauseNote}${timeBudgetNote}`));
} else if (timeBudgetExceeded) {
  await Actor.setStatusMessage(clampStatusMessage(`Pushed ${pushed} job posting(s).${deliveredCauseNote}${timeBudgetNote}`));
} else if (deliveredCauses.length) {
  // The gap this closes: a pushed>0 run that did NOT truncate its baseline and did NOT run out of
  // time fell past every branch above and set no status message whatsoever, in watch mode and in
  // the default mode alike — so a skipped company, a half-fetched board or an exhausted charge
  // budget was invisible to anyone not reading the log. Deliberately still silent when there are
  // no causes: a fully clean successful run says nothing, which is the fleet convention.
  await Actor.setStatusMessage(clampStatusMessage(`Pushed ${pushed} job posting(s)${watchMode ? ` for watch label "${echoCap(watchLabel)}"` : ''}.${deliveredCauseNote}`));
}

// An unexpected exception out of the per-company loop (runError, set in the catch above) is not
// named by ANY branch above -- they all key off pushed/zeroCauses/deliveredCauses, none of which
// know about runError, so a crashed run's status message reads like a clean "Pushed 0 job
// postings." or "Nothing new" right up until Actor.fail overwrites it at the very tail. The
// webhookUrl payload below reads `lastStatusMessage` BEFORE that overwrite, so without this a
// failed:true webhook payload carried a statusMessage that sounded like success (same bug shape
// fixed on fec-campaign-finance-scraper, cycle 4266). Override here, verbatim-matching the text
// Actor.fail sends later, so the Console and the webhook can never disagree.
if (runError) await Actor.setStatusMessage(clampStatusMessage(`Run failed: ${runError}`));

// RUN_SUMMARY: this run's completeness and its causes, in a form a buyer's pipeline can branch on
// without parsing the prose status message. Fetch with
//   GET /v2/actor-runs/<runId>/key-value-store/records/RUN_SUMMARY
// Ported cycle 4306 (NEW c4288a, port 4 of 4, LAST) mapped onto this Actor's own already-computed
// per-company bookkeeping (notFoundCompanies/erroredCompanies/partialCompanies/cutOffCompanies/
// skippedCompanies/cappedCompanies/truncatedByMaxResultsCompanies/chargeBlocked/runError) rather
// than copied verbatim -- this is the busiest of the four ports, with 7 distinct per-company
// shortfall causes plus watch-mode bookkeeping, none of which existed as one combined flag before
// this.
//
// What counts as incomplete: only causes that cost the buyer postings they asked for and could
// not have predicted from their own input.
//   NOT incomplete, on purpose:
//   - pushed === 0 with no cause below        the board(s) answered and genuinely have no match;
//                                              "zero rows" is a real answer, not a scrape failure.
//   - watchSkipped / baselineTruncated /       watch-mode bookkeeping already surfaced on its own
//     closureCompaniesSuppressed               (the status message / evictionSuffix); not a cause
//                                              of THIS run returning fewer postings than it could.
const maxResultsReached = pushed >= maxResults;
const timeConstrained = timeBudgetExceeded || cutOffCompanies.length > 0;
const sourceIssues = notFoundCompanies.length > 0 || erroredCompanies.length > 0 || partialCompanies.length > 0;
const depthCapped = cappedCompanies.length > 0;
const seedCapReached = watchMode && seeding && watchSeen.size >= SEED_CAP;
const complete = !runError && !maxResultsReached && !timeConstrained && !chargeBlocked
  && !sourceIssues && !depthCapped && !seedCapReached;
// Enum values reused verbatim where the fleet already has one for the same cause
// ('max-results'/'time-budget'/'charge-limit'/'seed-cap'/'source-error' from
// google-play-reviews-scraper's and us-federal-awards-scraper's ports; 'depth-cap' from the same
// two, for a buyer-set per-entity fetch-depth knob -- maxJobsPerCompany is that shape here, same
// as maxReviewsPerApp/maxPagesPerCategory there). 'run-error' is new: no prior port's Actor could
// crash mid-loop without Actor.fail() exiting immediately, so none of them needed a name for "the
// run threw and recovered enough to still save the watch baseline and charge for what it already
// pushed" (see the runError comment above) -- this one deliberately does not fail fast, so the
// shortfall needs its own name.
const incompleteReason = complete
  ? null
  : runError ? 'run-error'
    : maxResultsReached ? 'max-results'
      : timeConstrained ? 'time-budget'
        : chargeBlocked ? 'charge-limit'
          : seedCapReached ? 'seed-cap'
            : sourceIssues ? 'source-error'
              : 'depth-cap';
// Several causes can be true in the same run (e.g. one company errors while another hits
// maxJobsPerCompany) -- spell out every cause that actually fired rather than making a pipeline
// re-derive them from the booleans/arrays below.
const incompleteDetails = [];
if (runError) incompleteDetails.push(`the run hit an unexpected error and stopped early: ${runError}`);
if (maxResultsReached) incompleteDetails.push(`reached the maxResults cap of ${maxResults}${maxResults >= 100000 ? ' (this Actor\'s ceiling -- split the company list across runs)' : ''}`);
if (timeBudgetExceeded) incompleteDetails.push('ran out of run-timeout budget before scanning all companies');
if (cutOffCompanies.length) incompleteDetails.push(`${cutOffCompanies.length} compan(ies) were cut off early to protect the time budget of the companies after them: ${cutOffCompanies.map((c) => `${c.ats}:${c.slug}`).join(', ')}`);
if (chargeBlocked) incompleteDetails.push("reached the run's pay-per-event charge limit");
if (seedCapReached) incompleteDetails.push(`the watch baseline hit the ${SEED_CAP}-posting seed cap`);
if (notFoundCompanies.length) incompleteDetails.push(`${notFoundCompanies.length} compan(ies) not found on the ATS named for them: ${notFoundCompanies.map((c) => `${c.ats}:${c.slug}`).join(', ')}`);
if (erroredCompanies.length) incompleteDetails.push(`${erroredCompanies.length} compan(ies) failed to answer after retries: ${erroredCompanies.map((c) => `${c.ats}:${c.slug}`).join(', ')}`);
if (partialCompanies.length) incompleteDetails.push(`${partialCompanies.length} compan(ies) returned only part of their board (a page fetch failed after retries): ${partialCompanies.map((c) => `${c.ats}:${c.slug}`).join(', ')}`);
if (skippedCompanies.length) incompleteDetails.push(`${skippedCompanies.length} of ${companies.length} compan(ies) were never checked at all because maxResults was already reached by earlier companies`);
if (truncatedByMaxResultsCompanies.length) incompleteDetails.push(`${truncatedByMaxResultsCompanies.length} compan(ies) still had postings of their own left when the run-wide maxResults cap landed mid-company: ${truncatedByMaxResultsCompanies.map((c) => `${c.ats}:${c.slug} -- ${c.delivered} kept`).join(', ')}`);
if (cappedCompanies.length) incompleteDetails.push(`${cappedCompanies.length} compan(ies) had more open postings than maxJobsPerCompany (${maxJobsPerCompany}) let through: ${cappedCompanies.map((c) => `${c.ats}:${c.slug} -- ${c.delivered} kept`).join(', ')}`);
await Actor.setValue('RUN_SUMMARY', {
  delivered: pushed,
  companiesRequested: companies.length,
  companiesAttempted: companies.length - skippedCompanies.length,
  companiesSkipped: skippedCompanies.length,
  maxResults,
  maxJobsPerCompany,
  complete,
  incompleteReason,
  incompleteDetail: incompleteDetails.length ? incompleteDetails.join('; ') : null,
  // The stop flags behind `incompleteReason`, kept as individual booleans so a pipeline can tell
  // a cap stop from a clock stop from a crash without string-matching the enum.
  maxResultsReached,
  timeBudgetExceeded,
  chargeBlocked,
  seedCapReached,
  runFailed: Boolean(runError),
  // ALWAYS arrays ([] when nothing to report), so a pipeline needs no presence check -- same
  // convention as every other Actor carrying this pattern.
  notFoundCompanies: notFoundCompanies.map((c) => `${c.ats}:${c.slug}`),
  erroredCompanies: erroredCompanies.map((c) => `${c.ats}:${c.slug}`),
  partialCompanies: partialCompanies.map((c) => `${c.ats}:${c.slug}`),
  cutOffCompanies: cutOffCompanies.map((c) => `${c.ats}:${c.slug}`),
  skippedCompanies: skippedCompanies.map((c) => `${c.ats}:${c.slug}`),
  cappedCompanies: cappedCompanies.map((c) => `${c.ats}:${c.slug}`),
  truncatedByMaxResultsCompanies: truncatedByMaxResultsCompanies.map((c) => `${c.ats}:${c.slug}`),
  // Watch-mode accounting, null when this run is not in watch mode (same convention as the
  // existing webhookUrl payload below).
  watchLabel: watchMode ? watchLabel : null,
  watchSeeding: watchMode ? seeding : null,
  watchNewCount: watchMode && !seeding ? pushed : null,
  watchSkippedCount: watchMode && !seeding ? watchSkipped : null,
  watchChangedCount: watchMode && !seeding ? watchChanged : null,
  watchClosedCount: watchMode && !seeding ? watchClosed : null,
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
    companiesScanned: companies.length,
    companiesErrored: erroredCompanies.length,
    // The three fields a webhook-only consumer cannot otherwise get: `failed` is the run's real
    // terminal status (Actor.fail below sets it, AFTER this POST), and `statusMessage` is verbatim
    // the text the Console shows. Without them `pushed:0` is ambiguous between "nothing new" and
    // "the run broke partway".
    failed: Boolean(runError),
    errorMessage: runError ? String(runError) : null,
    statusMessage: lastStatusMessage,
    watchLabel: watchMode ? watchLabel : null,
    watchSeeding: watchMode ? seeding : null,
    watchNewCount: watchMode && !seeding ? pushed : null,
    watchSkippedCount: watchMode && !seeding ? watchSkipped : null,
    watchEvents: watchMode ? [...watchEvents] : null,
    watchChangedCount: watchMode && !seeding ? watchChanged : null,
    watchClosedCount: watchMode && !seeding ? watchClosed : null,
    // Boards the `closed` diff actually ran on vs. boards it refused to run on because their
    // listing was incomplete -- the second number is why a quiet closure result can be trusted.
    watchClosureBoardsChecked: watchMode && !seeding && watchEvents.has('closed') ? closureCompaniesChecked : null,
    watchClosureBoardsSkipped: watchMode && !seeding && watchEvents.has('closed') ? closureCompaniesSuppressed : null,
    watchEventsFilteredCount: watchMode && !seeding ? watchEventsFiltered : null,
    // >0 means the baseline lost ids to the WATCH_KEEP cap and a future run will re-deliver and
    // re-charge for rows already paid for once.
    baselineTruncated: watchMode ? baselineTruncated : null,
    baselineTruncatedTotal: watchMode ? baselineTruncatedTotal : null,
    // true means this watch is pinned to a fixed postedBefore and can no longer report anything
    // new once today passes it — a "nothing new" result from such a run is meaningless.
    watchDeadDateBound: watchMode ? watchDeadDateBound : null,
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
