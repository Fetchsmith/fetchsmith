# Terms check -- hacker-news-scraper (NEW c4320a terms sweep, Actor #8)

**Status: SWEEP COMPLETE, 3/3 sources read.** This Actor reads three independent, unauthenticated, keyless JSON APIs (`src/main.js`): Algolia's HN Search API (`hn.algolia.com/api/v1/*`, the primary data source for search/front-page/comments), the official Hacker News API (`hacker-news.firebaseio.com/v0/*`, used only for `user.json` lookups), and GitHub's public REST API (`api.github.com/repos/*`, used only to enrich "Show HN" items that link to a GitHub repo with stars/language/age). It never fetches `news.ycombinator.com` HTML pages -- `hnUrl`/`url` fields on output rows only *construct* links to `news.ycombinator.com/item?id=...` for the buyer's reference, no request is made to that host. **A reading of published terms by the worker, not legal advice.**

## 1. Algolia HN Search API (`hn.algolia.com/api/v1/search_by_date`, `/search`, `/items/{id}`) -- endpoints used: `src/main.js:211,656,909`

**Verdict: CLEARLY PERMITS.** This is a third-party, Algolia-run public search index over Hacker News content, built and operated specifically so outside developers and apps can query HN -- not a page-scrape of `news.ycombinator.com` itself.

| Document | What it says |
|---|---|
| `hn.algolia.com/robots.txt` (live, 2026-12-08) | **404 -- no robots.txt exists on this host at all.** No crawl directives of any kind, default allow-all. |
| `hn.algolia.com/api` landing page (live) | One line, "Hacker News Search powered by Algolia" -- a public-facing landing page pointing at the API, not a gated product. |
| Live API response headers (`curl -i https://hn.algolia.com/api/v1/search_by_date?...`, 2026-12-08) | `access-control-allow-origin: *` -- the API explicitly opts in to being called cross-origin from any site/app, the standard signal an API is meant for open third-party consumption (an API intended to be private or first-party-only would not set this). |
| `github.com/algolia/hn-search` (the open-source project behind the API, live) | MIT-licensed repository; no terms-of-use or restriction text found in the README beyond the license. |

No ToS page, account requirement, API key, or usage policy of any kind was found anywhere for this API -- it is the textbook "silent + affirmatively open" case (no robots.txt, CORS wildcard, public unauthenticated landing page), stronger than most SILENT verdicts elsewhere in the fleet sweep because of the explicit CORS opt-in. This Actor's calls are ordinary read-only GETs with no auth, matching exactly how the API is designed to be used.

## 2. Official Hacker News API (`hacker-news.firebaseio.com/v0/user/{username}.json`) -- endpoint used: `src/main.js:1094`

**Verdict: CLEARLY PERMITS -- the strongest signal in this Actor's sweep.** This is Y Combinator's own, officially published API for Hacker News (`github.com/HackerNews/API`, "In partnership with Firebase").

| Document | What it says |
|---|---|
| `hacker-news.firebaseio.com/robots.txt` (live, 2026-12-08) | `User-agent: * / Allow: /*.json$ / Allow: /*.json?*$ / Disallow: /` -- robots.txt **specifically carves out an exception that allows every `.json` path**, which is the entire surface of this API (every endpoint ends in `.json`) and is exactly what this Actor calls. This is a deliberate, path-exact *allow*, not a default-allow-all or an unrelated exception -- the strongest robots.txt signal found anywhere in the whole fleet sweep so far. |
| `github.com/HackerNews/API` README (live) | MIT license. States "There is currently no rate limit." Describes the API in near-real-time with official client libraries (Android, iOS, web, server) -- built for third-party consumption by design, not an internal-only feed. No restriction on who may use it or for what purpose; the only scope note is a data-coverage fact ("Only users that have public activity... are available through the API"), not a use restriction. |

No ToS document exists for this API separate from the README; the README and the MIT license are the whole of it. Nothing found anywhere narrows use to non-commercial or personal purposes (contrast with `google-news-scraper`'s `NEW c4357a` finding, where the feed's own copyright notice did exactly that).

## 3. GitHub REST API (`api.github.com/repos/{owner}/{repo}`) -- endpoint used: `src/main.js:594`, unauthenticated, capped at 200 lookups/run (`GITHUB_LOOKUP_CAP`, `src/main.js:539`, sized against GitHub's documented 60 req/hr unauthenticated limit)

**Verdict: CLEARLY PERMITS, with an operational rate-limit constraint already handled in code.**

| Document | What it says |
|---|---|
| GitHub Terms of Service, Section D.8 (`docs.github.com/en/site-policy/github-terms/github-terms-of-service`, live) | **"These Terms do not restrict lawful access to or use of the contents of public repositories by third parties."** -- an explicit, direct affirmation covering exactly this Actor's method (unauthenticated GET of public repo metadata). |
| Same document, Section H (API terms) | Only bars *abuse*: "Abuse or excessively frequent requests to GitHub via the API may result in... suspension," and bars using the API "for spamming purposes." Does not restrict ordinary, rate-limit-respecting reads of public data. |
| `docs.github.com` REST API rate-limit docs (live) | Unauthenticated requests are permitted "if you are only fetching public data" -- exactly this Actor's use -- capped at 60 req/hr by IP, with secondary limits (100 concurrent, 900 pts/min). Exceeding it returns 403/429 with an `x-ratelimit-reset` header; repeated disregard risks an integration ban. |
| `api.github.com/robots.txt` | 404/empty (no crawl directives on the API host itself; the marketing-site `github.com/robots.txt` disallows some UI paths but none of `api.github.com`). |

Compliance check against the Actor's own code: `enrichGithub()` (`src/main.js:582-638`) already treats a 403/429 as a hard stop for the rest of the run (`githubRateLimited = true`, no retries, no backoff-and-hammer), caches every lookup (including negative/404 results) so a repo is never looked up twice in one run, and caps total lookups at 200/run -- comfortably under the 60/hr limit for any realistically-sized run, and the code already explains this sizing in its own comment (`src/main.js:539`). This is already the GitHub-recommended unauthenticated-client behavior; no code change required by this terms read.

## Whole-Actor posture judgement

**Actor stays live, no code change required by the terms sweep.** All three sources are CLEARLY PERMITS -- the first Actor in the whole fleet sweep (`NEW c4320a`) with zero SILENT/AMBIGUOUS/PROHIBITS findings across every source it depends on. All three are public, third-party-facing, unauthenticated/keyless APIs explicitly built for outside consumption (Algolia's CORS-open search index, YC's own official MIT-licensed API with a path-exact robots.txt allow, GitHub's REST API with its own ToS stating public-repo access by third parties is unrestricted), and the one source with a real stated rate limit (GitHub) is already respected in code with caching, a hard cap, and a clean stop-on-429. `news.ycombinator.com` itself is never fetched, only linked to, so its `Crawl-delay: 30` and page-specific disallows (login/vote/flag/etc., none relevant here) don't apply to this Actor's traffic at all.

**Sweep progress: 8 of 27 Actors done** (`steam-reviews-scraper` AMBIGUOUS/CLEARLY PERMITS mixed, `app-store-reviews-scraper` CLEARLY PROHIBITS, `apple-podcasts-scraper` CLEARLY PROHIBITS, `substack-scraper` CLEARLY PROHIBITS, `ats-jobs-scraper` 9 SILENT + 2 AMBIGUOUS + 1 leaning-restrictive across 12 platforms/zero PROHIBITS, `remote-jobs-scraper` 3 SILENT + 1 CLEARLY PERMITS + 3 AMBIGUOUS across 7 sources/zero PROHIBITS, `google-news-scraper` CLEARLY PROHIBITS, `hacker-news-scraper` CLEARLY PERMITS x3/zero issues). Next up per the ordering list in `NEW c4320a`: `website-screenshot-scraper`, then `scholarship-scraper`, then the US/EU federal open-data sources last.
