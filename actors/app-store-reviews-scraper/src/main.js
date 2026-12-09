import { createHash } from 'node:crypto';
import { Actor, log } from 'apify';
import { gotScraping } from 'got-scraping';

await Actor.init();
// A run with several apps x several storefronts does, per pair, up to MAX_RSS_PAGE sequential page
// fetches under each of two sorts, plus an app-info lookup and a ratings-page fetch, plus (on an
// empty pair) up to 5 x 4 sequential storefront probes -- all nested inside the apps x countries
// loop. That is the same compounding-latency shape as the google-news-scraper timeout bug: getting
// hard-killed mid-walk returns nothing to the customer even though partial results already sit in
// the dataset, and no pair record or status message is ever written. Stop proactively with a safety
// margin and flush what's collected instead (pattern mirrored from google-news/hacker-news-scraper).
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
const TIME_BUDGET_WARNING = 'Approaching the run timeout — stopping early and returning what has been collected so far.';
// Apify hard-cuts any status message (including an Actor.fail() message, which becomes the run's
// own statusMessage) at 500 chars with a mid-word "..." -- found live (c3947) when this Actor's own
// multi-pair runError text ran to 578 chars and the Console showed a crudely truncated 500-char
// version while an un-clamped webhookUrl payload carried the full, longer text instead, so the two
// disagreed. Clamping runError ourselves, word-boundary, before it reaches Actor.fail keeps both
// surfaces showing the exact same text, matching the rest of the fleet's `clampStatusMessage` shape.
const STATUS_MESSAGE_MAX = 500;
const clampStatusMessage = (msg) => {
  if (msg.length <= STATUS_MESSAGE_MAX) return msg;
  const cut = msg.slice(0, STATUS_MESSAGE_MAX - 4);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > 0 ? cut.slice(0, lastSpace) : cut).trimEnd()} ...`;
};
const input = (await Actor.getInput()) ?? {};
// The schema's "apps" field carries a default (Notion) so the Store's bare-{} auto-test has
// something real to run. Verified live on the platform 2026-09-11 that this default gets silently
// merged back in even when a caller sends {"appNames":[...]} and omits "apps" entirely — same class
// of trap as cycle 123/127/136/138's default-field-injection bugs. A caller who only wants
// name-resolved apps would otherwise get an uninvited, unpaid-for Notion review batch mixed in. Since
// we can't tell "user genuinely wants exactly the default app" from "field was silently defaulted",
// treat an unmodified default as unset whenever appNames is also present.
const DEFAULT_APPS = ['https://apps.apple.com/us/app/notion-notes-docs-tasks/id1232780281'];
let apps = (input.apps ?? []).map((a) => String(a).trim());
const appNames = (input.appNames ?? []).map((a) => String(a).trim()).filter(Boolean);
if (appNames.length && apps.length === DEFAULT_APPS.length && apps.every((a, i) => a === DEFAULT_APPS[i])) {
  log.info('appNames given without an explicit "apps" list: ignoring the schema\'s default Notion app rather than mixing it in.');
  apps = [];
}
const countries = (input.countries?.length ? input.countries : ['us']).map((c) => c.toLowerCase().trim());
// Storefronts are ISO-3166-1 alpha-2, and "countries" is a free-text list, so the commonest input
// mistake by far is "uk" (the UK storefront is "gb"). Apple's answer to a bad code is silent in
// three different ways -- see the getJson comment below -- so catch the recognisable wrong codes
// here, before any request is made, and name the right one.
const STOREFRONT_FIX = {
  uk: 'gb', usa: 'us', gbr: 'gb', deu: 'de', fra: 'fr', jpn: 'jp', can: 'ca', aus: 'au',
  ind: 'in', bra: 'br', uae: 'ae', esp: 'es', ita: 'it', mex: 'mx', kor: 'kr', chn: 'cn', nld: 'nl',
};
const badStorefronts = countries.filter((c) => STOREFRONT_FIX[c] || !/^[a-z]{2}$/.test(c));
if (badStorefronts.length) {
  await Actor.fail(
    `Not an App Store storefront code: ${badStorefronts.map((c) => `"${c}"`).join(', ')}. `
    + `Storefronts are two-letter ISO-3166-1 alpha-2 codes (us, gb, de, jp, ...)`
    + `${badStorefronts.some((c) => STOREFRONT_FIX[c]) ? ` — you probably want ${badStorefronts.filter((c) => STOREFRONT_FIX[c]).map((c) => `"${STOREFRONT_FIX[c]}" instead of "${c}"`).join(', ')}` : ''}.`,
  );
}
// favorable/critical are not real Apple feed orders -- there is no server-side "sort by rating".
// They mean "scan under mostRecent, then buffer the whole per-pair scan and re-emit it sorted by
// rating before pushing" (see ratingSort below). requestedSort stays mostRecent/mostHelpful only;
// it is the underlying feed order actually requested from Apple.
const RATING_SORTS = new Set(['favorable', 'critical']);
const ratingSort = RATING_SORTS.has(input.sort) ? input.sort : null;
const requestedSort = input.sort === 'mostHelpful' ? 'mostHelpful' : 'mostRecent';
const perApp = Math.min(Number(input.maxReviewsPerApp ?? 200), 500);
// "raise maxReviewsPerApp to search deeper" is only reachable advice while maxReviewsPerApp has
// room left to move. It is clamped to 500 above (the schema's own "maximum"), which is ALSO the
// deepest Apple's public RSS can go (MAX_RSS_PAGE 10 x 50 reviews), so a run already scanning at
// 500 has two independent reasons the remedy cannot work: no higher value exists to set, and the
// feed would not serve it either. Same defect shape as google-play-reviews-scraper (cycle 2561).
const depthAtCeiling = perApp === 500;
const MAX_DEPTH_HINT = ' — maxReviewsPerApp is already at this Actor\'s maximum of 500, which is also '
  + 'as deep as Apple\'s public review feed goes (10 pages x 50), so there is no higher value to raise '
  + 'it to and matching reviews sitting deeper cannot be reached at all. Add more storefronts to '
  + '"countries" for wider coverage, or run in watchMode to collect new reviews over time';
const maxResults = Math.min(Number(input.maxResults ?? 2000), 50000);
// Same unreachable-remedy class as google-play-reviews-scraper's depthAtCeiling: at the schema
// maximum there is no higher value to raise, so the truncation note below must say so instead.
const maxResultsAtCeiling = maxResults === 50000;
const includeInfo = input.includeAppInfo !== false;
const countryFallback = input.countryFallback === true;
const includeMacApps = input.includeMacApps === true;
const minRating = input.minRating != null ? Number(input.minRating) : null;
const maxRating = input.maxRating != null ? Number(input.maxRating) : null;
// `Actor.fail()`, not a bare throw: a bare throw at module top level crashes the process before
// the SDK can record a reason, so the run goes FAILED with a NULL `statusMessage` and the buyer
// sees nothing in the Console (or in a `webhookUrl` payload) explaining which input was wrong.
// Same fleet-wide fix as the two `reviewsAfter`/`reviewsBefore` guards 30 lines down, which have
// always used `Actor.fail()` — these two comparison guards were the only ones left out.
if (minRating != null && maxRating != null && minRating > maxRating) {
  await Actor.fail(clampStatusMessage(`"minRating" (${minRating}) is greater than "maxRating" (${maxRating}) — no review can ever match. Swap them.`));
}
const keyword = String(input.keyword ?? '').normalize('NFC').trim().toLowerCase() || null;
const minReviewLength = input.minReviewLength != null ? Number(input.minReviewLength) : null;
// Apple only populates im:voteSum/im:voteCount on the "mostHelpful" feed; every review served by
// "mostRecent" carries a flat 0 (verified live 2026-09-18 across 4 apps, both sorts). That is real
// data, not a hole -- recent reviews genuinely have no votes yet -- but a helpfulness floor on the
// mostRecent feed would drop every row, so it is warned about below rather than silently applied.
const minVoteSum = input.minVoteSum != null ? Number(input.minVoteSum) : null;
const minVoteCount = input.minVoteCount != null ? Number(input.minVoteCount) : null;
// Apple stamps every review in the storefront's own local offset (`2026-09-22T21:45:43-07:00`) and
// `updatedAt` carries that string verbatim, so a bare date is compared against the review's OWN
// calendar date rather than against a UTC instant. Comparing instants shifts every bare-date window
// by the storefront's offset: verified live 2026-09-29 that reviewsAfter+reviewsBefore "2026-09-22"
// DROPPED a review stamped `2026-09-22T21:45:43-07:00` (Sep 23 in UTC), while the "2026-09-23"
// window DELIVERED that same Sep-22-stamped row and missed the real `2026-09-23T19:42:02-07:00` one
// — rows contradicting the date field they ship with, on a per-result charge. A date that carries
// an explicit time/zone means a real instant and keeps exact-instant comparison.
const BARE_DATE = /^\d{4}-\d{2}-\d{2}$/;
// Lexicographic order on `YYYY-MM-DD` is chronological order, and slicing the raw stamp keeps the
// storefront's own day rather than re-projecting it into this box's zone.
const localDay = (stamp) => String(stamp).slice(0, 10);
let reviewsAfterDate = null;
let reviewsAfterDay = null;
if (input.reviewsAfter) {
  reviewsAfterDate = new Date(input.reviewsAfter);
  if (Number.isNaN(reviewsAfterDate.getTime())) await Actor.fail(`"reviewsAfter" is not a valid date: "${input.reviewsAfter}". Use an ISO date like 2026-01-01.`);
  if (BARE_DATE.test(String(input.reviewsAfter).trim())) reviewsAfterDay = String(input.reviewsAfter).trim();
}
let reviewsBeforeDate = null;
let reviewsBeforeDay = null;
if (input.reviewsBefore) {
  reviewsBeforeDate = new Date(input.reviewsBefore);
  if (Number.isNaN(reviewsBeforeDate.getTime())) await Actor.fail(`"reviewsBefore" is not a valid date: "${input.reviewsBefore}". Use an ISO date like 2026-06-01.`);
  if (BARE_DATE.test(String(input.reviewsBefore).trim())) {
    reviewsBeforeDay = String(input.reviewsBefore).trim();
    // The bound is inclusive of the named day. `reviewsBeforeDay` is what actually filters; this
    // end-of-day instant only keeps the swapped-bounds check below honest across mixed forms.
    reviewsBeforeDate = new Date(reviewsBeforeDate.getTime() + 24 * 60 * 60 * 1000 - 1);
  }
}
// One review is older than the window iff its own day/instant falls before the lower bound.
const beforeWindow = (stamp) => (reviewsAfterDay ? localDay(stamp) < reviewsAfterDay : new Date(stamp) < reviewsAfterDate);
const afterWindow = (stamp) => (reviewsBeforeDay ? localDay(stamp) > reviewsBeforeDay : new Date(stamp) > reviewsBeforeDate);
if (reviewsAfterDate && reviewsBeforeDate && reviewsAfterDate > reviewsBeforeDate) {
  await Actor.fail(clampStatusMessage(`"reviewsAfter" (${input.reviewsAfter}) is later than "reviewsBefore" (${input.reviewsBefore}) — no review can ever match. Swap them.`));
}
const watchLabel = String(input.watchLabel ?? '').trim();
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
// Chronological early-stop (below) only works on the date-sorted feed. mostHelpful has no date
// ordering, so a cutoff there is still applied as a plain filter but can't cut pagination short.
if (reviewsAfterDate && requestedSort === 'mostHelpful') log.warning('"reviewsAfter" forces sort to "mostRecent" (Apple\'s "mostHelpful" feed is not date-ordered, so a historical cutoff can\'t be applied to it efficiently).');
// ratingSort always scans under mostRecent: it needs the whole per-pair result set buffered
// anyway, and mostRecent is the only feed order that also supports reviewsAfter's early-stop.
const sort = (reviewsAfterDate || ratingSort) ? 'mostRecent' : requestedSort;
if ((minVoteSum != null || minVoteCount != null) && sort === 'mostRecent') {
  // Two independent inputs can force mostRecent (reviewsAfter, or sort:favorable/critical) --
  // name whichever actually fired rather than hardcoding one, or a buyer using the other gets
  // told to drop an input they never set (live-caught cycle 3345: sort:"favorable" alone with no
  // reviewsAfter still printed "drop reviewsAfter, which forces mostRecent").
  let remedy;
  if (reviewsAfterDate && ratingSort) remedy = `Drop "reviewsAfter" and change "sort" from "${ratingSort}" to "mostHelpful" — both force mostRecent — to use them.`;
  else if (reviewsAfterDate) remedy = 'Drop "reviewsAfter" (it forces mostRecent) and set "sort" to "mostHelpful" to use them.';
  else if (ratingSort) remedy = `Change "sort" from "${ratingSort}" to "mostHelpful" — "${ratingSort}" also forces mostRecent — to use them.`;
  else remedy = 'Set "sort" to "mostHelpful" to use them.';
  log.warning(`"minVoteSum"/"minVoteCount" filter on Apple's helpfulness votes, which are only populated on the "mostHelpful" feed — under sort "mostRecent" every review comes back with 0 votes, so a floor above 0 will keep nothing. ${remedy}`);
}
if (!apps.length && !appNames.length) await Actor.fail('Provide at least one app URL/ID in "apps" or a name in "appNames".');

function passesFilters(item) {
  if (minRating != null && item.rating < minRating) return false;
  if (maxRating != null && item.rating > maxRating) return false;
  if (keyword && !`${item.title || ''} ${item.content || ''}`.normalize('NFC').toLowerCase().includes(keyword)) return false;
  if (reviewsAfterDate && item.updatedAt && beforeWindow(item.updatedAt)) return false;
  if (reviewsBeforeDate && item.updatedAt && afterWindow(item.updatedAt)) return false;
  // Body text only: the title is a separate field and padding one short line with a long headline
  // is not the "substantial review" buyers are filtering for.
  if (minReviewLength != null && (item.content || '').trim().length < minReviewLength) return false;
  if (minVoteSum != null && item.voteSum < minVoteSum) return false;
  if (minVoteCount != null && item.voteCount < minVoteCount) return false;
  return true;
}

// Watch mode: a stateful "only reviews posted since my last run" filter. Unlike the other
// watchLabel ports, this Actor already merges app metadata into every review row (see `info`
// spread below) rather than pushing a separate app-snapshot record, so there is no deferred-
// snapshot problem here — every pushed row is a genuine review with a stable id.
const WATCH_STORE = 'fetchsmith-app-store-reviews-watch';
const SEED_CAP = 20000; // bound the cost/time of a baseline run across all (app,country) pairs
const WATCH_KEEP = 40000; // bound the record size; oldest ids fall off first
// The deepest a seeding walk is ALLOWED to go (10 pages x 50). It is a ceiling, not a promise:
// as of 2026-09-22 Apple's feed usually quits far sooner (often after page 1), so a baseline can
// easily hold only the newest ~50 reviews of a pair. That is why a truncated baseline can no
// longer over-charge — see `pairFloors` below.
const WATCH_SCAN_CAP = 500;
let baselineTruncated = 0; // review ids dropped by WATCH_KEEP this run -- they come back as "new" and get charged
let baselineTruncatedTotal = 0; // same, cumulative over the life of this label

function watchKeyFor(label, criteria) {
  const safe = label.toLowerCase().replace(/[^a-z0-9_.-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'default';
  const fp = createHash('sha1').update(JSON.stringify(criteria, Object.keys(criteria).sort())).digest('hex').slice(0, 10);
  return { key: `watch-${safe}-${fp}`, fingerprint: fp };
}

const watchMode = watchLabel.length > 0;
if (watchMode && ratingSort) {
  await Actor.fail(
    `"sort": "${ratingSort}" cannot be combined with "watchLabel". Rating sort buffers a whole app/country `
    + 'scan and re-orders it before delivery; watchLabel\'s "only what\'s new since last run" semantics depend on '
    + 'scanning and delivering in the feed\'s own order. Drop watchLabel to use rating sort, or use sort '
    + '"mostRecent"/"mostHelpful" with watchLabel.',
  );
}
// A fixed reviewsBefore caps the watch's own match set at a date that gets more stale every day
// the schedule runs. A brand-new review's `updatedAt` is its own post time, which is always "now"
// — so once today's real calendar date passes a fixed reviewsBefore, no newly-posted review can
// ever satisfy the filter again, and the watch goes permanently quiet while still returning the
// reassuring "nothing new" status message every run (same class as grants-gov's `postedTo` and
// eu-ted's `publicationDateTo`).
const watchDeadDateBound = watchMode && !!input.reviewsBefore;
if (watchDeadDateBound) {
  log.warning(
    `watchLabel "${watchLabel}" is combined with a fixed reviewsBefore (${input.reviewsBefore}). `
    + 'Once the real calendar date passes that cutoff, no newly-posted review can ever be dated on or before '
    + 'it anymore, so this watch is now permanently unable to report anything new.',
  );
  log.warning(
    'Drop reviewsBefore from a watched query (reviewsAfter alone is safe to keep), or remove '
    + 'watchLabel if you really do want a fixed historical window instead of an ongoing watch.',
  );
}
// Which review filters do not decide DELIVERY at all, they decide the FEED, and Apple keeps a
// review's id stable across the one mutation buyers can watch for on this feed: the author editing
// their own star rating (there is no developer-response field anywhere in this RSS -- verified live
// 2026-09-26, a raw entry has author/rating/title/content/version/votes and nothing else -- so
// unlike google-play-reviews-scraper's watchEvents, "developerReplied" has no upstream data to key
// off here). Empty = both events, mirroring the rest of the fleet's watchEvents convention.
const WATCH_EVENTS = ['new', 'scoreChanged'];
const watchEventsInput = (input.watchEvents ?? []).map((e) => String(e).trim()).filter(Boolean);
const unknownWatchEvents = watchEventsInput.filter((e) => !WATCH_EVENTS.includes(e));
if (unknownWatchEvents.length) log.warning(`Ignoring unknown watchEvents value(s): ${unknownWatchEvents.join(', ')}. Valid values: ${WATCH_EVENTS.join(', ')}.`);
const watchEvents = new Set(watchEventsInput.filter((e) => WATCH_EVENTS.includes(e)));
if (!watchEvents.size) for (const e of WATCH_EVENTS) watchEvents.add(e);
let watchStore = null;
let watchKey = null;
let watchRecord = null;
let seeding = false;
let watchSkipped = 0;
let watchChanged = 0; // already-delivered reviews re-delivered this run because their rating changed
let watchEventsFiltered = 0; // a real rating change the buyer's watchEvents list excluded
let unidentifiedSkipped = 0; // watch mode only: reviews Apple returned without a usable id
const watchSeen = new Set(); // `${appId}:${actualCountry}:${reviewId}` already delivered under this label+fingerprint
// watchId -> the star rating (1-5) that review had when last delivered, or null if unknown (a
// record written before this feature existed). Parallel to seenIds on disk, same order/length.
const watchMeta = new Map();
const META_UNKNOWN = 0;
function encodeMeta(rating) {
  const r = Number(rating);
  return Number.isInteger(r) && r >= 1 && r <= 5 ? r : META_UNKNOWN;
}
function decodeMeta(code) {
  const c = Number(code);
  return Number.isInteger(c) && c >= 1 && c <= 5 ? c : null;
}
const seededPairs = new Set(); // `${appId}::${requestedCountry}` pairs already baselined
// Per `${appId}::${actualCountry}` date floor, written ONCE when that pair is baselined: the
// OLDEST review date the baseline walk actually scanned. Any review older than that existed at
// baseline time and was simply out of reach (Apple truncated the walk) — so it is NOT new and must
// never be delivered or charged on a later run, however deep that run happens to get. A genuinely
// new review is posted after the baseline run, hence always newer than the floor, so this can only
// remove false "new", never hide a real one. Deliberately never updated after seeding: lowering it
// on an incremental run would re-expose the very reviews it had just suppressed.
const pairFloors = new Map();
const seedFloors = new Map(); // oldest date scanned per pair DURING this run's seeding walks
let floorSkipped = 0; // reviews suppressed by a pair floor this run (not delivered, not charged)
// Promote the floors measured while baselining this app (its requested storefront and, if it ran,
// its countryFallback storefront) into the persisted record. Called only where the pair is marked
// baselined, i.e. only when its seed walk actually completed — a walk cut short by SEED_CAP has an
// incomplete picture and must not leave a floor behind, same invariant as `seededPairs`.
function commitSeedFloors(appId) {
  for (const [k, v] of seedFloors) {
    if (!k.startsWith(`${appId}::`)) continue;
    if (!pairFloors.has(k)) pairFloors.set(k, v);
    seedFloors.delete(k);
  }
}

if (watchMode) {
  // EVERY filter that decides what gets delivered goes into the fingerprint, including the
  // client-side ones (rating/keyword/length/votes/date) — Apple's RSS feed takes no such params
  // server-side, so passesFilters() is the only filter layer, same rule as every other
  // client-side-filtered port. Raw "apps"/"appNames"/"sort" are fingerprinted (not the resolved
  // app ids or the reviewsAfter-forced sort) since those are exactly what the buyer typed and
  // neither has a rolling default.
  const criteria = {
    apps: input.apps ?? [], appNames: input.appNames ?? [], countries, countryFallback,
    sort: input.sort ?? null, minRating, maxRating, keyword, reviewsAfter: input.reviewsAfter ?? null,
    // Added only when set, for the same reason includeMacApps is: spelling these out as nulls on
    // the default path would change the fingerprint of every watch that already exists.
    ...(input.reviewsBefore ? { reviewsBefore: input.reviewsBefore } : {}),
    ...(minReviewLength != null ? { minReviewLength } : {}),
    ...(minVoteSum != null ? { minVoteSum } : {}),
    ...(minVoteCount != null ? { minVoteCount } : {}),
    // Added only when ON, never as `false`: it changes which app a name resolves to, so it must
    // separate baselines — but spelling it out on the default path would change the fingerprint of
    // every watch that already exists and reset all of them once for no reason.
    ...(includeMacApps ? { includeMacApps: true } : {}),
  };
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
      // array (should not happen, but a hand-edited or truncated record could) decodes the missing
      // tail as unknown rather than misaligning ids with the wrong ratings.
      watchMeta.set(String(id), decodeMeta(meta[i] ?? META_UNKNOWN));
    });
    for (const p of existing.seededPairs ?? []) seededPairs.add(String(p));
    // Absent on records written before this was added: those watches keep their old behaviour
    // (id-set only) rather than acquiring a floor retroactively from a walk that never measured one.
    for (const [p, d] of Object.entries(existing.pairFloors ?? {})) pairFloors.set(String(p), String(d));
    const known = [...watchMeta.values()].filter((v) => v != null).length;
    if (known === 0 && watchSeen.size > 0) {
      log.info(
        `Watch baseline for "${watchLabel}" predates change detection, so it holds no star-rating state: this `
        + 'run reports new reviews only and records that state, and scoreChanged starts working from the next '
        + 'run onwards.',
      );
    }
    log.info(
      `Watch mode "${watchLabel}" (${key}): baseline from ${existing.lastRunAt ?? 'an earlier run'} holds `
      + `${watchSeen.size} already-delivered review(s) across ${seededPairs.size} app/country pair(s). Only `
      + `reviews NOT in that baseline, or already-delivered ones whose star rating changed (events: ${[...watchEvents].join(', ')}), `
      + 'will be returned and charged.',
    );
  } else {
    watchRecord = { fingerprint, firstSeededAt: new Date().toISOString(), runCount: 0 };
    seeding = true;
    log.info(
      `Watch mode "${watchLabel}" (${key}): FIRST run for this label and filter set, so this is a baseline run. `
      + 'It records which reviews already exist and returns ZERO rows (you are charged nothing). Run it again on '
      + 'the same label and filters -- on a schedule, typically -- to get only the reviews posted since now.',
    );
  }
  if (sort === 'mostHelpful') {
    log.warning(
      `Watch mode with sort="mostHelpful": that feed is not date-ordered, so a brand-new review is not `
      + `necessarily inside the first ${perApp} rows scanned. Use sort="mostRecent" for reliable alerting.`,
    );
  }
  if (!watchEvents.has('new')) {
    log.info('"new" is not in watchEvents: brand-new reviews will be recorded in the baseline but not returned or charged for.');
  }
}
if (!watchMode && watchEventsInput.length) {
  log.warning('"watchEvents" only applies when "watchLabel" is set — this run is a normal one-off scrape and returns every matching review.');
}

async function saveWatchRecord(status) {
  const ids = Array.from(watchSeen).slice(-WATCH_KEEP);
  // An id past the record cap is not forgotten harmlessly: the next run does not find it in the
  // baseline, so it is delivered and CHARGED again even though the buyer already paid for it.
  // Same shape as us-federal-awards-scraper / fec-campaign-finance-scraper (h285).
  baselineTruncated = watchSeen.size - ids.length;
  baselineTruncatedTotal = (watchRecord.truncatedTotal ?? 0) + baselineTruncated;
  if (baselineTruncated > 0) {
    log.warning(
      `The baseline for "${watchLabel}" exceeded the ${WATCH_KEEP}-entry record cap; the ${baselineTruncated} `
      + 'oldest review id(s) were dropped and will be returned and CHARGED as new on a future run '
      + `(${baselineTruncatedTotal} dropped over the life of this label). Narrow the watch (fewer apps/countries `
      + 'or a stricter rating/keyword/length/vote filter) or split it across several labels so each baseline '
      + 'stays under the cap.',
    );
  }
  await watchStore.setValue(watchKey, {
    ...watchRecord,
    label: watchLabel,
    lastRunAt: new Date().toISOString(),
    lastRunStatus: status,
    runCount: (watchRecord.runCount ?? 0) + 1,
    seenCount: ids.length,
    truncatedLastRun: baselineTruncated,
    truncatedTotal: baselineTruncatedTotal,
    seededPairs: Array.from(seededPairs),
    pairFloors: Object.fromEntries(pairFloors),
    seenIds: ids,
    // Parallel to seenIds, same order/length: the star rating each review had when last delivered.
    // Written even for ids carried over from a pre-watchEvents record (as 0/unknown) so the two
    // arrays never misalign.
    seenMeta: ids.map((id) => encodeMeta(watchMeta.get(String(id)))),
  });
}

let pushed = 0;
let chargeLimitHit = false; // the buyer's own pay-per-event charge limit was exhausted mid-run
const isPPE = Actor.getChargingManager().getPricingInfo().isPayPerEvent;
// First FREE_REVIEWS_PER_RUN reviews of a run are not charged -- matches reviewbot/apple-review-
// scraper's free-first-10 offer (README competitor section), the one listing found cheaper than us
// on a small run (c2293). Counts delivered rows, not attempts, so it's exactly "first N on your
// dataset", not "first N scanned" -- filtered-out rows never consume the free count.
const FREE_REVIEWS_PER_RUN = 10;
// ratingSort buffers one (app,country) pair's whole passing-filter scan here instead of pushing
// immediately, so it can be re-ordered by rating before delivery. Reset per pair (see the main
// pair loop below) -- buffering globally would let one huge app dominate memory/ordering.
let pairBuffer = [];
// Set when Actor.pushData() throws AFTER Actor.charge() already settled (NEW c4340a): that charge
// cannot be reversed in-run (Apify exposes no undo-charge API -- confirmed against the platform
// docs, which point an affected buyer at Apify support instead), so the only thing left to do is
// stop cleanly instead of letting the throw escape uncaught -- this file has no outer try/catch
// around its main pair loop, so an uncaught throw here would skip the deferred-failure handling
// (runError/RUN_SUMMARY/the watch baseline save) that the storefrontError branch below relies on.
let pushCrashError = null;
async function chargeAndPush(item, watchId = null, metaCode = META_UNKNOWN) {
  if (isPPE) {
    if (pushed < FREE_REVIEWS_PER_RUN) {
      await Actor.pushData(item); pushed += 1;
      if (watchMode && watchId != null) { watchSeen.add(watchId); watchMeta.set(watchId, decodeMeta(metaCode)); }
      return pushed < maxResults;
    }
    const r = await Actor.charge({ eventName: 'result', count: 1 });
    if (r.chargedCount === 0) return false; // user's budget exhausted: never push unpaid items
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
    if (watchMode && watchId != null) { watchSeen.add(watchId); watchMeta.set(watchId, decodeMeta(metaCode)); }
    if (r.eventChargeLimitReached) chargeLimitHit = true;
    return !r.eventChargeLimitReached && pushed < maxResults;
  }
  await Actor.pushData(item); pushed += 1; // non-PPE run (e.g. developer test): no charging
  if (watchMode && watchId != null) { watchSeen.add(watchId); watchMeta.set(watchId, decodeMeta(metaCode)); }
  return pushed < maxResults;
}
// Sorts everything currently buffered for one (app,country) pair by rating and charges/pushes it
// in that order, then empties the buffer. Ties keep newest-first, matching the mostRecent scan
// order used underneath. Called right after each scrapeAppCountry() call (primary and, if it
// runs, the countryFallback retry) -- BEFORE the "N kept after filters" log line that follows, so
// `pushed` is accurate by the time that line reads it.
async function flushPairBuffer() {
  if (!pairBuffer.length) return;
  const buffered = pairBuffer;
  pairBuffer = [];
  buffered.sort((a, b) => {
    const ra = a.item.rating ?? 0;
    const rb = b.item.rating ?? 0;
    const byRating = ratingSort === 'favorable' ? rb - ra : ra - rb;
    if (byRating !== 0) return byRating;
    return new Date(b.item.updatedAt || 0) - new Date(a.item.updatedAt || 0);
  });
  for (const { item, watchId, metaCode } of buffered) {
    keepGoing = await chargeAndPush(item, watchId, metaCode);
    if (!keepGoing) break;
  }
}
async function pushResult(item, watchId = null, pairSeeding = false, metaCode = META_UNKNOWN) {
  if (watchMode && watchId != null && pairSeeding) {
    watchSeen.add(watchId);
    watchMeta.set(watchId, decodeMeta(metaCode));
    if (watchSeen.size >= SEED_CAP) keepGoing = false;
    return keepGoing;
  }
  if (watchMode && watchId != null && watchSeen.has(watchId)) {
    watchSkipped += 1;
    return true; // already delivered under this label: not pushed, not charged, keep scanning
  }
  // Older than everything the baseline walk managed to scan for this pair => it existed back then
  // and Apple simply did not serve it, so it is not "since the last run". Not pushed, not charged.
  if (watchMode && watchId != null) {
    const floor = pairFloors.get(`${item.appId}::${item.country}`);
    if (floor && item.updatedAt && new Date(item.updatedAt) < new Date(floor)) {
      floorSkipped += 1;
      return true;
    }
  }
  if (ratingSort) {
    // Not charged/pushed yet -- just buffered. maxReviewsPerApp/reviewsAfter early-stop still
    // apply to the SCAN (tally.got / canEarlyStop in scrapeAppCountrySort, both unaffected by
    // this), so the scan depth is identical to a non-rating-sort run; only the push order defers.
    // (ratingSort can never combine with watchMode -- rejected at startup -- so metaCode here is
    // always the harmless META_UNKNOWN default.)
    pairBuffer.push({ item, watchId, metaCode });
    return true;
  }
  return chargeAndPush(item, watchId, metaCode);
}
// got-scraping does NOT throw on 4xx, and Apple's error bodies parse as three different kinds of
// nonsense (all measured live 2026-09-21 with the storefront code "uk", which is not a storefront):
//   - lookup/search: 400 with VALID JSON `{"errorMessage":"Invalid value(s) for key(s): [country]"}`
//     and no `results` key, so it parsed fine and read downstream as "app not found";
//   - review RSS feed: 400 with an EMPTY body -> raw `Unexpected end of JSON input`;
//   - a malformed storefront segment (e.g. "USA"): 404 HTML -> `Unexpected token '<'`.
// So the customer's own typo surfaced as a missing app or a JSON stack trace. Check the status
// before parsing and say what is actually wrong. Same defect class as the 0.1.43 Shopify fix.
const storefrontOf = (url) => url.match(/[?&]country=([^&]*)/)?.[1] ?? url.match(/itunes\.apple\.com\/([^/]+)\/rss/)?.[1] ?? null;
// SOURCE-IP ROTATION FOR THE EMPTY-FEED SHELL (added 2026-10-29, cycle 2414)
// --------------------------------------------------------------------------
// Apple empties the customer-review RSS PER SOURCE IP, not globally (the reviewFeedIsDown comment
// below recorded that in 2026-09; this cycle measured how MUCH). 13 distinct source IPs, one
// minute, same URL (WhatsApp/us, 6-figure review count): this box's own IP, 5 of 8 Apify shared-
// datacenter sessions and 4 of 5 RESIDENTIAL sessions all returned the well-formed-but-data-free
// 873-byte feed shell, while 3 datacenter sessions and 1 residential session returned a full 50
// entries. Control apps and a different storefront/format/app id changed nothing; the unrelated
// `topfreeapplications` RSS feed served normally from the empty IPs, so Apple's RSS infrastructure
// is up and this is a per-IP refusal shaped like "this app has no reviews".
// Consequence before this change: roughly 3 runs in 5 scraped nothing and FAILED honestly with
// "that is an Apple-side fault ... re-run later" -- correct, $0 charged, and still a bad deal for
// the buyer, who had to re-run and hope for a luckier IP. The cure is a DIFFERENT IP, not waiting.
// RESIDENTIAL measured no better than DATACENTER here, so we rotate the cheap (auto/shared) group.
// 6 fresh IPs. The serve rate is NOT a stable number -- c2414 measured 3/8 datacenter + 1/5
// residential sessions serving in one minute (~40%), c2416 measured it collapse to 1/6 then 0/18
// four minutes later (see the c2416 queue follow-up) -- so this is a depth chosen to tolerate a
// bad window, not a rate with a confidence bound.
const PROXY_ROTATIONS = 6;
let proxyConfig = null;
let activeProxyUrl = null; // pinned for the rest of the run once an IP proves it is being served
let proxyIpRotations = 0;
try {
  // No `groups`, i.e. auto/shared -- exactly the configuration the 2026-10-29 rates were measured
  // on. Returns undefined (not a throw) on a local run with no proxy configured.
  proxyConfig = (await Actor.createProxyConfiguration()) ?? null;
} catch (err) {
  log.warning(`Apify Proxy is unavailable to this run (${err.message}); review fetches can only use this run's own IP, which Apple may serve an empty feed to.`);
}

// got's own `retry` only covers a fixed errorCodes list that excludes the connection-establishment
// faults (ERR_HTTP2_ERROR / HPE_INVALID_CONSTANT) measured live on this got-scraping version in
// cycle 616 — about 1 in 4 fresh connections. Without an outer retry a single blip reads as
// "Apple has nothing": a review page throws and the app is recorded as failed, and the ratings
// histogram quietly comes back null. The run still SUCCEEDS, just with less than the buyer paid to
// query. Retry connection-level throws before believing them. Only exceptions reach here — an HTTP
// 4xx/5xx is a returned response (got-scraping does not throw on status) and is classified by
// getJson below, so a wrong storefront code still fails on attempt 1 instead of looping.
//
// `timeout: { request: ms }` bounds one HTTP ATTEMPT, not one call: got's own `retry: { limit: 2 }`
// retries internally, and this outer loop retries again on top -- up to 9x the configured 30000ms
// (~270s) for ONE url with no time-budget check inside the loop (fleet-wide bug, c2646, same shape
// fixed on hacker-news-scraper c2651). `fetchBudgetMs()` clamps the cap to what's actually left of
// the run, and `AbortSignal.timeout()` bounds the WHOLE call including got's internal retries
// (measured empirically on hacker-news-scraper: retry:1 alone took 7056ms against a 3000ms cap;
// retry:1 + the signal together took exactly 3007ms). A cap-exhausting abort is not retried --
// swallowing 2 more clamped attempts on a request that is already eating the whole budget helps no
// one, same reasoning as remote-jobs-scraper's fetchJson.
function fetchBudgetMs() { return Math.max(2_000, Math.min(30_000, remainingMs())); }

const requestWithRetry = async (url, opts = {}) => {
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    if (!timeBudgetOk()) throw new Error('stopped before the run time budget ran out');
    const budgetMs = fetchBudgetMs();
    const signal = AbortSignal.timeout(budgetMs);
    try {
      return await gotScraping({ url, timeout: { request: budgetMs }, retry: { limit: 2 }, signal, ...opts });
    } catch (e) {
      lastErr = e;
      if (signal.aborted) {
        log.warning(`${url}: attempt ${attempt}/3 hit the time budget (${budgetMs}ms) — not retrying further.`);
        throw e;
      }
      if (attempt < 3) {
        log.warning(`${url}: attempt ${attempt}/3 failed (${e.message}) — retrying.`);
        await new Promise((r) => setTimeout(r, Math.max(Math.min(attempt * 1000, remainingMs()), 0)));
      }
    }
  }
  throw lastErr;
};

const getJson = async (url, opts = {}) => {
  const resp = await requestWithRetry(url, opts);
  if (resp.statusCode >= 400) {
    let detail = '';
    try { detail = String(JSON.parse(resp.body)?.errorMessage ?? ''); } catch { /* empty or HTML body */ }
    const cc = storefrontOf(url);
    const hint = resp.statusCode === 429
      ? ' Apple is rate-limiting this run; try again in a few minutes or lower "maxResults".'
      : (cc && (resp.statusCode === 400 || resp.statusCode === 404)
        ? ` The storefront code in this request was "${cc}" — storefronts are two-letter ISO-3166-1 alpha-2 codes (the UK is "gb", not "uk").`
        : '');
    // Tagged so callers can tell a permanent input fault (4xx: this storefront/app will never
    // answer) from a transient one (429/5xx: retrying the other client class is worth it).
    throw Object.assign(new Error(`Apple returned HTTP ${resp.statusCode}${detail ? ` (${detail})` : ''}.${hint}`), { httpStatus: resp.statusCode });
  }
  try {
    return JSON.parse(resp.body);
  } catch {
    throw Object.assign(
      new Error(`Apple returned HTTP ${resp.statusCode} with a body that is not JSON (${resp.body ? `starts with ${JSON.stringify(String(resp.body).slice(0, 60))}` : 'empty body'}).`),
      { httpStatus: resp.statusCode },
    );
  }
};

// Apple's review RSS has holes: for a given (app, country, sortBy) some page numbers return a
// well-formed but EMPTY feed while later pages return a full 50 (verified 2026-09-10 — Spotify/us
// mostHelpful yields 50,50,0,0,0,0,50,0,0,0 across pages 1-10, reproducibly). An empty page
// therefore does NOT mean "end of reviews", so we scan the whole 1..10 page range and skip holes.
const MAX_RSS_PAGE = 10; // Apple serves no page beyond 10
// One full page of Apple's review RSS. A page returning fewer than this is the last one the app
// actually has; a FULL page followed by nothing means Apple cut the feed off (see the post-loop
// feedCeiling check in scrapeAppCountrySort).
const RSS_PAGE_SIZE = 50;

// Whether a page is a hole depends on the CLIENT CLASS of the request, and the split is
// curl-vs-real-browser, not Apple-device-vs-not (measured 2026-09-10, interleaved, 4/4 rounds:
// Notion/us mostRecent page 4 returned 0 to `curl/8.5.0` every single time while an iPhone Safari
// UA, a macOS Chrome UA and got-scraping's own generated headers all returned a full 50 — same 50
// reviews, so it is one index, not two). Our default requests already use got-scraping's generated
// browser headers, i.e. the good side of the split. But holes still hit browser-class requests
// sometimes (Spotify/gb page 4, same session), and a hole is 50 lost reviews, so when a page comes
// back empty we re-request it under the OTHER client class before accepting it as a real hole.
// That costs extra requests only on holes, unlike sweeping every page twice.
const CLIENT_CLASSES = {
  default: undefined, // let got-scraping generate its normal desktop-browser header set
  ios: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
};
async function fetchEntries(url, clientClass = 'default') {
  const ua = CLIENT_CLASSES[clientClass];
  // useHeaderGenerator:false so got-scraping's generated desktop UA cannot override ours — the
  // whole point of this call is which class of UA Apple sees.
  const opts = ua ? { headers: { 'user-agent': ua, accept: '*/*' }, useHeaderGenerator: false } : {};
  // Null until ensureServingIp() has had to rotate, so an unaffected run makes every request
  // exactly as it did before this feature existed.
  if (activeProxyUrl) opts.proxyUrl = activeProxyUrl;
  let entries = (await getJson(url, opts)).feed?.entry ?? [];
  if (!Array.isArray(entries)) entries = [entries];
  return entries;
}
const lbl = (o) => (o && typeof o === 'object' && 'label' in o ? o.label : o ?? null);
const parseId = (s) => (s.match(/id(\d{6,})/)?.[1] || s.match(/^\d{6,}$/)?.[0] || null);

// Apple's search API is a real trap for "resolve this name" features: it almost NEVER returns zero
// results, even for pure gibberish — verified live 2026-09-11 with random keyboard-mash strings and
// emoji, every one came back with 1-3 completely unrelated apps (e.g. "xqzzptmwvbnjklasdfgh..." ->
// an Arabic math-quiz game). A naive "take the first hit" implementation would silently resolve a
// typo'd app name to a random unrelated app instead of failing loudly. So a match is only accepted
// if at least one significant word (>=3 chars) of the query appears in the candidate's name, bundle
// id or developer name; otherwise this is treated as NO MATCH FOUND, not a guess.
const searchCountry = countries[0] || 'us';
// Mac App Store apps are NOT in `entity=software` — that entity is iOS-only. Verified live
// 2026-09-17: searching "final cut pro" under `entity=software` returns Final Cut Camera/iMovie/
// CapCut and never the Mac app, while `entity=macSoftware` returns it as id 424389933 with
// `kind: "mac-software"`. Everything downstream already works for Mac apps unchanged (the review
// RSS feed and the lookup API are both id-based, not platform-scoped — the same id returns a full
// 50-entry feed), so `includeMacApps` only has to widen NAME RESOLUTION, nothing else.
async function searchEntity(entity, name) {
  try {
    const data = await getJson(`https://itunes.apple.com/search?entity=${entity}&country=${searchCountry}&limit=5&term=${encodeURIComponent(name)}`);
    return data.results || [];
  } catch (e) { log.warning(`appNames: ${entity} search for "${name}" failed: ${e.message}`); return null; }
}
async function resolveAppName(name) {
  const iosResults = await searchEntity('software', name);
  // A failed iOS search is only fatal when it is the only search we were going to run.
  if (iosResults === null && !includeMacApps) return null;
  const results = [...(iosResults || [])];
  if (includeMacApps) results.push(...((await searchEntity('macSoftware', name)) || []));
  if (!results.length) return null;
  const qTokens = name.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((t) => t.length >= 3);
  const norm = (s) => String(s || '').toLowerCase();
  const hayOf = (r) => `${norm(r.trackName)} ${norm(r.bundleId)} ${norm(r.artistName)}`;
  // "sketch" inside "Sketchbook" is a SUBSTRING hit, not a word hit. Ranking those two apart is
  // what stops the iOS "Sketchbook" (listed first) beating the real Mac "Sketch" on "sketch app".
  const asWord = (t, s) => new RegExp(`(^|[^a-z0-9])${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`).test(s);
  const qChars = qTokens.join('').length;
  // Match QUALITY decides, and the list order (iOS results before Mac ones) is only the tie-break
  // WITHIN one tier. Until cycle 2668 this was `find(exact) || find(any-token-substring-anywhere)`,
  // i.e. a fixed source order picked between two equally "relevant" populated candidates — the same
  // bug class as ats-jobs-scraper's auto-detect (cycle 2666), where a fixed platform priority order
  // let a small decoy board beat the real one. Tier 5 keeps the old exact-title rule unchanged:
  // without it "final cut pro" with includeMacApps on resolves to the iOS "Final Cut Camera".
  const score = (r) => {
    if (norm(r.trackName) === norm(name)) return 5;
    if (!qTokens.length) return hayOf(r).includes(norm(name)) ? 1 : 0;
    const hay = hayOf(r);
    const title = norm(r.trackName);
    const inHay = qTokens.filter((t) => hay.includes(t));
    if (!inHay.length) return 0;
    // A MINORITY of the query's text matching is Apple's "returns some app for almost any input"
    // behaviour, not a match. Verified live cycle 2668: "affinity photo" (Affinity Photo is not on
    // the US store) hit "Canva AI Photo & Video Editor" on the generic token "photo" alone — 5 of
    // 13 query chars — and resolved to it SILENTLY, so the caller was charged for Canva's reviews.
    if (qTokens.length > 1 && inHay.join('').length * 2 < qChars) return 0;
    if (inHay.length === qTokens.length && qTokens.every((t) => asWord(t, title))) return 4;
    if (inHay.length === qTokens.length) return 3;
    if (inHay.some((t) => asWord(t, hay))) return 2;
    return 1;
  };
  let match = null;
  let bestScore = 0;
  for (const r of results) {
    const s = score(r);
    if (s > bestScore) { bestScore = s; match = r; }
  }
  if (!match) {
    const near = results.map((r) => ({ r, hit: qTokens.filter((t) => hayOf(r).includes(t)) }))
      .filter((x) => x.hit.length)
      .sort((a, b) => b.hit.join('').length - a.hit.join('').length)[0];
    const top = near
      ? ` (Apple's closest hit, "${near.r.trackName}", matched only "${near.hit.join('", "')}" of your query)`
      : (results[0]?.trackName ? ` (Apple's closest hit was the unrelated "${results[0].trackName}")` : '');
    const where = includeMacApps ? 'iOS and Mac App Store' : 'iOS App Store';
    log.warning(`appNames: NO real match found for "${name}"${top} — searched the ${where} in the "${searchCountry}" storefront. Apple's search API returns some app for almost any input, so an unrelated top hit is treated as no match rather than guessed.${includeMacApps ? '' : ' If this is a Mac-only app, set "includeMacApps": true.'} Use a numeric app id or App Store URL instead.`);
    return null;
  }
  const platform = match.kind === 'mac-software' ? 'Mac App Store' : `"${searchCountry}" storefront`;
  log.info(`appNames: resolved "${name}" -> "${match.trackName}" (id ${match.trackId}) in the ${platform}.`);
  return String(match.trackId);
}

// Apple's RSS feed is populated per storefront: an app can have plenty of reviews in one
// country and an empty feed in another. Probe a few popular storefronts so an empty result
// tells the user where to look instead of just returning nothing. Diagnostics only, never charged.
const PROBE_COUNTRIES = ['us', 'gb', 'ca', 'au', 'de'];
let probesLeft = 5;
async function probeStorefronts(appId, skip) {
  if (probesLeft <= 0) return null;
  probesLeft -= 1;
  const found = [];
  for (const c of PROBE_COUNTRIES) {
    if (c === skip) continue;
    // Probing is pure diagnostics (never charged), so it is the first thing to give up when the
    // clock runs short — up to 5 x 4 sequential requests is otherwise enough to eat the margin.
    if (!timeBudgetOk()) { log.warning('Approaching the run timeout — skipping the remaining storefront probes.'); break; }
    // Page 1 alone is not enough evidence — it is often one of Apple's empty holes — so sample a
    // few pages spread across both sorts AND both client classes, and stop at the first hit.
    for (const [sortBy, page, cls] of [['mostHelpful', 1, 'default'], ['mostRecent', 1, 'ios'], ['mostHelpful', 2, 'ios'], ['mostRecent', 2, 'default']]) {
      try {
        const e = await fetchEntries(`https://itunes.apple.com/${c}/rss/customerreviews/id=${appId}/sortBy=${sortBy}/page=${page}/json`, cls);
        if (e.length) { found.push(c); break; }
      } catch { /* probe is best-effort */ }
    }
  }
  return found;
}

// The per-star ratings histogram ("how many 1-star vs 5-star ratings") is NOT in the iTunes lookup
// API (that only carries the average and the total) and not in the review RSS feed either. It IS
// embedded in the public App Store web page, inside the <script id="serialized-server-data"> JSON
// that Apple server-renders for every listing, as a node with "$kind": "Ratings".
// Verified live 2026-09-14 on 5 apps across the us/gb/de storefronts (Instagram, Threads, Spotify,
// YouTube, WhatsApp): "ratingCounts" is always a 5-element array ordered 5* -> 1*, always sums
// exactly to "totalNumberOfRatings", and its descending-weighted mean reproduces Apple's own
// "ratingAverage" to within rounding. Counts arrive as floats (2000234.9999999998), hence Math.round.
// This is app-level, not review-level: one fetch per (app, country), only when includeAppInfo is on.
async function getRatingBreakdown(appId, country) {
  try {
    const html = (await requestWithRetry(`https://apps.apple.com/${country}/app/id${appId}`, { retry: { limit: 1 } })).body;
    const m = html.match(/<script type="application\/json" id="serialized-server-data">(.*?)<\/script>/s);
    if (!m) return null;
    let node = null;
    (function walk(o) {
      if (node || !o || typeof o !== 'object') return;
      if (!Array.isArray(o) && o.$kind === 'Ratings' && Array.isArray(o.ratingCounts)) { node = o; return; }
      for (const v of Array.isArray(o) ? o : Object.values(o)) walk(v);
    })(JSON.parse(m[1]));
    if (!node || node.ratingCounts.length !== 5) return null;
    const c = node.ratingCounts.map((n) => Math.round(Number(n) || 0));
    const total = c.reduce((a, b) => a + b, 0);
    if (!total) return null;
    // Guard the 5*->1* ordering assumption instead of trusting it silently: if Apple ever flips the
    // array, the weighted mean stops matching their own average and we say so rather than shipping
    // a breakdown that is exactly backwards.
    const mean = c.reduce((a, n, i) => a + n * (5 - i), 0) / total;
    if (node.ratingAverage != null && Math.abs(mean - Number(node.ratingAverage)) > 0.15) {
      log.warning(`${appId}/${country}: ratings histogram failed its sanity check (computed ${mean.toFixed(2)} vs Apple's ${node.ratingAverage}) — omitting ratingBreakdown for this app rather than reporting a possibly mis-ordered one.`);
      return null;
    }
    return { totalRatings: total, ratingBreakdown: { five: c[0], four: c[1], three: c[2], two: c[3], one: c[4] } };
  } catch (e) { log.debug(`ratings histogram failed for ${appId}/${country}: ${e.message}`); return null; }
}

async function getAppInfo(appId, country) {
  if (!includeInfo) return null;
  // Both requests are app-level metadata for the same (app, country); run them together so the
  // histogram costs no extra wall-clock on top of the lookup we already do.
  const [lookup, breakdown] = await Promise.allSettled([
    getJson(`https://itunes.apple.com/lookup?id=${appId}&country=${country}`),
    getRatingBreakdown(appId, country),
  ]);
  const extra = breakdown.status === 'fulfilled' && breakdown.value ? breakdown.value : { totalRatings: null, ratingBreakdown: null };
  if (lookup.status !== 'fulfilled') {
    log.debug(`lookup failed: ${lookup.reason?.message}`);
    return extra.ratingBreakdown ? extra : null;
  }
  const a = lookup.value.results?.[0];
  if (!a) return extra.ratingBreakdown ? extra : null;
  // Mac App Store apps carry NO rating aggregates on either surface -- measured 2026-11-07 on
  // Final Cut Pro (424389933) and Logic Pro (634148309), both us and gb: the lookup returns
  // userRatingCount/averageUserRating as a present, literal 0 (so `?? null` cannot catch it) while
  // the same ids each serve a full 50-entry review feed. getRatingBreakdown's `if (!total) return
  // null` already fails closed on the matching all-zero histogram, so totalRatings/ratingBreakdown
  // go null while these two stay 0. Left as Apple reports it rather than coerced to null -- a
  // genuinely brand-new iOS app with no ratings also reads 0, and flattening both cases would
  // destroy a true zero to hide a Mac one. Documented in the README's includeMacApps note instead,
  // including the RUN_SUMMARY consequence: declaredRatingCount 0 next to a non-zero `delivered`.
  return {
    appName: a.trackName, developer: a.artistName, bundleId: a.bundleId, averageRating: a.averageUserRating ?? null,
    ratingCount: a.userRatingCount ?? null, currentVersion: a.version, primaryGenre: a.primaryGenreName, appUrl: a.trackViewUrl,
    ...extra,
  };
}

// Fetches one page, retrying an empty result under the other client class (see CLIENT_CLASSES).
// Returns the entries plus the class that actually served them, so rows are never mislabelled.
// A 4xx that is not a rate limit is a permanent fault in the REQUEST (a storefront code that is
// well-formed but not a real Apple storefront, e.g. "zz", or an app id that does not exist there):
// no client class and no later page will ever answer it, so it is rethrown immediately instead of
// being warned about 20 times while the sweep walks pages 1-10 under both classes. `tolerateAll`
// keeps reviewFeedIsDown()'s control probes on the old behaviour — an outage probe must be allowed
// to come back empty rather than throwing out of the run.
async function fetchPage(url, primary = 'default', tolerateAll = false) {
  let lastErr = null;
  let sawSuccess = false;
  for (const clientClass of [primary, primary === 'default' ? 'ios' : 'default']) {
    let entries;
    try {
      entries = await fetchEntries(url, clientClass);
    } catch (e) {
      if (!tolerateAll && e.httpStatus >= 400 && e.httpStatus < 500 && e.httpStatus !== 429) throw e;
      log.warning(`${url} failed (${clientClass}): ${e.message}`);
      lastErr = e;
      continue;
    }
    sawSuccess = true;
    if (entries.length) return { entries, clientClass };
  }
  // Both client classes THREW (5xx/429/network) rather than answering with a real response -- that
  // is not a feed hole (a hole is a successful 200 with an empty array, returned above) and must
  // not be read as one: recording "Apple confirmed 0 reviews here" for a page nobody could actually
  // reach would seed a baseline that later delivers and charges for this pair's entire real review
  // history as "new". tolerateAll (the outage probe) keeps its own empty-after-retries signal.
  if (!tolerateAll && !sawSuccess && lastErr) {
    throw Object.assign(new Error(`fetch failed on every attempt (${lastErr.message})`), { httpStatus: lastErr.httpStatus ?? 599 });
  }
  return { entries: [], clientClass: primary };
}

// An empty feed for one app/storefront is normal Apple behaviour (see the hole comments above),
// but the whole customer-review RSS can also go dark for the CALLER: measured 2026-09-16, every
// request to itunes.apple.com/<cc>/rss/customerreviews/... returned HTTP 200 with
// `feed.entry: null` for every app id, storefront (us/gb/de/jp), page, sort, URL shape and client
// class — yet the SAME three app ids fetched from Apify's network in the same minute returned full
// feeds. So this is Apple emptying the feed per source network (rate-limit/blocklist shaped), not
// a global Apple outage, and either way it is invisible in a single app's response: it looks
// exactly like "this app has no reviews". When a run ends up with nothing at all we therefore
// probe control apps that always carry hundreds of thousands of reviews; if THEY are empty too,
// nothing that reaches this run can produce reviews, so the run is FAILED by name instead of being
// reported to the buyer as "no reviews match your filters" / "nothing new since the last run".
// Same shape as the steam-reviews-scraper upstream-fault check.
const CONTROL_APPS = [
  ['389801252', 'us'], // Instagram
  ['324684580', 'us'], // Spotify
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let feedDown = null; // cached: at most one probe sweep per run
async function reviewFeedIsDown() {
  if (feedDown !== null) return feedDown;
  // Spaced retries so a momentary blip is never announced as an outage (fetchPage itself already
  // retries each request under the other client class).
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    for (const [id, cc] of CONTROL_APPS) {
      for (const sortBy of ['mostRecent', 'mostHelpful']) {
        const { entries } = await fetchPage(`https://itunes.apple.com/${cc}/rss/customerreviews/id=${id}/sortBy=${sortBy}/page=1/json`, 'default', true);
        if (entries.length) { feedDown = false; return false; }
      }
    }
    log.warning(`Apple's review feed returned nothing for the control apps (attempt ${attempt}/3) — retrying before calling it an upstream outage.`);
    if (attempt < 3) await sleep(5000);
  }
  feedDown = true;
  return true;
}

// Run AT MOST ONCE per run, triggered lazily off the first page that comes back empty (c2421 --
// see the call site in scrapeAppCountrySort): ask a control app that always has hundreds of
// thousands of reviews whether THIS run's source IP is being served at all (see the per-IP
// measurement above). A run whose own IP is serving fine never hits an empty page at all, so it
// never pays this probe -- cost moved from "1 request, every run" to "1 request, only on a run that
// already has a hole to explain". If the own IP is refused, rotate through fresh Apify Proxy IPs
// until one answers and pin it for the rest of the run, so the buyer gets their reviews instead of
// an honest-but-useless "Apple-side fault, re-run later". The caller re-fetches the SAME page on
// the rotated IP before treating the empty page as a real hole -- firing this mid-loop instead of
// as a true preflight would otherwise permanently lose whichever page happened to trigger it.
let servingIpChecked = false;
// Sweeps EVERY control app before calling an IP refused, because the empty-feed symptom is
// per-(IP, app, minute), not per-IP: measured 2026-10-29, one Apify datacenter session served
// Instagram 50 entries and, seconds later in the same sweep, served Instagram 0 but Facebook 50 —
// and platform run `h11gOJQ1zByeyPA1J` found Instagram empty on its own IP AND on all 6 rotated
// IPs, then pushed 10 real reviews for the buyer's app through the fallback (its own IP). So a
// one-app probe over-reports refusal, which costs twice: it burns 6 rotations on a run whose own
// IP was fine, and — worse — it ROTATES AWAY from a fresh IP that would have served the buyer.
// Also sweeps BOTH sort orders per app (c2419): the backstop below, reviewFeedIsDown(), already
// checks mostRecent AND mostHelpful per app -- a mostRecent-only preflight was the narrower of the
// two gates watching the same symptom, so it risked calling an IP refused on a sort that
// mostHelpful would have shown was actually fine.
// Cost is bounded and paid only in the bad case: 1 request when the first (app, sort) answers (the
// common case, unchanged), at most CONTROL_APPS.length * 2 when it does not.
const controlProbe = async () => {
  for (const [id, cc] of CONTROL_APPS) {
    for (const sortBy of ['mostRecent', 'mostHelpful']) {
      // tolerateAll: an empty answer here is the signal, not an error to throw on.
      const { entries } = await fetchPage(`https://itunes.apple.com/${cc}/rss/customerreviews/id=${id}/sortBy=${sortBy}/page=1/json`, 'default', true);
      if (entries.length) return entries.length;
    }
  }
  return 0;
};
async function ensureServingIp() {
  if (servingIpChecked) return;
  servingIpChecked = true;
  try {
    if (await controlProbe()) return; // this run's own IP is being served -- leave it alone
  } catch (err) {
    // A thrown probe (5xx/429/network) is not the empty-shell symptom this rotation treats, and
    // fetchPage already retried it. Carry on on our own IP; reviewFeedIsDown remains the backstop.
    log.warning(`Source-IP preflight could not complete (${err.message}); continuing on this run's own IP.`);
    return;
  }
  if (!proxyConfig) {
    log.warning("Apple served this run's own IP an empty review feed, and no Apify Proxy is available to rotate to — the run will probably find nothing. Re-run on the Apify platform, where proxy rotation is available.");
    return;
  }
  for (let i = 1; i <= PROXY_ROTATIONS; i += 1) {
    // A fresh session id per attempt is what actually changes the exit IP; reusing one session
    // would pin us to the same refused IP for the whole run.
    activeProxyUrl = await proxyConfig.newUrl(`rss${Date.now().toString(36)}${i}`);
    proxyIpRotations = i;
    try {
      if (await controlProbe()) {
        log.info(`Apple served this run's own IP an empty review feed (a known per-IP refusal, not an outage); rotated to Apify Proxy IP ${i}/${PROXY_ROTATIONS}, which is being served. Continuing through it.`);
        return;
      }
    } catch (err) {
      log.warning(`Rotated proxy IP ${i}/${PROXY_ROTATIONS} failed to answer (${err.message}); trying another.`);
    }
  }
  // Every IP we can reach is refused: fall back to our own IP so the rest of the run behaves
  // exactly as it did before this feature, and let reviewFeedIsDown report the outage verdict.
  activeProxyUrl = null;
  log.warning(`Apple served an empty review feed to this run's own IP and to all ${PROXY_ROTATIONS} rotated proxy IPs. This now looks like a real feed-wide fault rather than one refused IP; the run will report it.`);
}

// Scrapes one app in one storefront under one sort order. Returns how many NEW reviews Apple
// served (before filters); `pushed` tracks how many were kept and charged. `seen` de-duplicates by
// review id across pages and sorts — scanning past empty pages, the sort fallback and the
// client-class retry can all re-serve the same review.
// `getInfo` is a memoised thunk, not a resolved value: the app-level metadata (itunes lookup +
// ratings histogram, 2 requests) is only worth buying once this pair has proven it answers at all.
// It is called after the first page that actually returned entries, so a storefront Apple refuses
// (`zz`, or an app absent from that storefront) now costs 1 request instead of 3.
async function scrapeAppCountrySort(appId, country, sortBy, seen, getInfo, tally, extra = {}, pairSeeding = false) {
  let got = 0;
  let hitCutoff = false;
  // Only "mostRecent" is date-ordered (verified live 2026-09-11: strictly descending across pages,
  // no reset at page boundaries) — so pagination can only be safely cut short under that sort.
  const canEarlyStop = reviewsAfterDate && sortBy === 'mostRecent';
  // maxReviewsPerApp is an honest scan-depth cap on incremental runs (with sort=mostRecent new
  // reviews sort at the head, so the buyer's own cap does not hide them there — same precedent as
  // us-federal-awards' maxPagesPerCategory). A BASELINE walk must see at least as deep as any later
  // run can reach, or older reviews return as "new" later — Apple's own hard ceiling is only 500
  // reviews (10 pages x 50), so seeding simply always uses that ceiling, never less.
  const scanCap = pairSeeding ? WATCH_SCAN_CAP : perApp;
  // True when the buyer's own scan cap cut a page short, i.e. the run stopped wanting more before
  // Apple stopped serving. Distinguishes "raise maxReviewsPerApp" from "Apple has no page 11".
  let capBrokeMidPage = false;
  // The deepest page Apple actually answered with reviews, and whether that page came back FULL.
  // A full last page followed by nothing is the calibration-free tell that Apple truncated the
  // feed rather than the app running out of reviews — an app that really ran out ends on a
  // PARTIAL page. Used below for the early-dry case; see the comment at the post-loop check.
  let lastServedPage = 0;
  let lastPageFull = false;
  for (let page = 1; page <= MAX_RSS_PAGE && tally.got < scanCap && keepGoing && !hitCutoff && !timeBudgetExceeded; page++) {
    // Checked per page rather than per pair: fetchPage can try two client classes and retry each,
    // so a single deep walk is where a run actually runs out of clock.
    if (!timeBudgetOk()) { log.warning(TIME_BUDGET_WARNING); break; }
    const url = `https://itunes.apple.com/${country}/rss/customerreviews/id=${appId}/sortBy=${sortBy}/page=${page}/json`;
    let entries;
    let clientClass;
    try {
      ({ entries, clientClass } = await fetchPage(url));
    } catch (e) {
      // Permanent 4xx (see fetchPage): end this (app, country) pair here rather than requesting
      // the remaining pages, the other client class and the alternate sort, all of which are
      // guaranteed to fail the same way. The caller reports the message verbatim.
      tally.storefrontError = e.message;
      log.warning(`${appId}/${country} ${sortBy}: ${e.message} Stopping this app/storefront pair instead of requesting the remaining pages.`);
      break;
    }
    if (!entries.length) {
      // Lazy, memoised trigger for the source-IP preflight (c2419 part 2): a run whose own IP is
      // serving fine never reaches this branch on page 1 and so never pays the probe at all — the
      // cost moves from "always, on the happy path" to "only when there is already a hole to
      // explain". Checked here (not once up front) specifically because the only honest place to
      // ask "is my IP refused?" is the first time Apple actually answers with nothing.
      if (!servingIpChecked) {
        const proxyUrlBeforeProbe = activeProxyUrl;
        await ensureServingIp();
        // activeProxyUrl changed => controlProbe found a serving IP and ensureServingIp pinned it.
        // This SAME page was fetched on the refused IP, so it must be re-fetched on the new one
        // before falling through to `continue` — otherwise the rotation would silently lose this
        // page's rows (the exact bug this whole feature exists to prevent) and move on to page 2
        // believing page 1 was a genuine hole in Apple's feed instead of a refused IP.
        if (activeProxyUrl !== proxyUrlBeforeProbe) {
          try {
            ({ entries, clientClass } = await fetchPage(url));
          } catch (e) {
            tally.storefrontError = e.message;
            log.warning(`${appId}/${country} ${sortBy}: ${e.message} Stopping this app/storefront pair instead of requesting the remaining pages.`);
            break;
          }
        }
      }
      if (!entries.length) continue; // a real hole in Apple's feed, not the end of it — keep paging
    }
    lastServedPage = page;
    lastPageFull = entries.length >= RSS_PAGE_SIZE;
    if (clientClass !== 'default') log.info(`${appId}/${country} ${sortBy} page ${page}: empty for the default client, recovered ${entries.length} reviews under the iOS client.`);
    // Memoised: one fetch per (app, country) across both sorts, resolved value reused every page.
    const info = await getInfo();
    for (const e of entries) {
      if (tally.got >= scanCap) { capBrokeMidPage = true; break; }
      const reviewId = lbl(e.id);
      if (reviewId != null && seen.has(reviewId)) continue;
      if (reviewId != null) seen.add(reviewId);
      if (watchMode && reviewId == null) {
        // No stable id means it can be neither recorded in the baseline nor recognised next run,
        // so delivering it would re-charge for the same row on every scheduled watch run.
        unidentifiedSkipped += 1;
        continue;
      }
      const item = {
        reviewId, appId, country, title: lbl(e.title), content: lbl(e.content), rating: Number(lbl(e['im:rating'])) || null,
        version: lbl(e['im:version']), author: lbl(e.author?.name), authorUrl: lbl(e.author?.uri), updatedAt: lbl(e.updated),
        // Apple's own "related" link for the review. It is app+storefront scoped, not per-review
        // (every entry in a feed carries the same href) — kept verbatim rather than synthesised.
        reviewUrl: (Array.isArray(e.link) ? e.link[0] : e.link)?.attributes?.href ?? null,
        voteSum: Number(lbl(e['im:voteSum'])) || 0, voteCount: Number(lbl(e['im:voteCount'])) || 0, sortUsed: sortBy,
        clientClass, ...(info || {}), ...extra, scrapedAt: new Date().toISOString(),
      };
      if (canEarlyStop && item.updatedAt && beforeWindow(item.updatedAt)) {
        hitCutoff = true;
        log.info(`${appId}/${country}: reached a review older than "reviewsAfter" (${item.updatedAt}) — stopping pagination early instead of scanning the rest of the (chronologically-sorted) feed.`);
        break;
      }
      got += 1; tally.got += 1;
      // Floor measurement runs BEFORE the filters on purpose: a review this walk looked at and
      // discarded still proves the feed reached that date, and the filter set is part of the watch
      // fingerprint anyway, so a deeper (older) floor here is both safe and more useful.
      if (watchMode && pairSeeding && item.updatedAt) {
        const fk = `${appId}::${country}`;
        const prev = seedFloors.get(fk);
        if (!prev || new Date(item.updatedAt) < new Date(prev)) seedFloors.set(fk, item.updatedAt);
      }
      if (!passesFilters(item)) { tally.filteredOut += 1; continue; }
      const watchId = watchMode ? `${appId}:${country}:${reviewId}` : null;
      const metaCode = encodeMeta(item.rating);
      // Watch mode, incremental run: an id already in the baseline is not automatically old. Apple
      // keeps a review's id stable when its author edits their own star rating (verified live
      // 2026-09-26: the feed's own "updated" timestamp advances on the same id, see the comment at
      // WATCH_EVENTS above), so a returning id must be diffed against the recorded rating rather
      // than skipped unconditionally -- same gap as google-play-reviews-scraper h844.
      if (watchMode && !pairSeeding && watchId != null && watchSeen.has(watchId)) {
        const previous = watchMeta.get(watchId) ?? null;
        const changed = previous != null && item.rating != null && previous !== item.rating;
        if (changed && watchEvents.has('scoreChanged')) {
          item.watchEvent = 'scoreChanged';
          item.previousScore = previous;
          watchChanged += 1;
          keepGoing = await chargeAndPush(item, watchId, metaCode);
          if (!keepGoing) break;
        } else {
          // Record the new rating anyway: an excluded change must not be re-reported later as a
          // change from the stale pre-change state.
          if (changed) watchEventsFiltered += 1;
          watchMeta.set(watchId, decodeMeta(metaCode));
          watchSkipped += 1;
        }
        continue;
      }
      if (watchMode && !pairSeeding && watchId != null && !watchEvents.has('new')) {
        // "new" deselected: record it (and its rating) in the baseline so a later change can still
        // be detected, but do not deliver or charge for it.
        const floor = pairFloors.get(`${appId}::${country}`);
        if (!(floor && item.updatedAt && new Date(item.updatedAt) < new Date(floor))) {
          watchSeen.add(watchId);
          watchMeta.set(watchId, decodeMeta(metaCode));
        }
        watchEventsFiltered += 1;
        watchSkipped += 1;
        continue;
      }
      if (watchMode && !pairSeeding && watchId != null) { item.watchEvent = 'new'; item.previousScore = null; }
      // Counts every matching review considered "new" this scan (not already in the baseline) --
      // used only to detect a saturated scan window (see the saturatedPairs check below), separate
      // from pushResult's own watchSkipped bookkeeping.
      tally.newForPair = (tally.newForPair || 0) + 1;
      keepGoing = await pushResult(item, watchId, pairSeeding, metaCode);
      if (!keepGoing) break;
    }
    // Apple's LAST page came back full and we consumed all of it while still willing to take more:
    // the walk ended because Apple serves no page 11, not because the buyer asked for less.
    // Verified live 2026-09-22 — Spotify/us page 10 = 50 entries, page 11 = empty, while a 115-
    // rating app runs dry long before page 10. So a full page 10 means reviews exist behind the
    // ceiling that this feed will never serve, and no input change can reach them.
    if (page === MAX_RSS_PAGE && entries.length && !hitCutoff && keepGoing && !capBrokeMidPage) {
      tally.feedCeiling = true;
      tally.feedStopPage = page;
    }
  }
  // Apple also stops serving LONG before page 10, and as of 2026-09-22 that is the common case.
  // Measured that day: raw probes (plain curl AND an iPhone-Safari UA, sequential, two passes 10
  // minutes apart, identical both times) got a populated page 1 for only 6 of 36 (app, storefront)
  // pairs across 6 popular apps x 6 storefronts, and an EMPTY page 2 onwards for every pair that
  // did answer. This Actor's own client-class retry recovers a lot of that — the same Spotify/gb
  // and Notion/us pairs that read 0-or-50 to a raw probe both deliver 100 reviews here — but the
  // walk still ends far short, on a FULL page followed by nothing, for apps declaring millions of
  // ratings. Only the page-10 rule above used to catch that shape, and it no longer fires when the
  // feed quits at page 2 or 7. Same consequence for the buyer as the 500 ceiling: reviews exist
  // that this feed will not serve, and no input change reaches them.
  // `!timeBudgetExceeded` matters as much as the other guards here: our OWN clock stopping the walk
  // right after a full page looks identical to Apple truncating the feed, and misreporting it as
  // 'apple-feed-ceiling' would tell the buyer no input change can reach the rest — when in fact a
  // narrower input (or a longer run timeout) reaches it fine.
  if (!tally.feedCeiling && lastPageFull && tally.got < scanCap && !hitCutoff && keepGoing
      && !timeBudgetExceeded && !capBrokeMidPage && !tally.storefrontError) {
    tally.feedCeiling = true;
    tally.feedStopPage = lastServedPage;
  }
  return got;
}

// Apple's feed holes are per (app, country, sortBy): an app can be completely empty under
// "mostRecent" yet serve hundreds of reviews under "mostHelpful" (Spotify/us, 2026-09-10). Both
// sorts return the same review pool, so if the requested one comes back empty we fall back to the
// other rather than telling the user there are no reviews. Rows always carry `sortUsed`.
async function scrapeAppCountry(appId, country, extra = {}, pairSeeding = false, crossCountrySeen = null) {
  // Shared across every country this appId visits in this run (not just this one pair) — see the
  // call sites. Without it, a review already delivered under one requested country gets pushed and
  // charged a SECOND time if another requested country's countryFallback probe happens to land on
  // the same real storefront (e.g. countries:["us","bt"] with countryFallback: "bt" has no reviews
  // of its own and falls back to "us", which is already being scraped directly in the same run).
  const seen = crossCountrySeen || new Set();
  const tally = { got: 0, filteredOut: 0 };
  // Deferred until a page actually returns reviews (see scrapeAppCountrySort), and memoised so the
  // alternate-sort retry below reuses the same metadata rather than buying it twice.
  let infoPromise;
  const getInfo = () => (infoPromise ??= getAppInfo(appId, country));
  await scrapeAppCountrySort(appId, country, sort, seen, getInfo, tally, extra, pairSeeding);
  // The alternate-sort fallback exists for Apple's per-sort feed HOLES; a 4xx is not a hole, it is
  // the whole (app, storefront) being unanswerable, so the other sort would only repeat the fault.
  if (tally.got === 0 && keepGoing && !tally.storefrontError && !timeBudgetExceeded) {
    const alt = sort === 'mostRecent' ? 'mostHelpful' : 'mostRecent';
    log.info(`${appId}/${country}: Apple's "${sort}" feed is empty; retrying under "${alt}".`);
    await scrapeAppCountrySort(appId, country, alt, seen, getInfo, tally, extra, pairSeeding);
  }
  // maxReviewsPerApp (perApp) caps reviews SCANNED, before review filtering (rating/keyword/length/votes/date)
  // -- if the cap was hit and some scanned reviews were dropped by a filter, matching reviews may
  // still sit deeper in Apple's feed and were never looked at.
  const scanCap = pairSeeding ? WATCH_SCAN_CAP : perApp;
  // How many reviews Apple SAYS this app has in this storefront, for the delivered-vs-declared
  // pair record below. Read off the already-memoised lookup only — never a fresh request: if
  // includeInfo is off (or the lookup failed, or no page ever served) this stays null rather than
  // costing the buyer a request they did not ask for, and null must never be read as zero.
  let declaredRatingCount = null;
  if (infoPromise) {
    const info = await infoPromise.catch(() => null);
    declaredRatingCount = info?.ratingCount ?? info?.totalRatings ?? null;
  }
  return {
    got: tally.got, filteredOut: tally.filteredOut, capReached: tally.got >= scanCap,
    newForPair: tally.newForPair || 0, storefrontError: tally.storefrontError || null,
    feedCeiling: tally.feedCeiling === true, feedStopPage: tally.feedStopPage ?? null,
    declaredRatingCount, scanCap,
  };
}

if (appNames.length) {
  const resolved = (await Promise.all(appNames.map(resolveAppName))).filter(Boolean);
  apps.push(...resolved);
}
if (!apps.length) await Actor.fail('None of the given "apps"/"appNames" resolved to a usable app id — see the warnings above.');

const emptyPairs = [];
// Pairs Apple answered with a permanent 4xx (bad storefront code, or an app id absent from that
// storefront). Distinct from emptyPairs: those are real Apple data, these are a rejected request.
const storefrontErrorPairs = [];
const storefrontErrorMessages = [];
const filteredOutPairs = [];
// Pairs where maxReviewsPerApp was hit while the review filters still discarded scanned
// reviews -- reviews deeper in Apple's feed were never scanned.
const depthCappedPairs = [];
// Watch mode: every matching review inside the scanned window was new, so older new reviews
// (posted since the last run but sorting past the window) may have been missed.
const saturatedPairs = [];
// Pairs where Apple's own hard feed ceiling (MAX_RSS_PAGE x 50 = 500 reviews per app/storefront)
// ended the walk: the last page Apple serves came back full and we were still taking reviews.
// Unlike every other shortfall here this one is NOT fixable from the input — it is the public RSS
// feed's limit — so it has to be SAID rather than hinted at with a "raise the cap" suggestion.
const feedCeilingPairs = [];
// One machine-readable record per (app, storefront) pair, written to the run's key-value store as
// RUN_SUMMARY and posted on the webhook. Every shortfall this Actor knows about is already SAID —
// in the log and in the status message — but both are English prose, so the only surface a
// PROGRAM can read is the dataset, where a run that delivered 500 of an app's 1.8M reviews and a
// run that delivered an app's complete review history arrive as the same thing: N rows and no
// disagreement anywhere. `delivered` next to `declaredRatingCount`, plus `complete` and the reason
// that made it false, answers that at the level the shortfall actually happens — the pair, not the
// run. Same shape and same lesson as shopify-products-scraper's sourceOutcomes (cycle 639).
const pairOutcomes = [];
// `complete` is deliberately NOT folded into `status`: a pair can deliver reviews perfectly
// normally (status "ok") and still have been cut short by Apple's feed ceiling, and collapsing the
// two would lose exactly the case this record exists for. `null` (never false, never 0) wherever
// we did not observe the answer — a refused pair has no completeness to report.
function recordPair(appId, country, res, delivered, status, extra = {}) {
  const truncatedByRun = !keepGoing; // the run stopped during THIS pair (recorded immediately after it)
  // A pair cut short by our own timeout guard gets its own reason rather than being folded into
  // 'max-results': the fix is a narrower input or a longer run timeout, not a bigger cap, and a
  // buyer reading RUN_SUMMARY must be able to tell the two apart.
  const incompleteReason = res.storefrontError ? null
    : timeBudgetExceeded ? 'time-budget'
    : res.feedCeiling ? 'apple-feed-ceiling'
    : res.capReached ? 'max-reviews-per-app'
    : truncatedByRun ? (chargeLimitHit ? 'charge-limit' : (watchMode && seeding ? 'baseline-cap' : 'max-results'))
    : null;
  const pairSummary = {
    app: appId,
    country,
    status,
    scanned: res.got,
    delivered,
    filteredOut: res.filteredOut,
    // What Apple says the app has in this storefront. Only present when the metadata lookup was
    // already made for this pair (includeInfo); null means "not asked", NOT "no ratings".
    declaredRatingCount: res.declaredRatingCount,
    complete: res.storefrontError ? null : incompleteReason === null,
    incompleteReason,
    scanDepthCap: res.scanCap ?? null,
    feedStopPage: res.feedStopPage ?? null,
    reason: res.storefrontError ?? null,
    ...extra,
  };
  pairOutcomes.push(pairSummary);
}
// Reviews Apple served this run across every pair, BEFORE filters and before watch-mode
// de-duplication -- i.e. how much data the upstream feed produced at all. Zero here (with pairs
// actually attempted) is what triggers the upstream-outage probe below.
let feedServed = 0;
let pairsAttempted = 0;
// Every (app,country) pair this run is supposed to visit, and the ones it actually reached. An
// early stop (maxResults / the buyer's charge limit / SEED_CAP) breaks out of both loops and leaves
// the rest of these pairs in NO per-pair bucket, so only this difference can report them.
const plannedPairs = apps
  .map(parseId)
  .filter(Boolean)
  .flatMap((id) => countries.map((c) => `${id}/${c}`));
const attemptedPairs = new Set();
let keepGoing = true;
for (const app of apps) {
  if (!keepGoing || timeBudgetExceeded) break;
  const appId = parseId(app);
  // One reviewId namespace per appId, shared across every country in `countries` for this app —
  // a real review fetched twice (once directly, once via another country's countryFallback) must
  // only ever be pushed/charged once. See scrapeAppCountry's crossCountrySeen param.
  const crossCountrySeen = new Set();
  if (!appId) {
    log.warning(`Cannot parse app id from "${app}"`);
    // Recorded, not just logged: an unreadable input is the one shortfall that leaves no trace
    // anywhere else — it never reaches plannedPairs, so "notReached" below cannot report it either.
    const pairSummary = {
      app: String(app), country: null, status: 'badAppId', scanned: 0, delivered: 0, filteredOut: 0,
      declaredRatingCount: null, complete: null, incompleteReason: null, scanDepthCap: null,
      feedStopPage: null, reason: 'could not parse an App Store app id from this input value',
    };
    pairOutcomes.push(pairSummary);
    continue;
  }
  for (const country of countries) {
    if (!keepGoing) break;
    // Re-checked (not just inherited from the page loop) so a pair is never STARTED with no clock
    // left: starting one costs an app-info lookup and a ratings fetch before any review arrives.
    if (!timeBudgetOk()) { log.warning(TIME_BUDGET_WARNING); break; }
    const pairKey = `${appId}::${country}`;
    // A pair not yet in the baseline is seeded in place instead of delivered, even on an otherwise
    // incremental run. This only happens when "appNames" resolves to a different app id than last
    // time (editing "apps"/"countries" directly changes the fingerprint, starting a fresh baseline
    // for everything) -- without this, the newly-appearing pair would dump its whole review history
    // as "new" and charge for all of it. Same drift guard as the google-play-reviews-scraper port.
    const pairSeeding = watchMode && (seeding || !seededPairs.has(pairKey));
    if (watchMode && !seeding && pairSeeding) {
      log.info(`${pairKey}: not in the baseline for "${watchLabel}" yet (appNames resolved to a new app) — baselining it this run instead of delivering its existing reviews.`);
    }
    const pushedBefore = pushed;
    pairsAttempted += 1;
    attemptedPairs.add(`${appId}/${country}`);
    const res = await scrapeAppCountry(appId, country, {}, pairSeeding, crossCountrySeen);
    const { got, filteredOut, capReached, newForPair, storefrontError, feedCeiling, feedStopPage } = res;
    if (ratingSort) await flushPairBuffer();
    if (storefrontError) {
      // Apple refused this (app, storefront) outright. Report the fault verbatim and move on: do
      // NOT run probeStorefronts, do NOT count it as "Apple's feed is empty" (it is not), and —
      // same invariant as the errored-store rule in shopify-products-scraper — never mark the pair
      // baselined, or the next watch run would treat its whole review history as already delivered.
      storefrontErrorPairs.push(`${appId}/${country}`);
      if (!storefrontErrorMessages.includes(storefrontError)) storefrontErrorMessages.push(storefrontError);
      feedServed += got;
      recordPair(appId, country, res, pushed - pushedBefore, 'error');
      continue;
    }
    log.info(`${appId}/${country}: ${got} reviews fetched, ${pushed - pushedBefore} kept after filters`);
    if (feedCeiling && !watchMode) {
      feedCeilingPairs.push(`${appId}/${country}`);
      log.warning(
        `${appId}/${country}: Apple's public review RSS stopped serving at page ${feedStopPage} after a FULL page, so `
        + `this pair returned ${got} review(s) and no more. That is the feed's own limit, not this app running out of `
        + `reviews — older reviews exist that Apple does not expose here, and raising "maxReviewsPerApp" cannot reach `
        + `them. Add more storefronts to "countries" for wider coverage, or schedule the Actor in watchMode to collect `
        + `new reviews over time.`,
      );
    }
    if (feedCeiling && watchMode && pairSeeding) {
      // A baseline that Apple truncated is not a broken baseline — the date floor recorded above
      // keeps the reviews it could not reach from coming back as "new" — but the buyer should know
      // their watch only covers reviews newer than the ones it managed to scan.
      log.warning(
        `${appId}/${country}: Apple's review feed stopped serving at page ${feedStopPage} after a FULL page, so this `
        + `baseline holds the newest ${got} review(s) only. Reviews older than that are recorded as pre-existing and `
        + `will never be delivered or charged as "new" — only reviews posted from now on will be.`,
      );
    }
    if (capReached && filteredOut > 0) {
      depthCappedPairs.push(`${appId}/${country}`);
      log.warning(
        `${appId}/${country}: scanned the maxReviewsPerApp limit of ${perApp} review(s) and ${filteredOut} of them `
        + `were excluded by the review filters (rating/keyword/length/votes/date). The cap counts reviews scanned, before `
        + `filtering${depthAtCeiling ? MAX_DEPTH_HINT : ' — raise maxReviewsPerApp to search deeper'}.`,
      );
    }
    let totalNewForPair = newForPair;
    let totalGot = got;
    if (got === 0 && timeBudgetExceeded) {
      // Our own clock, not Apple's data. Must not fall into the empty-pair branch below: that one
      // probes four other storefronts (more requests, with no clock to spend), records the pair in
      // `emptyPairs`, and tells the buyer "this is Apple's data, not a scrape failure" — none of
      // which is true when the walk never got to ask. recordPair marks it 'time-budget'.
      log.warning(
        `${appId}/${country}: stopped before any review could be fetched — the run was approaching the platform `
        + `run timeout. This says nothing about whether Apple has reviews for this app/storefront.`,
      );
    } else if (got === 0) {
      const alt = await probeStorefronts(appId, country);
      if (countryFallback && alt?.length) {
        // Opt-in: pull the same app from a storefront that does have reviews. Rows carry the
        // storefront they really came from plus `requestedCountry`, so nothing is mislabelled.
        const fb = alt[0];
        log.info(`countryFallback: "${country}" is empty for ${appId}, retrieving reviews from "${fb}" instead.`);
        const fb2 = await scrapeAppCountry(appId, fb, { requestedCountry: country, fallbackUsed: true }, pairSeeding, crossCountrySeen);
        if (ratingSort) await flushPairBuffer();
        totalNewForPair += fb2.newForPair;
        totalGot += fb2.got;
        log.info(`${appId}/${fb} (fallback): ${fb2.got} reviews fetched, ${pushed - pushedBefore} kept after filters`);
        if (fb2.feedCeiling && !watchMode) {
          feedCeilingPairs.push(`${appId}/${fb}`);
          log.warning(`${appId}/${fb} (fallback): Apple's public review RSS stopped serving at page ${fb2.feedStopPage} after a full page, so this pair returned ${fb2.got} review(s) — older reviews exist but Apple's public feed does not serve them.`);
        }
        if (fb2.capReached && fb2.filteredOut > 0) {
          depthCappedPairs.push(`${appId}/${fb}`);
          log.warning(
            `${appId}/${fb} (fallback): scanned the maxReviewsPerApp limit of ${perApp} review(s) and ${fb2.filteredOut} `
            + `of them were excluded by the review filters (rating/keyword/length/votes/date)${depthAtCeiling ? MAX_DEPTH_HINT : ' — raise maxReviewsPerApp to search deeper'}.`,
          );
        }
        if (fb2.got > 0) {
          feedServed += totalGot;
          if (watchMode && pairSeeding && keepGoing) { seededPairs.add(pairKey); commitSeedFloors(appId); }
          // The record is keyed to the storefront that ACTUALLY answered, with the requested one
          // alongside — otherwise a `de` row in the summary would claim coverage `de` never gave.
          recordPair(appId, fb, fb2, pushed - pushedBefore, pairSeeding ? 'watchBaselined' : 'ok', { requestedCountry: country, fallbackUsed: true });
          continue;
        }
      }
      emptyPairs.push(`${appId}/${country}`);
      const hint = alt?.length
        ? ` Apple does return reviews for this app in: ${alt.join(', ')} — set "countries" to one of those${countryFallback ? '' : ', or enable "countryFallback"'}.`
        : '';
      log.warning(`Apple's review feed for app ${appId} in storefront "${country}" is empty (this is Apple's data, not a scrape failure).${hint}`);
    } else if (pushed === pushedBefore && !watchMode) {
      filteredOutPairs.push(`${appId}/${country}`);
      log.warning(`${appId}/${country}: fetched ${got} reviews but your review filters (rating/keyword/length/votes/date) removed all of them.`);
    }
    feedServed += totalGot;
    // Only mark a pair baselined if its seed walk actually finished -- one cut short by the global
    // SEED_CAP (keepGoing=false) has an incomplete picture of what already exists for that pair.
    if (watchMode && pairSeeding && keepGoing) { seededPairs.add(pairKey); commitSeedFloors(appId); }
    // "The scan window was saturated": every review it looked at was new, AND the window was cut
    // short by something rather than running out of reviews — the buyer's own cap (capReached) or
    // Apple quitting mid-feed (feedCeiling). This used to test `totalGot >= WATCH_SCAN_CAP`, i.e.
    // 500 reviews in one pair, which Apple's feed can no longer deliver (measured 2026-09-22: it
    // commonly stops after page 1), so the warning had become unfirable exactly when the feed
    // ceiling made it most likely to be true — same class as the h255/h257 silent shortfall.
    if (watchMode && !pairSeeding && (capReached || feedCeiling) && totalNewForPair > 0 && totalNewForPair === totalGot) {
      saturatedPairs.push(pairKey);
      log.warning(`${pairKey}: every matching review in the scanned window was new, so reviews posted since the last run may have been missed further back — ${feedCeiling ? "Apple's feed stopped serving mid-walk, so run the watch more often (raising maxReviewsPerApp cannot reach deeper)" : depthAtCeiling ? 'maxReviewsPerApp is already at its maximum of 500 (Apple\'s own feed depth), so run the watch more often instead' : 'run the watch more often, or raise maxReviewsPerApp'}.`);
    }
    const delivered = pushed - pushedBefore;
    // "empty" and "filteredOut" are kept apart for the same reason the status message keeps them
    // apart: both deliver zero rows, but one means Apple has nothing and the other means the
    // buyer's own filters removed everything — and only the second is fixable from the input.
    // "watchNoChanges" is a third zero: reviews were there and had already been delivered.
    // A fourth zero, added with the run-timeout guard: zero rows because the run ran out of clock,
    // which must NOT be recorded as "empty" — that status asserts Apple has nothing for the pair,
    // and here the walk never finished asking.
    const status = totalGot === 0 && timeBudgetExceeded ? 'timedOut'
      : totalGot === 0 ? 'empty'
      : watchMode && pairSeeding ? 'watchBaselined'
      : delivered === 0 ? (watchMode ? 'watchNoChanges' : 'filteredOut')
      : 'ok';
    recordPair(appId, country, res, delivered, status, watchMode && saturatedPairs.includes(pairKey) ? { watchWindowSaturated: true } : {});
  }
}
// Every pair we tried came back an ERROR (not empty — a permanent 4xx refusal or every fetch
// attempt failing outright). Either way it is worth naming by pair and failing loudly, instead of
// falling through to the outage probe (which would spend ~12 more requests on control apps that
// are fine) or reporting it to the buyer as "no reviews found".
// Deferred rather than failed on the spot (h287, same defect class as fec-campaign-finance-scraper
// cycle 676 / ats-jobs-scraper cycle 677). A pair is refused MID-walk: scrapeAppCountrySort sets
// `tally.storefrontError` and breaks on a permanent 4xx from ANY page, so pages already walked may
// have pushed and CHARGED rows before the refusal. An Actor.fail() here exits the process before
// saveWatchRecord() below, so those charged review ids never reach the baseline and the next
// scheduled run delivers and charges for every one of them again. The run still ends FAILED --
// the failure just happens at the end of the file, after the baseline is persisted.
let runError = pushCrashError;
if (runError) log.error(runError);
if (!runError && pairsAttempted > 0 && storefrontErrorPairs.length === pairsAttempted) {
  runError = (
    `Every app/storefront pair in this run failed (${storefrontErrorPairs.join(', ')}): ${storefrontErrorMessages.join(' ')} `
    + (pushed === 0
      ? 'Nothing was scraped and nothing was charged. '
      : `${pushed} review(s) had already been delivered and charged before the refusal(s), and are kept`
        + `${watchMode ? ` in the watch baseline for "${watchLabel}" so they will not be charged again` : ' in the dataset'}. `)
    + 'If this names a bad storefront or app id, check "countries" '
    + '(two-letter ISO-3166-1 alpha-2 codes — the UK is "gb", not "uk") and that the app ids really exist there. '
    + "If the message above says every fetch attempt failed rather than naming a storefront, it is Apple's side "
    + '(a 5xx/rate-limit run of bad luck) — just re-run.'
  );
}
// Nothing at all came out of Apple for any pair: before reporting that as an ordinary empty
// result, check whether the feed itself is down (see reviewFeedIsDown). This runs BEFORE the watch
// record is written on purpose — a seeding run that recorded "baselined, 0 reviews" during an
// outage would treat the app's entire back catalogue as new on the next run and charge for it.
// Skipped when our own timeout guard stopped the run: the probe spends ~12 requests over 3 attempts
// with 5s sleeps between them, which is exactly the margin we just reserved to finish cleanly, and
// "nothing served" is already explained by the run running out of clock rather than by an outage.
// `!runError` keeps the every-pair-refused verdict above winning, exactly as it did when that
// branch exited the process here: a run in which Apple REFUSED every pair is not an outage report,
// and the probe would otherwise spend ~12 extra requests to relabel a cause we already know.
if (!runError && pairsAttempted > 0 && feedServed === 0 && !timeBudgetExceeded && await reviewFeedIsDown()) {
  runError = (
    "Apple's customer-review RSS feed (itunes.apple.com/.../rss/customerreviews) returned an empty feed for "
    + 'every app tried, including control apps that have hundreds of thousands of reviews — checked over 3 '
    + 'spaced attempts. That is an Apple-side fault (an outage, or Apple refusing this run\'s network), not '
    + 'your input and not a scrape failure: no filter, storefront or date change will help it, and nothing '
    + 'was charged for this run. It normally clears on its own — re-run later.'
  );
}
// Clamp here, once, right after runError is finalized by either branch above and before anything
// downstream (the watch record message, the webhookUrl payload, Actor.fail itself) reads it -- see
// the clampStatusMessage comment up top for why.
if (runError) runError = clampStatusMessage(runError);
// `failed-incremental` mirrors eu-ted-tenders-scraper: an incremental run that ended in failure must
// not be recorded as a clean one, or the next run's own diagnostics read the wrong history. Seeding
// keeps `seeded` -- refused pairs are deliberately never added to `seededPairs` (see the
// storefrontError branch), so a partial baseline stays honest about which pairs it covers.
if (watchMode) await saveWatchRecord(runError && !seeding ? 'failed-incremental' : (seeding ? 'seeded' : 'incremental'));
// WATCH_KEEP record-cap eviction (h285) -- kept as its own note, deliberately not folded into
// `truncationNote` below: that one is about THIS run's own early stop (maxResults/charge-limit/
// SEED_CAP), a different failure that happens to want a similar name. Empty unless something was
// actually dropped, so it never adds noise to a healthy run.
let evictionNote = '';
if (baselineTruncated > 0) {
  evictionNote = ` WARNING: the watch baseline hit its ${WATCH_KEEP}-entry cap and ${baselineTruncated} oldest `
    + `review id(s) were dropped (${baselineTruncatedTotal} dropped over the life of this label) — they will `
    + 'be returned and charged again as "new" on a future run. Narrow the watch (fewer apps/countries or a '
    + 'stricter filter) so the baseline stays under the cap.';
}
if (floorSkipped) {
  log.info(
    `${floorSkipped} review(s) were older than the deepest review this watch's baseline could scan, so they already `
    + `existed when the baseline was taken and were NOT delivered or charged as new. This happens when Apple's feed `
    + `serves deeper on a later run than it did at baseline time.`,
  );
}
log.info(`Done. Pushed ${pushed} items.${unidentifiedSkipped ? ` Skipped ${unidentifiedSkipped} review(s) with no reviewId (cannot be tracked in watch mode, not charged).` : ''}`);
// An early stop (maxResults, the buyer's pay-per-event charge limit, or the baseline SEED_CAP)
// `break`s out of the pair loops. The pairs left behind are in none of the per-pair buckets
// (emptyPairs/storefrontErrorPairs/filteredOutPairs/depthCappedPairs/saturatedPairs), so without
// this note the run reads as a complete one that simply found less. Same defect and same fix as
// google-play-reviews-scraper (cycle 630). Appended to whatever status message applies.
const pairsNotReached = plannedPairs.filter((p) => !attemptedPairs.has(p));
// A pair the run never got to has no bucket and no log line of its own. Omitting it from the
// summary would let its ABSENCE read as "nothing there" — the same zero-is-ambiguous trap this
// record exists to close — so it is written down explicitly with complete: null.
for (const p of pairsNotReached) {
  const [app, country] = p.split('/');
  const pairSummary = {
    app, country, status: 'notReached', scanned: 0, delivered: 0, filteredOut: 0,
    declaredRatingCount: null, complete: null, incompleteReason: null, scanDepthCap: null,
    feedStopPage: null,
    reason: timeBudgetExceeded
      ? 'the run stopped short of the platform run timeout before reaching this app/storefront pair'
      : 'the run stopped before reaching this app/storefront pair',
  };
  pairOutcomes.push(pairSummary);
}
let truncationNote = '';
// `timeBudgetExceeded` is a second, independent way to end the walk early: unlike the cap/charge
// stops it leaves `keepGoing` true (the run was still willing to take rows, it just ran out of
// clock), so gating this note on `!keepGoing` alone used to let a timed-out run read as complete.
if (!keepGoing || timeBudgetExceeded) {
  const cause = timeBudgetExceeded
    ? 'the run was approaching the platform run timeout and stopped early to return what it had'
    : chargeLimitHit
    ? 'your pay-per-event charge limit was reached'
    : pushed >= maxResults
      ? `the maxResults cap (${maxResults}) was reached`
      : watchMode && seeding
        ? `the baseline cap (${SEED_CAP} reviews) was reached`
        : 'the run stopped early';
  // Only claim the pair list was abandoned when it actually was. Hitting the cap on the very last
  // row of the last pair is the common, harmless case and must not be reported as missing pairs.
  truncationNote = ` MAY BE INCOMPLETE: ${cause}.`
    + (pairsNotReached.length
      ? ` The run stopped before finishing the app/storefront list — ${pairsNotReached.length} pair(s) were never fetched and returned nothing: ${pairsNotReached.join(', ')}.`
      : ' Every requested app/storefront pair was fetched, but the last one may have been cut short.')
    + (timeBudgetExceeded
      ? ' Narrow the input (fewer apps/storefronts, or a lower "maxReviewsPerApp") so the run finishes inside the'
        + " platform run timeout, raise the Actor's run timeout, or run the remaining pairs separately."
      : chargeLimitHit
      ? ' Raise the Actor\'s charge limit and re-run to get the rest.'
      : pushed >= maxResults && maxResultsAtCeiling
        ? ' "maxResults" is already at this Actor\'s maximum of 50000, so raising it is not an option -- run the remaining pairs separately instead.'
        : ` Raise "maxResults" (currently ${maxResults}) and re-run to get the rest.`);
  log.warning(truncationNote.trim());
}

// Apple's 500/app/storefront ceiling, said in the status message rather than only in the log. It
// is deliberately phrased WITHOUT a "raise the cap" suggestion: unlike maxReviewsPerApp/maxResults
// truncation this one cannot be undone from the input, so the honest advice is more storefronts or
// watchMode. Appended (not a branch of its own) so it never displaces an emptier/refused report.
const ceilingNote = feedCeilingPairs.length
  ? ' Apple\'s public review feed stopped serving mid-walk (a full page followed by nothing) for:'
    + ` ${feedCeilingPairs.join(', ')}`
    + ' — these apps have older reviews Apple does not expose here, and no "maxReviewsPerApp" value can reach them.'
    + ' Add more storefronts to "countries" for wider coverage, or schedule this Actor with "watchMode" to collect new reviews as they are posted.'
  : '';

let lastStatusMessage = null;
let statusMsg;
if (watchMode && storefrontErrorPairs.length) {
  // Said first in watch mode: a scheduled run whose storefront is broken must not be summarised as
  // the reassuring "nothing new since the last run" — those pairs delivered nothing because Apple
  // refused them, and they were deliberately left out of the baseline.
  statusMsg = (
    `Apple refused ${storefrontErrorPairs.length} app/storefront pair(s) in this run (${storefrontErrorPairs.join(', ')}) — they were NOT baselined and nothing was charged for them. `
    + `${storefrontErrorMessages.join(' ')} Watch label "${watchLabel}": ${pushed} item(s) returned from the pairs that did answer.`
  );
} else if (watchMode && seeding) {
  statusMsg = (`Baseline run for watch label "${watchLabel}": ${watchSeen.size} existing review(s) across ${seededPairs.size} app/country pair(s) recorded, 0 rows returned, 0 charged. Run it again later to get only what's new.`);
} else if (timeBudgetExceeded && pushed === 0) {
  // Must be said BEFORE the two zero-result branches below, both of which would otherwise explain
  // an empty dataset with the wrong cause: watch mode's reassuring "nothing new since the last run,
  // you were charged for nothing", or the non-watch branch's `emptyPairs` list — which is itself
  // empty here, since the pairs were never fetched rather than fetched and found empty. Detail (the
  // unreached pairs and the fix) comes from truncationNote, appended just below.
  statusMsg = (
    `No reviews returned — the run stopped short of the platform run timeout before any review could be delivered`
    + `${watchMode ? ` for watch label "${watchLabel}"` : ''}. That is not the same as Apple having nothing to serve.`
  );
} else if (watchMode && pushed === 0) {
  statusMsg = (`Nothing new for watch label "${watchLabel}" since its last run — all ${watchSkipped + floorSkipped} matching review(s) had already been delivered or pre-dated the baseline and none of them changed. That is the expected result most of the time; you were charged for nothing.${watchEventsFiltered ? ` (${watchEventsFiltered} review(s) did change, or were new, but the event was excluded by your watchEvents list.)` : ''}`);
} else if (watchMode && saturatedPairs.length) {
  statusMsg = (`Pushed ${pushed} new item(s) for watch label "${watchLabel}". ${saturatedPairs.join(', ')}: every matching review in the scanned window was new — older new reviews may have been missed; run the watch more often.`);
} else if (watchMode) {
  statusMsg = (`Watch label "${watchLabel}": ${pushed} item(s) since the last run (${watchSkipped} already-delivered review(s) skipped, not charged${floorSkipped ? `; ${floorSkipped} older than the baseline scan, treated as pre-existing and not charged` : ''}${watchChanged ? `; ${watchChanged} of the pushed item(s) were a star-rating change on an already-delivered review, not a brand-new one` : ''}${watchEventsFiltered ? `; ${watchEventsFiltered} change(s)/new review(s) excluded by your watchEvents list` : ''}).`);
} else if (pushed === 0) {
  const why = storefrontErrorPairs.length && !emptyPairs.length
    ? `Apple refused these app/storefront pairs: ${storefrontErrorPairs.join(', ')} — ${storefrontErrorMessages.join(' ')}`
    : depthCappedPairs.length && !emptyPairs.length
    ? `maxReviewsPerApp (${perApp}) was hit before any review passed your review filters (rating/keyword/length/votes/date) for: ${depthCappedPairs.join(', ')}${depthAtCeiling ? MAX_DEPTH_HINT : ' — raise maxReviewsPerApp to search deeper'}`
    : filteredOutPairs.length && !emptyPairs.length
    ? 'reviews were found but every one was removed by your review filters (rating/keyword/length/votes/date)'
    : `Apple's review feed returned nothing for: ${emptyPairs.join(', ')} (try another storefront in "countries")`;
  statusMsg = (`No reviews returned — ${why}. See the log for details.`);
} else if (depthCappedPairs.length) {
  statusMsg = (`Pushed ${pushed} reviews. maxReviewsPerApp (${perApp}) was hit while filtering: ${depthCappedPairs.join(', ')} — some matching reviews may sit deeper in the feed${depthAtCeiling ? MAX_DEPTH_HINT : '; raise maxReviewsPerApp to search further'}.`);
} else if (emptyPairs.length || storefrontErrorPairs.length) {
  statusMsg = (
    `Pushed ${pushed} reviews.${emptyPairs.length ? ` Empty Apple feed for: ${emptyPairs.join(', ')}.` : ''}`
    + `${storefrontErrorPairs.length ? ` Apple refused: ${storefrontErrorPairs.join(', ')} (check the storefront code and the app id).` : ''}`
  );
} else if (truncationNote || ceilingNote) {
  // A clean run that nothing else had to report, EXCEPT that it stopped early or that Apple's own
  // feed ceiling cut it off — previously both cases set no status message at all and a run that
  // returned 500 of an app's 1.8M reviews read exactly like a complete one.
  statusMsg = `Pushed ${pushed} reviews.`;
}
if (statusMsg) {
  lastStatusMessage = (statusMsg + truncationNote + ceilingNote + evictionNote).slice(0, 1000);
  await Actor.setStatusMessage(lastStatusMessage);
}
// Actor.fail() below (h287: hoisted past this point already, by construction, since runError is
// computed well before the webhook block) calls setStatusMessage() itself with `runError` right
// before exit, which wins over whatever the statusMsg branch above just set -- so the webhook
// payload must reflect THAT final text, not the interim one, or `statusMessage` would show a
// message the Console never actually displayed for this run.
if (runError) lastStatusMessage = runError;

// The pair records, on a surface every run has whether or not the buyer configured a webhook:
// GET /v2/actor-runs/<runId>/key-value-store/records/RUN_SUMMARY. Best-effort — a failure here
// must never fail a run whose rows are already delivered and charged.
// Run-level completeness, so a consumer can read `complete` here exactly as it does on the other
// RUN_SUMMARY Actors in the fleet instead of having to know this one reports per pair. Derived
// only from the pair records below -- no new claim is made here that `pairs` does not already
// carry. Any pair that is not `complete === true` makes the RUN incomplete: an unknown pair
// (storefront error, never reached) means reviews the buyer asked for are definitively absent
// from the dataset, which is incompleteness, not uncertainty.
const runComplete = pairOutcomes.length ? pairOutcomes.every((p) => p.complete === true) : null;
// First-cause-wins, same convention as the rest of the fleet: report the FIRST pair that fell
// short, not the last one to be noticed. Pairs whose own `incompleteReason` is null (refused or
// never attempted) get a reason derived from their status, because "no reason recorded" must not
// read as "nothing wrong".
const firstShort = runComplete === false ? pairOutcomes.find((p) => p.complete !== true) : null;
const STATUS_REASON = { error: 'storefront-error', badAppId: 'bad-app-id', notReached: 'not-reached', timedOut: 'time-budget' };
const runIncompleteReason = !firstShort ? null
  : (firstShort.incompleteReason ?? STATUS_REASON[firstShort.status] ?? 'pair-incomplete');
const shortPairs = pairOutcomes.filter((p) => p.complete !== true).length;
const runSummary = {
  finishedAt: new Date().toISOString(),
  pushed,
  pairsPlanned: plannedPairs.length,
  pairsAttempted,
  // `pairsIncomplete` counts only pairs we KNOW fell short (complete === false). `pairsUnknown`
  // counts the ones with no completeness to report at all (complete === null) -- without it, a run
  // in which every pair was refused reads as `pairsIncomplete: 0`, i.e. "nothing wrong".
  pairsIncomplete: pairOutcomes.filter((p) => p.complete === false).length,
  pairsUnknown: pairOutcomes.filter((p) => p.complete === null).length,
  complete: runComplete,
  incompleteReason: runIncompleteReason,
  incompleteDetail: firstShort
    ? `${firstShort.app}/${firstShort.country}: ${firstShort.incompleteReason ?? firstShort.reason ?? firstShort.status}`
      + (shortPairs > 1 ? ` (and ${shortPairs - 1} other pair(s); see \`pairs\`)` : '')
    : null,
  // 0 = Apple served this run's own IP normally (the common case). >0 = Apple returned the empty
  // feed shell to this run's own IP and the reviews in this dataset were fetched through the Nth
  // rotated Apify Proxy IP instead. Not a defect and not a shortfall -- recorded because it is the
  // only place a buyer can see that the run had to work around a per-IP refusal.
  proxyIpRotations,
  watchLabel: watchMode ? watchLabel : null,
  watchSeeding: watchMode ? seeding : null,
  // >0 means the baseline lost ids to the WATCH_KEEP cap and a future run will re-deliver and
  // re-charge them as "new" (h285). null outside watch mode, where there is no baseline.
  baselineTruncated: watchMode ? baselineTruncated : null,
  baselineTruncatedTotal: watchMode ? baselineTruncatedTotal : null,
  // true when a fixed reviewsBefore is combined with watchLabel -- see "why has my watch stopped
  // finding anything new" in the README FAQ.
  watchDeadDateBound: watchMode ? watchDeadDateBound : null,
  pairs: pairOutcomes,
};
try {
  await Actor.setValue('RUN_SUMMARY', runSummary);
} catch (err) {
  log.warning(`Could not write RUN_SUMMARY to the key-value store (${err.message}); run result is unaffected.`);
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
    failed: runError !== null,
    errorMessage: runError,
    statusMessage: lastStatusMessage,
    pushed,
    watchLabel: watchMode ? watchLabel : null,
    watchNewCount: watchMode && !seeding ? pushed : null,
    watchSkipped: watchMode ? watchSkipped : null,
    watchPreBaselineSkipped: watchMode ? floorSkipped : null,
    watchSeeding: watchMode ? seeding : null,
    baselineTruncated: runSummary.baselineTruncated,
    baselineTruncatedTotal: runSummary.baselineTruncatedTotal,
    watchDeadDateBound: runSummary.watchDeadDateBound,
    pairsIncomplete: runSummary.pairsIncomplete,
    pairsUnknown: runSummary.pairsUnknown,
    complete: runSummary.complete,
    incompleteReason: runSummary.incompleteReason,
    incompleteDetail: runSummary.incompleteDetail,
    pairs: pairOutcomes,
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
// the watch baseline, RUN_SUMMARY and webhook have been persisted, instead of where Actor.fail's
// immediate exit would have skipped all three (h287).
if (runError) await Actor.fail(runError);

await Actor.exit();
