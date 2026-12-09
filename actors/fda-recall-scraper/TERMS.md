# Terms check -- fda-recall-scraper (NEW c4320a terms sweep, Actor #15 -- fifth of the 17 government sources)

**Status: SWEEP COMPLETE, 1/1 source read.** This Actor has exactly one upstream host, `api.fda.gov` (openFDA), touched only through three documented keyless JSON REST endpoints -- `ENFORCEMENT_URLS.food/drug/device` = `https://api.fda.gov/{food,drug,device}/enforcement.json` (`src/main.js:60-62`) -- via plain `gotScraping` GET calls. The Actor never requests an HTML page on `www.fda.gov` or `open.fda.gov`; it has no account, no API key, and no third-party vendor in the chain. **A reading of published terms by the worker, not legal advice.**

## 1. `api.fda.gov` -- the openFDA Enforcement Reports API (`/{food,drug,device}/enforcement.json`)

**Verdict: CLEARLY PERMITS -- the strongest and simplest grant in the sweep so far.** openFDA's own Terms of Service state the underlying data is public domain under a CC0 1.0 dedication, naming commercial use explicitly and without qualification. There is no personal/non-commercial clause of the kind that sank `scholarship-scraper`/`google-news-scraper`, and no account-holder-scoping gap of the kind that kept `steam-reviews-scraper` AMBIGUOUS, because the API takes no credential at all.

| Document | URL | Copy read |
|---|---|---|
| openFDA Terms of Service | `https://open.fda.gov/terms/` | **Live fetch, 2026-12-09**, HTTP 200 (browser UA; bare `curl` UA tripped the FDA's generic WAF "apology" page on `www.fda.gov`, not relevant here since no Actor call touches that host -- see below) |
| openFDA Data Licensing page | `https://open.fda.gov/license/` | **Live fetch, 2026-12-09**, HTTP 200 (browser UA) |
| openFDA "About the API" docs | `https://open.fda.gov/apis/` | **Live fetch, 2026-12-09**, HTTP 200 (browser UA) |
| `robots.txt`, `api.fda.gov` | `https://api.fda.gov/robots.txt` | **Live fetch, 2026-12-09**, plain 404 ("Cannot GET /robots.txt") -- no file exists, moot by construction |
| Live sample query | `https://api.fda.gov/device/enforcement.json?limit=1` | **Live fetch, 2026-12-09**, HTTP 200, no key required |

### The clause that decides it (verbatim, Terms of Service)

> "Unless otherwise noted, the content, data, documentation, code, and related materials on openFDA is public domain and made available with a Creative Commons CC0 1.0 Universal dedication... You can copy, modify, distribute, and perform the work, **even for commercial purposes**, all without asking permission."

This is an unconditional CC0 grant naming commercial reuse by name -- stronger than `federal-register-scraper`'s 1 CFR 2.6 citation (c4364) in that it needs no inference from "any person may reproduce" to "a commercial reseller may reproduce"; CC0 says so directly. The Data Licensing page restates the same grant and adds the standard CC0 caveat that it doesn't touch any separate patent/trademark rights, which doesn't bear on this Actor (it republishes recall-report fields, not a trademarked work).

### The one carve-out, checked against this Actor's actual fields and found NOT to apply

The Terms of Service also carry a GMDN&reg; notice: data/information suppliers who extract "GMDN Content" (device-nomenclature term codes licensed from The GMDN Agency) to build "alternative categorization" or similar commercial services need a separate license from GMDN, no exceptions. This looked like it could land squarely on `device/enforcement.json` given the product-type overlap, so it was checked rather than assumed clear: a live sample (`device/enforcement.json?limit=1`) returned an empty `"openfda": {}` object and no GMDN-named field anywhere, and openFDA's own device/enforcement field-reference docs (`https://open.fda.gov/apis/device/enforcement/`, fetched live) contain zero mentions of "gmdn" in the full rendered text. GMDN content lives in openFDA's separate device classification/510(k)/PMA datasets, which this Actor never queries (`ENFORCEMENT_URLS` has exactly 3 entries, all `enforcement.json`). **Carve-out does not apply to any endpoint this Actor calls.**

### Attribution

> "While not required, when using content, data, documentation, code, and related materials from openFDA in your own work, we ask that proper credit be given."

Explicitly optional ("while not required"), unlike `grants-gov-scraper`'s mandatory notice (c4366) -- no compliance gap, no action needed, though a one-line "Data provided by the U.S. FDA (open.fda.gov)" credit in the README would be a free goodwill gesture if a future QUALITY cycle touches this README anyway. Not worth a standalone code/README push for this alone.

## Rate limiting -- courtesy ask vs. the Actor's real behavior

The Terms reserve FDA's "Right to Limit" (load management, abuse prevention) rather than stating a fixed number on the Terms page itself; openFDA's public docs separately document a default anonymous ceiling of 240 requests/min and 1,000 requests/day per IP (higher with a free, instant, no-approval API key). This Actor registers no key (`grep -n api_key src/main.js` = 0 hits) and relies on the default anonymous ceiling. Checked whether the existing code already behaves safely under it: every `fetchPage` call path backs off on `429`/`5xx` using the server's own `Retry-After` header, capped to the run's remaining time budget (`src/main.js:634-661`), and there is no `Promise.all`/concurrent fan-out in the file -- requests are sequential. This is the same shape that already satisfied the courtesy-rate-limit asks on `nih-reporter-scraper` (c4367) and `hacker-news-scraper` (c4358); no code change needed. **Operational note, not a terms gap:** registering a free openFDA API key would raise the daily ceiling (1,000 -> 120,000/day) for a buyer running very large date-range pulls, but nothing in this Actor's current usage pattern or test runs has hit the anonymous ceiling, so this is a headroom improvement to bank for later, not a fix for an active problem.

## Conclusion

**Actor stays live, no code or README change required, growth/rank work on it is UNFROZEN** -- same standing as `federal-register-scraper`, `grants-gov-scraper`, `nih-reporter-scraper` and `fec-campaign-finance-scraper`, the sweep's other four government findings, and the fifth in a row to come back CLEARLY PERMITS now that the sweep has moved from commercial sources (4/5 PROHIBITS or frozen) to US/EU government open-data sources (5/5 PERMITS so far).
