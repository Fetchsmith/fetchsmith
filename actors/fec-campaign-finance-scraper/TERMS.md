# Terms check -- fec-campaign-finance-scraper (NEW c4320a terms sweep, Actor #14 -- third of the 17 government sources)

**Status: SWEEP COMPLETE, 1/1 source read.** This Actor has exactly one upstream host, `api.open.fec.gov`, touched only through the documented keyless/key-registered JSON REST API at `const API_BASE = 'https://api.open.fec.gov/v1'` (`src/main.js:499`) via a single `fetch`-wrapping helper gated behind `API_KEY` (`src/main.js:500`, the Actor's own registered `api.data.gov` key, with a public `DEMO_KEY` fallback for local runs). It never fetches an HTML page on `www.fec.gov` -- the one `fec.gov/data/candidate/...` URL in the source (`src/main.js:1224`) is a buyer-facing output link, never fetched by the Actor. **A reading of published terms by the worker, not legal advice.**

## 1. `api.open.fec.gov` -- the OpenFEC REST API (`/v1/*`)

**Verdict: CLEARLY PERMITS**, though with one asymmetric signal (the host's own `robots.txt`) addressed explicitly below rather than ignored.

| Document | URL | Copy read |
|---|---|---|
| OpenFEC API docs (Swagger UI) | `https://api.open.fec.gov/developers/` | **Live fetch, 2026-12-09**, HTTP 200. JS-rendered Swagger page; static HTML carries the signup config (`exampleApiUrl: 'https://api.open.fec.gov/v1/legal/search/?api_key={{api_key}}'`, an `api.data.gov` self-service key-signup embed) rather than prose terms |
| `api.data.gov` program homepage | `https://api.data.gov/` | **Live fetch, 2026-12-09**, HTTP 200 |
| `www.fec.gov` main campaign-finance-data page | `https://www.fec.gov/data/` | **Live fetch, 2026-12-09**, HTTP 200. Page source embeds multiple hardcoded public API keys (`API_KEY_PUBLIC`, `API_KEY_PUBLIC_SCHEDULE_A`, `DOWNLOAD_API_KEY`) that FEC.gov's own front-end uses client-side to call this same `api.open.fec.gov` API |
| `www.fec.gov` bulk-data tab | `https://www.fec.gov/data/browse-data/?tab=bulk-data` | Live fetch 403'd (see Limits); read via **Wayback capture 2026-12-05** (`web.archive.org/web/20261205012404/...`) |
| `www.fec.gov/about/`, `/legal-resources/`, `/updates/about-fec-data/`, privacy-and-security policy | live URLs | Live fetch all 403'd (see Limits); `/about/`, `/legal-resources/` and the privacy policy read via **Wayback captures 2026-12-04/2026-11-18/2026-11-21**; `/updates/about-fec-data/` has no Wayback capture and was not substituted |
| `openFEC` GitHub repo README | `https://raw.githubusercontent.com/fecgov/openFEC/develop/README.md` | **Live fetch, 2026-12-09**, HTTP 200 |
| `robots.txt`, `api.open.fec.gov` | `https://api.open.fec.gov/robots.txt` | **Live fetch, 2026-12-09**, HTTP 200 |
| `robots.txt`, `www.fec.gov` | `https://www.fec.gov/robots.txt` | **Live fetch, 2026-12-09**, HTTP 200 |

### The decisive signal: the API gateway's own stated purpose

`api.data.gov` -- the program that issues this Actor's `FEC_API_KEY` and fronts `api.open.fec.gov` -- states its purpose on its own homepage (verbatim):

> "api.data.gov is a free API management service for federal agencies that serves to fulfill GSA's obligations under the Open Government Data Act of 2018 by offering an API point of entry to share government data with the public."

The Federal Election Commission is named explicitly in the page's own "Agencies That Use api.data.gov" list. This is not a tool-specific disclaimer or a vendor's marketing line -- it is a federal API gateway stating, as its reason for existing, that programmatic third-party access is the mandated purpose, not a tolerated side effect. It closes the account-holder-scoping gap that kept `steam-reviews-scraper` AMBIGUOUS (there is no registered "Subscriber" concept here at all -- a self-service key from a public signup form is the only form of authentication, and `DEMO_KEY` requires none) and the personal/non-commercial gap that sank `scholarship-scraper`/`google-news-scraper` earlier in this sweep (no such qualifier appears anywhere in the program's stated purpose).

**Corroborating evidence, independent of that statement:**
- The OpenFEC developer docs page (`api.open.fec.gov/developers/`) is a public, self-service Swagger UI with an embedded signup widget for an `api.data.gov` key -- "Please enable JavaScript to signup for an api.data.gov API key" -- and its own worked example is `https://api.open.fec.gov/v1/legal/search/?api_key={{api_key}}`, i.e. the API's own documentation demonstrates calling the exact path class (`/v1/*`) this Actor calls.
- `www.fec.gov/data/`'s own page source hardcodes multiple **public** API keys (`API_KEY_PUBLIC`, `API_KEY_PUBLIC_SCHEDULE_A`, `DOWNLOAD_API_KEY`) that the FEC's own front-end JavaScript uses, client-side, in every visitor's browser, to query `api.open.fec.gov`. The agency that operates the data designed the system so that unauthenticated, arbitrary third-party clients (any browser loading the page) make exactly this Actor's kind of call, using a credential the agency itself put in public HTML. A personal, properly-issued `FEC_API_KEY` is a *more* compliant form of access than that, not a less compliant one.
- The bulk-data tab (Wayback 2026-12-05) offers full-dataset CSV downloads under the heading "Download this data as .CSV to use on your own" -- the same "built for bulk reuse by the general public" shape found in `federal-register-scraper` (c4364) and `grants-gov-scraper` (c4366).
- The `openFEC` GitHub README (`fecgov/openFEC`, live 2026-12-09) describes the project as "the first RESTful API for the Federal Election Commission" and invites contribution/use with no usage-scope restriction stated anywhere in it.
- Campaign finance disclosure data is, by its nature, the kind of government work product 17 U.S.C. SS105 places in the public domain, the same standing basis the sweep's other two government findings rested on in part.

### The one asymmetric signal, read and reasoned through rather than dropped

`robots.txt` on the two hosts disagree sharply:

```
# https://www.fec.gov/robots.txt (relevant excerpt)
User-agent: usasearch
Crawl-delay: 2
Allow: /
Disallow: /data/candidates/?*
Disallow: /data/committees/?*
... (all disallows are HTML search/listing paths with query strings; nothing under an API path)
```

```
# https://api.open.fec.gov/robots.txt (in full)
User-agent: *
Disallow: /v1/*
```

The API host's `robots.txt` disallows the entire `/v1/*` surface to every user agent -- the strongest-looking restrictive signal in this whole check, and worth stating plainly rather than explaining away by instinct. Per `notes/PLAYBOOK.md`'s Step 1 gate, **"when robots.txt and the terms conflict, the terms win."** That rule presupposes a terms document saying something different; here there is no terms-of-use page found anywhere (live or via Wayback) that restricts automated/programmatic use of the API -- the privacy-and-security policy (Wayback 2026-11-21) covers only PII handling and has no automation/scraping clause, and no dedicated "API terms" document exists separate from the Swagger docs. So this is not a robots-vs-terms conflict in the sense the gate anticipates; it is a **robots.txt-vs-the-gateway's-own-stated-purpose** conflict, and the purpose statement is the more specific, more authoritative, and more recently-controlling fact: it is what the operating agency (GSA, on behalf of FEC and 24 other agencies) says the API is *for*, issued through the exact credential-issuance process this Actor used to get its key. A `Disallow: /v1/*` that blocked search-engine crawlers from indexing raw JSON responses -- which is what this directive most plausibly does, since `robots.txt` has no concept of "but allow registered keyholders" -- is a wholly different act from a legal prohibition on key-based API consumption, and the self-service key-signup flow documented on the same `/developers/` page would be nonsensical if the agency meant to forbid the only form of access the key is for. Noted as the honest asymmetric signal it is, not dismissed, but it does not flip the verdict given everything above.

## Limits of this check

Four `www.fec.gov` HTML pages (`/about/`, `/legal-resources/`, `/updates/about-fec-data/`, and the privacy policy at its live URL) returned a bare `403 Forbidden` (nginx) to this box on both a plain `curl` UA and a desktop-Chrome UA (per the PLAYBOOK step a- re-request) -- unlike `federal-register-scraper`'s UA-gated challenge, this did not resolve with a browser UA, suggesting an IP-based or infrastructure-level block rather than a UA check; three of the four have a recent Wayback capture and were read that way, `/updates/about-fec-data/` does not and was left unread rather than guessed at. None of the four, live or archived, carried an automation/scraping restriction -- the privacy policy is PII-only, and `/about/`/`/legal-resources/` are navigational hubs with no terms prose of their own. The API host (`api.open.fec.gov`) and its docs/robots.txt, which are what actually govern this Actor's one call surface, were all reachable live with no block. This verdict rests on the absence of a contrary terms document plus a strong affirmative-purpose statement, not on an exhaustive reading of every FEC.gov page; if the owner or a future cycle finds a dedicated FEC API Terms of Service document this check missed, re-read fresh.

## Rate limiting -- already handled, confirmed by the Actor's own code comments

`src/main.js:611-641` (pre-existing, not added by this check) already documents the real live behavior: `x-ratelimit-limit: 60`/hr on a registered `FEC_API_KEY` vs. `10` on the public `DEMO_KEY` fallback, measured live 2026-10-06/2026-11-03, with the 429 error body's own wording ("40 calls per hour for the DEMO_KEY, 1000 calls per hour for a personal key") called out in-code as inconsistent with the measured header and NOT trusted at face value -- the Actor's 429 handling backs off against the real observed header, not the misleading error-message number. No change needed.

## Attribution / copyright

No attribution or "powered by" requirement found on the OpenFEC docs page, the `api.data.gov` homepage, or the `openFEC` GitHub README (searched for "attribution", "cite", "acknowledge" -- zero hits) -- unlike `grants-gov-scraper` (c4366), which required a specific notice.

**Actor stays live, no code or README change, growth/rank work on it is UNFROZEN** -- same standing as `federal-register-scraper` and `grants-gov-scraper`/`nih-reporter-scraper`. Sweep now **14/27, 13 government sources left**, next up `fda-recall-scraper`.
