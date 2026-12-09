import { createHash } from 'node:crypto';
import { Actor, log } from 'apify';
import { gotScraping } from 'got-scraping';
import * as cheerio from 'cheerio';

await Actor.init();
const input = (await Actor.getInput()) ?? {};
// Reserves room for a billing-critical suffix (a disclosure that must survive even if Apify's own
// silent 500-char cut would otherwise land mid-sentence) and caps any buyer-controlled free text
// echoed inline (watchLabel, upstream error text) so one long value can't eat the whole budget.
// Declared this early because the watch-lock-contention Actor.fail() below (acquireWatchLock) can
// fire before any later const would exist.
const STATUS_MESSAGE_MAX = 500;
// Captures whatever clampStatusMessage last returned, so the webhookUrl payload can carry the same
// text the Console shows without a second copy of the clamp logic. Only the two Actor.fail() sites
// below route through this helper -- the main status cascade near the bottom sets its own message
// directly (own slicing to 1000 chars, a wider budget than this helper's 500), so that call site
// assigns lastStatusMessage itself rather than going through here.
let lastStatusMessage = null;
const clampStatusMessage = (msg, suffix = '') => {
  const budget = STATUS_MESSAGE_MAX - suffix.length;
  if (msg.length <= budget) { lastStatusMessage = msg + suffix; return lastStatusMessage; }
  const cut = msg.slice(0, budget - 4);
  const lastSpace = cut.lastIndexOf(' ');
  lastStatusMessage = `${(lastSpace > 0 ? cut.slice(0, lastSpace) : cut).trimEnd()} ...${suffix}`;
  return lastStatusMessage;
};
const echoCap = (s, max = 60) => (s.length > max ? `${s.slice(0, max).trimEnd()}...` : s);
let podcasts = (input.podcasts ?? []).map((p) => String(p).trim()).filter(Boolean);
const searchTerms = (input.searchTerms ?? []).map((t) => String(t).trim()).filter(Boolean);
const dataType = ['episodes', 'reviews', 'podcasts', 'charts', 'publisher'].includes(input.dataType) ? input.dataType : 'episodes';
const DEFAULT_PODCASTS = ['https://podcasts.apple.com/us/podcast/lex-fridman-podcast/id1434243584'];
// Cycle 893 removed the schema-level "default" on "podcasts" because Apify silently merges it into
// ANY run that omits the field, including a searchTerms-only API call -- polluting billed results
// with an uninvited example podcast. But Apify's own automated Store quality test calls with a
// literal `{}` body and expects real, non-empty output (see PLAYBOOK.md step 3/4c); a plain "fail
// on nothing given" leaves that gate broken. Replicate the default here instead, but only when the
// caller supplied NEITHER seed field at all (true `{}` omission, not an explicit "podcasts": []),
// so a searchTerms-only call is never polluted.
if (input.podcasts === undefined && input.searchTerms === undefined && dataType !== 'charts') {
  podcasts = DEFAULT_PODCASTS;
  log.info('No "podcasts" or "searchTerms" given: running the example podcast so this call returns real output.');
}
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
const country = String(input.country || 'us').toLowerCase().trim();
// "country" is a free-text field and storefronts are ISO-3166-1 alpha-2, so the commonest mistake
// by far is "uk" (the UK storefront is "gb"). Apple answers a bad code with a 4xx that parses as
// three different kinds of nonsense (see getJson below), so catch the recognisable wrong codes here
// — before any request, before anything is charged — and name the right one.
const STOREFRONT_FIX = {
  uk: 'gb', usa: 'us', gbr: 'gb', deu: 'de', fra: 'fr', jpn: 'jp', can: 'ca', aus: 'au',
  ind: 'in', bra: 'br', uae: 'ae', esp: 'es', ita: 'it', mex: 'mx', kor: 'kr', chn: 'cn', nld: 'nl',
};
if (STOREFRONT_FIX[country] || !/^[a-z]{2}$/.test(country)) {
  await Actor.fail(
    `"${country}" is not an Apple Podcasts storefront code. Storefronts are two-letter ISO-3166-1 `
    + `alpha-2 codes (us, gb, de, jp, ...)${STOREFRONT_FIX[country] ? ` — you probably want "${STOREFRONT_FIX[country]}"` : ''}.`,
  );
}
// Apple's two chart endpoints have DIFFERENT hard caps, measured live cycle 424: the newer
// rss.marketingtools.apple.com feed 500s for any limit >100 (101/150/199/200 all fail, 100 is
// fine), while the older itunes.apple.com RSS Generator (the genre path) serves up to 200 and
// 400s at 250. Before this was measured, a chartCount of 101-200 on the overall chart made the
// whole run return 0 rows with only a warning, so the cap is now per-endpoint, not global.
const chartCountRequested = Math.max(1, Number(input.chartCount ?? 50));
// "shows" is Apple's Top Shows chart (podcasts.json); "episodes" is the separate Trending
// Episodes chart (podcast-episodes.json) — a genuinely different chart, not a view of the first.
const chartType = input.chartType === 'episodes' ? 'episodes' : 'shows';
if (input.chartType && !['shows', 'episodes'].includes(input.chartType)) {
  log.warning(`Unknown "chartType" value "${input.chartType}" — using "shows" (Apple's Top Shows chart). Valid values: shows, episodes.`);
}
// Only warn for a non-default value: the SDK fills schema defaults into the input, so
// `input.chartType` is "shows" even on a run that never mentioned it.
if (chartType !== 'shows' && input.dataType && input.dataType !== 'charts') {
  log.warning(`"chartType" only applies when "What to scrape" is "charts" — ignored for dataType "${input.dataType}".`);
}
// Apple's newer rss.marketingtools.apple.com chart endpoint has no genre filter (/genre=<id>/
// 404s, ?g= is ignored), but the older itunes.apple.com RSS Generator endpoint still honours
// one — verified live cycle 217 (e.g. genre=1303 returns a Comedy-only chart, distinct from the
// overall top chart). GOTCHA: an unrecognized genre id does NOT error — it silently falls back
// to the overall top chart (HTTP 200), so a typo would read as "genre X's top chart" when it's
// really just the front page. The whitelist below is load-bearing; never pass a raw value through.
// Top-level categories (verified cycle 217) plus their LEAF subgenres, added cycle 1331 after a
// bidirectional diff against Apple's own genre tree (itunes.apple.com/WebObjects/MZStoreServices.woa/
// ws/genres?id=26) found 91 real per-subgenre charts (e.g. Christianity, Soccer, Business News) that
// this map had never exposed — confirmed live that subgenre charts return genuinely different rankings
// from their parent (Judaism/Islam/Soccer top-10s share zero titles with Religion & Spirituality/Sports).
const CHART_GENRE_IDS = {
  arts: 1301, business: 1321, comedy: 1303, education: 1304, fiction: 1483,
  government: 1511, healthFitness: 1512, history: 1487, kidsFamily: 1305,
  leisure: 1502, music: 1310, news: 1489, religionSpirituality: 1314,
  science: 1533, societyCulture: 1324, sports: 1545, technology: 1318,
  trueCrime: 1488, tvFilm: 1309,
  // Arts
  books: 1482, design: 1402, fashionBeauty: 1459, food: 1306, performingArts: 1405, visualArts: 1406,
  // Business
  careers: 1410, entrepreneurship: 1493, investing: 1412, management: 1491, marketing: 1492, nonProfit: 1494,
  // Comedy
  comedyInterviews: 1496, improv: 1495, standUp: 1497,
  // Education
  courses: 1501, howTo: 1499, languageLearning: 1498, selfImprovement: 1500,
  // Fiction
  comedyFiction: 1486, drama: 1484, scienceFiction: 1485,
  // Health & Fitness
  alternativeHealth: 1513, fitness: 1514, medicine: 1518, mentalHealth: 1517, nutrition: 1515, sexuality: 1516,
  // Kids & Family
  educationForKids: 1519, parenting: 1521, petsAnimals: 1522, storiesForKids: 1520,
  // Leisure
  animationManga: 1510, automotive: 1503, aviation: 1504, crafts: 1506, games: 1507, hobbies: 1505,
  homeGarden: 1508, videoGames: 1509,
  // Music
  musicCommentary: 1523, musicHistory: 1524, musicInterviews: 1525,
  // News
  businessNews: 1490, dailyNews: 1526, entertainmentNews: 1531, newsCommentary: 1530, politics: 1527,
  sportsNews: 1529, techNews: 1528,
  // Religion & Spirituality
  buddhism: 1438, christianity: 1439, hinduism: 1463, islam: 1440, judaism: 1441, religion: 1532,
  spirituality: 1444,
  // Science
  astronomy: 1538, chemistry: 1539, earthSciences: 1540, lifeSciences: 1541, mathematics: 1536,
  naturalSciences: 1534, nature: 1537, physics: 1542, socialSciences: 1535,
  // Society & Culture
  documentary: 1543, personalJournals: 1302, philosophy: 1443, placesTravel: 1320, relationships: 1544,
  // Sports
  baseball: 1549, basketball: 1548, cricket: 1554, fantasySports: 1560, football: 1547, golf: 1553,
  hockey: 1550, rugby: 1552, running: 1551, soccer: 1546, swimming: 1558, tennis: 1556, volleyball: 1557,
  wilderness: 1559, wrestling: 1555,
  // TV & Film
  afterShows: 1562, filmHistory: 1564, filmInterviews: 1565, filmReviews: 1563, tvReviews: 1561,
};
let chartGenre = input.chartGenre && CHART_GENRE_IDS[input.chartGenre] ? input.chartGenre : null;
// Gated on dataType "charts" (cycle 3288, same rule as the chartCount clamp warning at :149,
// cycle 2454): outside charts mode no chart is fetched at all, so "using the overall top chart"
// would be a false promise, and it would print back-to-back with the new chartsOnlyIgnored
// warning below saying the field was ignored entirely. No coverage is lost, for two independent
// reasons: that warning keys off raw `input.chartGenre` so an unknown genre in a non-charts run
// is still disclosed once, AND this branch is defensive-only to begin with — `chartGenre` is
// enum-constrained (111 values) in input_schema.json, so Apify's own input validation rejects an
// unrecognized value with a 400 before the Actor process starts (measured live c3288:
// `chartGenre:"notagenre"` 400s at POST /v2/acts/.../runs, the run is never created).
if (dataType === 'charts' && input.chartGenre && !chartGenre) log.warning(`Unknown "chartGenre" value "${input.chartGenre}" — ignored, using the overall top chart. Valid values: ${Object.keys(CHART_GENRE_IDS).join(', ')}.`);
// Only the shows chart has a genre-specific endpoint; there is no per-genre Trending Episodes
// feed. Dropped loudly rather than silently, so nobody pays for an "overall" chart they asked
// to have narrowed (same rule as the federal-register PI desk, cycle 412).
// Re-verified live 2026-11-22 (cycle 3556, unreachable_remedy rotation): the legacy
// `itunes.apple.com/us/rss/toppodcastepisodes/limit=N/json` feed still answers HTTP 200 but with
// ZERO entries, so it is not a genre-capable (or usable) alternative to fall back on — the
// marketingtools v2 `podcast-episodes.json` path, which takes no genre segment, remains the only
// live episodes chart. Don't be fooled by that 200 into thinking a genre episodes feed exists.
if (chartGenre && chartType === 'episodes') {
  log.warning(`"chartGenre" ("${chartGenre}") is ignored for chartType "episodes" — Apple publishes Trending Episodes only as one overall chart per storefront, with no genre breakdown. Returning the overall episode chart for "${country}".`);
  chartGenre = null;
}
// Both caps re-verified live 2026-11-22 (cycle 3556, unreachable_remedy rotation), exactly at the
// boundary, so the clamp warning below is not quoting a stale number: genre chart
// (`itunes.apple.com/us/rss/toppodcasts/limit=N/genre=1489/json`) limit=200 -> HTTP 200 with
// exactly 200 entries, limit=201 and 300 -> HTTP 400; overall charts
// (`rss.marketingtools.apple.com/api/v2/us/podcasts/top/N/<podcasts|podcast-episodes>.json`)
// N=100 -> HTTP 200 with exactly 100 rows on BOTH chartTypes, N=101/150/200 -> HTTP 500/504 HTML
// (an error, not a shorter list — the exact claim the warning makes). Note the over-cap failure is
// a 5xx, not a 4xx: Apple does not reject it as a bad request, it breaks trying to serve it.
const chartCount = Math.min(chartCountRequested, chartGenre ? 200 : 100);
// Gated on dataType "charts" too — otherwise a non-charts run with an explicit chartCount above
// the cap got this clamp warning AND the chartsOnlyIgnored warning back to back, contradicting
// each other in the log (one saying "fetching 100", the other "ignored, nothing was filtered").
// Found live cycle 2454 testing the chartsOnlyIgnored warning this cycle added.
if (dataType === 'charts' && chartCount < chartCountRequested) {
  log.warning(`"chartCount" ${chartCountRequested} exceeds Apple's cap for this chart (${chartGenre ? 200 : 100}) — fetching ${chartCount}. ${chartGenre ? '' : 'Apple\'s overall chart endpoint returns an error, not a shorter list, above 100.'}`);
}
const searchLimit = Math.min(Number(input.searchLimit ?? 10), 200);
// Apple's episode lookup API caps at 200 regardless of what's requested. Enabling
// useRssForFullArchive replaces that call with a direct fetch of the show's own RSS feed, which we
// do NOT cap on our side (verified live: a real feed returned 2,977 items past Apple's 200-episode
// ceiling) — so the input cap only needs raising in that mode. That does NOT make RSS "complete":
// a publisher's own feed can itself be shallower than Apple's declared episode count (measured
// 2026-10-17: The Daily's feed holds only 66 of its 2,752 declared episodes) — see
// scrapeEpisodes' declared-vs-delivered warning below.
const rssFullArchive = input.useRssForFullArchive === true;
const perPodcastEpisodes = Math.min(Number(input.maxEpisodesPerPodcast ?? 100), rssFullArchive ? 20000 : 200);
const perPodcastReviews = Math.min(Number(input.maxReviewsPerPodcast ?? 200), 500);
// "raise maxReviewsPerPodcast to search deeper" is only reachable advice while the field has room
// left to move. It is clamped to 500 above (the schema's own "maximum"), which is ALSO as deep as
// Apple's public review RSS goes (10 pages x 50), so a run already scanning at 500 has two
// independent reasons the remedy cannot work. It matters more here than on the sibling app-store
// Actor: `feedCeiling` below requires `!capReached`, so at 500 the "Apple does not expose them
// here" message is suppressed and the unreachable "raise it" line is the ONLY thing the buyer is
// told. Same defect shape as google-play-reviews-scraper (cycle 2561).
const depthAtCeiling = perPodcastReviews === 500;
const MAX_DEPTH_HINT = ' — maxReviewsPerPodcast is already at this Actor\'s maximum of 500, which is '
  + 'also as deep as Apple\'s public review feed goes (10 pages x 50), so there is no higher value to '
  + 'raise it to and matching reviews sitting deeper cannot be reached at all. Try another "country", '
  + 'or loosen the minRating/maxRating/keyword filter';
const maxPodcastsPerPublisher = Math.min(Number(input.maxPodcastsPerPublisher ?? 200), 200);
const maxResults = Math.min(Number(input.maxResults ?? 2000), 50000);
const sort = input.sort === 'mostHelpful' ? 'mostHelpful' : 'mostRecent';
const includePodcastInfo = input.includePodcastInfo !== false;
const minRating = input.minRating != null ? Number(input.minRating) : null;
const maxRating = input.maxRating != null ? Number(input.maxRating) : null;
const keyword = String(input.keyword ?? '').normalize('NFC').trim().toLowerCase() || null;
const minReleaseDate = input.minReleaseDate ? new Date(input.minReleaseDate) : null;
const maxReleaseDate = input.maxReleaseDate ? new Date(input.maxReleaseDate) : null;
if ((minReleaseDate && Number.isNaN(minReleaseDate.getTime())) || (maxReleaseDate && Number.isNaN(maxReleaseDate.getTime()))) {
  await Actor.fail('"minReleaseDate"/"maxReleaseDate" must be valid dates (YYYY-MM-DD or full ISO).');
}
const minDurationSeconds = input.minDurationSeconds != null ? Number(input.minDurationSeconds) : null;
const explicitFilter = ['all', 'clean', 'explicitOnly'].includes(input.explicitFilter) ? input.explicitFilter : 'all';

// Scope warnings for filters that only exist on one dataType. Apify drops nothing here — the
// keys are declared, so they arrive in `input` and are simply never consulted, which reads to
// the user exactly like "the filter ran and matched everything". Same contract as the
// "chartType"/"chartGenre"/"watchLabel" warnings above; added cycle 2172 after a live run with
// dataType "episodes" + keyword "AI" returned unfiltered rows and said nothing about it.
// `dataType: "charts"` only actually runs these filters when `chartType: "episodes"` (the
// Trending Episodes chart, which enriches each entry into a real episode row) — the default
// `chartType: "shows"` branch pushes podcast/show rows straight from the chart feed with no call
// to `episodePassesFilters` at all (README :36-38/:129 already documents these as "episodes
// only", with the charts+episodes case called out as the one exception). The ORIGINAL
// `EPISODE_FILTER_TYPES = ['episodes', 'charts']` exemption did not make that distinction, so a
// "charts" + default "shows" run that set e.g. `explicitFilter:"clean"` and `maxReleaseDate` in
// the past silently kept an Explicit-flagged show released after that date and said nothing —
// found live cycle 2259: 5/5 chart shows returned including one Explicit-flagged show, despite
// both filters being set to exclude it.
const episodeFiltersApply = dataType === 'episodes' || (dataType === 'charts' && chartType === 'episodes');
const reviewOnlyIgnored = dataType === 'reviews' ? [] : [
  keyword != null ? '"keyword"' : null,
  minRating != null ? '"minRating"' : null,
  maxRating != null ? '"maxRating"' : null,
  // `sort` carries a schema DEFAULT ("mostRecent"), so Apify materializes it into `input` on
  // every run, including runs that never mentioned it — a bare truthiness test therefore fired
  // this warning on EVERY non-reviews run (and "episodes" is the default dataType), telling the
  // buyer they set a filter they never touched and diluting the real warnings beside it.
  // Caught live cycle 2204 on a charts run. Compare only against a non-default value, exactly as
  // `explicitFilter` (also defaulted) is handled below: a user who really asks for
  // "mostHelpful" out of scope is still warned.
  input.sort && input.sort !== 'mostRecent' ? '"sort"' : null,
].filter(Boolean);
if (reviewOnlyIgnored.length) {
  log.warning(`${reviewOnlyIgnored.join(', ')} only applies to dataType "reviews" — ignored for dataType "${dataType}", so nothing was filtered out by it.`);
}
const episodeOnlyIgnored = episodeFiltersApply ? [] : [
  minDurationSeconds != null ? '"minDurationSeconds"' : null,
  input.explicitFilter && input.explicitFilter !== 'all' ? '"explicitFilter"' : null,
  minReleaseDate ? '"minReleaseDate"' : null,
  maxReleaseDate ? '"maxReleaseDate"' : null,
].filter(Boolean);
if (episodeOnlyIgnored.length) {
  log.warning(dataType === 'charts'
    ? `${episodeOnlyIgnored.join(', ')} only applies to dataType "charts" with chartType "episodes" — ignored for chartType "${chartType}", so nothing was filtered out by it.`
    : `${episodeOnlyIgnored.join(', ')} only applies to dataType "episodes" (or "charts" with chartType "episodes") — ignored for dataType "${dataType}", so nothing was filtered out by it.`);
}
// `chartCount` carries a schema default (50), same c2204 trap as `sort`/`maxPodcastsPerPublisher`
// above — compare against the default value, not bare presence, so a non-charts run that never
// touched the field doesn't get warned on every single run.
// `chartGenre` added cycle 3288. Its schema description has promised "Charts only:" since the
// field shipped, but the only two warnings that ever named it were an UNKNOWN-VALUE warning
// (:135) and the chartType-"episodes" drop (:140) — neither fires for a non-charts run, so
// `dataType:"episodes" + chartGenre:"comedy"` returned a normal, unnarrowed result set and said
// nothing, which is exactly the c989/c2219 silent-drop class. It read as covered to
// `bin/check-mode-scope-warning` because those two sibling warnings mention `chartGenre`, so the
// field name was donated without any non-charts disclosure existing; found by the per-field
// donor-attribution audit in `bin/_msw3288_attrib.py`, not by the check's own flag count.
// Keyed off RAW `input.chartGenre`, not the resolved `chartGenre` (which is null for an unknown
// value), so an unknown genre in a non-charts run is still disclosed once :135 is gated below.
// Its schema default is `""`, so bare truthiness is already non-default-safe (no c2204 trap).
const chartsOnlyIgnored = dataType === 'charts' ? [] : [
  input.chartGenre ? '"chartGenre"' : null,
  input.chartCount !== undefined && Number(input.chartCount) !== 50 ? '"chartCount"' : null,
].filter(Boolean);
if (chartsOnlyIgnored.length) {
  log.warning(`${chartsOnlyIgnored.join(', ')} only applies to dataType "charts" — ignored for dataType "${dataType}", so nothing was filtered out by it.`);
}
// `useRssForFullArchive` carries a schema default of `false`, so unlike `chartCount` a plain
// `=== true` test is already non-default-safe. Gated on dataType "episodes" specifically, NOT
// `episodeFiltersApply` — the field is read only inside `scrapeEpisodes()` (~line 948), which is
// called only from the dataType==="episodes" branch; the charts+episodes path enriches chart rows
// via `getShowEpisodeBundle()` instead and never calls `scrapeEpisodes()`, so the field is dead
// there too (confirmed by grepping every call site of `scrapeEpisodes(`).
if (input.useRssForFullArchive === true && dataType !== 'episodes') {
  log.warning(`"useRssForFullArchive" only applies to dataType "episodes" — ignored for dataType "${dataType}".`);
}
// `maxPodcastsPerPublisher` carries a schema default (200), and Apify merges that default into
// `input` on every run that omits the field (cycle 2204's exact trap, found live on this same
// Actor's `sort` field) — so `input.maxPodcastsPerPublisher !== undefined` is ALWAYS true and
// would warn on every single non-publisher run. Verified live: a run with the field never
// mentioned still arrived with `input.maxPodcastsPerPublisher === 200`. Compare against the
// default value instead, exactly like `sort`/`explicitFilter` above.
if (input.maxPodcastsPerPublisher !== undefined && Number(input.maxPodcastsPerPublisher) !== 200 && dataType !== 'publisher') {
  log.warning(`Ignoring "maxPodcastsPerPublisher": it only applies to dataType "publisher" (how many shows to return per publisher lookup), and this run is in dataType "${dataType}".`);
}

// Watch mode: a stateful "only episodes published since my last run" filter, same recipe as
// app-store-reviews-scraper's watchLabel (copy, don't reinvent). Restricted to dataType
// "episodes" — it's the only dataType here whose items are naturally append-only and uniquely
// keyed (a chart is a daily snapshot with no stable identity across runs; reviews/podcasts/
// publisher would need their own port, not attempted this cycle).
const watchLabelRaw = String(input.watchLabel ?? '').trim();
if (watchLabelRaw && dataType !== 'episodes') {
  log.warning(`"watchLabel" only applies to dataType "episodes" — ignored for dataType "${dataType}".`);
}
const watchLabel = dataType === 'episodes' ? watchLabelRaw : '';
const watchMode = watchLabel.length > 0;
const WATCH_STORE = 'fetchsmith-apple-podcasts-watch';
const WATCH_KEEP = 60000; // bound the record size; oldest keys fall off first
// h294: the baseline is read once at the top of the run and written once at the bottom, so two
// runs started on the SAME watch label close together both read the same baseline, both compute
// the same "new since baseline" set, and both charge+deliver it -- a real double charge, not a
// hypothetical one, because nothing before this stopped a buyer (or an overlapping schedule tick)
// from starting a second run while the first was still going. A per-label lock record (separate
// KV key, so it never touches the real baseline) narrows the race from "the whole run's duration"
// to the few KV round-trips between the check and the write -- not a true compare-and-swap (the
// Apify KV API exposes no If-Match to the SDK), but a 100-1000x tighter window is the realistic
// ceiling without platform support. TTL-based self-expiry, not an explicit release-on-crash
// guarantee: this file has no single top-level try/finally to hang a release off of, so a run that
// throws somewhere NOT covered by one of the three release points below leaves the lock to expire
// on its own rather than wedging the label forever.
const WATCH_LOCK_TTL_MS = 2 * 60 * 60 * 1000; // generous vs. any real run; see h294 above
let watchLockKey = null;
let watchLockHeld = false;

async function acquireWatchLock(storeKey) {
  watchLockKey = `${storeKey}__lock`;
  const existingLock = await watchStore.getValue(watchLockKey);
  if (existingLock && typeof existingLock.lockedAt === 'string') {
    const age = Date.now() - new Date(existingLock.lockedAt).getTime();
    if (age >= 0 && age < WATCH_LOCK_TTL_MS) {
      await Actor.fail(clampStatusMessage(
        `Watch label "${echoCap(watchLabel)}" is already being processed by another run (started ${existingLock.lockedAt}`
        + `${existingLock.runId ? `, run ${existingLock.runId}` : ''}).`,
        ' Running the same watch label concurrently would read the same baseline twice and charge you twice for '
        + 'the same new episodes, so this run stopped before reading or charging anything. Wait for the other run '
        + `to finish and try again (a stuck lock from a crashed run self-expires after ${Math.round(WATCH_LOCK_TTL_MS / 60000)} minutes).`,
      ));
    }
  }
  await watchStore.setValue(watchLockKey, { lockedAt: new Date().toISOString(), runId: Actor.getEnv().actorRunId ?? null });
  watchLockHeld = true;
}

async function releaseWatchLock() {
  if (watchLockHeld && watchLockKey) {
    await watchStore.setValue(watchLockKey, null);
    watchLockHeld = false;
  }
}

function watchKeyFor(label, criteria) {
  const safe = label.toLowerCase().replace(/[^a-z0-9_.-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'default';
  const fp = createHash('sha1').update(JSON.stringify(criteria, Object.keys(criteria).sort())).digest('hex').slice(0, 10);
  return { key: `watch-${safe}-${fp}`, fingerprint: fp };
}

let watchStore = null;
let watchKey = null;
let watchRecord = null;
let seeding = false;
let watchSkipped = 0;
let baselineTruncated = 0; // episode ids dropped by WATCH_KEEP this run -- they come back as "new" and get charged again
let baselineTruncatedTotal = 0; // same, cumulative over the life of this label
const watchSeen = new Set(); // `${collectionId}:${episodeId|episodeGuid|title}` already delivered under this label+fingerprint

// Per-podcast DATE FLOOR (ported from app-store-reviews-scraper 0.1.52, cycle 637). A baseline
// run only ever records the episodes it actually SAW, and how deep a baseline reaches is not
// constant: an RSS full-archive fetch that fails falls back to Apple's 200-episode lookup, and
// the outer loop abandons whole podcasts when the run approaches its time limit — yet the record
// is still committed as THE baseline. A later, luckier run then reaches further back, finds
// archive episodes missing from the baseline, calls them new and PUSHES AND CHARGES for them.
// The floor is the fix: for every podcast the baseline walked, remember the oldest releaseDate it
// scanned; anything older than that on a later run is pre-existing, never new. A genuinely new
// episode is published after the baseline ran, so it is always newer than the floor — the rule
// can only remove false "new", never hide a real one.
const pairFloors = new Map(); // floorKey -> ISO releaseDate of the oldest episode the baseline scanned
let seedFloor = null; // fallback for podcasts the baseline never reached at all (see above)
let floorSkipped = 0;
const floorFor = (floorKey) => pairFloors.get(floorKey) ?? seedFloor;

if (watchMode) {
  // Every filter that decides what an episode run returns goes into the fingerprint — raw
  // "podcasts"/"searchTerms" (what the buyer typed, not resolved ids), not resolved ones.
  const watchCriteria = {
    podcasts: input.podcasts ?? [],
    searchTerms: input.searchTerms ?? [],
    country,
    useRssForFullArchive: rssFullArchive,
    maxEpisodesPerPodcast: input.maxEpisodesPerPodcast ?? null,
    minDurationSeconds,
    minReleaseDate: input.minReleaseDate ?? null,
    maxReleaseDate: input.maxReleaseDate ?? null,
    explicitFilter,
  };
  watchStore = await Actor.openKeyValueStore(WATCH_STORE);
  const { key, fingerprint } = watchKeyFor(watchLabel, watchCriteria);
  watchKey = key;
  await acquireWatchLock(key);
  const existing = await watchStore.getValue(key);
  if (existing && Array.isArray(existing.seenIds)) {
    watchRecord = existing;
    for (const id of existing.seenIds) watchSeen.add(String(id));
    // Records written before 0.1.39 carry neither floor; they keep their old behaviour exactly.
    for (const [k, v] of Object.entries(existing.pairFloors ?? {})) if (v) pairFloors.set(k, String(v));
    seedFloor = existing.seedFloor ?? null;
    log.info(
      `Watch mode "${watchLabel}" (${key}): baseline from ${existing.lastRunAt ?? 'an earlier run'} holds `
      + `${watchSeen.size} already-delivered episode(s). Only episodes NOT in that baseline will be returned and charged.`,
    );
    if (seedFloor) {
      log.info(
        `Baseline depth floor: episodes released before ${seedFloor} (per podcast where known) already existed when the `
        + 'baseline ran, so they count as pre-existing even if the baseline did not manage to scan them — not charged.',
      );
    }
  } else {
    const seededAt = new Date().toISOString();
    watchRecord = { fingerprint, firstSeededAt: seededAt, seedFloor: seededAt, runCount: 0 };
    seeding = true;
    log.info(
      `Watch mode "${watchLabel}" (${key}): FIRST run for this label and filter set, so this is a baseline run. `
      + 'It records which episodes already exist and returns ZERO rows (you are charged nothing). Run it again on '
      + 'the same label and filters — on a schedule, typically — to get only the episodes published since now.',
    );
  }
}

// c1564: the identity-watch analogue of the change-blind-filter class (grants-gov 860,
// clinicaltrials 861, fda-recall 1560, trademark-search 1561). Those four watch a FIELD and are
// blinded when that same field is also a server-side filter. This Actor watches by IDENTITY, so
// that exact bug cannot occur (no snapshotOf(), nothing tracked per id) — but the reachability
// question behind it still applies: can a filter make a "new episode" structurally undetectable?
// `maxReleaseDate` does exactly that. A genuinely new episode is, by definition, published AFTER
// the baseline ran, so an upper bound at or before the seed date excludes every future episode
// forever (episodeInDateWindow: `if (maxReleaseDate && d > maxReleaseDate) return false`). The
// watch is then permanently dead while still reporting the reassuring "Nothing new … already been
// delivered" message below — a monitor the buyer schedules and stops looking at (the 1556 rule).
// Direction is everything, and it is the same one-way-bound reasoning 861 used to spare
// `lastUpdatePostedDateFrom`: `minReleaseDate` is SAFE in a watch (release dates only ever move
// forward, so a lower bound in the past can never exclude a newer episode) and is deliberately NOT
// flagged. Purely advisory — `maxReleaseDate` defaults to null, so no default behaviour changes.
const watchDeadDateBound = watchMode && maxReleaseDate != null;
if (watchDeadDateBound) {
  log.warning(
    `This watch can never report a new episode: "maxReleaseDate" (${input.maxReleaseDate}) is an UPPER bound on `
    + 'release date, and a new episode is by definition published after this baseline ran. Every future episode '
    + 'is therefore excluded by the date window before the watch ever looks at it, so the run will keep saying '
    + 'nothing was new no matter how much the show publishes.',
  );
  log.warning(
    'What to do: drop "maxReleaseDate" from the watch run — watch mode already returns only what is new, so an '
    + 'upper bound adds nothing. Use "minReleaseDate" instead if you want to limit how far back the baseline '
    + 'reaches; a lower bound is safe here, because new episodes only ever get newer.',
  );
}

async function saveWatchRecord(status) {
  const ids = Array.from(watchSeen).slice(-WATCH_KEEP);
  baselineTruncated = watchSeen.size - ids.length;
  baselineTruncatedTotal = (watchRecord.truncatedTotal ?? 0) + baselineTruncated;
  if (baselineTruncated > 0) {
    log.warning(
      `The baseline for watch label "${watchLabel}" exceeded the ${WATCH_KEEP}-episode record cap; the `
      + `${baselineTruncated} oldest episode id(s) were dropped (${baselineTruncatedTotal} dropped over the `
      + 'life of this label) and will be re-delivered and re-charged as "new" on a future run. Narrow the '
      + 'input (fewer podcasts/searchTerms, or a minReleaseDate) to keep the baseline under the cap.',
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
    truncatedLastRun: baselineTruncated,
    truncatedTotal: baselineTruncatedTotal,
    // Floors are written by the baseline run only. An incremental run re-persists what it loaded
    // unchanged: lowering a floor would re-expose, one run later, exactly what it just suppressed.
    pairFloors: Object.fromEntries(pairFloors),
  });
}

if (dataType !== 'charts' && !podcasts.length && !searchTerms.length) {
  await releaseWatchLock();
  await Actor.fail('Provide at least one podcast or publisher (Apple Podcasts show/artist URL, or numeric ID) in "podcasts", or at least one query in "searchTerms".');
}

// Many podcasts x many episodes/review-pages is strictly sequential (each request up to 30s +
// 2 retries, plus review-fingerprint retries), so a run can approach the platform timeout with
// work still queued. A hard kill there returns nothing to the customer even though partial
// results already exist in the dataset. Stop proactively with a safety margin and flush what's
// collected instead — same pattern as google-news-scraper / shopify-products-scraper.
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

let pushed = 0;
let unknownDurationKept = 0;
let unenrichedChartEntries = 0;
let rssItemsWithoutExplicit = 0;
let keepGoing = true;
const isPPE = Actor.getChargingManager().getPricingInfo().isPayPerEvent;
// Every one of this file's 8 pushResult() call sites funnels through here, so fixing it once
// covers all of them -- including the two (dataType "podcasts" by-id, "publisher") that sit
// inside an outer try/catch and would otherwise have mislabeled a push crash as an ordinary Apple
// lookup failure (CLASSIFICATION TRAP, same shape as google-play-reviews-scraper/c4405). The other
// 6 sites have no wrapper at all, so an unguarded throw there would crash the whole process before
// RUN_SUMMARY/the status message/the webhook ever ran -- NEW c4394a roster, Class A.
let pushCrashError = null;
async function pushResult(item) {
  if (isPPE) {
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
    return !r.eventChargeLimitReached && pushed < maxResults;
  }
  await Actor.pushData(item); pushed += 1; // non-PPE run (e.g. developer test): no charging
  return pushed < maxResults;
}

// got-scraping does NOT throw on 4xx, and Apple's error bodies parse as three different kinds of
// nonsense (all measured live 2026-09-21 with the storefront code "uk", which is not a storefront):
//   - lookup/search: 400 with VALID JSON `{"errorMessage":"Invalid value(s) for key(s): [country]"}`
//     and no `results` key, so it parsed fine and read downstream as "nothing found";
//   - the itunes.apple.com RSS feeds: 400 with an EMPTY body -> raw `Unexpected end of JSON input`;
//   - a malformed storefront segment (e.g. "USA"): 404 HTML -> `Unexpected token '<'`.
// So the customer's own typo surfaced as an empty result or a JSON stack trace. Check the status
// before parsing and say what is actually wrong. Same defect class as the 0.1.43 Shopify fix.
const storefrontOf = (url) => url.match(/[?&]country=([^&]*)/)?.[1] ?? url.match(/itunes\.apple\.com\/([^/]+)\/rss/)?.[1] ?? null;

// got's own `retry` only covers a fixed errorCodes list that excludes the connection-establishment
// faults (ERR_HTTP2_ERROR / HPE_INVALID_CONSTANT) measured live on this got-scraping version in
// cycle 616 — about 1 in 4 fresh connections. Without an outer retry a single blip is indistinct
// from "Apple has nothing": a reviews page throws and the caller records `failed`, an episode
// lookup drops that whole show, and a direct RSS feed url is abandoned entirely. Every case leaves
// the run SUCCEEDED with a smaller dataset than the buyer paid to query. Retry connection-level
// throws before believing them. Only exceptions reach here — an HTTP 4xx/5xx is a returned
// response (throwHttpErrors is off by default in got-scraping) and is handled by getJson below,
// so a genuine "bad storefront code" 400 still fails on the first attempt instead of looping.
// That does NOT mean a 5xx gets one shot: measured 2026-11-22 (cycle 3556) against a local server
// that 504s twice then 200s, got-scraping's OWN `retry` still fires on the retryable status codes
// even with throwHttpErrors off — 3 server hits, final statusCode 200. This matters because
// `rss.marketingtools.apple.com` 504s on cold-cache requests for VALID limits (observed twice this
// cycle at limit=100, both succeeding on the next call), and that transient is absorbed before
// getJson ever sees it. The absorption is budget-gated though: `retryLimit` below goes to 0 once
// `left` drops under ~2x the per-request timeout, so a late-run cold-cache 504 does surface.
// got applies `timeout.request` PER ATTEMPT, so `retry.limit: 2` at 30s was worth up to 90s in a
// single call across this function's own 3 outer attempts — far more than the TIME_BUDGET_MARGIN_MS
// the between-request timeBudgetOk() checks leave, which is how one real external run TIMED-OUT
// (google-news-scraper, cycle 712; same copied pattern here). Clamp the per-attempt timeout and
// got's own retry count to what's actually left, so no single call can outlive the run.
const MIN_REQUEST_MS = 3000; // below this a request is not worth starting; stop instead
const requestWithRetry = async (url, opts = {}) => {
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const left = remainingMs();
    if (left <= MIN_REQUEST_MS) {
      timeBudgetExceeded = true;
      throw lastErr ?? new Error('run time budget exhausted before the request could be made');
    }
    const wantedMs = opts.timeout?.request ?? 30000;
    const wantedRetries = opts.retry?.limit ?? 2;
    const perRequest = Math.max(MIN_REQUEST_MS, Math.min(wantedMs, left));
    const retryLimit = Math.max(0, Math.min(wantedRetries, Math.floor(left / perRequest) - 1));
    try {
      return await gotScraping({
        url, ...opts,
        timeout: { ...(opts.timeout ?? {}), request: perRequest }, retry: { ...(opts.retry ?? {}), limit: retryLimit },
      });
    } catch (e) {
      lastErr = e;
      if (attempt < 3 && remainingMs() > MIN_REQUEST_MS) {
        log.warning(`${url}: attempt ${attempt}/3 failed (${e.message}) — retrying.`);
        await new Promise((r) => setTimeout(r, Math.min(attempt * 1000, Math.max(0, remainingMs() - MIN_REQUEST_MS))));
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
    throw new Error(`Apple returned HTTP ${resp.statusCode}${detail ? ` (${detail})` : ''}.${hint}`);
  }
  try {
    return JSON.parse(resp.body);
  } catch {
    throw new Error(`Apple returned HTTP ${resp.statusCode} with a body that is not JSON (${resp.body ? `starts with ${JSON.stringify(String(resp.body).slice(0, 60))}` : 'empty body'}).`);
  }
};

// Apple's review RSS is served by shards that disagree: for a given id the SAME url returns
// 50 reviews under one header fingerprint and an empty feed under another (see
// app-store-reviews-scraper / LEARNINGS cycle 8 — same endpoint, same behaviour for podcasts).
// So on an empty feed we retry the request under other fingerprints before believing there are
// no reviews. The lookup/search endpoints do NOT need this and are left as plain requests.
const RSS_VARIANTS = [
  {},
  { headers: { 'user-agent': 'curl/8.5.0' } },
  { headerGeneratorOptions: { browsers: ['firefox'], devices: ['desktop'], operatingSystems: ['windows'] } },
  { headerGeneratorOptions: { browsers: ['safari'], devices: ['mobile'], operatingSystems: ['ios'] } },
];
let preferredVariant = 0; // the fingerprint that last worked; tried first to keep requests at 1/page
// Apple serves the customer-review RSS 50 entries to a page. A FULL last page followed by nothing
// is the calibration-free tell that Apple truncated the feed rather than the show running out of
// reviews — a show that really runs out ends on a PARTIAL page. Used by the feedCeiling check in
// scrapeReviews. Deliberately NOT a ratio against any declared review/rating count: ratings
// outnumber written reviews 5-20x, so any such threshold would be guesswork (h255).
const RSS_PAGE_SIZE = 50;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// A full pass over the fingerprints. Every variant is requested back-to-back, so this only
// defeats the shard disagreement above — not a transient (stale edge cache, or a rate-limited
// IP answered 200-with-an-empty-feed) that is the same for all four within the same second.
async function fetchEntriesOnce(url, rotate) {
  const order = rotate
    ? [preferredVariant, ...RSS_VARIANTS.keys()].filter((v, i, a) => a.indexOf(v) === i)
    : [preferredVariant]; // mid-pagination an empty feed just means "no more reviews"
  let lastError = null;
  for (const i of order) {
    try {
      let entries = (await getJson(url, RSS_VARIANTS[i])).feed?.entry ?? [];
      if (!Array.isArray(entries)) entries = [entries];
      if (entries.length) { preferredVariant = i; return entries; }
    } catch (e) { lastError = e; }
  }
  if (lastError) throw lastError;
  return [];
}
// An empty FIRST page decides the whole podcast's result and is reported to the buyer as
// "Apple has no reviews for this show", so it has to be re-confirmed over time before it is
// believed — a single empty-but-valid 200 is not evidence of no data (see shopify-products-scraper
// build 0.1.40 / LEARNINGS cycle 483 for the same defect shape). Later pages are left alone:
// running out there is legitimate.
const EMPTY_RECONFIRM_DELAYS_MS = [2000, 4000];
async function fetchEntries(url, firstPage = true) {
  let entries = await fetchEntriesOnce(url, firstPage);
  if (entries.length || !firstPage) return entries;
  for (const [i, delay] of EMPTY_RECONFIRM_DELAYS_MS.entries()) {
    if (remainingMs() <= MIN_REQUEST_MS) { timeBudgetExceeded = true; break; }
    log.warning(`Apple's review feed came back empty on the first page — re-checking in ${delay / 1000}s (attempt ${i + 2}/${EMPTY_RECONFIRM_DELAYS_MS.length + 1}) before reporting no reviews.`);
    await sleep(Math.max(0, Math.min(delay, remainingMs() - MIN_REQUEST_MS)));
    entries = await fetchEntriesOnce(url, true);
    if (entries.length) return entries;
  }
  return [];
}

const lbl = (o) => (o && typeof o === 'object' && 'label' in o ? o.label : o ?? null);
// Apple Podcasts URLs and App Store URLs share the /id<digits> shape, so does a bare ID.
// Publisher/artist URLs (…/artist/the-new-york-times/121664449) have no "id" prefix, just a
// trailing numeric segment — checked last so it never overrides the "id<digits>" show-URL match.
// GOTCHA (found cycle 401, adding direct-RSS-feed support): that trailing-numeric-segment
// fallback used to run on ANY string, so a non-Apple feed URL with a numeric path segment (e.g.
// https://feeds.npr.org/500005/podcast.xml) was silently misread as Apple ID 500005 instead of
// being treated as a feed URL. It's gated to apple.com hosts now.
const parseId = (s) => (s.match(/id(\d{6,})/)?.[1] || s.match(/^\d{6,}$/)?.[0] || (/apple\.com/i.test(s) ? s.match(/\/(\d{6,})(?:[/?]|$)/)?.[1] : null) || null);

function podcastRow(p) {
  return {
    type: 'podcast',
    collectionId: p.collectionId ?? null,
    podcastName: p.collectionName ?? p.trackName ?? null,
    artistName: p.artistName ?? null,
    podcastUrl: p.collectionViewUrl ?? p.trackViewUrl ?? null,
    feedUrl: p.feedUrl ?? null,
    primaryGenre: p.primaryGenreName ?? null,
    genres: p.genres?.map?.((g) => (typeof g === 'string' ? g : g.name)) ?? null,
    episodeCount: p.trackCount ?? null,
    latestReleaseDate: p.releaseDate ?? null,
    explicit: p.collectionExplicitness === 'explicit' || p.trackExplicitness === 'explicit',
    contentAdvisoryRating: p.contentAdvisoryRating ?? null,
    artworkUrl: p.artworkUrl600 ?? p.artworkUrl100 ?? null,
    country: p.country ?? null,
  };
}

function episodeRow(e, info) {
  return {
    type: 'episode',
    collectionId: e.collectionId ?? null,
    podcastName: e.collectionName ?? null,
    episodeId: e.trackId ?? null,
    title: e.trackName ?? null,
    episodeNumber: e.episodeNumber ?? null,
    seasonNumber: e.seasonNumber ?? null,
    releaseDate: e.releaseDate ?? null,
    durationMs: e.trackTimeMillis ?? null,
    durationMinutes: e.trackTimeMillis ? Math.round(e.trackTimeMillis / 60000) : null,
    description: e.description ?? null,
    shortDescription: e.shortDescription ?? null,
    episodeUrl: e.episodeUrl ?? null, // direct audio file
    episodeFileExtension: e.episodeFileExtension ?? null,
    episodeContentType: e.episodeContentType ?? null,
    episodeGuid: e.episodeGuid ?? null,
    explicit: e.contentAdvisoryRating === 'Explicit',
    artworkUrl: e.artworkUrl600 ?? e.artworkUrl160 ?? null,
    episodePageUrl: e.trackViewUrl ?? null,
    feedUrl: e.feedUrl ?? null,
    episodeType: null,
    showNotesHtml: null,
    audioFileSize: null,
    keywords: null,
    transcriptUrl: null,
    chaptersUrl: null,
    source: 'itunes',
    ...(info || {}),
  };
}

// itunes:explicit is "yes"/"no" in the spec but "true"/"false"/"explicit"/"clean" all appear in
// real feeds. Returns null (not false) when the tag is absent, so a missing per-episode tag can
// fall back to the show-level one instead of silently reading as "not explicit" — see the
// channelExplicit argument of rssEpisodeRow.
function parseItunesExplicit(s) {
  const t = String(s || '').trim().toLowerCase();
  if (!t) return null;
  return ['yes', 'true', 'explicit'].includes(t);
}

// itunes:duration is "HH:MM:SS", "MM:SS", or bare seconds — all three appear in real feeds.
function parseItunesDuration(s) {
  const t = String(s || '').trim();
  if (!t) return null;
  if (/^\d+$/.test(t)) return Number(t) * 1000;
  const parts = t.split(':').map(Number);
  if (!parts.length || parts.some(Number.isNaN)) return null;
  return parts.reduce((secs, p) => secs * 60 + p, 0) * 1000;
}

// Built from a show's own RSS 2.0 / Podcast-namespace feed (useRssForFullArchive), not Apple's
// lookup API — this is the only way to get episodes beyond Apple's ~200-episode cap, plus fields
// Apple's JSON never exposes at all (episodeType, full HTML show notes, file size, transcript).
function rssEpisodeRow($, el, collectionId, info, channelExplicit = null) {
  const $el = $(el);
  const itemExplicit = parseItunesExplicit($el.find('itunes\\:explicit').text());
  if (itemExplicit == null) rssItemsWithoutExplicit += 1;
  const enclosure = $el.find('enclosure');
  const episodeUrl = enclosure.attr('url')?.split('?')[0] || enclosure.attr('url') || null;
  const durationMs = parseItunesDuration($el.find('itunes\\:duration').text());
  const pubDateRaw = $el.find('pubDate').text().trim();
  const releaseDate = pubDateRaw ? new Date(pubDateRaw) : null;
  return {
    type: 'episode',
    collectionId,
    podcastName: info?.podcastName ?? null,
    episodeId: null,
    title: $el.find('title').text().trim() || null,
    episodeNumber: $el.find('itunes\\:episode').text().trim() || null,
    seasonNumber: $el.find('itunes\\:season').text().trim() || null,
    releaseDate: releaseDate && !Number.isNaN(releaseDate.getTime()) ? releaseDate.toISOString() : null,
    durationMs,
    durationMinutes: durationMs ? Math.round(durationMs / 60000) : null,
    description: $el.find('description').text().trim() || null,
    shortDescription: $el.find('itunes\\:subtitle').text().trim() || null,
    episodeUrl: enclosure.attr('url') || null,
    episodeFileExtension: episodeUrl ? (episodeUrl.split('.').pop() || null) : null,
    episodeContentType: enclosure.attr('type') || null,
    episodeGuid: $el.find('guid').text().trim() || null,
    explicit: itemExplicit ?? channelExplicit ?? false,
    artworkUrl: $el.find('itunes\\:image').attr('href') || info?.artworkUrl || null,
    episodePageUrl: $el.find('link').text().trim() || null,
    feedUrl: info?.feedUrl ?? null,
    episodeType: $el.find('itunes\\:episodeType').text().trim() || null,
    showNotesHtml: $el.find('content\\:encoded').text().trim() || $el.find('description').text().trim() || null,
    audioFileSize: Number(enclosure.attr('length')) || null,
    keywords: $el.find('itunes\\:keywords').text().trim() || null,
    transcriptUrl: $el.find('podcast\\:transcript').attr('url') || null,
    chaptersUrl: $el.find('podcast\\:chapters').attr('url') || null,
    source: 'rss',
  };
}

async function scrapeRssFeed(feedUrl, collectionId, info) {
  const res = await requestWithRetry(feedUrl);
  const $ = cheerio.load(res.body, { xml: true });
  const channelExplicit = parseItunesExplicit($('channel').first().find('> itunes\\:explicit').first().text());
  return $('item').map((_, el) => rssEpisodeRow($, el, collectionId, info, channelExplicit)).get();
}

function reviewPassesFilters(item) {
  if (minRating != null && item.rating < minRating) return false;
  if (maxRating != null && item.rating > maxRating) return false;
  if (keyword && !`${item.title || ''} ${item.content || ''}`.normalize('NFC').toLowerCase().includes(keyword)) return false;
  return true;
}

// Apple's episode lookup only ever returns the most recent `maxEpisodesPerPodcast` (hard cap
// 200) episodes — these filters narrow *within* that recent window, they cannot reach further
// back into a show's archive than Apple already handed us. Documented in the README/schema.
// Split out of episodePassesFilters so a zero-row archive walk can tell "the date window missed
// the whole feed" apart from "the window matched, a non-date filter removed everything" — the two
// have opposite remedies and the warning used to blame the window for both (h-cycle 1548).
function episodeInDateWindow(e) {
  if (!minReleaseDate && !maxReleaseDate) return true;
  const d = e.releaseDate ? new Date(e.releaseDate) : null;
  if (!d || Number.isNaN(d.getTime())) return false;
  if (minReleaseDate && d < minReleaseDate) return false;
  if (maxReleaseDate && d > maxReleaseDate) return false;
  return true;
}

function episodePassesFilters(e) {
  if (!episodeInDateWindow(e)) return false;
  // Apple's own lookup API omits trackTimeMillis for a large, seemingly random share of
  // episodes regardless of actual length (measured ~50% null on a real 20-episode sample,
  // full-length flagship episodes included, not just short ones) — so an unknown duration is
  // NOT treated as "short" here. Filtering nulls out would silently drop about half of a show's
  // real full-length episodes under the "exclude trailers" feature. Unknown durations are kept
  // and reported once via a status message instead.
  if (minDurationSeconds != null && e.durationMs != null && e.durationMs < minDurationSeconds * 1000) return false;
  if (explicitFilter === 'clean' && e.explicit) return false;
  if (explicitFilter === 'explicitOnly' && !e.explicit) return false;
  return true;
}

// Podcast-level metadata attached to every episode/review row when includePodcastInfo is on.
const infoCache = new Map();
async function getPodcastInfo(id) {
  if (!includePodcastInfo) return null;
  if (infoCache.has(id)) return infoCache.get(id);
  let info = null;
  try {
    const p = (await getJson(`https://itunes.apple.com/lookup?id=${id}&country=${country}`)).results?.[0];
    if (p) {
      info = {
        podcastName: p.collectionName ?? p.trackName ?? null,
        artistName: p.artistName ?? null,
        podcastUrl: p.collectionViewUrl ?? p.trackViewUrl ?? null,
        feedUrl: p.feedUrl ?? null,
        primaryGenre: p.primaryGenreName ?? null,
        episodeCount: p.trackCount ?? null,
      };
    }
  } catch (e) { log.debug(`lookup failed for ${id}: ${e.message}`); }
  infoCache.set(id, info);
  return info;
}

// Needed for useRssForFullArchive when includePodcastInfo is off, since the feed URL still has
// to come from somewhere — getPodcastInfo already carries it when podcast info is on. Also
// carries trackCount off the same response (no extra request) for the declared-vs-delivered
// check in scrapeEpisodes, since includePodcastInfo:false means `info` is null there too.
const feedUrlCache = new Map();
async function getFeedUrlOnly(id) {
  if (feedUrlCache.has(id)) return feedUrlCache.get(id);
  let result = { feedUrl: null, trackCount: null };
  try {
    const r = (await getJson(`https://itunes.apple.com/lookup?id=${id}&country=${country}`)).results?.[0];
    result = { feedUrl: r?.feedUrl ?? null, trackCount: r?.trackCount ?? null };
  } catch (e) { log.debug(`Feed URL lookup failed for ${id}: ${e.message}`); }
  feedUrlCache.set(id, result);
  return result;
}

// `floorKey` identifies the podcast this batch belongs to for the watch-mode date floor: the
// Apple show id, or the feed URL for a show pasted in as a raw RSS link (which has no id, so all
// of them would otherwise share one floor).
// `wholeFeed` says the rows are a show's ENTIRE RSS archive, already fetched and parsed in one
// request. There the maxEpisodesPerPodcast cap counts episodes KEPT, not episodes walked: nothing
// is saved by stopping the walk early (the items are already in memory), and counting scanned rows
// silently defeated the whole point of useRssForFullArchive — a date window older than the N
// most-recent episodes returned 0 rows even though the feed held the matches (measured on the Lex
// Fridman feed, 2026-09-25: a 2020-01..2020-06 window gave 0 rows at the default cap of 100 and 8
// rows at 600). Apple's lookup path keeps scan semantics, because there the cap IS the API's
// `limit` — those episodes were never fetched and cannot be reached by walking further.
async function pushEpisodeRows(rows, floorKey, wholeFeed = false) {
  let got = 0;
  let kept = 0;
  const floor = watchMode && !seeding ? floorFor(floorKey) : null;
  const floorMs = floor ? Date.parse(floor) : NaN;
  let oldestScanned = null; // measured BEFORE the filters: a scanned-then-discarded episode still
  // proves the walk reached that date, and the filter set is part of the watch fingerprint anyway.
  let newestScanned = null;
  let inWindow = 0; // rows the date window itself accepted, whatever the other filters then did
  for (const row of rows) {
    if (!keepGoing || (wholeFeed ? kept : got) >= perPodcastEpisodes) break;
    got += 1;
    const releasedMs = row.releaseDate ? Date.parse(row.releaseDate) : NaN;
    if (!Number.isNaN(releasedMs) && (oldestScanned == null || releasedMs < oldestScanned)) oldestScanned = releasedMs;
    if (!Number.isNaN(releasedMs) && (newestScanned == null || releasedMs > newestScanned)) newestScanned = releasedMs;
    if (minDurationSeconds != null && row.durationMs == null) unknownDurationKept += 1;
    if (episodeInDateWindow(row)) inWindow += 1;
    if (!episodePassesFilters(row)) continue;
    kept += 1;
    if (watchMode) {
      // `floorKey` (not a hardcoded 'feed' literal) as the fallback: it already carries the show's
      // feed URL for a raw-RSS podcast (no Apple id), matching pairFloors' own disambiguation.
      // Two different RSS-only shows both fall back to the SAME 'feed' literal otherwise, so a
      // genuinely new episode on show B silently reads as "already delivered" whenever its guid
      // happens to collide with one already seen on show A (real risk: cheap/DIY feed generators
      // often guid by sequential per-show number, e.g. "1", "2" — not globally unique). Measured
      // live 2026-09-28: two synthetic feeds sharing guid "ep1" collapsed into one seenIds entry at
      // baseline, then show B's real, later-published second episode (different title/date/guid
      // reused) was dropped with 0 pushed/charged and no warning.
      const watchId = `${row.collectionId ?? floorKey}:${row.episodeId ?? row.episodeGuid ?? row.title ?? ''}`;
      if (seeding) { watchSeen.add(watchId); continue; } // baseline: record, never push/charge
      // Older than the deepest point the baseline reached => it already existed then, whatever the
      // baseline managed to record. Not new, so not pushed and not charged. An episode with no
      // usable date is left to the seen-id test rather than guessed at.
      if (!Number.isNaN(floorMs) && !Number.isNaN(releasedMs) && releasedMs < floorMs) { floorSkipped += 1; continue; }
      if (watchSeen.has(watchId)) { watchSkipped += 1; continue; } // already delivered under this label
      const beforePush = pushed;
      keepGoing = await pushResult({ ...row, scrapedAt: new Date().toISOString() });
      if (pushed > beforePush) watchSeen.add(watchId); // only record if actually pushed/charged, not if budget was exhausted
      continue;
    }
    keepGoing = await pushResult({ ...row, scrapedAt: new Date().toISOString() });
  }
  // A whole-archive walk that kept nothing is the one case where the customer can act on the
  // answer: the feed's real coverage is now known exactly, so name it instead of leaving them to
  // guess whether the show, the storefront or the window is wrong. Which filter to blame matters —
  // blaming the date window when the window matched and `minDurationSeconds`/`explicitFilter` did
  // the excluding sends the buyer to widen a window that is already wide enough (reproduced live
  // 2026-10-11 on the Lex Fridman feed: a 2000-01-01..2030-01-01 window plus explicitOnly printed
  // "none fell inside the requested window … widen the window to 2018-08-26..2026-09-17", advice
  // that is a no-op since the requested window already contains that range).
  if (wholeFeed && kept === 0 && got > 0 && episodeFiltersSet.length && oldestScanned != null) {
    const coverage = `The feed itself covers ${new Date(oldestScanned).toISOString().slice(0, 10)} `
      + `to ${new Date(newestScanned).toISOString().slice(0, 10)}`;
    archiveFilteredIds.push(String(floorKey));
    if (nonDateEpisodeFiltersSet.length && (inWindow > 0 || !dateEpisodeFiltersSet.length)) {
      archiveFilteredIdsDateExonerated.add(String(floorKey));
      log.warning(
        `Walked all ${got} episode(s) in this show's RSS archive and your `
        + `${nonDateEpisodeFiltersSet.join(' / ')} filter(s) removed every one of them`
        + `${dateEpisodeFiltersSet.length ? ` — ${inWindow} of them DID fall inside your minReleaseDate/maxReleaseDate window, so widening the date window will not help` : ''}`
        + `. ${coverage}. Relax the filter(s) above instead. This is the show's own published archive, not a scrape limit.`,
      );
    } else {
      log.warning(
        `Walked all ${got} episode(s) in this show's RSS archive and none fell inside the requested `
        + `minReleaseDate/maxReleaseDate window. ${coverage} `
        + `— widen the window to that range. This is the show's own published archive, not a scrape limit.`,
      );
    }
  }
  // Committed only for a podcast the baseline actually walked; one it never reached keeps the
  // run-wide `seedFloor` instead, which is the weaker (later) of the two and suppresses more.
  if (watchMode && seeding && oldestScanned != null) {
    pairFloors.set(floorKey, new Date(oldestScanned).toISOString());
  }
  return { got, oldestMs: oldestScanned, newestMs: newestScanned };
}

// Trending-Episodes chart support. The chart feed itself carries only name/artist/artwork/url,
// so each entry is enriched from Apple's lookup API. The episode ID is NOT independently
// addressable there (verified live cycle 424: lookup?id=<episodeId> returns resultCount 0, with
// or without entity=podcastEpisode) — the only way in is to look up the parent SHOW and match on
// trackId. One request per show, cached, because a single show can hold several chart slots
// (The Daily held #1 and #8 on the 2026-09-17 US chart).
const showEpisodesCache = new Map();
async function getShowEpisodeBundle(showId) {
  if (showEpisodesCache.has(showId)) return showEpisodesCache.get(showId);
  const bundle = { info: null, episodes: new Map() };
  try {
    const url = `https://itunes.apple.com/lookup?id=${showId}&country=${country}&entity=podcastEpisode&limit=200`;
    const results = (await getJson(url)).results ?? [];
    const show = results.find((r) => r.wrapperType === 'track' && r.kind === 'podcast') ?? null;
    if (show && includePodcastInfo) {
      bundle.info = {
        podcastName: show.collectionName ?? show.trackName ?? null,
        artistName: show.artistName ?? null,
        podcastUrl: show.collectionViewUrl ?? show.trackViewUrl ?? null,
        feedUrl: show.feedUrl ?? null,
        primaryGenre: show.primaryGenreName ?? null,
        episodeCount: show.trackCount ?? null,
      };
    }
    for (const r of results) {
      if (r.wrapperType === 'podcastEpisode' && r.trackId != null) bundle.episodes.set(String(r.trackId), r);
    }
  } catch (e) { log.debug(`Episode lookup failed for chart show ${showId}: ${e.message}`); }
  showEpisodesCache.set(showId, bundle);
  return bundle;
}

// `declaredCount` is the show's own trackCount — what Apple SAYS it has. `delivered` is what we
// actually got back before any user filter runs. Comparing the two (not hardcoding 200) is the
// only test that works across sources, since delivered counts are sampled per-show, not a fixed
// ceiling (apple-podcasts-episode-archive-is-not-there, cycle 1864: The Daily's trackCount is
// 2752 but its lookup response holds only 44 rows, its RSS feed only 66).
// Lookup path: `requestedLimit` is the `limit=` value we actually sent Apple. If the caller
// explicitly asked for fewer than both that and the declared count, and got exactly what they
// asked for, that is the caller's own choice, not a surprise — stay quiet. Any other shortfall
// (including landing exactly on Apple's 200 hard cap when more episodes are declared) is worth
// naming, because the caller now has a number to act on that they didn't have before.
function warnIfTruncated(id, declaredCount, delivered, requestedLimit, wholeFeed) {
  if (declaredCount == null || delivered >= declaredCount) return;
  if (wholeFeed) {
    log.warning(
      `Podcast ${id}: Apple reports ${declaredCount} episode(s) (trackCount), but this show's own `
      + `RSS feed only has ${delivered} <item> entries. This is the edge of what is public for this `
      + `show (publishers often trim their own feed) — "useRssForFullArchive" is already on, there `
      + `is nothing further to enable.`,
    );
    return;
  }
  const callerChoseFewer = requestedLimit < 200 && delivered === requestedLimit && requestedLimit < declaredCount;
  if (callerChoseFewer) return;
  log.warning(
    `Podcast ${id}: Apple reports ${declaredCount} episode(s) (trackCount), but the lookup API only `
    + `delivered ${delivered}. Apple's lookup caps at 200 and can silently sample even fewer than `
    + `that for some shows. Turn on "useRssForFullArchive" to reach further back, though a `
    + `publisher's own RSS feed is not guaranteed to be complete either (one real show delivered `
    + `only 66 of its 2,752 declared episodes via RSS) — this is the edge of what Apple makes `
    + `public, not a bug.`,
  );
}

async function scrapeEpisodes(id) {
  const info = includePodcastInfo ? await getPodcastInfo(id) : null;
  let rows = null;
  let fromWholeFeed = false;
  let declaredCount = info?.episodeCount ?? null;
  if (rssFullArchive) {
    let feedUrl = info?.feedUrl ?? null;
    if (feedUrl == null) {
      const r = await getFeedUrlOnly(id);
      feedUrl = r.feedUrl;
      if (declaredCount == null) declaredCount = r.trackCount;
    }
    if (feedUrl) {
      try { rows = await scrapeRssFeed(feedUrl, Number(id), info ?? { feedUrl }); fromWholeFeed = true; }
      catch (e) { log.warning(`RSS full-archive fetch failed for podcast ${id} (${feedUrl}): ${e.message} — falling back to Apple's lookup API (max 200 episodes).`); }
    } else {
      log.warning(`No RSS feed URL found for podcast ${id} — falling back to Apple's lookup API (max 200 episodes).`);
    }
  }
  let requestedLimit = null;
  if (rows == null) {
    // One call returns the podcast record plus up to `limit` most recent episodes (hard cap 200).
    requestedLimit = Math.min(perPodcastEpisodes, 200);
    const url = `https://itunes.apple.com/lookup?id=${id}&country=${country}&entity=podcastEpisode&limit=${requestedLimit}`;
    let results = [];
    try { results = (await getJson(url)).results ?? []; }
    catch (e) { log.warning(`Episode lookup failed for ${id}: ${e.message}`); return { got: 0, failed: true }; }
    if (declaredCount == null) declaredCount = results.find((r) => r.wrapperType === 'track')?.trackCount ?? null;
    rows = results.filter((r) => r.wrapperType === 'podcastEpisode').map((e) => episodeRow(e, info));
  }
  warnIfTruncated(id, declaredCount, rows.length, requestedLimit, fromWholeFeed);
  const { got, oldestMs, newestMs } = await pushEpisodeRows(rows, String(id), fromWholeFeed);
  return { got, failed: false, wholeFeed: fromWholeFeed, declaredCount, oldestMs, newestMs };
}

// Podcast shows without an Apple presence (or with one the caller didn't bother looking up) can
// still be scraped by pasting the RSS feed URL directly into "podcasts" — the feed is the only
// source of truth needed for episodes, so no Apple lookup happens at all. Only dataType
// "episodes" is supported this way: reviews/charts/search/publisher all require an Apple ID.
async function scrapeEpisodesFromFeed(feedUrl) {
  let $;
  try {
    const res = await requestWithRetry(feedUrl);
    $ = cheerio.load(res.body, { xml: true });
  } catch (e) {
    log.warning(`Could not fetch RSS feed "${feedUrl}": ${e.message}`);
    return { got: 0, failed: true };
  }
  const channel = $('channel').first();
  const info = includePodcastInfo ? {
    podcastName: channel.find('> title').first().text().trim() || null,
    artistName: channel.find('itunes\\:author').first().text().trim() || null,
    podcastUrl: channel.find('> link').first().text().trim() || null,
    feedUrl,
    primaryGenre: null,
    episodeCount: null,
    artworkUrl: channel.find('itunes\\:image').attr('href') || null,
  } : null;
  const channelExplicit = parseItunesExplicit(channel.find('> itunes\\:explicit').first().text());
  const rows = $('item').map((_, el) => rssEpisodeRow($, el, null, info, channelExplicit)).get();
  const { got, oldestMs, newestMs } = await pushEpisodeRows(rows, `feed:${feedUrl}`, true);
  return { got, failed: false, oldestMs, newestMs };
}

async function scrapeReviews(id) {
  const info = await getPodcastInfo(id);
  let got = 0;
  let filteredOut = 0;
  let failed = false; // a fetch that threw is NOT evidence that Apple has no reviews
  let pageError = false; // the walk ended on a thrown request, so its shape proves nothing
  // True when the buyer's own cap cut a page short, i.e. the run stopped wanting more before
  // Apple stopped serving. Distinguishes "raise maxReviewsPerPodcast" from "Apple has no page N+1".
  let capBrokeMidPage = false;
  let lastServedPage = 0; // the deepest page Apple actually answered with reviews
  let lastPageFull = false; // ...and whether that page came back FULL (see RSS_PAGE_SIZE)
  for (let page = 1; page <= 10 && got < perPodcastReviews && keepGoing; page++) {
    if (!timeBudgetOk()) { log.warning('Approaching the run timeout — stopping early and returning what has been collected so far.'); keepGoing = false; break; }
    let entries = [];
    try {
      const url = `https://itunes.apple.com/${country}/rss/customerreviews/id=${id}/sortBy=${sort}/page=${page}/json`;
      entries = await fetchEntries(url, got === 0);
    } catch (e) { log.warning(`review page ${page} failed for ${id}: ${e.message}`); failed = got === 0; pageError = true; break; }
    if (!entries.length) break;
    lastServedPage = page;
    lastPageFull = entries.length >= RSS_PAGE_SIZE;
    for (const e of entries) {
      if (got >= perPodcastReviews) { capBrokeMidPage = true; break; }
      const item = {
        type: 'review',
        collectionId: Number(id),
        reviewId: lbl(e.id),
        title: lbl(e.title),
        content: lbl(e.content),
        rating: Number(lbl(e['im:rating'])) || null,
        author: lbl(e.author?.name),
        authorUrl: lbl(e.author?.uri),
        updatedAt: lbl(e.updated),
        voteSum: Number(lbl(e['im:voteSum'])) || 0,
        voteCount: Number(lbl(e['im:voteCount'])) || 0,
        country,
        ...(info || {}),
        scrapedAt: new Date().toISOString(),
      };
      got += 1;
      if (!reviewPassesFilters(item)) { filteredOut += 1; continue; }
      keepGoing = await pushResult(item);
      if (!keepGoing) break;
    }
  }
  const capReached = got >= perPodcastReviews;
  // Apple stops serving this feed LONG before its documented 10-page/500-review depth, and as of
  // 2026-09-22 that is the common case on the sibling app-store feed (same endpoint family,
  // measured that day: a populated page 1 for only 6 of 36 app/storefront pairs, and an empty
  // page 2 onwards for every pair that answered). When it quits mid-walk the loop just breaks on
  // the empty page with `capReached` false, `failed` false and `filteredOut` 0 — every reporting
  // bucket below is skipped and a show with 40k reviews delivering ~100 rows reads exactly like a
  // show that only has 100. Same consequence for the buyer as a hard ceiling: those reviews exist,
  // and NO input value reaches them, so this carries no "raise maxReviewsPerPodcast" advice.
  const feedCeiling = lastPageFull && !capReached && keepGoing && !capBrokeMidPage && !pageError;
  return { got, filteredOut, capReached, failed, feedCeiling, feedStopPage: feedCeiling ? lastServedPage : null };
}

// ---- resolve targets -------------------------------------------------------
const ids = [];
const seenIds = new Set();
const addId = (id) => { if (id && !seenIds.has(id)) { seenIds.add(id); ids.push(id); } };
// A string that isn't an Apple Podcasts URL/ID but does look like a URL is treated as a direct
// RSS feed link (verified live cycle 401: competitors' `rssFeeds`-style input is a real, requested
// feature for shows not indexed by Apple, or when the caller already has the feed URL in hand).
const rawFeeds = [];
const seenFeeds = new Set();
// Entries that are neither a parseable id/URL nor a bare URL (a show NAME, a typo, a malformed
// link) — tracked so a mixed list doesn't silently drop them the way steam-reviews-scraper's
// `apps` did (fixed cycle 2336): one other valid entry was enough to keep this path from ever
// reaching a status-message branch at all.
const unparsedPodcasts = [];
for (const p of podcasts) {
  const id = parseId(p);
  if (id) { addId(id); continue; }
  if (/^https?:\/\//i.test(p)) { if (!seenFeeds.has(p)) { seenFeeds.add(p); rawFeeds.push(p); } }
  else {
    unparsedPodcasts.push(p);
    log.warning(`Cannot parse a podcast ID from "${p}" — use an Apple Podcasts URL (…/id1434243584), the numeric ID, or a direct RSS feed URL.`);
  }
}
if (rawFeeds.length && dataType !== 'episodes') {
  log.warning(`${rawFeeds.length} direct RSS feed URL(s) given, but "What to scrape" is "${dataType}" — a raw feed only contains episode data, so direct feed URLs are only usable with dataType "episodes". Skipping: ${rawFeeds.slice(0, 3).join(', ')}${rawFeeds.length > 3 ? ', …' : ''}`);
  rawFeeds.length = 0;
}
// Shared across every branch below (no internal ';' — both cause lists this feeds join on '; ')
// so the wording can't drift apart between the zero-row, partial-success and watch-mode paths.
const unparsedCause = unparsedPodcasts.length
  ? `no podcast ID could be parsed from ${unparsedPodcasts.length} "podcasts" entr${unparsedPodcasts.length === 1 ? 'y' : 'ies'}: ${unparsedPodcasts.map((p) => `"${p}"`).join(', ')} — those entries were skipped, and "podcasts" takes an Apple Podcasts URL/ID or a direct RSS feed URL, so show NAMES belong in "searchTerms"`
  : null;

// Sources a BASELINE run could not read because the request to Apple broke (h289). Populated only
// while `seeding`, because only a seed run commits a record that later runs trust as "these already
// existed"; an incremental run's failures are already reported in `failedIds` and cost nobody money.
const seedErrors = [];
const searchHits = [];
const emptySearches = [];
for (const term of searchTerms) {
  if (!keepGoing) break;
  if (!timeBudgetOk()) { log.warning('Approaching the run timeout — stopping early and returning what has been collected so far.'); break; }
  try {
    const url = `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&media=podcast&country=${country}&limit=${searchLimit}`;
    const results = (await getJson(url)).results ?? [];
    if (!results.length) { emptySearches.push(term); log.warning(`Search "${term}" returned no podcasts in storefront "${country}".`); continue; }
    log.info(`Search "${term}": ${results.length} podcasts.`);
    for (const p of results) { searchHits.push({ term, p }); addId(String(p.collectionId)); }
  } catch (e) {
    log.warning(`Search "${term}" failed: ${e.message}`);
    // Worst case for a baseline: the term resolves to NO ids at all, so every podcast behind it is
    // silently absent from the record rather than merely shallow in it.
    if (seeding) seedErrors.push(`search "${term}"`);
  }
}

// ---- run -------------------------------------------------------------------
const emptyIds = [];
const failedIds = []; // sources that returned nothing because the request broke, not because they are empty
const depthCapped = [];
const feedCeilingIds = []; // Apple's review feed quit mid-walk after a FULL page (see scrapeReviews)
const windowFilteredIds = []; // episodes: Apple's own lookup API window (not RSS) fetched rows but the filters removed all of them
const archiveFilteredIds = []; // episodes: the WHOLE RSS archive was walked and the filters removed all of it
// Subset of archiveFilteredIds where the date window was proven NOT at fault (it matched rows,
// or wasn't even set) — mirrors the log.warning split at pushEpisodeRows so the buyer-facing
// status message doesn't re-introduce the false date-window attribution h1548 fixed in the log.
const archiveFilteredIdsDateExonerated = new Set();
// Per-source completeness record for dataType "episodes", the machine-readable counterpart to
// warnIfTruncated()'s log line (raised by a dev.to reader, cycle 1980: a log line is not readable
// by a program consuming the dataset). One entry per requested id/feed; written to RUN_SUMMARY below.
const episodeSources = [];
// Declared before the loop (not just for the final status message) because the loop itself needs
// it to tell "every episode filtered out" apart from "nothing to filter" while scraping each id.
// Kept split by kind because a zero-row archive walk has to name the filter that actually did the
// excluding: the date window and the rest have opposite remedies (widen the window vs relax the
// others), so a single combined list cannot carry correct advice.
const nonDateEpisodeFiltersSet = [
  explicitFilter !== 'all' ? `explicitFilter ("${explicitFilter}")` : null,
  minDurationSeconds != null ? `minDurationSeconds (${minDurationSeconds})` : null,
].filter(Boolean);
const dateEpisodeFiltersSet = [
  input.minReleaseDate ? `minReleaseDate (${input.minReleaseDate})` : null,
  input.maxReleaseDate ? `maxReleaseDate (${input.maxReleaseDate})` : null,
].filter(Boolean);
const episodeFiltersSet = [...nonDateEpisodeFiltersSet, ...dateEpisodeFiltersSet];
if (dataType === 'charts') {
  // Rank comes from array order in all cases.
  const url = chartGenre
    ? `https://itunes.apple.com/${country}/rss/toppodcasts/limit=${chartCount}/genre=${CHART_GENRE_IDS[chartGenre]}/json`
    : `https://rss.marketingtools.apple.com/api/v2/${country}/podcasts/top/${chartCount}/${chartType === 'episodes' ? 'podcast-episodes' : 'podcasts'}.json`;
  let results = [];
  try {
    if (chartGenre) {
      const entries = (await getJson(url)).feed?.entry ?? [];
      // Normalize the older endpoint's Atom-ish shape to the same {id, name, artistName, url,
      // genres, contentAdvisoryRating, artworkUrl100} shape the marketingtools endpoint returns,
      // so the rest of this loop (including the includePodcastInfo lookup) is untouched below.
      results = entries.map((e) => ({
        id: e.id?.attributes?.['im:id'] ?? null,
        name: e['im:name']?.label ?? null,
        artistName: e['im:artist']?.label ?? null,
        url: e.link?.attributes?.href ?? null,
        genres: e.category?.attributes?.label ? [{ name: e.category.attributes.label }] : [],
        contentAdvisoryRating: null,
        artworkUrl100: e['im:image']?.[e['im:image'].length - 1]?.label ?? null,
      }));
    } else {
      results = (await getJson(url)).feed?.results ?? [];
    }
  } catch (e) {
    const msg = e instanceof SyntaxError
      ? `storefront "${country}" is not a valid Apple Podcasts country code (Apple returned an HTML error page, not chart data) — use a 2-letter code like "us", "gb", "de".`
      : `Chart fetch failed for storefront "${country}": ${e.message}`;
    log.warning(msg);
  }
  for (let i = 0; i < results.length; i++) {
    if (!keepGoing) break;
    if (!timeBudgetOk()) { log.warning('Approaching the run timeout — stopping early and returning what has been collected so far.'); break; }
    const r = results[i];
    const chartRank = i + 1;
    if (chartType === 'episodes') {
      // Chart entry URLs look like …/podcast/<slug>/id<showId>?i=<episodeId>.
      const showId = r.url?.match(/\/id(\d{6,})/)?.[1] ?? null;
      const episodeId = r.url?.match(/[?&]i=(\d+)/)?.[1] ?? null;
      const bundle = showId ? await getShowEpisodeBundle(showId) : { info: null, episodes: new Map() };
      const hit = episodeId ? bundle.episodes.get(episodeId) : null;
      // Apple-exclusive shows (e.g. "Apple News Today", feedUrl null) expose NO episodes through
      // the lookup API at all, so a chart slot can't always be enriched — measured 19/20 enriched
      // on the 2026-09-17 US chart. The unenriched entry is still emitted, with the same key
      // rectangle and the chart's own name/artwork/page URL, so chart ranks never have holes.
      // Keep the key rectangle identical whether or not the lookup succeeded: when podcast info
      // is on but the show wasn't in the index, every info key is still present (null), with
      // artistName filled from the chart entry, which always carries it.
      const fallbackInfo = includePodcastInfo
        ? (bundle.info ?? { podcastName: null, artistName: r.artistName ?? null, podcastUrl: null, feedUrl: null, primaryGenre: null, episodeCount: null })
        : null;
      const row = hit ? episodeRow(hit, bundle.info) : {
        ...episodeRow({}, fallbackInfo),
        collectionId: showId ? Number(showId) : null,
        episodeId: episodeId ? Number(episodeId) : null,
        title: r.name ?? null,
        artworkUrl: r.artworkUrl100 ?? null,
        episodePageUrl: r.url ?? null,
        source: 'chart',
      };
      if (!hit) unenrichedChartEntries += 1;
      // Same filters as a normal episode run, applied before charging so nobody pays for rows
      // they asked to exclude. Ranks can therefore have gaps — documented in the README.
      if (minDurationSeconds != null && row.durationMs == null) unknownDurationKept += 1;
      if (!episodePassesFilters(row)) continue;
      keepGoing = await pushResult({ ...row, chartRank, scrapedAt: new Date().toISOString() });
      continue;
    }
    let full = null;
    if (includePodcastInfo) {
      try { full = (await getJson(`https://itunes.apple.com/lookup?id=${r.id}&country=${country}`)).results?.[0] ?? null; }
      catch (e) { log.debug(`lookup failed for chart entry ${r.id}: ${e.message}`); }
    }
    const row = full ? podcastRow(full) : {
      type: 'podcast',
      collectionId: Number(r.id) || null,
      podcastName: r.name ?? null,
      artistName: r.artistName ?? null,
      podcastUrl: r.url ?? null,
      feedUrl: null,
      primaryGenre: r.genres?.[0]?.name ?? null,
      genres: r.genres?.map?.((g) => g.name) ?? null,
      episodeCount: null,
      latestReleaseDate: null,
      explicit: r.contentAdvisoryRating === 'Explict' || r.contentAdvisoryRating === 'Explicit',
      contentAdvisoryRating: r.contentAdvisoryRating ?? null,
      artworkUrl: r.artworkUrl100 ?? null,
      country,
    };
    keepGoing = await pushResult({ ...row, chartRank, scrapedAt: new Date().toISOString() });
  }
  if (!results.length) emptyIds.push(country);
} else if (dataType === 'podcasts') {
  // Search results already carry the full podcast record; explicit IDs need one lookup each.
  const pushedFromSearch = new Set();
  let dupSearchHits = 0;
  for (const { term, p } of searchHits) {
    if (!keepGoing) break;
    const id = String(p.collectionId);
    // Different search terms can legitimately return the same show (e.g. "joe rogan" and "jre" both
    // match The Joe Rogan Experience, collectionId 360084272 — verified live). Without this check
    // every overlapping term re-pushed and re-charged the same show once per term it matched.
    if (pushedFromSearch.has(id)) { dupSearchHits += 1; continue; }
    pushedFromSearch.add(id);
    keepGoing = await pushResult({ ...podcastRow(p), searchTerm: term, scrapedAt: new Date().toISOString() });
  }
  if (dupSearchHits > 0) {
    log.info(`${dupSearchHits} search result(s) matched a show already returned by an earlier search term — kept once, under the first term that matched.`);
  }
  for (const id of ids) {
    if (!keepGoing) break;
    if (!timeBudgetOk()) { log.warning('Approaching the run timeout — stopping early and returning what has been collected so far.'); break; }
    if (pushedFromSearch.has(id)) continue;
    try {
      const p = (await getJson(`https://itunes.apple.com/lookup?id=${id}&country=${country}`)).results?.[0];
      if (!p) { emptyIds.push(id); log.warning(`No podcast found for ID ${id} in storefront "${country}".`); continue; }
      keepGoing = await pushResult({ ...podcastRow(p), scrapedAt: new Date().toISOString() });
    } catch (e) { log.warning(`Lookup failed for ${id}: ${e.message}`); }
  }
} else if (dataType === 'publisher') {
  // One lookup per publisher/artist ID returns every podcast they publish (no per-show ID needed).
  for (const id of ids) {
    if (!keepGoing) break;
    if (!timeBudgetOk()) { log.warning('Approaching the run timeout — stopping early and returning what has been collected so far.'); break; }
    try {
      const url = `https://itunes.apple.com/lookup?id=${id}&country=${country}&entity=podcast&limit=${maxPodcastsPerPublisher}`;
      const results = (await getJson(url)).results ?? [];
      const shows = results.filter((r) => r.wrapperType === 'track' && r.kind === 'podcast');
      if (!shows.length) {
        emptyIds.push(id);
        log.warning(`No podcasts found for publisher ID ${id} in storefront "${country}" — check this is an Apple Podcasts artist/publisher ID, not a show ID.`);
        continue;
      }
      // A true publisher/artist ID lives in a different Apple ID namespace than any of their
      // shows' own collectionIds, so a result set of exactly one show whose collectionId equals
      // the queried id is not "a publisher with one show" — it's Apple's lookup API falling back
      // to returning the show itself because this id was never a publisher id at all (verified
      // live: a show's own collectionId passed as a publisher id under entity=podcast returns
      // resultCount 1, that same show; a real single-show publisher's distinct artistId does not
      // coincide with their show's collectionId, e.g. Joe Budden artistId 1535844019 vs his show's
      // collectionId 1535809341). Silently proceeding would charge for and deliver one row that
      // looks like a complete publisher catalog but is really just the buyer's show ID echoed back.
      if (shows.length === 1 && String(shows[0].collectionId) === String(id)) {
        log.warning(`Publisher ID ${id} returned exactly one podcast whose own collectionId is ${id} — this looks like a show ID, not a publisher/artist ID (a real publisher's artist ID is a different number than any of their shows' collectionIds). Proceeding with the one match, but double-check this wasn't meant to be dataType "podcasts" or "episodes" instead.`);
      }
      for (const p of shows) {
        if (!keepGoing) break;
        keepGoing = await pushResult({ ...podcastRow(p), publisherId: Number(id), scrapedAt: new Date().toISOString() });
      }
    } catch (e) { log.warning(`Publisher lookup failed for ${id}: ${e.message}`); }
  }
} else {
  for (const id of ids) {
    if (!keepGoing) break;
    if (!timeBudgetOk()) { log.warning('Approaching the run timeout — stopping early and returning what has been collected so far.'); break; }
    const before = pushed;
    let got;
    let failed;
    let wholeFeed = false;
    let declaredCount = null;
    let oldestMs = null;
    let newestMs = null;
    if (dataType === 'reviews') {
      const r = await scrapeReviews(id);
      got = r.got;
      failed = r.failed;
      if (r.capReached && r.filteredOut > 0) {
        log.warning(
          `Podcast ${id}: scanned the maxReviewsPerPodcast limit of ${perPodcastReviews} review(s) and ${r.filteredOut} of them `
          + `were excluded by the minRating/maxRating/keyword filter. The cap counts reviews scanned, before filtering`
          + `${depthAtCeiling ? MAX_DEPTH_HINT : ' — raise maxReviewsPerPodcast to search deeper'}.`,
        );
        depthCapped.push(id);
      }
      if (r.feedCeiling) {
        feedCeilingIds.push(id);
        log.warning(
          `Podcast ${id}: Apple's public review feed stopped serving at page ${r.feedStopPage} after a FULL page, so this `
          + `show returned ${r.got} review(s) rather than the ${perPodcastReviews} you asked for. Older reviews exist but `
          + `Apple does not expose them here, and no "maxReviewsPerPodcast" value can reach them — try another "country" `
          + `storefront for wider coverage.`,
        );
      }
    } else {
      ({ got, failed, wholeFeed, declaredCount, oldestMs, newestMs } = await scrapeEpisodes(id));
    }
    log.info(`${id}: ${got} ${dataType} fetched, ${pushed - before} kept after filters.`);
    if (dataType === 'episodes' && !failed) {
      episodeSources.push({
        id,
        source: wholeFeed ? 'rss' : 'itunes',
        declaredCount,
        delivered: got,
        // `null` (not false) when declaredCount itself is unknown — "complete" is an unanswerable
        // question without a number to compare against, not a "no".
        complete: declaredCount == null ? null : got >= declaredCount,
        dateFrom: oldestMs != null ? new Date(oldestMs).toISOString() : null,
        dateTo: newestMs != null ? new Date(newestMs).toISOString() : null,
      });
    }
    // Zero rows because the request itself failed is a DIFFERENT answer from zero rows because
    // Apple has nothing, and must never be reported as the latter (LEARNINGS cycle 484).
    if (got === 0 && failed) {
      failedIds.push(id);
      if (seeding) seedErrors.push(`podcast ${id}`);
      log.warning(`Could not read ${dataType} for podcast ${id} from Apple — the request failed (see the warning above), so this is NOT evidence that Apple has no ${dataType} for this show. Re-run it.`);
    } else if (got === 0) {
      emptyIds.push(id);
      log.warning(dataType === 'reviews'
        ? `Apple's review feed for podcast ${id} in storefront "${country}" came back empty on ${EMPTY_RECONFIRM_DELAYS_MS.length + 1} separate attempts across ${RSS_VARIANTS.length} request fingerprints, so this is Apple's data rather than a scrape failure — try another "country", or check the ID is an Apple Podcasts ID.`
        : `Apple returned no episodes for podcast ${id} in storefront "${country}" — check the ID is an Apple Podcasts ID and that the show is available in that storefront.`);
    } else if (dataType === 'episodes' && !wholeFeed && pushed === before && episodeFiltersSet.length) {
      // Apple's plain lookup API (not RSS) only ever hands back the show's most recent
      // `perPodcastEpisodes` (hard cap 200) episodes — a date/duration/explicit filter outside
      // that recent window finds nothing to keep, yet `got` is nonzero (Apple did answer), so this
      // must not fall into the `emptyIds`/`failedIds` reporting below or it reads as "no such
      // podcast"/"request failed" when the real answer is "your filter excluded every episode this
      // endpoint could reach". Live-confirmed 2026-09-29: id1434243584 (Lex Fridman, 500+ episodes)
      // with minReleaseDate/maxReleaseDate=2019-01 fetched 100 episodes, kept 0, and the status
      // message read "no valid podcast IDs could be parsed from your input" — flatly wrong, since a
      // valid id was parsed and 100 real episodes were fetched under it.
      windowFilteredIds.push(id);
      log.warning(
        `Podcast ${id}: Apple's lookup API returned ${got} episode(s) (its own most-recent-episode `
        + `window, capped at ${Math.min(perPodcastEpisodes, 200)}) and your ${episodeFiltersSet.join(' / ')} filter(s) `
        + `removed all of them. This endpoint cannot reach further back than that window — turn on `
        + `"useRssForFullArchive" to search the show's full archive instead.`,
      );
    }
  }
  if (dataType === 'episodes') {
    for (const feedUrl of rawFeeds) {
      if (!keepGoing) break;
      if (!timeBudgetOk()) { log.warning('Approaching the run timeout — stopping early and returning what has been collected so far.'); break; }
      const before = pushed;
      const { got, failed, oldestMs, newestMs } = await scrapeEpisodesFromFeed(feedUrl);
      log.info(`${feedUrl}: ${got} episodes fetched, ${pushed - before} kept after filters.`);
      if (got === 0 && failed) {
        failedIds.push(feedUrl);
        if (seeding) seedErrors.push(`feed ${feedUrl}`);
        log.warning(`Could not fetch RSS feed "${feedUrl}" (see the warning above) — that is a fetch failure, not evidence that the feed has no episodes. Re-run it.`);
      } else if (got === 0) {
        emptyIds.push(feedUrl);
        log.warning(`RSS feed "${feedUrl}" was fetched successfully but contains no <item> episodes — check it's a valid podcast RSS feed URL.`);
      }
      if (!failed) {
        // A direct feed URL carries no Apple trackCount to compare against — `declaredCount` is
        // always null here, same as a podcast lookup that never resolved one (see RUN_SUMMARY).
        episodeSources.push({
          id: feedUrl,
          source: 'feed',
          declaredCount: null,
          delivered: got,
          complete: null,
          dateFrom: oldestMs != null ? new Date(oldestMs).toISOString() : null,
          dateTo: newestMs != null ? new Date(newestMs).toISOString() : null,
        });
      }
    }
  }
}

if (unknownDurationKept > 0) {
  log.warning(`minDurationSeconds is set: ${unknownDurationKept} episode(s) had no duration in Apple's own data and were kept rather than dropped, since an unknown duration is not evidence of a short episode.`);
}
if (rssItemsWithoutExplicit > 0 && explicitFilter !== 'all') {
  log.warning(`explicitFilter is set while "useRssForFullArchive" is on: ${rssItemsWithoutExplicit} episode(s) carried no per-episode <itunes:explicit> tag, so the show-level flag from the feed was used (or false when the feed has none). A feed's own flag can disagree with Apple's Store rating for the same episode — if this run returned fewer rows than expected, turn "useRssForFullArchive" off to filter on Apple's rating instead.`);
}
if (unenrichedChartEntries > 0) {
  log.warning(`${unenrichedChartEntries} chart entry/entries could not be enriched from Apple's lookup API (typically Apple-exclusive or subscriber-only shows, which expose no episode list). They are still in the dataset with chartRank, title and episodePageUrl, and source "chart" instead of "itunes".`);
}
log.info(`Done. Pushed ${pushed} ${dataType === 'podcasts' || dataType === 'publisher' ? 'podcasts' : dataType}.`);
// h289: a baseline that an upstream failure cut short must not be committed. Unlike the rest of the
// fleet this Actor is NOT wide open to the classic over-charge — the per-podcast date floor above
// (cycle 637) already treats everything older than the seed run as pre-existing for a podcast the
// baseline never reached, so a failed podcast's back catalogue stays unbilled. Two holes survive it,
// and this gate closes both: (1) an episode Apple returns with no parseable releaseDate slips past
// the floor entirely and would be delivered and charged as "new", and (2) a seed run that failed to
// read half its input still reported `seeded`, so the buyer was told a baseline exists for podcasts
// it never saw. A seed pushes and charges nothing, so failing costs only a re-run. Time-budget
// truncation is deliberately NOT a seed error: that is exactly what the floor was built for, and
// failing there would make a large input impossible to baseline at all.
// h289 continued: this used to call Actor.fail() right here, which (like every Actor.fail() call)
// exits the process immediately -- so a failed baseline never reached the RUN_SUMMARY write or the
// webhookUrl POST below, and a buyer relying only on the webhook was never told this run existed.
// Hoisted per the c3928a recipe: build the fail message but hold the actual Actor.fail() call until
// after the webhook block, so the failure still gets a webhook POST like every other outcome.
let willFailMessage = null;
let failErrorMessage = null;
if (watchMode && seedErrors.length) {
  await releaseWatchLock();
  failErrorMessage = seedErrors.join(', ');
  willFailMessage = clampStatusMessage(
    `Baseline run for watch label "${echoCap(watchLabel)}" could not read ${seedErrors.length} source(s) from `
    + `Apple: ${echoCap(seedErrors.join(', '), 300)}.`,
    ' The baseline was NOT saved — saving it would record those podcasts as already-seen when they were never '
    + 'read, and you could be charged later for episodes that already exist today. Nothing was returned or '
    + 'charged for this run; re-run it on the same watch label to seed again.',
  );
} else if (watchMode) {
  await saveWatchRecord(seeding ? 'seeded' : 'incremental');
  await releaseWatchLock();
}
const timeBudgetNote = timeBudgetExceeded
  ? ' Stopped early: approaching the run time limit — reduce the number of podcasts/searchTerms or maxEpisodesPerPodcast/maxReviewsPerPodcast to get a complete run.'
  : '';
const emptySourceLabel = (list) => (list.some((x) => /^https?:\/\//i.test(x))
  ? `no episodes found for: ${list.join(', ')}`
  : `Apple returned nothing for: ${list.join(', ')} in storefront "${country}"`);
// Apple's mid-walk feed ceiling, said in the status message rather than only in the log. Phrased
// deliberately WITHOUT a "raise maxReviewsPerPodcast" suggestion: unlike the cap-while-filtering
// case below, this shortfall cannot be undone from the input, so the honest advice is another
// storefront. Appended rather than a branch of its own so it never displaces an emptier report.
const ceilingNote = feedCeilingIds.length
  ? ' Apple\'s public review feed stopped serving mid-walk (a full page followed by nothing) for podcast(s):'
    + ` ${feedCeilingIds.join(', ')}`
    + ' — these shows have older reviews Apple does not expose here, and no "maxReviewsPerPodcast" value can reach them.'
    + ` Try another storefront in "country" for wider coverage.`
  : '';

// Episodes older than the depth the baseline run reached: pre-existing, so deliberately not
// delivered and not charged. Said out loud, because the alternative reading of a smaller-than-
// expected watch result is "the Actor missed episodes".
const floorNote = floorSkipped > 0
  ? ` ${floorSkipped} older episode(s) that already existed when the baseline ran were skipped and not charged`
    + ' (the baseline did not reach that far back into the archive; they are not new).'
  : '';
if (floorSkipped > 0) log.info(floorNote.trim());

// WATCH_KEEP record-cap eviction (h285): empty unless something was actually dropped this run, so
// it never taints the common case where the baseline comfortably fits under the cap. `saveWatchRecord()`
// above already set baselineTruncated/baselineTruncatedTotal before this point.
const evictionSuffix = watchMode && baselineTruncated > 0
  ? ` WARNING: the watch baseline hit its ${WATCH_KEEP}-episode cap and ${baselineTruncated} oldest episode `
    + `id(s) were dropped (${baselineTruncatedTotal} dropped over the life of this label) — they will be `
    + 're-delivered and re-charged as "new" on a future run. Narrow the input to keep the baseline under the cap.'
  : '';

let statusMsg;
if (willFailMessage !== null) {
  // Skip the whole cascade below: it assumes a baseline that was actually saved, and this run's
  // baseline was deliberately NOT saved (see the h289 comment above). lastStatusMessage was already
  // set by clampStatusMessage when willFailMessage was built, which is what the webhook payload reads.
} else if (pushCrashError !== null) {
  // Same skip-the-cascade reasoning as the willFailMessage branch above: every cause bucket below
  // (failedIds/emptyIds/depthCapped/...) describes a clean walk that merely found or filtered
  // nothing, and would misreport an already-charged, now-lost row as one of those instead of what
  // it actually is. pushCrashError can never coexist with willFailMessage -- the only path that
  // sets the latter (watch-seed) never calls pushResult() at all (see the `if (seeding) { ...;
  // continue; }` guard above pushEpisodeRows' own pushResult call). Set directly, not via
  // clampStatusMessage: this site's own slice is 1000 chars wide, not the helper's 500.
  lastStatusMessage = pushCrashError.slice(0, 1000);
} else if (watchMode && seeding) {
  // Same NOTE on the seed run: this message's "run it again later to get only what's new" promise is
  // exactly what a maxReleaseDate bound makes impossible, and the seed is the run the buyer watches.
  statusMsg = `Baseline run for watch label "${watchLabel}": ${watchSeen.size} existing episode(s) recorded, 0 rows returned, 0 charged. Run it again later to get only what's new.${timeBudgetNote}${evictionSuffix}`
    + (watchDeadDateBound
      ? ` NOTE: as configured it will never find anything new — "maxReleaseDate" (${input.maxReleaseDate}) excludes everything published after this baseline. Drop it (see the warnings in the log).`
      : '')
    + (unparsedCause ? ` NOTE: ${unparsedCause}.` : '');
} else if (watchMode && pushed === 0) {
  // The NOTE (1556 rule): a permanently blind monitor must not masquerade as a healthy quiet run.
  statusMsg = `Nothing new for watch label "${watchLabel}" since its last run — all ${watchSkipped} matching episode(s) had already been delivered.${floorNote}${timeBudgetNote}${evictionSuffix}`
    + (watchDeadDateBound
      ? ` NOTE: this run can never report a new episode while "maxReleaseDate" (${input.maxReleaseDate}) is set — it is an upper bound on release date, and anything published since the baseline is newer than that. Drop it (see the warnings in the log).`
      : '')
    + (unparsedCause ? ` NOTE: ${unparsedCause}.` : '');
} else if (watchMode) {
  statusMsg = `Watch label "${watchLabel}": ${pushed} new episode(s) since the last run (${watchSkipped} already-delivered episode(s) skipped, not charged).${floorNote}${timeBudgetNote}${evictionSuffix}`
    + (unparsedCause ? ` NOTE: ${unparsedCause}.` : '');
} else if (pushed === 0 && timeBudgetExceeded) {
  statusMsg = `No results before the run approached its time limit.${timeBudgetNote}`;
} else if (pushed === 0) {
  // Every bucket below is populated independently (per-id loop lines 1082-1181 for
  // failedIds/emptyIds/depthCapped/windowFilteredIds, per-term at line 935 for emptySearches,
  // line 737 for archiveFilteredIds), so a multi-id/multi-term run can trip 2+ at once — name all
  // of them instead of only the first match (h1593 cascade-hides-independent-cause class).
  const causes = [];
  if (failedIds.length) causes.push(`the request to Apple failed for: ${failedIds.join(', ')} — that is a fetch failure, not proof there is no data. Re-run it`);
  if (emptyIds.length) causes.push(emptySourceLabel(emptyIds));
  if (emptySearches.length) causes.push(`your search terms matched no podcasts in storefront "${country}": ${emptySearches.join(', ')}`);
  if (depthCapped.length) causes.push(`maxReviewsPerPodcast (${perPodcastReviews}) was hit before any review passed your minRating/maxRating/keyword filter for: ${depthCapped.join(', ')}${depthAtCeiling ? MAX_DEPTH_HINT : ' — raise maxReviewsPerPodcast to search deeper'}`);
  if (windowFilteredIds.length) causes.push(`Apple's lookup API only returned each show's recent episode window for: ${windowFilteredIds.join(', ')}, and your ${episodeFiltersSet.join(' / ')} filter(s) removed all of them — turn on "useRssForFullArchive" to search the full archive instead`);
  // The full RSS archive WAS walked and the filters emptied it. Without this branch the chain
  // fell through to "no valid podcast IDs could be parsed from your input", which is flatly wrong
  // (a valid id was parsed and the show's entire archive was fetched under it) — the same class
  // of wrong answer the lookup-path branch above fixed, which never covered the RSS path.
  // Reproduced live 2026-10-11 before the fix.
  // Split by the same date-exoneration test as the per-podcast log.warning above: a podcast
  // where the date window was proven not at fault must not have minReleaseDate/maxReleaseDate
  // named here too, since that falsely tells the buyer widening the window could help (h2545,
  // live-reproduced: explicitOnly + an already-wide window named the window anyway).
  const archiveFilteredExonerated = archiveFilteredIds.filter((id) => archiveFilteredIdsDateExonerated.has(id));
  const archiveFilteredNotExonerated = archiveFilteredIds.filter((id) => !archiveFilteredIdsDateExonerated.has(id));
  if (archiveFilteredExonerated.length) causes.push(`your ${nonDateEpisodeFiltersSet.join(' / ')} filter(s) removed every episode in the full RSS archive of: ${archiveFilteredExonerated.join(', ')} — the log confirms the date window matched and names each feed's real date coverage; relax the non-date filter(s) instead`);
  if (archiveFilteredNotExonerated.length) causes.push(`your ${episodeFiltersSet.join(' / ')} filter(s) removed every episode in the full RSS archive of: ${archiveFilteredNotExonerated.join(', ')} — the log names each feed's real date coverage; relax the filter(s) to match it`);
  if (dataType === 'reviews' && (keyword || minRating != null || maxRating != null)) causes.push('every review Apple returned was removed by your minRating/maxRating/keyword filters');
  if (dataType === 'charts' && chartType === 'episodes' && episodeFiltersSet.length) causes.push(`every entry on the Trending Episodes chart for storefront "${country}" was removed by your ${episodeFiltersSet.join(' / ')} filter(s)`);
  // Only added when another source existed (ids/rawFeeds/searchTerms) — an ALL-unparseable
  // "podcasts" list with no searchTerms must keep falling through to the default message below,
  // byte-identical to before this fix (same guard steam-reviews-scraper's h988 regression needed).
  if (unparsedCause && (ids.length || rawFeeds.length || searchTerms.length)) causes.push(unparsedCause);
  const why = causes.length ? causes.join('; ') : 'no valid podcast IDs could be parsed from your input';
  statusMsg = `No results — ${why}. See the log for details.`;
} else {
  // Same independent-causes shape as the pushed===0 branch above, for a partially-successful run:
  // depthCapped/windowFilteredIds/emptyIds/failedIds are each populated per-id in the same shared
  // loop, so more than one can be true on a single multi-id run.
  const pushCauses = [];
  if (depthCapped.length) pushCauses.push(`maxReviewsPerPodcast (${perPodcastReviews}) was hit while filtering: ${depthCapped.join(', ')} — some matching reviews may sit deeper in the feed${depthAtCeiling ? MAX_DEPTH_HINT : '; raise maxReviewsPerPodcast to search further'}`);
  if (windowFilteredIds.length) pushCauses.push(`Apple's lookup API returned only its recent-episode window for: ${windowFilteredIds.join(', ')}, and your ${episodeFiltersSet.join(' / ')} filter(s) removed everything in it for those show(s) — turn on "useRssForFullArchive" to search their full archive`);
  if (emptyIds.length) pushCauses.push(emptySourceLabel(emptyIds));
  if (failedIds.length) pushCauses.push(`the request to Apple failed for: ${failedIds.join(', ')} — re-run to get those`);
  if (unparsedCause) pushCauses.push(unparsedCause);
  // These three are approximations baked into already-pushed rows, not reasons the count is
  // short — a log.warning alone left them invisible on a SUCCEEDED run with a normal-looking
  // row count (found c2462). Folded in here, not the pushed===0 branch above, since they never
  // explain a shortfall.
  if (unknownDurationKept > 0) pushCauses.push(`${unknownDurationKept} episode(s) had no duration data from Apple and were kept despite "minDurationSeconds" being set, since an unknown duration is not evidence of a short episode`);
  if (rssItemsWithoutExplicit > 0 && explicitFilter !== 'all') pushCauses.push(`${rssItemsWithoutExplicit} episode(s) from the RSS feed carried no per-episode explicit tag and used the show-level flag instead (see "explicitFilter" in the FAQ)`);
  if (unenrichedChartEntries > 0) pushCauses.push(`${unenrichedChartEntries} chart entry/entries could not be enriched from Apple's lookup API and are included with only chart fields (no episode/show details)`);
  if (pushCauses.length || timeBudgetExceeded) {
    statusMsg = `Pushed ${pushed} results.${pushCauses.length ? ` ${pushCauses.join('; ')}.` : ''}${timeBudgetNote}`;
  } else if (ceilingNote) {
    // A run that nothing else had to report, EXCEPT that Apple's own feed ceiling cut it short.
    // Previously this case set no status message at all and a run returning 100 of a show's 40k
    // reviews read exactly like one that exhausted a 100-review show (h250/h255/h257 class).
    statusMsg = `Pushed ${pushed} results.${timeBudgetNote}`;
  }
}
if (statusMsg) {
  // Direct assignment, not clampStatusMessage: this site uses its own wider 1000-char slice rather
  // than the helper's 500-char word-boundary clamp (see the lastStatusMessage comment up top), so it
  // sets the captured value itself instead of routing through the helper.
  lastStatusMessage = (statusMsg + ceilingNote).slice(0, 1000);
  await Actor.setStatusMessage(lastStatusMessage);
}

// Machine-readable counterpart to warnIfTruncated()'s log line (a dev.to reader pointed out,
// cycle 1980, that a log line is not readable by a program consuming the dataset): per-source
// declaredCount/delivered/date-bounds, readable via GET
// /v2/actor-runs/<runId>/key-value-store/records/RUN_SUMMARY without parsing the log. `null`
// (not false) when a source's declaredCount was never known (e.g. a direct RSS feed URL has no
// Apple trackCount to compare against) — "complete" is unanswerable there, not "no".
const episodesComplete = episodeSources.length === 0 ? null
  : episodeSources.some((s) => s.complete === false) ? false
  : episodeSources.some((s) => s.complete === null) ? null
  : true;
if (dataType === 'episodes' || dataType === 'charts') {
  // Widened from episodes-only (c2462/c2463): a charts run can also carry
  // unenrichedChartEntries/unknownDurationKept (chartType "episodes" shares the same per-episode
  // filter/duration code path, see line ~1231), and until now had no RUN_SUMMARY at all — a
  // log.warning was the ONLY place those facts appeared, invisible on a SUCCEEDED run. The
  // per-source fields below stay episodes-only: charts has no "podcasts"/ids/rawFeeds notion to
  // report sources for.
  await Actor.setValue('RUN_SUMMARY', {
    finishedAt: new Date().toISOString(),
    pushed,
    sourcesRequested: dataType === 'episodes' ? ids.length + rawFeeds.length : null,
    unparsedPodcasts: dataType === 'episodes' ? unparsedPodcasts : null,
    complete: dataType === 'episodes' ? episodesComplete : null,
    sources: dataType === 'episodes' ? episodeSources : null,
    unknownDurationKept,
    rssItemsWithoutExplicit,
    unenrichedChartEntries,
    // Machine-readable counterpart to the pushCrashError status message below -- null on every
    // normal run, the charge/no-reversal detail on the rare run a dataset write threw mid-walk.
    pushCrashError,
  });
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
    dataType,
    pushed,
    watchLabel: watchMode ? watchLabel : null,
    watchSeeding: watchMode ? seeding : null,
    watchSkippedCount: watchMode && !seeding ? watchSkipped : null,
    baselineTruncated: watchMode ? baselineTruncated : null,
    baselineTruncatedTotal: watchMode ? baselineTruncatedTotal : null,
    // true = this watch is structurally unable to ever report a new episode (see c1564 above).
    watchDeadDateBound: watchMode ? watchDeadDateBound : null,
    episodesComplete: dataType === 'episodes' ? episodesComplete : null,
    episodeSources: dataType === 'episodes' ? episodeSources : null,
    // Run outcome, not the walk-level "some request errored" signal the fields above already cover
    // (episodesComplete can be false on a SUCCEEDED run that merely got truncated). failed/errorMessage
    // are only ever set by the hoisted watch-seed-failure path or a mid-walk push crash above (every
    // other Actor.fail() site in this file fires before any of this code runs, so it never reaches
    // the webhook at all; the two are mutually exclusive, see the pushCrashError comment above).
    failed: willFailMessage !== null || pushCrashError !== null,
    errorMessage: pushCrashError ?? (willFailMessage !== null ? failErrorMessage : null),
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

if (willFailMessage !== null) await Actor.fail(willFailMessage);
else if (pushCrashError !== null) await Actor.fail(pushCrashError);
await Actor.exit();
