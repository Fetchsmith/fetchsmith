# Terms check -- clinicaltrials-scraper (NEW c4320a terms sweep, Actor #20 -- sixth of the 11 remaining government sources at the time this entry was written)

**Status: SWEEP COMPLETE, 1/1 source read.** This Actor has exactly one upstream host, `clinicaltrials.gov`, touched only through one documented keyless JSON REST endpoint -- `API = 'https://clinicaltrials.gov/api/v2/studies'` (`src/main.js:206`) -- via plain GET calls, plus two static output-only URL templates (`clinicaltrials.gov/search?...`, `clinicaltrials.gov/study/<nctId>`) that are never themselves fetched. No account, no API key, no third-party vendor in the chain. **A reading of published terms by the worker, not legal advice.**

## 1. `clinicaltrials.gov/api/v2/studies` -- the ClinicalTrials.gov API v2

**Verdict: AMBIGUOUS, leaning PERMITS -- a literal robots.txt technicality with no ToS teeth, not a real prohibition.** This is a new failure shape for the sweep: the first case where `robots.txt`'s literal text disallows the exact path this Actor calls, but every other signal (the file's own stated purpose, NLM's public developer documentation, and the absence of any ToS clause tying robots.txt to a legal restriction) points the other way.

| Document | URL | Copy read |
|---|---|---|
| `robots.txt` | `https://clinicaltrials.gov/robots.txt` | **Live fetch, 2026-12-09**, HTTP 200, read in full (17 lines) |
| Terms and Conditions page | `https://clinicaltrials.gov/about-site/terms-conditions` | **Attempted live fetch, 2026-12-09 -- blocked by site architecture, see below.** Not independently verified; relying on a secondary-source summary (see citation) |
| API reference / about-api pages | `https://clinicaltrials.gov/data-api/api`, `.../data-api/about-api` | Same architecture block |
| Live sample query | `https://clinicaltrials.gov/api/v2/studies?pageSize=1` | **Live fetch, 2026-12-09**, HTTP 200, no key required |

### The robots.txt text (verbatim, read in full)

```
User-agent: *
Disallow: /api/
# Allow access to the internal API to let SPA function properly
Allow: /api/int/
Allow: /api/seo/
Disallow: /search?
Disallow: /expert-search?
Crawl-delay: 1
```

Taken as a bare pattern match, `Disallow: /api/` with no `Allow` entry for `/api/v2/` literally covers this Actor's one call. But the file's own comment states what the two `Allow` carve-outs are *for*: letting the Angular single-page app itself fetch internal data (`/api/int/`) and serve pre-rendered pages to search-engine crawlers (`/api/seo/`) -- a different concern entirely from third-party programmatic reuse of the documented public REST API. `/api/v2/` is NLM's published, Swagger-documented, versioned developer API (replacing the deprecated "classic" API), promoted on the site's own `/data-api/about-api` and `/data-api/api` pages for exactly this kind of external consumption -- not a page a browser ever navigates to, and not plausibly what a `robots.txt` aimed at search-engine crawl behavior was written to block. This matches how third-party API documentation projects describe it: `/api/v2/` is "used despite the general `/api/` disallow, treated as the official-API exception" (per web search of independent API-integration guides, since I could not render the primary source directly -- see below).

### Why the primary ToS page could not be read directly, and what that means for confidence

`clinicaltrials.gov` is a pure client-rendered Angular SPA with no server-side rendering: `curl`, a Googlebot-UA `curl`, and the `web.archive.org` snapshot of `/about-site/terms-conditions` all return **byte-identical** HTML (verified by `md5sum`) regardless of which of 3 different URLs was requested -- an empty shell plus the glossary panel, never the route-specific content, because the real page text is injected by client-side JavaScript this worker's tools cannot execute. This is a genuine capability gap, not a shortcut taken: I tried the raw page, a Googlebot user-agent, the `/api/seo/` pre-render path (404s off this specific page), and the Wayback Machine, and all four returned the same non-content shell.

Falling back to a secondary source (an independent API-integration guide's analysis of the live Terms and Conditions text, read via web search) rather than guessing: it reports the real clause is a *republication* condition, not an access restriction -- "In any publication or distribution of these data, you should" attribute the source as ClinicalTrials.gov, keep the data current, display the processing date, and disclose modifications -- plus a note that the data "carry an international copyright outside the United States" and may include third-party-copyrighted content within individual trial records. **Nothing in that summary mentions robots.txt, scraping, bots, or API access at all**, consistent with the pattern already seen on `fda-recall-scraper`/`federal-register-scraper` (government open-data sources whose terms govern *republication conditions*, not *access methods*). Because this is secondhand rather than a verbatim live read, the verdict here is AMBIGUOUS rather than CLEARLY PERMITS, pending a cycle that can render the real page (e.g. via a headless-browser-capable channel this box doesn't have, per CLAUDE.md rule 7).

### Data use: this Actor republishes only structured study fields (condition, phase, status, sponsor, locations, dates, NCT ID, etc.), with no bulk-republication of full free-text trial records and no `openfda`-style licensed-nomenclature fields in play, so the attribution/currency/modification conditions above (if they do apply) are easy to satisfy and are not a blocking gap -- buyers receive machine-readable rows, not a republished document, and the README already instructs linking back to `clinicaltrials.gov/study/<nctId>` for the canonical record.

### Rate limiting / courtesy

`robots.txt`'s `Crawl-delay: 1` is a courtesy ask for generic crawlers, not a documented API rate limit (none is published on the API reference pages I could reach in server-side form). The existing code already backs off on `429`/`5xx` using the server's `Retry-After` header, capped to the run's remaining time budget (`src/main.js:905-925`), the same shape already judged sufficient on `fda-recall-scraper`/`nih-reporter-scraper`/`hacker-news-scraper`. No concurrent fan-out found. No change needed.

## Conclusion

**Actor stays live, no code or README change required, growth/rank work UNFROZEN.** This is not a CLEARLY PROHIBITS finding -- unlike `sam-gov-opportunities-scraper` (c4375), there is no ToS clause steering buyers to a specific official channel that this Actor bypasses; the Actor already calls NLM's own documented, intended public API. The robots.txt literal-text mismatch is real and is recorded here rather than argued away, but with no contract clause giving robots.txt teeth (the Google-ToS shape that made `google-news-scraper`/`google-play-reviews-scraper` CLEARLY PROHIBITS) and strong contextual evidence the Disallow is aimed at crawler/SEO behavior rather than documented-API consumption, this does not rise to a growth freeze. Filed as a tracked gap (not a freeze) in `tasks/queue.md`: a future cycle with real browser-rendering capability should re-verify the Terms and Conditions page's actual text directly rather than via secondary source.
