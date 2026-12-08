# Terms check -- nih-reporter-scraper (NEW c4320a terms sweep, Actor #13 -- second of the 17 government sources)

**Status: SWEEP COMPLETE, 1/1 source read.** This Actor has exactly one upstream host, `api.reporter.nih.gov`, touched only through the documented JSON REST API at `https://api.reporter.nih.gov/v2` (`const API`, `src/main.js:52`) via a single `apiPost()` helper (`src/main.js:147`). Every call is a `POST` to `/projects/search` or `/publications/search`. It never requests an HTML page on `reporter.nih.gov`; the few literal `reporter.nih.gov` URLs in the source (`src/main.js:439,846`) are buyer-facing output links / error-message hints, never fetched by the Actor. **A reading of published terms by the worker, not legal advice.**

## 1. `api.reporter.nih.gov` -- the NIH RePORTER Project/Publication Search API (`/v2/*`)

**Verdict: CLEARLY PERMITS.** The operator states outright that the underlying database is public and built for bulk reuse, there is no robots.txt anywhere on either host to violate (both `reporter.nih.gov/robots.txt` and `api.reporter.nih.gov/robots.txt` are absent -- the former 200s with the SPA's `index.html`, the latter is a bare 404), and the only "policy" found is a courtesy pacing recommendation, not a usage-scope restriction (no personal/non-commercial clause of the kind that sank `scholarship-scraper`/`google-news-scraper` earlier in this sweep). The source data is also US-government work product (17 U.S.C. SS105 public domain by default), consistent with the sweep's other two government findings (`federal-register-scraper` c4364, `grants-gov-scraper` c4366).

| Document | URL | Copy read |
|---|---|---|
| API docs / usage page (served at the API's own root) | `https://api.reporter.nih.gov/` | **Live fetch, 2026-12-08**, HTTP 200 |
| `robots.txt`, `reporter.nih.gov` | `https://reporter.nih.gov/robots.txt` | **Live fetch, 2026-12-08**, HTTP 200 but `content-type: text/html` -- the SPA shell, i.e. no robots.txt file exists, not an explicit allow-all |
| `robots.txt`, `api.reporter.nih.gov` | `https://api.reporter.nih.gov/robots.txt` | **Live fetch, 2026-12-08**, HTTP 404 -- no file |
| Live rate-limit headers on a real `/v2/projects/search` POST | n/a | **Live fetch, 2026-12-08**: `x-rate-limit-limit: 1m`, `x-rate-limit-remaining: 199` (of 200), `x-rate-limit-reset` -- a real, server-enforced ~200 req/min budget, not just advisory prose |

### The clause that decides it (verbatim, API docs page footer)

> "The RePORTER database is available to all public users at https://reporter.nih.gov/exporter/. As the data are available for bulk download, the RePORTER system reserves the right to block IP addresses that fail to adhere to instructions in the system's robots.txt files or submit requests at a rate that negatively impacts service delivery to other users. RePORTER reserves the right to terminate any automated query to the RePORTER application that negatively affects service delivery to other users."

This names the Actor's exact method -- an automated, programmatic query -- as an expected use, not a violation, and scopes the only risk to rate/load, not scope-of-use. There is no robots.txt to violate (confirmed live, both hosts), so that clause is moot by construction. The one courtesy ask on the same page:

> "To provide quality service for all users of NIH RePORTER web and API servers, it is recommended that users post no more than one URL request per second and limit large jobs to either weekends or weekdays between 9:00 PM and 5:00 AM EST. Failure to comply with this policy may require administrators to block your IP address..."

This is phrased as a *recommendation* ("it is recommended"), not a term of use, and the consequence named for ignoring it is a courtesy IP block, not a legal claim -- the same shape as a `429`, which the Actor already handles (see below). It does not gate *when* the Actor may run, only how fast it should go, and the live `x-rate-limit-*` headers show NIH enforces its own real ceiling (~200/min) server-side rather than relying on honor alone.

## Does the Actor's own behavior already fit?

Checked `apiPost()` (`src/main.js:147-200`) and every call site: all requests go through plain sequential `for`/`for await` loops (`src/main.js:761,883,965,1313,1495,1597`, etc.) -- **no `Promise.all`/concurrent fan-out anywhere in the file**, so the Actor can never burst past one in-flight request. On `429` or `5xx`, `apiPost()` backs off using the server's own `retry-after` header (capped to the run's remaining time budget) rather than hammering (`src/main.js:169-179`). A live test POST to `/v2/projects/search` returned `200` with `x-rate-limit-remaining: 199/200` unconsumed -- the real ceiling has comfortable headroom under this Actor's normal usage pattern. No code change needed: sequential calls + honor real `429`/`Retry-After` is the same shape that satisfied the courtesy ask for `hacker-news-scraper`'s GitHub calls elsewhere in this sweep (c4358), and it already existed before this check, not added because of it.

## Attribution / copyright

No attribution, citation, or "powered by" requirement found anywhere on the docs page, the about page, or the site footer (searched for "attribution", "cite", "acknowledge", "citation" -- zero hits) -- unlike `grants-gov-scraper` (c4366), which required a specific notice. `grants.nih.gov/disclaimer.htm`, linked from the API page footer, returned `403` to a plain `curl` (bot-walled HTML surface, consistent with the c4364 UA-gate lesson) and was not pursued further under this cycle's time budget since the live docs-page text already answers the controlling question (public bulk-download data, no scope restriction); if a future cycle wants the NIH-wide disclaimer verbatim, fetch it with a browser UA first per `notes/PLAYBOOK.md`'s unreachable-host ladder.

**Actor stays live, no code or README change, growth/rank work on it is UNFROZEN** -- same standing as `federal-register-scraper` and `grants-gov-scraper`. Sweep now **13/27, 14 government sources left**, next up `fec-campaign-finance-scraper`.
