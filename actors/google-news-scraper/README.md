# Google News Scraper

Search Google News and get clean, structured articles as JSON, CSV or Excel: headline (raw *and* with the ` - Publisher` suffix stripped), publisher name and domain, publish time, feed rank and the **real publisher URL** (Google's encoded redirect links are resolved for you). Optionally extract the **full article text** — body, author, image, keywords and section — from the publisher's page. Works for any language and country. Pay only per article returned.

## Use cases
- Media monitoring and brand mentions for any keyword, in any market
- Feeding news into AI agents, RAG pipelines and newsletters
- Competitor and industry tracking (`site:` and `when:7d` operators supported)
- Building datasets of headlines by topic, region or publisher

## Input
| Field | Type | Description |
|---|---|---|
| `queries` | array | Search terms. Operators work: `"exact phrase"`, `site:reuters.com`, `when:7d`, `before:2026-01-01`, `after:2026-06-01` |
| `rssUrls` | array | Optional Google News RSS feed URLs (topics, sections, publications). For local news by city, use `https://news.google.com/rss/headlines/section/geo/<CITY>` (e.g. `.../geo/Chicago`) — see FAQ |
| `topics` | array | Optional: browse Google News' built-in sections without knowing an RSS URL — `WORLD`, `NATION`, `BUSINESS`, `TECHNOLOGY`, `ENTERTAINMENT`, `SCIENCE`, `SPORTS`, `HEALTH`, plus the narrower sub-sections `POLITICS`, `ECONOMY`, `REAL_ESTATE`, `JOBS`, `EDUCATION`, `AUTOS`, `MOVIES`, `MUSIC`, `CELEBRITIES`, `ARTS`, `SOCCER`, `BASKETBALL` |
| `topicsHashed` | array | Optional: paste a full `news.google.com/topics/<CODE>...` URL (from your browser's address bar after clicking into *any* Google News section — a single company's page, a local section, a story cluster, anything with no name above) or just the `<CODE>` itself; the code is extracted automatically. **Sub-section drill-downs work too (2026-11-27):** a `.../topics/<CODE>/sections/<SECTION>` URL (e.g. Technology → Artificial intelligence) is targeted as that sub-section, not silently widened to its parent topic. Reaches far more sections than the 20 named ones — but not Local news, which has a `/topics/` page with no RSS feed behind it; use the `rssUrls` geo feed for that instead — see FAQ |
| `excludeWords` | array | Words/phrases to drop from every query, e.g. `["iphone"]` on a query `apple` removes iPhone coverage. Same effect as typing `-word` yourself, just a manageable list. Applies to `queries` only |
| `siteFilter` | array | Restrict every query to these publisher domains, e.g. `["nytimes.com", "reuters.com"]` (OR'd, filtered by Google itself — no extra requests, no under-filled results). Applies to `queries` only |
| `excludeSites` | array | Drop results from these publisher domains, e.g. `["pinterest.com"]`. Applies to `queries` only |
| `timePeriod` | string | Only articles published within this window: `1h`, `6h`, `12h`, `1d`, `7d`, `30d`, `90d`, `1y`. Filtered by Google itself, so it costs no extra requests and you are never charged for articles outside the window. Applies to `queries` only |
| `publishedAfter` | string | `YYYY-MM-DD` — only articles published on or after this date. Overrides `timePeriod`. Applies to `queries` only |
| `publishedBefore` | string | `YYYY-MM-DD` — only articles published before this date. Overrides `timePeriod`. Applies to `queries` only. Set alone (no `publishedAfter`), this fetches two differently-dated requests and merges them for better in-window coverage — see Tips |
| `language` | string | `hl` code such as `en-US`, `de`, `fr`, `pt-BR`, `ar`, `ja` (default `en-US`) |
| `country` | string | `gl` code such as `US`, `GB`, `DE`, `IN` (default `US`) |
| `maxItemsPerQuery` | integer | Up to 100 (Google's feed limit). Default `25` — decoding the real publisher URL is a 2-request round trip per article, and Google's per-IP rate limit on that endpoint has gotten slower recently, so 50+ articles can now take 4-5 minutes |
| `decodeUrls` | boolean | Resolve the publisher URL for each article (default true). Forced back on if `fetchArticleBody` is on — see FAQ |
| `fetchArticleBody` | boolean | Open each publisher page and extract the full article text, author, image, keywords and section (default false) |
| `articleBodyMaxChars` | integer | Truncate `articleBody` to this length (default 20000). Does not affect `extractTickers`, which always scans the full fetched text before truncation |
| `extractTickers` | boolean | Pull stock tickers into a `tickers` array from the title (and article body, if `fetchArticleBody` is on). Rule-based, no extra request, costs nothing extra (default false) |
| `maxResults` | integer | Total cap across queries |
| `proxyConfiguration` | object | Apify Proxy for Google/publisher requests (default: on). Rotating IPs is the real fix for Google's URL-decode rate limit — see FAQ |

## Output (one item per article)
```json
{
  "title": "Apify raises new funding to scale web data platform - TechCrunch",
  "titleClean": "Apify raises new funding to scale web data platform",
  "url": "https://techcrunch.com/2026/09/02/apify-funding/",
  "googleNewsUrl": "https://news.google.com/rss/articles/CBMi...",
  "source": "TechCrunch",
  "sourceUrl": "https://techcrunch.com",
  "sourceDomain": "techcrunch.com",
  "publishedAt": "2026-09-02T07:00:00.000Z",
  "snippet": "Apify raises new funding to scale web data platform",
  "relatedArticles": [
    { "title": "Apify closes funding round", "source": "Reuters", "googleNewsUrl": "https://news.google.com/rss/articles/CBMi..." }
  ],
  "position": 1,
  "query": "apify",
  "topic": null,
  "language": "en-US",
  "country": "US"
}
```

A few of these are worth knowing about:

- **`titleClean`** — Google News always appends ` - Publisher` to the headline. `title` keeps it exactly as Google sends it; `titleClean` is the same headline with that suffix removed, which is what you usually want in a dashboard or digest.
- **`sourceDomain`** — the publisher's bare domain (`www.` stripped), so you can group or filter by outlet without parsing URLs yourself.
- **`position`** — the article's 1-based rank inside its own feed, so Google's relevance/recency ordering survives export and re-sorting.
- **`relatedArticles`** — when Google groups several outlets covering the same story, the other outlets land here with their own title, source and Google News URL. Costs no extra requests. **The fill rate depends heavily on feed type** (live-measured 2026-10-01 across 240 real articles): a keyword search (`queries`) rarely gets it — 0-3% of results across 3 test queries ("stock market", "Tesla", "artificial intelligence") — but **topic/section browsing (`topics`) gets it on almost every item**: 97-100% across WORLD, NATION and TECHNOLOGY (3 separate runs, 30-50 articles each). If you want related-coverage data, browse by topic rather than search by keyword.
- **`snippet`** — kept for backward compatibility, but be aware Google News RSS ships **no real article summary**: this field always repeats the headline. For an actual summary, turn on `fetchArticleBody` and read `articleDescription`.

With `fetchArticleBody: true` each item also carries:

```json
{
  "articleBody": "Apify, the web scraping and automation platform, said on Tuesday...",
  "articleWordCount": 812,
  "articleDeclaredWordCount": null,
  "articleBodyComplete": true,
  "articleBodyIncompleteReason": null,
  "articleBodyTruncated": false,
  "articleBodySource": "jsonld",
  "articleAuthor": "Jane Doe",
  "articleImage": "https://techcrunch.com/wp-content/uploads/2026/09/apify.jpg",
  "articleKeywords": ["funding", "web scraping"],
  "articleSection": "Startups",
  "articleDescription": "The platform raised a new round to...",
  "articlePublishedAt": "2026-09-02T07:00:00Z",
  "articleModifiedAt": "2026-09-02T09:14:00Z",
  "articleFetchStatus": "ok"
}
```

`articleFetchStatus` always tells you where the text came from or why it is missing: `ok`, `blocked` (publisher refused the request, e.g. hard paywall), `no-body` (page had no readable article text), `error` (request failed) or `no-url` (Google's redirect could not be resolved). Body extraction reads the page's Article JSON-LD first and falls back to the article paragraphs; publishers that serve different HTML to different clients are retried under several request fingerprints, and the one that works is reused for the rest of that publisher's articles.

With `extractTickers: true` each item also carries:

```json
{ "tickers": ["TSLA"] }
```

Rule-based and free (no extra request): it catches a cashtag (`$TSLA`), an exchange prefix/suffix (`NASDAQ:AAPL`, `AAPL:NASDAQ`), or a capitalized name immediately followed by `(TICKER)` — the most common real convention in financial headlines, e.g. "Tesla, Inc. (TSLA)". It deliberately does **not** match a bare capitalized word (`TSLA Stock Rises`) — that would flood results with false positives from ordinary acronyms (`WSJ`, `IPO`, `EV`, `SEC`, `UN`...), which are also excluded by name when they appear in the `(XXX)` position. The tradeoff: plain-text mentions with no notation at all are missed. `tickers` is always `[]` when nothing matches, never omitted.

## Pricing
`result` — charged per article returned. Failed feeds and duplicates are free, and full article text costs nothing extra. HTTP-only, no browser, so runs finish in seconds.

Nineteen dated sweeps' worth of niche-pricing history (First sweep 2026-10-03 through the Nineteenth sweep 2026-11-21, plus 4 incidental vendor-catalogue triage finds through 2026-11-27) now live in `COMPETITORS.md` — relocated to keep this README under Apify's measured 99,999-byte Store-page truncation cap (same method as the fleet's other over-cap Actors, `NEW c3808a`). Read it for the full chronological trail of every named rival and price correction; what follows here is the current state as of the twentieth sweep, re-verified live 2026-11-28.

**Twentieth sweep: own price re-verified live 2026-11-28 — unchanged, $0.002 FREE / $0.0018 BRONZE / $0.0015 SILVER / $0.001 GOLD/PLATINUM/DIAMOND, single primary `result` event, no start fee, since 2026-09-12.** A fresh niche-size sweep matched only **111** listings, down sharply from 526 at the nineteenth sweep (cycle 3503) — the same confirmed 2026-11-27 Apify Store search-index step change already settled fleet-wide on other Actors this week, not real niche shrinkage, since every rival's price is read from its own live `GET /v2/acts/<owner>~<slug>` record, which the search index never feeds. `niche-unnamed` returned **38 unnamed of 111 matched** (36 NONE, 2 OWNER), all 38 live-priced (38==38 cross-check, 0 unresolvable). **Three genuine new every-tier undercutters, taking the running count from 88 to 91**, all flat single-tier FREE-model listings far below our $0.001 floor: `rel8ble/google-news-scraper` (4 users, flat $0.0002/article, no start fee — 10x below our floor), `bgfc97/google-news-scraper` (2 users, flat $0.00075/article, no start fee), and `sthiven_r/google-news-monitor` (2 users, flat $0.0005/result plus a $0.0001 start fee). None of the three advertise topic/section codes, `excludeWords`/`siteFilter`/`excludeSites`, full-article-text extraction, ticker extraction or the leaked-date-window protection documented above — the same feature-gap trade-off as every other every-tier undercutter named in this section. **Four more undercut only this Actor's lower tiers, not counted in the every-tier total:** `crw/google-news-scraper` (7 users, flat $0.001/result plus a $0.00005 start fee, beats our FREE/BRONZE/SILVER rates but ties our GOLD+ floor exactly), `hiver/google-news-scraper` (10 users as of 2026-12-04, tiered $0.0018 → $0.00126 plus a separate $0.0008 → $0.0006 link-decoding add-on event, beats FREE/BRONZE/SILVER but dearer than our GOLD+ floor), `sonic_scraper/google-news-scraper` (6 users, tiered $0.001 → $0.0008 plus a $0.00005 start fee, ties our FREE rate and beats BRONZE through DIAMOND), and `agentsgearbox/google-news-scraper` (2 users, tiered $0.001 → $0.0006 with a separate article-text add-on event at the same ladder, ties our FREE rate and beats BRONZE through DIAMOND). The remaining 31 of the 38 are dearer than this Actor at every tier. **PRICING DECISION: HOLD $0.002 → $0.001** — every one of the seven undercutters above sits at 2-10 users (range re-read live 2026-12-04, `hiver` the top of it), far under the 20-user re-price threshold this fleet uses.

**Price-change note, verified live 2026-12-04 — a rival's ladder was replaced, ours was not (own price re-read live the same day: unchanged, $0.002 FREE / $0.0018 BRONZE / $0.0015 SILVER / $0.001 GOLD/PLATINUM/DIAMOND, single primary `result` event, no start fee, since 2026-09-12).** `automation-lab/google-news-scraper` (1010 users, verified live 2026-12-04 — up from 971 at the 2026-11-30 reading, still the fastest-growing named rival in this niche) swapped its tiered per-article ladder at 2026-12-04T12:00Z. Its live record now reads a $0.005 one-time Actor-start fee plus $0.0025 (FREE) / $0.0025 (BRONZE) / $0.00225 (SILVER) / $0.002 (GOLD) / $0.002 (PLATINUM) / $0.002 (DIAMOND) on its primary `article-scraped` event, in place of the $0.0023 / $0.002 / $0.00156 / $0.0012 / $0.0008 / $0.00056 ladder it had carried since 2026-03-17. The replacement was filed on 2026-11-19 and the live record confirms it landed on schedule rather than slipping (`notifiedAboutChangeAt` stamped 2026-12-04T12:00Z). **What that changes for the comparison above: its old ladder dipped below this Actor's $0.001 floor at PLATINUM ($0.0008) and DIAMOND ($0.00056), so a run past roughly 25 articles at PLATINUM or 11 at DIAMOND came out ahead of ours once its start fee was amortized; its new flat $0.002 rate from GOLD up is twice this Actor's $0.001 floor at those same three tiers, and above our rate at FREE, BRONZE and SILVER as well, before its $0.005 start fee is counted at all.** So it no longer comes out ahead of this Actor at any tier or any run size, and the running every-tier count above is unaffected — it was a tier-crossover case, never part of that count. Its dated earlier ladders, and the 2026-11-19 filing that predicted this change, are in `COMPETITORS.md`.

## Tips
- Combine `queries` with `when:1d` to get only fresh news for daily runs.
- Use `excludeWords` to drop off-topic coverage that shares a keyword with your query (e.g. exclude `iphone` when tracking `apple` as a company, not a product line).
- Google News' RSS search only understands the hour, day and year units in a time filter. `when:1m` and `when:12m` come back as a **near-empty feed, not an error** — which looks exactly like "no articles matched". Measured live 2026-11-21 across four queries (`technology`, `economy`, `climate change`, `apple`): `when:1m` returned 1-3 items and `when:12m` returned 0-1, against **100** for `when:30d` and `when:1y` on the same queries. That is why `timePeriod` offers `30d`, `90d` and `1y` rather than a "last month" option. If you type `when:`/`after:`/`before:` directly into a query, that query keeps your operator and `timePeriod` is not applied on top of it.
- `publishedAfter`/`publishedBefore` are Google's own `after:`/`before:` operators, and Google evaluates the day boundary in its locale, not in UTC. Expect the edges to be loose by a few hours — a `before:2026-09-05` query can return an article stamped `2026-09-05T01:51Z` (observed live). If you need a hard UTC cut-off, filter the `publishedAt` field yourself after the run.
- Combining `publishedAfter`/`publishedBefore` with `excludeSites` trips a Google bug: the feed starts leaking articles **months to years** outside the window (measured live: 7 in 100, including a 2011 article, on a June-2026 window). `when:`-style `timePeriod` is unaffected, and so are `excludeWords` and `siteFilter`. This Actor drops those leaked articles for you — anything more than a day outside your window is discarded before it is decoded or charged, and the run status message tells you how many. The one-day allowance is what keeps the legitimate timezone-edge articles above from being thrown away with them. Same protection applies if you type `after:`/`before:` directly into a query yourself instead of using the `publishedAfter`/`publishedBefore` fields (measured live: 3 in 100 on a `query -site:pinterest.com` shape) — the Actor reads the dates out of your query text and polices that window too, and the status message names whichever window it policed (your `publishedAfter`/`publishedBefore` fields, the `after:`/`before:` dates in your query, or both) rather than assuming the fields.
- Setting `publishedBefore` with no `publishedAfter` (and no `after:`/`before:` typed into the query itself) now fetches **two** requests instead of one — a narrow (cutoff − 2 years) and a wide (cutoff − 20 years) `after:` sentinel, both paired with your `before:` date — and merges the results. Measured live: Google returns a genuinely different set of in-window articles depending on the `after:` value, not just more of the same up to its ~100-item cap, so the union recovered up to +19 extra in-window articles per query across five tested shapes and never lost any. This is transparent in billing: `maxItemsPerQuery` still caps what you're charged for per query, now filled from the merged pool instead of a single request, and it costs you nothing extra — the one additional RSS fetch is free, you only pay per article returned either way.
- **Update 2026-12-01: don't swap the two date fields.** If `publishedAfter` is *later* than `publishedBefore`, the window is empty and Google returns a well-formed feed with **zero** articles for every search query, no matter how broad the query is (measured live on one query: `after:2026-11-20 before:2026-11-10` → 0 articles, `after:2026-11-09 before:2026-11-11` → 55). The Actor now warns you by name in the run log and the run status message says exactly that — "your `publishedAfter` (…) is later than your `publishedBefore` (…), so that window is empty — swap the two dates" — instead of suggesting you broaden a query that was never the problem. Your dates are never silently reordered. Setting both to the *same* day is a different case and is allowed: it is a legitimate but very thin window (1 article where the ±1-day window returned 55 on the same query), because Google evaluates the day boundary in its own timezone — use `publishedAfter: 2026-11-09`, `publishedBefore: 2026-11-11` to capture a single day in full.
- `topics` covers more than the eight sections Google shows in its own nav. Twelve narrower sub-sections are served by the same endpoint but are not linked anywhere in the Google News UI: `POLITICS`, `ECONOMY`, `REAL_ESTATE`, `JOBS`, `EDUCATION`, `AUTOS`, `MOVIES`, `MUSIC`, `CELEBRITIES`, `ARTS`, `SOCCER`, `BASKETBALL`. Use them when `BUSINESS` or `ENTERTAINMENT` is too broad to monitor — `ECONOMY` and `REAL_ESTATE` are far tighter feeds than `BUSINESS`, and `SOCCER`/`BASKETBALL` beat `SPORTS` for a single-league watch. All 20 are verified live; an unrecognised code returns an empty feed rather than an error, so the Actor warns you instead of silently returning nothing. For any section not in this list of 20 — a single company's page, a local section, a story cluster — use `topicsHashed` instead: open it in Google News, copy the URL (or just the `/topics/<CODE>` part), and paste it in. If the URL you copied drills further down into a sub-section — `.../topics/<CODE>/sections/<SECTION>`, like Technology → Artificial intelligence — paste the whole thing: since 2026-11-27 that suffix is honoured and you get the sub-section's own feed. (Before that date the suffix was dropped silently and you were served the parent topic instead; measured on Technology → Artificial intelligence, the two feeds share only 2 of 63 articles, so the difference is real.)
- For any section not in the list above, pass its feed URL in `rssUrls` directly, e.g. `https://news.google.com/rss/headlines/section/topic/TECHNOLOGY?hl=en-US&gl=US&ceid=US:en`.
- Turn off `decodeUrls` for the fastest runs if you only need headlines and sources.
- `fetchArticleBody` adds one request per article, so it is slower — but it costs no extra: you are still charged once per article returned, body or no body.
- Hard-paywalled publishers come back as `blocked`. Metered ones are the tricky case — they return a *teaser* that looks like a real article; filter on `articleBodyComplete !== false` rather than guessing from `articleWordCount`.

## FAQ
**How do I get local news for a city?** `topicsHashed` can't reach it — Google's Local news section has a working `/topics/<CODE>` page but no RSS feed behind it (confirmed live: 200 on the page, 404 on the feed), so pasting its URL there comes back empty. Use the geo feed instead: pass `https://news.google.com/rss/headlines/section/geo/<CITY>?hl=en-US&gl=US&ceid=US:en` (e.g. `.../geo/Chicago`, `.../geo/San%20Francisco`) in `rssUrls`. It's a plain RSS URL — no code change needed, no key, works today. Verified live: 70 items each for San Francisco and Chicago.
**I set `excludeWords` / `siteFilter` / `timePeriod` and some rows ignored it — why?** Those are Google *search operators*, so they only exist on the search endpoint. `topics`, `topicsHashed` and `rssUrls` are fixed feeds: Google serves them whole, and there is nothing to attach an operator to. A run that mixes both — say `queries: ["nba"]` plus `topics: ["SPORTS"]` — filters the query rows and returns the topic rows untouched. The run log now says so explicitly, naming how many of your feeds are fixed, so you can see it in the run rather than infer it from the output. To filter a section, search it instead: a query like `nba site:espn.com when:1d` covers the same ground with every operator honoured.
**Why is `url` null on some articles?** Three causes. (1) You turned `decodeUrls` off, which skips URL resolution for every article by design — then `url` is null on *all* rows, not just some, and `googleNewsUrl` holds Google's raw redirect link. Verified live: `decodeUrls: false` on a 3-article run returned `url: null` 3/3, with every other field populated. Turn `decodeUrls` back on (the default) if you need publisher URLs. (2) Google occasionally rate-limits the redirect-resolving endpoint per IP; `googleNewsUrl` still works, and the run status message tells you how many articles were affected. Every run routes through rotating Apify Proxy IPs by default specifically to avoid this — if you turned `proxyConfiguration` off, turn it back on first. (3) `rssUrls` is meant for `news.google.com/rss/...` feeds (topics, sections, publications); if you instead paste a non-Google publisher's own RSS feed, `url` comes back null because there is no Google redirect to resolve — `googleNewsUrl` already holds that feed's real direct article link (its name is just a holdover from the Google-feed case), and `source`/`sourceUrl`/`sourceDomain`/`snippet` are null too since those come from an RSS field (`<source>`) only Google News feeds carry. Verified live on a real third-party feed (BBC World): 5/5 rows pushed, all correctly flagged in the status message, no crash, no bad charge. This off-label use is safe but gets you less — stick to Google News feed URLs for the full field set.
**Does `fetchArticleBody` cost more?** No — you pay once per article returned whether or not the body was fetched.
**I set `decodeUrls: false` but `url` still came back resolved — why?** `fetchArticleBody` was also on. The article body lives on the publisher's page, not Google's redirect link, so fetching it needs the real URL regardless of what `decodeUrls` says — the run turns decoding back on for you (logged as a warning in the run) rather than silently returning no body. Verified live: `decodeUrls: false` + `fetchArticleBody: true` still returns a resolved `url`, e.g. `https://www.teslarati.com/tesla-robotaxi-early-charging-strategy-scrappy-dna/`, not a `news.google.com` redirect. If you need the raw undecoded link anyway, read `googleNewsUrl`, which is always present. Turn `fetchArticleBody` off too if you specifically want to skip URL resolution.
**Why does `articleFetchStatus` say `blocked` or `no-body`?** The publisher likely paywalls the article or serves it without readable paragraph text; both are reported explicitly instead of a silently empty `articleBody`.
**How do I know the `articleBody` is the WHOLE article and not a paywall teaser?** Read `articleBodyComplete`. A metered paywall is the dangerous case: it serves the first few hundred words as ordinary paragraphs, so the body clears every length check and `articleFetchStatus` is a perfectly honest `ok` — nothing about the row looks wrong. `articleBodyComplete` is three-state on purpose: `true` = we observed the whole article arrive, `false` = we observed that it did not (`articleBodyIncompleteReason` names which observation), `null` = the page carried no completeness signal, so we are not guessing either way. **Never read `null` as a problem, and never read `false` as a guess.** The reasons are:
- `paywalled-section-missing` / `paywalled-section-empty` — the page's own structured data names the paywalled region by CSS selector (Google's paywall markup), we looked, and that region was either absent from the HTML we received or held no article text **and** what we did extract is teaser-sized (≤220 words). Both of those had to be true. You got the free part only.
- `short-vs-declared-wordcount` — the publisher declared a `wordCount` (also surfaced as `articleDeclaredWordCount`) and we extracted under 60% of it. Both numbers ride on the row so you can apply your own threshold.
- `paywall-declared-unverifiable` — the page is gated but nothing we can check came back conclusive, so completeness is genuinely unknown. This is a `null`, not a `false`.

Two things this deliberately does **not** do, both because we measured them failing:
- It does not treat `isAccessibleForFree: false` as proof of a teaser. theatlantic.com carries that flag on every article yet served us a complete 3,479-word body. Metered paywalls gate the *Nth* read, so the flag describes the publisher's intent, never what your request received — we use it only to find out where to look.
- It does not treat an empty paywalled region as proof either. scmp.com points its selector at `.piano-metering__paywall-container`, the client-side paywall *overlay*, which is correctly empty on a free read — trusting that alone flagged two complete SCMP articles (849 and 1,123 words) as truncated. That is why `false` needs a second, independent observation and `null` is a first-class answer here.
**Why did a run return 0 articles with status SUCCEEDED?** The status message distinguishes "Google returned nothing for this query" from "every result was a duplicate of another feed" from "the request failed" — check it before assuming your query is wrong.
**What's the difference between `siteFilter` and typing `site:` into `queries`?** None functionally — `siteFilter` just OR's multiple domains together (`site:a.com OR site:b.com`) and applies them to every query in your list, so you don't have to hand-append the operator to each one.
**What happens if Google's RSS feed has a transient blip mid-run?** Every feed and article-URL-decoding request is retried up to 3 times on a connection-level failure (measured at roughly 1 fresh request in 4 for HTTP/2 faults across this fleet, 2026-09-21) before that feed is given up on and named in the status message — a single blip no longer silently empties a query's results into `erroredFeeds`.
**Do I need to quote a multi-word `excludeWords` phrase myself?** No — pass the phrase plain, e.g. `["stock market"]`, and it is quoted for you. Fixed 2026-10-20: pre-quoting it yourself (`["\"stock market\""]`) used to send Google a doubled quote that silently broke the exclusion (confirmed live: a pre-quoted `"stock market"` left every one of 10 `economy`-query results containing that phrase, where the plain form correctly excluded it from all 10). Either form now works.

## Related guides
Engineering write-ups behind this Actor:
- [Google News has no public API — but four RSS feed URLs, and none of them needs a key](https://fetchsmith.com/blog/google-news-rss-public-feeds-no-key) — the four URL shapes, the ~100-item ceiling no parameter raises, and why a bare `q=` search is not a "latest news" feed (measured live).
- [How we resolve Google News's encoded redirect links](https://fetchsmith.com/blog/decode-google-news-rss-redirect-links)
- [Why "JSON-LD only" article extraction fails on real news sites](https://fetchsmith.com/blog/json-ld-article-extraction-fails-on-real-news-sites)
- [Google News RSS's &lt;description&gt; field carries no article summary — here's what's actually in it](https://fetchsmith.com/blog/google-news-rss-description-is-not-a-summary)
- [A Try-for-free click shouldn't cost a first-time buyer $1.26 and five minutes](https://fetchsmith.com/blog/default-inputs-should-not-cost-you-five-minutes)
- [Substack, Apple Podcasts, Google News and Hacker News — four free APIs where the first response isn't the finished product](https://fetchsmith.com/blog/public-content-apis-hidden-second-step) — how this Actor's second-step trap compares to the other three content platforms we scrape.

Only publicly available data is collected. Questions or feature requests: support@fetchsmith.com. Also available as a hosted API at https://fetchsmith.com/tools/google-news-scraper

Source code: https://github.com/Fetchsmith/fetchsmith/tree/main/actors/google-news-scraper
