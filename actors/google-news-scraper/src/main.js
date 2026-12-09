import { Actor, log } from 'apify';
import { gotScraping } from 'got-scraping';
import * as cheerio from 'cheerio';
import { makeArticleFetcher } from './article.js';

await Actor.init();
// Heavy inputs (many queries x maxItemsPerQuery, decodeUrls/fetchArticleBody on) process articles
// strictly sequentially, so a run can approach the platform timeout with real work still queued.
// Getting hard-killed there returns nothing to the customer even though partial results already
// exist in the dataset. Stop proactively with a safety margin and flush what's collected instead.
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
let queries = (input.queries ?? []).map((q) => String(q).trim()).filter(Boolean);
const rssUrls = (input.rssUrls ?? []).map((u) => String(u).trim()).filter(Boolean);
// The 8 headline sections Google News shows in its own nav, plus 12 sub-section codes that the
// same `/rss/headlines/section/topic/<CODE>` endpoint serves but Google never links directly.
// All 20 verified live on the platform (cycle 832): each returns a distinct, genuinely on-topic
// feed, and a made-up code returns an empty feed rather than falling back to Top Stories, so a
// non-empty response is real evidence the section exists. Codes that sound plausible but return
// nothing — TV, NFL, NBA, BASEBALL, TENNIS, GOLF, MOBILE, GAMING, SPACE, ENVIRONMENT, CLIMATE,
// CRIME, WEATHER, MEDICINE, NUTRITION, TRAVEL, FOOD, FASHION, ENERGY, MARKETS, FINANCE, BOOKS,
// STARTUPS, TELEVISION, VIDEO_GAMES — were probed and are NOT sections; don't re-add them.
const VALID_TOPICS = [
  'WORLD', 'NATION', 'BUSINESS', 'TECHNOLOGY', 'ENTERTAINMENT', 'SCIENCE', 'SPORTS', 'HEALTH',
  'POLITICS', 'ECONOMY', 'REAL_ESTATE', 'JOBS', 'EDUCATION', 'AUTOS',
  'MOVIES', 'MUSIC', 'CELEBRITIES', 'ARTS', 'SOCCER', 'BASKETBALL',
];
const rawTopics = (input.topics ?? []).map((t) => String(t).trim().toUpperCase()).filter(Boolean);
const topics = rawTopics.filter((t) => VALID_TOPICS.includes(t));
const badTopics = rawTopics.filter((t) => !VALID_TOPICS.includes(t));
// Silently dropping an unknown topic used to make a typo look like "Google has no news today".
if (badTopics.length) log.warning(`Ignoring unsupported topic(s) ${badTopics.join(', ')} — use one of: ${VALID_TOPICS.join(', ')}. For any other section, pass its feed URL in "Custom RSS feed URLs" instead, or use "Topic by hashed code" below. For local news by city, "Topic by hashed code" won't work (Local news has no RSS feed) — use the geo feed news.google.com/rss/headlines/section/geo/<CITY> in "Custom RSS feed URLs" instead.`);
// Every Google News section — including the ~tens of thousands of niche/local/story-cluster pages
// that have no named code at all, like a single company's "Full Coverage" page — has a URL of the
// form news.google.com/topics/<HASH>. Accept either the full URL (any of its path shapes, e.g. the
// .../topics/<HASH>/sections/<SECTION> drill-down) or a bare copy-pasted hash, and extract the hash.
// Verified live (cycle 1798): news.google.com/rss/topics/<HASH>?hl=..&gl=..&ceid=.. returns a normal
// item feed for a real hash copied from a browser URL bar — same endpoint shape as the named-topic
// feed above, just addressed by hash instead of by one of our 20 hardcoded codes.
// Cycle 3796: the /sections/<SECTION> half is CAPTURED, not dropped. It used to be silently
// discarded, which served (and charged for) the PARENT feed while the buyer believed they had
// asked for the sub-section -- measured live 2026-11-27 on Technology -> Artificial intelligence:
// /rss/topics/<P>/sections/<S> is HTTP 200 and titled "Technology - Artificial intelligence"
// against the parent's "Technology - Latest", sharing only 2 of 63 article links. Since line ~517
// interpolates this capture straight into /rss/topics/<...>, keeping the suffix makes the
// drill-down work for real rather than merely warning about it.
const TOPIC_HASH_RE = /\/topics\/([^/?#]+(?:\/sections\/[^/?#]+)?)/;
const rawTopicsHashed = (input.topicsHashed ?? []).map((t) => String(t).trim()).filter(Boolean);
const topicsHashed = rawTopicsHashed.map((t) => (t.match(TOPIC_HASH_RE)?.[1] ?? t.split(/[?#]/)[0])).filter(Boolean);
// Cycle 893 removed the schema-level "default" on "queries" because Apify silently merges it into
// ANY run that omits the field, including a topics/rssUrls-only API call -- polluting billed
// results with an uninvited example query. But Apify's own automated Store quality test calls with
// a literal `{}` body and expects real, non-empty output (see PLAYBOOK.md step 3/4c). Replicate the
// default here instead, but only when the caller supplied NONE of the four seed fields at all
// (true `{}` omission, not an explicit "queries": []), so a topics/rssUrls/topicsHashed-only call is
// never polluted.
if (input.queries === undefined && input.rssUrls === undefined && input.topics === undefined && input.topicsHashed === undefined) {
  queries = ['artificial intelligence'];
  log.info('No "queries", "rssUrls", "topics" or "topicsHashed" given: running the example query so this call returns real output.');
}
// Every filter below is a Google *search operator*, and those only exist on the /rss/search
// endpoint. Topic sections and user-supplied RSS URLs are FIXED feeds: their rows come back
// unfiltered no matter what these fields say. Warning only when there were no queries at all
// (the behaviour before cycle 984) left the worse case silent -- a MIXED run (queries plus
// topics/rssUrls) filters the query feeds, returns the fixed feeds whole, and charges for both,
// with nothing in the log to say half the rows never saw the filter.
const fixedFeedCount = rssUrls.length + topics.length + topicsHashed.length;
const warnFixedFeeds = (what) => {
  if (!fixedFeedCount) return;
  const many = fixedFeedCount > 1;
  const fixed = `${fixedFeedCount} topic/RSS feed${many ? 's' : ''}`;
  if (!queries.length) log.warning(`${what} set, but there are no search queries — your ${fixed} ${many ? 'are fixed feeds' : 'is a fixed feed'}, so nothing is filtered out.`);
  else log.warning(`${what} applied to your ${queries.length} search quer${queries.length > 1 ? 'ies' : 'y'} only — your other ${fixed} ${many ? 'are fixed feeds and come' : 'is a fixed feed and comes'} back unfiltered.`);
};

// Strip a caller-supplied wrapping quote pair before re-quoting below: a customer who reasonably
// pre-quotes a multi-word phrase themselves (e.g. `["\"stock market\""]`) otherwise gets DOUBLE
// quotes sent to Google (`-""stock market""`), which Google parses as two stray tokens instead of
// one phrase exclusion -- silently matching rows that contain the phrase instead of excluding them,
// with no warning anywhere (varied_test, cycle 1994: live 'economy' query, 10/10 rows still
// contained "stock market" with the pre-quoted input; the exact same phrase unquoted correctly
// excluded it from all 10).
const excludeWords = (input.excludeWords ?? []).map((w) => String(w).trim().replace(/^"(.*)"$/, '$1').trim()).filter(Boolean);
const excludeSuffix = excludeWords.map((w) => ` -${w.includes(' ') ? `"${w}"` : w}`).join('');
// excludeWords was the one filter with no fixed-feed warning at all (siteFilter and the date
// fields already had one): a topics-only run with excludeWords set returned the excluded word in
// the very first row and said nothing.
if (excludeSuffix) warnFixedFeeds('excludeWords was');

// Restrict/exclude results by publisher domain via Google's own `site:` search operator — verified
// live (2026-09-18) that a single `site:nytimes.com`, an OR-group `(site:a.com OR site:b.com)` for
// multiple sites, and `-site:x.com` for exclusion all genuinely narrow the RSS feed (checked against
// the returned `<source>` per item, not just result-count deltas — the noise-floor trap from cycle
// 407's `lr`/`cr`/`nfpr` probe). Client-side domain filtering was considered and rejected: it would
// silently under-deliver `maxItemsPerQuery` (Google already applies the restriction server-side, at
// no extra cost, before results are even paged).
const cleanDomain = (d) => String(d).trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '');
const siteFilter = (input.siteFilter ?? []).map(cleanDomain).filter(Boolean);
const excludeSites = (input.excludeSites ?? []).map(cleanDomain).filter(Boolean);
let siteSuffix = '';
if (siteFilter.length === 1) siteSuffix += ` site:${siteFilter[0]}`;
else if (siteFilter.length > 1) siteSuffix += ` (${siteFilter.map((d) => `site:${d}`).join(' OR ')})`;
siteSuffix += excludeSites.map((d) => ` -site:${d}`).join('');
if (siteSuffix) warnFixedFeeds('siteFilter/excludeSites were');
// A domain named in BOTH siteFilter and excludeSites cancels itself out: the query carries
// `site:X` AND `-site:X`, which can never match. Same defect class as the inverted date window
// (cycle 4012) -- the obvious put-it-in-the-wrong-field buyer mistake -- and before this it was
// equally silent: live repro IlwdyuRPm3yASgJqh (build 0.1.130, siteFilter+excludeSites both
// ["nytimes.com"]) pushed 0 rows with ZERO warnings in the whole log, and the status message read
// "Google News returned zero results for: artificial intelligence (try a broader query, different
// country/language, or check the RSS URL)" -- all three remedies unreachable, since no query is
// broad enough to beat a self-cancelling filter, no locale helps, and there was no RSS URL.
// Measured live cycle 4348 against news.google.com RSS, same query 'artificial intelligence':
//   `site:nytimes.com`                                            -> 100 items
//   `site:nytimes.com -site:nytimes.com`                          -> well-formed feed, ZERO items
//   `(site:nytimes.com OR site:theguardian.com) -site:nytimes.com` -> 100 items, and 100/100
//        <source> entries were theguardian.com.
// So only FULL cancellation (every allow-listed domain also excluded) is structurally empty. A
// PARTIAL overlap is legitimate input that Google honours correctly server-side, so it stays
// unwarned -- the same call c4012 made for the same-day window. And as with the dates, do NOT
// auto-drop the overlapping domain from one of the two fields: that rewrites the buyer's intent.
const cancelledSites = siteFilter.filter((d) => excludeSites.includes(d));
const sitesCancelled = siteFilter.length > 0 && cancelledSites.length === siteFilter.length;
if (sitesCancelled) log.warning(`Every "siteFilter" domain (${siteFilter.join(', ')}) is also in "excludeSites", so each search query both asks Google for those publishers and excludes them — that can never match, so your search queries will return no articles. Remove ${siteFilter.length > 1 ? 'the overlapping domains' : `"${siteFilter[0]}"`} from one of the two fields.`);

// Date filtering is done by Google itself, via search operators appended to the query — no extra
// requests and no client-side discarding of articles the customer already paid to fetch.
// Only the h/d/y units work on the RSS search endpoint: `when:1m` and `when:12m` return a
// NEAR-EMPTY feed rather than an error, so the enum below deliberately offers 30d and 1y instead
// of "1 month"/"1 year in months". Cycle 204 measured these as literally empty; re-measured live
// 2026-11-21 across 4 queries they return 1-3 (1m) and 0-1 (12m) items vs 100 for 30d/1y, so the
// reject is still trivial but the feed is no longer strictly empty — don't test for 0 exactly.
const VALID_PERIODS = ['1h', '6h', '12h', '1d', '7d', '30d', '90d', '1y'];
const rawPeriod = String(input.timePeriod ?? '').trim().toLowerCase();
const timePeriod = VALID_PERIODS.includes(rawPeriod) ? rawPeriod : '';
if (rawPeriod && !timePeriod) log.warning(`Ignoring unsupported timePeriod "${rawPeriod}" — use one of: ${VALID_PERIODS.join(', ')}.`);
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v);
const normDate = (v, name) => {
  const s = String(v ?? '').trim().slice(0, 10);
  if (!s) return '';
  if (!isDate(s)) { log.warning(`Ignoring ${name} "${s}" — expected YYYY-MM-DD.`); return ''; }
  return s;
};
const publishedAfter = normDate(input.publishedAfter, 'publishedAfter');
const publishedBefore = normDate(input.publishedBefore, 'publishedBefore');
// An inverted window (publishedAfter LATER than publishedBefore — the obvious swap-the-two-fields
// mistake) can never match anything. Measured live cycle 4012 against news.google.com RSS on the
// same query: `after:2026-11-20 before:2026-11-10` returns a well-formed feed with ZERO <item>s,
// `after:2026-11-09 before:2026-11-11` returns 55. Before this, nothing in the run said so — no
// warning fired at all, and the pushed===0 status message blamed the empty feed with "try a broader
// query, different country/language, or check the RSS URL" (verified on live run pAzohXOzSY4Rsbk0s),
// none of which can ever help when the window itself is empty. Silently swapping the dates would be
// worse: it rewrites the buyer's stated intent. Name the real cause and let them fix it.
// Note `after:X before:X` (same day) is NOT this case — it returned 1 item where the ±1-day window
// returned 55, i.e. a real but tiny sliver of Google's own timezone, so it stays unwarned.
const invertedWindow = Boolean(publishedAfter && publishedBefore && publishedAfter > publishedBefore);
if (invertedWindow) log.warning(`publishedAfter (${publishedAfter}) is later than publishedBefore (${publishedBefore}) — that window is empty, so your search queries will return no articles. Swap the two dates (or widen the window) to get results.`);
// Explicit dates win: Google applies the narrower of the two inconsistently, so never send both.
let timeSuffix = '';
if (publishedAfter || publishedBefore) {
  if (timePeriod) log.warning('Both timePeriod and publishedAfter/publishedBefore were set — using the explicit dates and ignoring timePeriod.');
  if (publishedAfter) timeSuffix += ` after:${publishedAfter}`;
  if (publishedBefore) timeSuffix += ` before:${publishedBefore}`;
} else if (timePeriod) {
  timeSuffix = ` when:${timePeriod}`;
}
const activeDateFields = (publishedAfter || publishedBefore)
  ? [publishedAfter && 'publishedAfter', publishedBefore && 'publishedBefore'].filter(Boolean)
  : [timePeriod && 'timePeriod'].filter(Boolean);
// Inlined rather than routed through warnFixedFeeds(what): that helper's own log.warning calls
// only ever interpolate its `what` parameter, which check-mode-scope-warning cannot resolve back
// to a caller's field names no matter what string is passed in -- the field name has to be quoted
// or interpolated inside the actual `.warning(` call text (or a const it reaches), not one level
// removed through a shared function argument.
if (timeSuffix && fixedFeedCount) {
  const dateFieldsPhrase = `${activeDateFields.join(' and ')} ${activeDateFields.length > 1 ? 'were' : 'was'}`;
  const manyFeeds = fixedFeedCount > 1;
  const feedsPhrase = `${fixedFeedCount} topic/RSS feed${manyFeeds ? 's' : ''}`;
  if (!queries.length) log.warning(`${dateFieldsPhrase} set, but there are no search queries — your ${feedsPhrase} ${manyFeeds ? 'are fixed feeds' : 'is a fixed feed'}, so nothing is filtered out.`);
  else log.warning(`${dateFieldsPhrase} applied to your ${queries.length} search quer${queries.length > 1 ? 'ies' : 'y'} only — your other ${feedsPhrase} ${manyFeeds ? 'are fixed feeds and come' : 'is a fixed feed and comes'} back unfiltered.`);
}

// Backstop for a measured Google bug (cycle 788): combining an explicit date window with a `-site:`
// exclusion — i.e. setting `excludeSites` together with `publishedAfter`/`publishedBefore` — makes
// the feed leak articles months to YEARS outside the window (7 in 100 measured, incl. a 2011 item).
// `when:Nd` + `-site:` does not leak, so the leak is specific to the explicit-date operators. Those
// rows are pay-per-result items that flatly contradict the filter the customer set, so drop them
// before decoding/charging rather than bill for them.
//
// CORRECTION (cycle 3040): cycle 788's companion claim — that `after:`/`before:` "are honoured on
// their own (0 far-out-of-window items in 100 on each)" — is FALSE for a BARE `before:`, and the
// `-site:` framing above must NOT be read as the only trigger. Re-measured live 2026-11-11 across 8
// queries with no `-site:`, no `excludeSites` and no exclusions of any kind: `before:` alone leaked
// items newer than its cutoff on 6 of 8 (`climate before:2015-01-01` 79/100 violations, newest item
// dated the day BEFORE the measurement; `trump before:2018-01-01` 23/100; `bitcoin before:2016-01-01`
// 9/34; `python before:2020-01-01` 7/42; `web scraping before:2020-01-01` 6/30 and `before:2024-01-01`
// 6/52). The 2 clean queries were the 2 lowest-volume ones, so it holds where you don't need it.
// `after:` alone re-verified exact (0 violations in 3 queries), and `after:`+`before:` TOGETHER
// re-verified exact (0 violations in all 7 range queries tested) — pairing is what makes Google treat
// `before:` as a bound rather than a ranking hint.
//
// Customer impact of the correction: NIL on billing — a publishedBefore-only run sets dropBeforeMs
// below, so `farOutsideWindow` already discards these before decoding/charging (verified by reading
// the path, not re-run). The reason the comment still had to be fixed is scope: anyone who trusted
// "honoured on their own" could narrow this backstop to fire only when excludeSites is set, which
// would ship the 79/100 case straight to customers. Do not narrow it.
//
// NOT DONE, and now CLOSED NEGATIVE (c3047, archived to tasks/queue_archive.md under
// `## Archived by cycle 3052` when c3052 superseded it): sending a wide sentinel
// `after:` whenever only `publishedBefore` is set, to get the window honoured server-side. cycle 3040
// measured it as a real but NON-uniform win from one sample — on `trump before:2018-01-01` the
// sentinel lifted in-window items 77 -> 100 of the ~100 ceiling, but on `climate before:2015-01-01`
// in-window yield was identical (21 both ways), and a NARROWER sentinel returned MORE items than a
// wider one there (`after:2010-01-01` 28 vs `after:1990-01-01` 21) — so it queued the PLAYBOOK
// two-cycle sweep before shipping. cycle 3047 RAN that sweep (2 independent sweeps, 5 query shapes,
// 40 data points, raw in LEARNINGS `## cycle 3047`) and found NO dominant constant exists: absolute
// years never won outright (`2010` peaked climate/python, `2015` peaked bitcoin, `1990` never), and
// relative offsets flip direction per query (`climate` peaks at the SMALLEST offset from the cutoff,
// `bitcoin`/`web scraping` at the LARGEST, `python` in the middle, `trump` ceiling-saturated at ~100
// regardless). Do NOT re-open this as "just pick the right sentinel value" — that question has no
// answer.
//
// The surviving variant — a UNION of two differently-biased sentinel'd requests deduped by article
// id — was MEASURED cycle 3052 (bin/_rec3052.py + _rec3052b.py, raw in LEARNINGS `## cycle 3052`)
// and SHIPPED cycle 3053 (see the `unionEligible` branch at the `feeds` construction below and the
// `url2` merge/cap in the feed loop — do not re-measure or re-spec this, it is live code now).
// Narrow (cutoff-2y) ∪ wide (cutoff-20y), de-duped by /articles/<id>, beat the BEST single request
// on 5/5 query shapes (+6 climate, +5 bitcoin, +19 python, +1 web scraping, +16 electric vehicles =
// +47 in-window articles), never lost, and the two requests overlap only 30-65% (Jaccard .296-.654)
// — so the ~100-item cap is NOT the only limiter; Google returns materially different item sets for
// different `after:` values even when the counts match (`python` returned 35 in-window both ways and
// still unioned to 54). Re-deduping the same union by normalised headline+publisher gave byte-identical
// totals and ZERO re-keyed duplicates, so id-dedup is sound: the gain is real articles, not one story
// under two ids. Two independent sweeps an hour apart produced identical union sizes.
// Correcting c3047's cost framing, which over-stated this: the second request does NOT double a run's
// cost. It adds ONE extra RSS GET per query, while the dominant per-run cost (sequential URL decoding
// + article-body fetches, 2 requests each) scales with the DE-DUPED union — i.e. with rows the buyer
// is billed $0.002/article for anyway. And `maxItemsPerQuery` (default 25) caps the result per query,
// so a union run cannot bill past the buyer's own cap; the customer-visible win is converting "you
// asked for 25, Google's single feed only had 22 in-window" into a filled cap.
// The tolerance is deliberately a full day, not zero: Google evaluates `after:`/`before:` in its own
// (US Pacific) timezone while `publishedAt` is UTC, so up to ~8h of legitimately in-window articles
// sit just outside the UTC window at each edge (7-15 in 100 on every query shape, including the ones
// with no leak at all). A zero-tolerance client-side filter would throw those away as "violations".
const dropAfterMs = publishedAfter ? Date.parse(`${publishedAfter}T00:00:00Z`) - 86_400_000 : null;
const dropBeforeMs = publishedBefore ? Date.parse(`${publishedBefore}T00:00:00Z`) + 86_400_000 : null;
const enforceDates = dropAfterMs != null || dropBeforeMs != null;
let outOfWindowDropped = 0;
// Which input the policed window actually came from, and where the -site: exclusion that triggers
// the leak was set (cycle 2884): a customer who typed `after:/before: -site:x` into the query text
// set NEITHER publishedAfter/publishedBefore NOR "Exclude these domains", so naming those two
// fields in the drop note sends them to check inputs they left empty — the same mis-attribution
// class as cycles 2543/2544. Recorded at the drop site, where both facts are known.
const outOfWindowSources = new Set(); // 'query' = the query's own after:/before:, 'fields' = publishedAfter/Before
const outOfWindowExcl = new Set(); // 'field' = excludeSites input, 'query' = -site: typed into the query, 'none'
const QUERY_SITE_EXCL_RE = /-site:/i;
function farOutsideWindowMs(publishedAt, afterMs, beforeMs) {
  const t = Date.parse(publishedAt);
  if (!Number.isFinite(t)) return false; // unparseable pubDate: not evidence of a violation
  return (afterMs != null && t < afterMs) || (beforeMs != null && t >= beforeMs);
}
function farOutsideWindow(publishedAt) {
  if (!enforceDates) return false;
  return farOutsideWindowMs(publishedAt, dropAfterMs, dropBeforeMs);
}
// Don't double-apply OUR window if the customer already typed the operator into the query
// themselves — but the leak this backstop exists for (cycle 788) bites just as hard on a
// customer-typed after:/before: as it does on ours, so pull their own dates out of the query text
// and police those instead of skipping enforcement outright (measured live, cycle 933: 3/100 items
// landed months to years outside a query-text `after:2026-06-01 before:2026-06-10 -site:...`
// window, with zero drop/warning before this fix, because enforceDates is only ever set from the
// publishedAfter/publishedBefore schema fields).
const hasOwnTimeOp = (q) => /\b(when|after|before):/i.test(q);
const OWN_AFTER_RE = /\bafter:(\d{4}-\d{2}-\d{2})\b/i;
const OWN_BEFORE_RE = /\bbefore:(\d{4}-\d{2}-\d{2})\b/i;
function ownWindowMs(query) {
  const a = query.match(OWN_AFTER_RE);
  const b = query.match(OWN_BEFORE_RE);
  return {
    afterMs: a ? Date.parse(`${a[1]}T00:00:00Z`) - 86_400_000 : null,
    beforeMs: b ? Date.parse(`${b[1]}T00:00:00Z`) + 86_400_000 : null,
  };
}
const hl = input.language || 'en-US';
const gl = (input.country || 'US').toUpperCase();
const ceid = `${gl}:${hl.split('-')[0]}`;
const perQuery = Math.min(Number(input.maxItemsPerQuery ?? 100), 100);
// Single source of truth for the cap's ceiling: `.actor/input_schema.json` declares
// `maxResults.maximum` = 5000 and this clamp re-applies it, so a buyer who sets the highest value
// the schema allows is ALREADY at the ceiling -- which is exactly what the shortfall message at
// `capNote` below must not tell them to raise (cycle 4260). Keeping the number in one named
// constant is what stops the clamp and that message from drifting apart.
const MAX_RESULTS_CEILING = 5000;
const maxResults = Math.min(Number(input.maxResults ?? 500), MAX_RESULTS_CEILING);
const fetchBody = input.fetchArticleBody === true;
const extractTickers = input.extractTickers === true;
const decode = input.decodeUrls !== false || fetchBody; // the body lives on the publisher's page, so it needs the real URL
const bodyMaxChars = Math.min(Math.max(Number(input.articleBodyMaxChars ?? 20000), 500), 200000);
if (!queries.length && !rssUrls.length && !topics.length && !topicsHashed.length) { await Actor.fail('Provide at least one query, RSS URL, topic or hashed topic code.'); }
if (fetchBody && input.decodeUrls === false) log.warning('fetchArticleBody needs the publisher URL, so decodeUrls was turned back on.');

let pushed = 0;
const seen = new Set();
const isPPE = Actor.getChargingManager().getPricingInfo().isPayPerEvent;
// Both of these stop the run exactly like running out of feeds would, but silently -- any
// queries/feeds not yet reached are simply never attempted, with nothing distinguishing that
// from "Google had nothing for them" unless these are tracked and surfaced below.
let chargeLimitReached = false;
let maxResultsReached = false;
// NEW c4340a fleet class, audited here c4391: Actor.charge() settles before Actor.pushData() is
// even attempted, so a throw from pushData (the c4348 live repro on THIS Actor -- run
// i6HJAXUL7rean4tNM, charged 3/pushed 2 -- was exactly this, Apify's own dataset API timing out
// after the charge settled) would otherwise propagate uncaught out of the feed loop below, which
// has no outer try/catch, crashing the process before RUN_SUMMARY ever gets written. Apify
// exposes no in-run way to reverse a settled charge (confirmed c4390 against the platform docs),
// so the only thing left to do is stop cleanly instead of losing the charged-but-undelivered row
// unseen -- same fix as steam-reviews-scraper/app-store-reviews-scraper's chargeAndPush().
let pushCrashError = null;
async function pushResult(item) {
  if (isPPE) {
    const r = await Actor.charge({ eventName: 'result', count: 1 });
    if (r.chargedCount === 0) { chargeLimitReached = true; return false; } // user's budget exhausted: never push unpaid items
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
    if (r.eventChargeLimitReached) { chargeLimitReached = true; return false; }
    if (pushed >= maxResults) { maxResultsReached = true; return false; }
    return true;
  }
  await Actor.pushData(item); pushed += 1; // non-PPE run (e.g. developer test): no charging
  if (pushed >= maxResults) { maxResultsReached = true; return false; }
  return true;
}
// Google rate-limits the URL-decoding endpoint per source IP (see decodeUrl below); rotating
// proxy IPs is the actual fix, not just a race against the rate limiter. Runs without proxy
// access must still work, so fall back to a direct connection instead of failing the run.
let proxyUrlFor = async () => undefined;
try {
  const proxyConfiguration = await Actor.createProxyConfiguration(input.proxyConfiguration ?? { useApifyProxy: true });
  if (proxyConfiguration) {
    proxyUrlFor = () => proxyConfiguration.newUrl(); // no session id: a fresh IP each call
    log.info('Using Apify Proxy for Google/publisher requests.');
  }
} catch (e) { log.warning(`Proxy unavailable (${e.message}) — continuing with a direct connection.`); }
// got's own `retry` only fires for a fixed errorCodes list that does not include the
// connection-establishment faults (ERR_HTTP2_ERROR / HPE_INVALID_CONSTANT) measured live on
// this same got-scraping version in cycle 616 — about 1 in 4 fresh connections. Without an
// outer retry, one blip on a feed request drops that whole feed into `erroredFeeds` (see the
// feed loop below), silently under-delivering a paid run instead of erroring loudly. Retry
// connection-level throws a handful of times before giving up.
// The between-feed/between-item budget checks below are necessary but NOT sufficient on their own:
// they can pass with ~45s of margin left and then hand control to a call chain worth minutes. One
// article with `fetchArticleBody` on costs up to 3 page variants x 3 outer attempts x got's own
// retries x a 25-30s request timeout, so a single item can overshoot the deadline many times over
// and the platform hard-kills the run as TIMED-OUT — exactly the outcome the guard exists to avoid
// (one such external run observed in the 30-day public stats, cycle 712). Clamp every request to
// the time actually left, including got's internal retries, so no single call can outlive the run.
const MIN_REQUEST_MS = 3000; // below this a request is not worth starting; stop instead
const http = async (url, opts = {}) => {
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
    // got applies `timeout.request` per attempt, so `limit: 2` is worth 3x that wall-clock.
    // Allow only as many attempts as fit in what's left.
    const retryLimit = Math.max(0, Math.min(wantedRetries, Math.floor(left / perRequest) - 1));
    try {
      return await gotScraping({
        url, headers: { 'accept-language': hl }, proxyUrl: await proxyUrlFor(), ...opts,
        timeout: { ...(opts.timeout ?? {}), request: perRequest }, retry: { ...(opts.retry ?? {}), limit: retryLimit },
        // got's own `timeout.request` never fires on a hanging proxy CONNECT — got-scraping's H1
        // proxy agent issues that tunnel as its own untimed, uncancellable nested http(s).request()
        // (cycle 1893 repro on trademark-search-scraper). AbortSignal tears the socket down
        // externally instead, so it still fires.
        signal: AbortSignal.timeout(perRequest),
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

// Google News RSS titles always arrive as "Headline - Publisher" (verified live on 204/204 items
// across two search feeds, cycle 264), which is noise once `source` already carries the publisher.
const stripSourceSuffix = (title, source) => (source && title.endsWith(` - ${source}`) ? title.slice(0, -(source.length + 3)).trim() : null);
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return null; } };

function parseRss(xml) {
  const $ = cheerio.load(xml, { xml: true });
  return $('item').map((_, el) => {
    const $el = $(el);
    const descHtml = $el.find('description').text();
    const $d = cheerio.load(descHtml || '');
    const title = $el.find('title').text().trim();
    const source = $el.find('source').text().trim() || null;
    const sourceUrl = $el.find('source').attr('url') || null;
    // The <description> is not a summary: it is either a single <a> holding the headline again, or
    // an <ol> of the same story as covered by several publishers, each <a> paired with a grey
    // <font> naming that publisher. Entries after the first are therefore genuinely new data.
    const $links = $d('a');
    const $fonts = $d('font');
    const related = $links.slice(1).map((i, a) => ({
      title: $d(a).text().trim() || null,
      source: $fonts.eq(i + 1).text().trim() || null,
      googleNewsUrl: $d(a).attr('href') || null,
    })).get().filter((r) => r.title);
    return {
      title,
      // Google's own clean headline, with the " - Publisher" suffix removed.
      titleClean: stripSourceSuffix(title, source) || $links.first().text().trim() || title,
      googleNewsUrl: $el.find('link').text().trim(),
      guid: $el.find('guid').text().trim(),
      publishedAt: new Date($el.find('pubDate').text().trim()).toISOString(),
      source,
      sourceUrl,
      sourceDomain: hostOf(sourceUrl),
      // Kept for backward compatibility with existing customer pipelines, but Google News RSS ships
      // no real article summary — this always mirrors the headline. Turn on "Extract full article
      // text" and use `articleDescription` for an actual summary.
      snippet: $links.first().text().trim() || null,
      relatedArticles: related,
    };
  }).get();
}

// Cheap, rule-based ticker extraction (no extra HTTP request) — deliberately narrow: only
// explicit financial notation, never a bare capitalized word. Blind "any 2-5 uppercase letters"
// matching floods results with false positives (WSJ, IPO, FSD, EV, AI, ...). Three signals, all
// verified live against real Google News headlines (cycle 323): a cashtag ($TSLA), an exchange
// prefix/suffix (NASDAQ:AAPL, AAPL:NASDAQ), or a capitalized name immediately followed by
// "(TICKER)" (the single most common real convention, e.g. "Tesla, Inc. (TSLA)") — the third one
// needs a blocklist since plenty of non-ticker acronyms follow the same shape ("United Nations
// (UN)", "the Fed (Fed)"); the list below is common real offenders, not exhaustive.
const EXCHANGES = 'NASDAQ|NYSE|AMEX|LSE|TSX|ASX|HKEX|NSE|BSE|SSE|SZSE|TSE|FWB|EPA|ETR';
const NON_TICKER_ACRONYMS = new Set([
  'CEO', 'CFO', 'COO', 'CTO', 'CMO', 'LLC', 'INC', 'LTD', 'LLP', 'PLC',
  'USA', 'USD', 'EUR', 'GBP', 'UK', 'EU', 'UN', 'US', 'AI', 'EV', 'IPO',
  'FDA', 'SEC', 'FTC', 'DOJ', 'FBI', 'CIA', 'NASA', 'GDP', 'ESG', 'API',
  'FAQ', 'PDF', 'URL', 'HR', 'IT', 'PR', 'VP', 'OK', 'TV', 'UFO', 'WHO',
  'ECB', 'FED', 'IMF', 'WTO', 'NATO', 'NYT', 'WSJ', 'BBC', 'CNN', 'CNBC', 'OPEC',
]);
const TICKER_CASHTAG_RE = /\$([A-Z]{1,5})\b/g;
const TICKER_EXCHANGE_RE = new RegExp(`\\b(?:(${EXCHANGES})\\s*:\\s*([A-Z]{1,5})|([A-Z]{1,5})\\s*:\\s*(?:${EXCHANGES}))\\b`, 'g');
const TICKER_PAREN_RE = /\b[A-Z][\w&.'-]*\s\(([A-Z]{2,5})\)/g;
function extractTickersFrom(text) {
  if (!text) return [];
  const out = new Set();
  let m;
  TICKER_CASHTAG_RE.lastIndex = 0;
  while ((m = TICKER_CASHTAG_RE.exec(text))) out.add(m[1]);
  TICKER_EXCHANGE_RE.lastIndex = 0;
  while ((m = TICKER_EXCHANGE_RE.exec(text))) out.add(m[2] || m[3]);
  TICKER_PAREN_RE.lastIndex = 0;
  while ((m = TICKER_PAREN_RE.exec(text))) { if (!NON_TICKER_ACRONYMS.has(m[1])) out.add(m[1]); }
  return [...out];
}

// extractTickersFrom runs on the FULL fetched body inside fetchArticle, before bodyMaxChars
// truncates it for output — a ticker mentioned only past the truncation point (e.g. a $500-char
// cap on a 4000-char article) must not silently disappear just because the buyer capped output size.
const fetchArticle = makeArticleFetcher({ http, bodyMaxChars, log, extractTickers: extractTickers ? extractTickersFrom : null });

// Decode Google News redirect URL -> publisher URL (batchexecute method).
// Google rate-limits this endpoint per source IP (429) once you decode a lot in a short window;
// when that happens every article comes back with url:null, so count it and say so at the end
// instead of leaving the user with a silently empty column.
// Once the endpoint starts 429ing for this IP it generally stays that way for the
// whole run, so backing off per article just burns the user's compute minutes to
// produce url:null anyway (seen live 2026-09-11: 100 articles x ~18s of backoff =
// ~30 min run, every url null). Give the burst a few chances to recover, then stop
// decoding for the rest of the run and finish fast with googleNewsUrl only.
const DECODE_GIVE_UP_AFTER = 4;
let decodeRateLimited = 0; let decodeFailed = 0; let decodeDisabled = false; let consecutive429 = 0;
async function decodeUrl(gnUrl) {
  if (decodeDisabled) return null;
  try {
    // rssUrls accepts any feed, not just news.google.com ones (see FAQ) -- a third-party
    // feed's own <link> often already contains "/articles/" (BBC and others use that path
    // segment too), which used to slip past the split-on-'/articles/' check below and fire a
    // real request at Google with a foreign ID, wasting a round trip for an id that can never
    // resolve. The real link in that case is already sitting in googleNewsUrl undecoded, so
    // there's nothing to decode -- skip the request rather than let Google 400 it.
    let host; try { host = new URL(gnUrl).hostname; } catch { host = null; }
    if (host !== 'news.google.com') { decodeFailed += 1; return null; }
    const id = gnUrl.split('/articles/')[1]?.split('?')[0];
    if (!id) { decodeFailed += 1; return null; }
    const page = await http(`https://news.google.com/articles/${id}`, { throwHttpErrors: false });
    if (page.statusCode === 429) {
      decodeRateLimited += 1; consecutive429 += 1;
      if (consecutive429 >= DECODE_GIVE_UP_AFTER) {
        decodeDisabled = true;
        log.warning(`Google News rate-limited the URL-decoding endpoint (429) ${consecutive429} times in a row — giving up on decoding for this run. Every article still gets googleNewsUrl (which redirects to the publisher in a browser); url will be null.`);
        return null;
      }
      log.warning('Google News rate-limited the URL-decoding endpoint (429) — this article keeps its googleNewsUrl but url will be null.');
      // Back off so a burst can recover — but never sleep past the run's deadline.
      await new Promise((r) => setTimeout(r, Math.max(0, Math.min(2000 * decodeRateLimited, 15000, remainingMs()))));
      return null;
    }
    consecutive429 = 0; // the burst recovered; don't trip the breaker on scattered 429s
    const $ = cheerio.load(page.body);
    const div = $('c-wiz > div').first();
    const sg = div.attr('data-n-a-sg'); const ts = div.attr('data-n-a-ts');
    if (!sg || !ts) { decodeFailed += 1; return null; }
    const payload = ['Fbv4je', `["garturlreq",[["X","X",["X","X"],null,null,1,1,"US:en",null,1,null,null,null,null,null,0,1],"X","X",1,[1,1,1],1,1,null,0,0,null,0],"${id}",${ts},"${sg}"]`];
    const res = await http('https://news.google.com/_/DotsSplashUi/data/batchexecute', {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded;charset=UTF-8' },
      body: `f.req=${encodeURIComponent(JSON.stringify([[payload]]))}`,
    });
    const chunk = res.body.split('\n\n')[1];
    const parsed = JSON.parse(chunk);
    const inner = JSON.parse(parsed[0][2]);
    return inner[1] || null;
  } catch (e) { log.debug(`decode failed: ${e.message}`); decodeFailed += 1; return null; }
}

// Union-of-two-sentinels (measured cycle 3052, shipped per the `NEW c3052` spec in
// tasks/queue.md): a bare `before:` alone leaks items newer than its cutoff on Google's RSS
// search, and worse, different `after:` values return materially different item sets even at
// identical counts — the ~100-item cap is NOT the limiter. Pairing `before:` with an `after:`
// sentinel makes Google honour the window exactly (cycle 788/3040), so sending TWO differently
// biased sentinels and merging by guid recovers in-window articles a single request misses
// (+47 across 5 query shapes in testing, never a loss). Only fires when `publishedBefore` is the
// ONLY global date field set — `publishedAfter` already defines a narrower, correctly-honoured
// window on its own — and the query carries no when:/after:/before: of its own (a customer's own
// operator always wins, same rule `timeSuffix` already follows below).
const UNION_NARROW_YEARS = 2;
const UNION_WIDE_YEARS = 20;
const unionEligible = Boolean(publishedBefore) && !publishedAfter;
function yearsBeforeDate(dateStr, years) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCFullYear(d.getUTCFullYear() - years);
  return d.toISOString().slice(0, 10);
}
const searchUrl = (q, suffix) => `https://news.google.com/rss/search?q=${encodeURIComponent(q + excludeSuffix + siteSuffix + suffix)}&hl=${hl}&gl=${gl}&ceid=${ceid}`;
const feeds = [
  ...queries.map((q) => {
    if (unionEligible && !hasOwnTimeOp(q)) {
      // Both sentinels are derived from the buyer's own cutoff, never from "now" — a 2026 run and
      // a 2030 run against the same publishedBefore must fetch the same two feeds.
      const narrowAfter = yearsBeforeDate(publishedBefore, UNION_NARROW_YEARS);
      const wideAfter = yearsBeforeDate(publishedBefore, UNION_WIDE_YEARS);
      return {
        query: q, topic: null,
        url: searchUrl(q, ` after:${narrowAfter} before:${publishedBefore}`),
        url2: searchUrl(q, ` after:${wideAfter} before:${publishedBefore}`),
      };
    }
    return { query: q, topic: null, url: searchUrl(q, hasOwnTimeOp(q) ? '' : timeSuffix) };
  }),
  ...rssUrls.map((u) => ({ query: null, topic: null, url: u })),
  ...topics.map((t) => ({ query: null, topic: t, url: `https://news.google.com/rss/headlines/section/topic/${t}?hl=${hl}&gl=${gl}&ceid=${ceid}` })),
  ...topicsHashed.map((t) => ({ query: null, topic: t, url: `https://news.google.com/rss/topics/${t}?hl=${hl}&gl=${gl}&ceid=${ceid}` })),
];
const emptyFeeds = []; // Google News RSS returned zero <item>s for this query/URL
const erroredFeeds = []; // the RSS request itself failed
const dedupedFeeds = []; // items existed but were all duplicates of an earlier feed's guid
let bodiesOk = 0; let bodiesFailed = 0; // only counted when fetchArticleBody is on
let keepGoing = true;
let feedsSkipped = 0; // queries/feeds never reached because the cap/budget stopped a prior one
for (const [feedIdx, feed] of feeds.entries()) {
  if (!keepGoing) { feedsSkipped = feeds.length - feedIdx; break; }
  // Cycle 4300: these two outer-loop time-budget breaks left `feedsSkipped` at 0 while genuinely
  // skipping feeds (the cap/budget path sets it via the `!keepGoing` line above, and the inner
  // breaks at :583/:611 route through that same line). No status message changed as a result --
  // `skippedPhrase` is only read by capNote/chargeNote, never by timeBudgetNote -- but RUN_SUMMARY
  // reports this count to a pipeline, so it has to be true on the clock path too.
  if (!timeBudgetOk()) { feedsSkipped = feeds.length - feedIdx; log.warning('Approaching the run timeout — stopping early and returning what has been collected so far.'); break; }
  log.info(`Fetching feed: ${feed.url}${feed.url2 ? ` (+ wide sentinel: ${feed.url2})` : ''}`);
  let items = [];
  try { items = parseRss((await http(feed.url)).body).slice(0, perQuery); }
  catch (e) {
    // A feed we ran out of time to even request is not an errored feed — reporting it as one would
    // blame Google for our own deadline. Stop instead and let the status message say "ran out of time".
    if (timeBudgetExceeded) { feedsSkipped = feeds.length - feedIdx; log.warning('Approaching the run timeout — stopping early and returning what has been collected so far.'); break; }
    log.warning(`Feed failed (${feed.url}): ${e.message}`); erroredFeeds.push(feed.query || feed.topic || feed.url); continue;
  }
  // The sibling sentinel is additive, never load-bearing: if it fails for any reason (429, time
  // budget, transient network), fall back to the narrow feed's own results alone rather than
  // failing a query that already has a perfectly good answer. One logical feed either way, so
  // this never inflates emptyFeeds/erroredFeeds/dedupedFeeds or reads as "2 queries" below.
  if (feed.url2 && timeBudgetOk()) {
    try {
      const wideItems = parseRss((await http(feed.url2)).body).slice(0, perQuery);
      const guids = new Set(items.map((i) => i.guid));
      for (const wi of wideItems) if (!guids.has(wi.guid)) { items.push(wi); guids.add(wi.guid); }
    } catch (e) {
      log.debug(`Wide sentinel feed failed (${feed.url2}): ${e.message} — continuing with the narrow window's results only.`);
    }
  }
  log.info(`${items.length} items`);
  if (!items.length) { emptyFeeds.push(feed.query || feed.topic || feed.url); continue; }
  const pushedBefore = pushed;
  let allDuped = true;
  let feedPushed = 0; // caps THIS query's output at perQuery even when url2 doubled the candidate pool
  for (const [idx, it] of items.entries()) {
    if (!timeBudgetOk()) { log.warning('Approaching the run timeout — stopping early and returning what has been collected so far.'); keepGoing = false; break; }
    if (seen.has(it.guid)) continue; seen.add(it.guid);
    allDuped = false;
    // Only search feeds carry a date window at all; topics/custom RSS URLs are fixed feeds. A query
    // with the customer's own when:/after:/before: never got our timeSuffix appended, but if it used
    // after:/before: specifically (when: is not implicated in the leak, per cycle 788) its own dates
    // define the window we police, in place of (not in addition to) our own publishedAfter/Before.
    if (feed.query) {
      const ownTimeOp = hasOwnTimeOp(feed.query);
      const { afterMs, beforeMs } = ownTimeOp ? ownWindowMs(feed.query) : { afterMs: dropAfterMs, beforeMs: dropBeforeMs };
      const active = ownTimeOp ? (afterMs != null || beforeMs != null) : enforceDates;
      if (active && farOutsideWindowMs(it.publishedAt, afterMs, beforeMs)) {
        outOfWindowDropped += 1;
        outOfWindowSources.add(ownTimeOp ? 'query' : 'fields');
        outOfWindowExcl.add(excludeSites.length ? 'field' : QUERY_SITE_EXCL_RE.test(feed.query) ? 'query' : 'none');
        continue;
      }
    }
    const url = decode ? (await decodeUrl(it.googleNewsUrl)) : null;
    let article = {};
    if (fetchBody) {
      article = url ? await fetchArticle(url) : { articleFetchStatus: 'no-url' };
      if (article.articleFetchStatus === 'ok') bodiesOk += 1; else bodiesFailed += 1;
    }
    // Rank as Google ordered it within this feed (1-based), so relevance/recency order survives
    // into the dataset even after export or sorting.
    // Enrichment (decode/body) ran out of runway rather than finishing: don't charge the buyer for a
    // row whose url/articleBody is blank only because the clock stopped us mid-item. Drop it and stop.
    if (timeBudgetExceeded) { log.warning('Approaching the run timeout — stopping early and returning what has been collected so far.'); keepGoing = false; break; }
    // `articleBodyTickers` is fetchArticle()'s internal carrier for tickers found in the FULL
    // pre-truncation body (cycle 1027's fix); it must be merged into `tickers` and then dropped,
    // never spread into the row — it is not in dataset_schema and a buyer would see an
    // undocumented near-duplicate of `tickers` (caught by check-code-fields, cycle 1028).
    const { articleBodyTickers, ...articleRow } = article;
    const tickers = extractTickers
      ? { tickers: [...new Set([...extractTickersFrom(it.title), ...(articleBodyTickers ?? [])])] }
      : {};
    keepGoing = await pushResult({ ...it, url, ...articleRow, ...tickers, position: idx + 1, query: feed.query, topic: feed.topic, feedUrl: feed.url, language: hl, country: gl, scrapedAt: new Date().toISOString() });
    if (!keepGoing) break;
    feedPushed += 1;
    // No-op for a normal single-request feed (its raw item count is already <= perQuery), but for
    // a url2-merged feed this is the only thing stopping the union from doubling the buyer's
    // "Max articles per query" cap.
    if (feedPushed >= perQuery) break;
  }
  if (allDuped && pushed === pushedBefore) dedupedFeeds.push(feed.query || feed.topic || feed.url);
}
log.info(`Done. Pushed ${pushed} articles.`);
if (fetchBody) log.info(`Article bodies: ${bodiesOk} extracted, ${bodiesFailed} unavailable (paywall/blocked/no text).`);
const bodyNote = fetchBody ? ` Article bodies: ${bodiesOk} extracted, ${bodiesFailed} unavailable (paywalled or publisher-blocked — see articleFetchStatus).` : '';
const decodeNote = decodeRateLimited
  ? ` Google rate-limited URL decoding for ${decodeRateLimited} article(s)${decodeDisabled ? ', so decoding was switched off for the rest of the run' : ''} (url is null; googleNewsUrl still works) — Apify Proxy is already on by default; if it's off, turn it on, or reduce articles per run.`
  : decodeFailed ? ` ${decodeFailed} article URL(s) could not be decoded (url is null; googleNewsUrl still works).` : '';
// Name the window the customer actually set, and blame the exclusion they actually used.
const windowLabel = outOfWindowSources.has('query') && outOfWindowSources.has('fields')
  ? 'your publishedAfter/publishedBefore window and the after:/before: dates in your query'
  : outOfWindowSources.has('query')
    ? 'the after:/before: dates in your query'
    : 'your publishedAfter/publishedBefore window';
const windowQuirk = outOfWindowExcl.has('field')
  ? ' (a known Google quirk when a date window is combined with "Exclude these domains")'
  : outOfWindowExcl.has('query')
    ? ' (a known Google quirk when a date window is combined with a -site: exclusion in the query)'
    : ' (a known Google quirk on date-filtered feeds)';
if (outOfWindowDropped) log.info(`Dropped ${outOfWindowDropped} article(s) Google returned outside ${windowLabel}.`);
const windowNote = outOfWindowDropped
  ? ` Dropped ${outOfWindowDropped} article(s) that Google returned well outside ${windowLabel}${windowQuirk} — you were not charged for them.`
  : '';
const timeBudgetNote = timeBudgetExceeded
  ? ` Stopped before finishing all queries because the run was approaching its time limit — the ${pushed} article(s) already found are complete and charged normally; re-run with fewer queries, a lower "Max articles per query", or "Extract full article text" off to cover the rest.`
  : '';
const skippedPhrase = feedsSkipped ? ` ${feedsSkipped} of your ${feeds.length} total querie(s)/feed(s) were not attempted at all.` : '';
// The remedy has to survive the boundary: at maxResults=5000 (the schema maximum, re-clamped at
// MAX_RESULTS_CEILING) there is no higher value to set, so the old unconditional 'Raise "Max
// results"' sent a buyer who had already done the obvious thing back to re-run at the same cap,
// pay again and read the same line. Each run carries its own cap, so splitting the queries across
// runs is the remedy that actually works there. Same bug family as the fda-recall /
// sec-insider-trades `*AtCeiling` guards; found by bin/check-depth-remedy-ceiling once cycle 4260
// fixed its literal tokenizer (the inner `"Max results"` quotes had been splitting this very
// string into fragments that each carried only half the pattern).
const maxResultsAtCeiling = maxResults >= MAX_RESULTS_CEILING;
const capNote = maxResultsReached
  ? ` Stopped after reaching the ${maxResults}-article "Max results" limit.${skippedPhrase}${maxResultsAtCeiling
    ? ` "Max results" is already at this Actor's maximum of ${MAX_RESULTS_CEILING}, so raising it is not an option -- split your queries/RSS URLs across several runs (each run gets its own ${MAX_RESULTS_CEILING}-article cap), or narrow the date window and re-run per period.`
    : ' Raise "Max results" to get the rest.'}`
  : '';
const chargeNote = chargeLimitReached
  ? ` Stopped because the run's pay-per-result charge/budget limit was reached.${skippedPhrase} Raise the run's max charge limit to get the rest.`
  : '';
// Only shown when the pushed>0 branch below fires; the pushed===0 "why" array above already
// covers this cause on its own. Without it, a query/RSS URL that was a 100% duplicate of an
// earlier one in the same run (a common case — overlapping search terms) was invisible: pushed>0
// from the OTHER feeds suppressed every pushed===0 branch, and none of the pushed>0 branches
// below checked dedupedFeeds, so the run ended with no status message at all about it.
// Same cause, the mixed-feed branch (cycle 4012): a run pairing an inverted-window search query
// with a topic/RSS feed still pushes rows from the fixed feed, so the pushed===0 "why" array never
// fires and the only thing said about the query was a bare "No results for: <query>".
const invertedNote = invertedWindow && queries.length
  ? ` Your publishedAfter (${publishedAfter}) is later than your publishedBefore (${publishedBefore}), so that window is empty and your search quer${queries.length > 1 ? 'ies' : 'y'} returned nothing — swap the two dates.`
  : '';
// Same mixed-feed hole for the self-cancelling domain filter (cycle 4348): a run pairing a search
// query with a topic/RSS feed still pushes rows from the fixed feed, so the pushed===0 "why" array
// never fires and the only thing said about the query would be a bare "No results for: <query>".
const sitesNote = sitesCancelled && queries.length
  ? ` Your siteFilter (${siteFilter.join(', ')}) is fully excluded by your excludeSites, so your search quer${queries.length > 1 ? 'ies' : 'y'} returned nothing — remove the overlap from one of the two fields.`
  : '';
// Cycle 4300: these three per-feed clauses used to be hard-wired into the pushed>0 branch below
// with the "No results for:" part UNCONDITIONAL, so a perfectly healthy run that merely hit the
// "Max results" cap read `Pushed 3 items. No results for: none.` (live repro: run
// oE2zIda8fQ0Hi4aBr) -- the first sentence a buyer sees on a good run, and it reads like a
// malfunction. Built as a list instead so each clause disappears when it has nothing to say.
// dedupedFeeds MUST stay here: per the comment block above, this branch is its ONLY reporter.
const feedClauses = [];
if (emptyFeeds.length) feedClauses.push(`no results for: ${emptyFeeds.join(', ')}`);
if (erroredFeeds.length) feedClauses.push(`request failed for: ${erroredFeeds.join(', ')}`);
if (dedupedFeeds.length) feedClauses.push(`every item found was a duplicate already returned by another query/RSS URL: ${dedupedFeeds.join(', ')}`);
// Sentence-cased on whichever clause lands first, so dropping the leading one does not leave a
// lowercase sentence start.
const feedNote = feedClauses.length
  ? ` ${feedClauses.join('; ').replace(/^./, (c) => c.toUpperCase())}.`
  : '';
// RUN_SUMMARY: this run's completeness and its causes, in a form a buyer's pipeline can branch on
// without parsing the prose status message. Fetch with
//   GET /v2/actor-runs/<runId>/key-value-store/records/RUN_SUMMARY
// which needs no webhook. Ported cycle 4300 from the pattern in trademark-search-scraper /
// court-records-scraper so this Actor stops being one of the few in the fleet where the same
// question is only prose-answerable. Mapped onto THIS Actor's own already-computed causes.
//
// What counts as incomplete: only the things that cost the buyer ROWS they asked for. The three
// run-stopping causes come first because they truncate everything after them; `inverted-window`
// and `feed-error` affect a subset of the requested feeds.
//   NOT incomplete, on purpose:
//   - outOfWindowDropped  rows Google returned outside the requested window; dropping them is the
//                         correct answer to the input, and the buyer was not charged for them.
//   - emptyFeeds          Google genuinely has no match for that query; "none" is a real answer.
//   - dedupedFeeds        the rows existed and were already delivered by an earlier feed.
//   - decodeFailed/-RateLimited, bodiesFailed
//                         field-level degradation, not missing rows: the row ships with
//                         googleNewsUrl / articleFetchStatus saying why. Exposed as counts so a
//                         pipeline that DOES need `url` or `body` can make its own call.
const feedErrored = erroredFeeds.length > 0;
// Only a cause when there are search queries to empty out: topic/RSS feeds ignore the date window.
const windowEmptyForQueries = invertedWindow && queries.length > 0;
// Same shape for the self-cancelling domain filter (cycle 4348): siteSuffix is only appended by
// searchUrl(), so topic/RSS feeds are unaffected and this is only a cause when queries exist.
const sitesEmptyForQueries = sitesCancelled && queries.length > 0;
const complete = !pushCrashError && !maxResultsReached && !chargeLimitReached && !timeBudgetExceeded
  && !windowEmptyForQueries && !sitesEmptyForQueries && !feedErrored;
// Enum values are the FLEET's names, not locally-invented ones -- that cross-Actor consistency is
// the entire point of this record. Measured across the fleet's main.js files this cycle:
// 'time-budget' x41, 'max-results' x20, 'charge-limit' x17, 'source-error' x4 (vs 'cap' x2, which
// is the minority spelling in trademark-search-scraper and deliberately NOT copied here).
// 'inverted-window' is the one genuinely Actor-specific value: `erroredFeeds` below names which
// feeds produced a 'source-error'. 'upstream-error' (pushCrashError, checked first -- it halts the
// run outright, unlike every other cause here) is the same enum name steam-reviews-scraper /
// app-store-reviews-scraper use for their own chargeAndPush() crash bucket (c4390).
const incompleteReason = complete
  ? null
  : pushCrashError ? 'upstream-error'
    : maxResultsReached ? 'max-results'
      : chargeLimitReached ? 'charge-limit'
        : timeBudgetExceeded ? 'time-budget'
          : windowEmptyForQueries ? 'inverted-window'
            : sitesEmptyForQueries ? 'site-filter-cancelled'
              : 'source-error';
// The one named cause above is the dominant one; several can be true at once, so spell out every
// cause that actually fired rather than making a pipeline re-derive them from the booleans.
const incompleteDetails = [];
if (pushCrashError) incompleteDetails.push(pushCrashError);
if (maxResultsReached) incompleteDetails.push(`reached the maxResults cap of ${maxResults}${maxResultsAtCeiling ? ` (this Actor's ceiling -- split the queries across runs)` : ''}`);
if (chargeLimitReached) incompleteDetails.push("reached the run's pay-per-result charge/budget limit");
if (timeBudgetExceeded) incompleteDetails.push('ran out of time before every feed was attempted');
if (windowEmptyForQueries) incompleteDetails.push(`publishedAfter (${publishedAfter}) is later than publishedBefore (${publishedBefore}), so the window is empty for all ${queries.length} search quer${queries.length > 1 ? 'ies' : 'y'}`);
if (sitesEmptyForQueries) incompleteDetails.push(`every siteFilter domain (${siteFilter.join(', ')}) is also in excludeSites, so the domain filter can never match for any of the ${queries.length} search quer${queries.length > 1 ? 'ies' : 'y'}`);
if (feedErrored) incompleteDetails.push(`the RSS request failed for ${erroredFeeds.length} feed(s): ${erroredFeeds.join(', ')}`);
if (feedsSkipped) incompleteDetails.push(`${feedsSkipped} of ${feeds.length} querie(s)/feed(s) were never attempted`);
await Actor.setValue('RUN_SUMMARY', {
  delivered: pushed,
  maxResults,
  maxResultsAtCeiling,
  maxItemsPerQuery: perQuery,
  complete,
  incompleteReason,
  incompleteDetail: incompleteDetails.length ? incompleteDetails.join('; ') : null,
  // The stop flags behind `incompleteReason`, kept as individual booleans so a pipeline can tell
  // a cap stop from a clock stop without string-matching the enum.
  maxResultsReached,
  chargeLimitReached,
  timeBudgetExceeded,
  invertedWindow,
  sitesCancelled,
  // Feed accounting. `feedsRequested` counts LOGICAL feeds: a union-eligible query fetching both
  // its narrow and wide sentinel URL is ONE feed here, matching how emptyFeeds/erroredFeeds count.
  feedsRequested: feeds.length,
  feedsSkipped,
  queriesRequested: queries.length,
  // ALWAYS arrays ([] when nothing to report), so a pipeline needs no presence check -- same
  // convention as every other Actor carrying this pattern.
  emptyFeeds,
  erroredFeeds,
  dedupedFeeds,
  // Date-window accounting.
  publishedAfter: publishedAfter || null,
  publishedBefore: publishedBefore || null,
  outOfWindowDropped,
  // Per-field degradation (see the note above: none of this moves `complete`).
  fetchArticleBody: fetchBody,
  bodiesOk: fetchBody ? bodiesOk : null,
  bodiesFailed: fetchBody ? bodiesFailed : null,
  decodeFailed,
  decodeRateLimited,
  decodeDisabled,
});

if (pushCrashError) {
  // Takes priority over every branch below: it halts the run regardless of how many items had
  // already pushed cleanly before the crash, and Actor.fail() (not Actor.exit()) below is what
  // actually marks this run FAILED -- the other branches all end in a successful run.
  log.error(pushCrashError);
  await Actor.setStatusMessage(`Pushed ${pushed} item${pushed === 1 ? '' : 's'} — ${pushCrashError}`);
} else if (pushed === 0 && chargeLimitReached) {
  await Actor.setStatusMessage(`No articles returned — the run's pay-per-result charge/budget limit was reached before any article could be charged.${skippedPhrase} Raise the run's max charge limit to get results.${windowNote}`);
} else if (pushed === 0 && feeds.length && !timeBudgetExceeded) {
  // Each feed lands in exactly one of these three buckets (or pushes successfully), so they never
  // double-count the same feed — but a run mixing an unreachable RSS URL with a query Google found
  // nothing for has a REAL cause in both buckets. Reporting only the first (e.g. cycle 1549's
  // live repro: one bad feed URL + one zero-result query) told the customer to fix the URL and
  // said nothing about the query also needing a broader term. List every cause that applies.
  const why = [];
  if (erroredFeeds.length) why.push(`the RSS request failed for: ${erroredFeeds.join(', ')} (see log for the error)`);
  // The remedy swaps when the date window is the proven cause (cycle 4012): an inverted window
  // makes every search query come back empty no matter how broad it is, so the generic
  // broaden-it advice would send the customer to fix the one input that is not the problem.
  // Remedy priority: a PROVEN structural cause first, generic advice only when nothing is proven.
  // Both proven causes make every search query come back empty no matter how broad it is, so the
  // generic broaden-it advice would send the customer off to fix the one input that is not the
  // problem. The generic branch now also names siteFilter when one is set, because an allow-listed
  // publisher Google News simply does not carry is a silent zero-row cause too: measured live
  // cycle 4348, `artificial intelligence site:bbc.com` and `... site:reuters.com` each return a
  // well-formed feed with ZERO items, where site:nytimes.com/theguardian.com/cnbc.com return 100.
  const emptyRemedy = sitesCancelled && queries.length
    ? `every "siteFilter" domain (${siteFilter.join(', ')}) is also in "excludeSites", so that filter can never match — remove the overlap from one of the two fields`
    : invertedWindow && queries.length
      ? `your publishedAfter (${publishedAfter}) is later than your publishedBefore (${publishedBefore}), so that window is empty — swap the two dates`
      : siteFilter.length
        ? `try a broader query, different "country"/"language", or check your "siteFilter" domain(s) (${siteFilter.join(', ')}) — Google News carries no articles at all from some publishers, so a site filter on one returns an empty feed`
        : 'try a broader query, different "country"/"language", or check the RSS URL';
  if (emptyFeeds.length) why.push(`Google News returned zero results for: ${emptyFeeds.join(', ')} (${emptyRemedy})`);
  if (dedupedFeeds.length) why.push(`every item found was a duplicate already returned by another query/RSS URL: ${dedupedFeeds.join(', ')}`);
  if (!why.length && outOfWindowDropped) {
    // Items came back, but every one of them fell outside the requested date window. Saying
    // "Google returned zero results" here would send the customer off to widen a query that
    // is not the problem.
    why.push(`every article Google returned fell outside ${windowLabel} (try widening the dates)`);
  }
  await Actor.setStatusMessage(`No articles returned — ${why.join('; ')}.${windowNote}`);
} else if (pushed === 0 && timeBudgetExceeded) {
  await Actor.setStatusMessage(`No articles returned before the run approached its time limit.${timeBudgetNote}`);
} else if (emptyFeeds.length || erroredFeeds.length || dedupedFeeds.length || timeBudgetExceeded || maxResultsReached || chargeLimitReached) {
  await Actor.setStatusMessage(`Pushed ${pushed} items.${feedNote}${invertedNote}${sitesNote}${bodyNote}${decodeNote}${windowNote}${timeBudgetNote}${capNote}${chargeNote}`);
} else if ((fetchBody && bodiesFailed) || decodeNote || windowNote) {
  await Actor.setStatusMessage(`Pushed ${pushed} items.${bodyNote}${decodeNote}${windowNote}`);
}
if (pushCrashError) await Actor.fail(pushCrashError); else await Actor.exit();
