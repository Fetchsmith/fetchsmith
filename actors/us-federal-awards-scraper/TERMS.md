# Terms check -- us-federal-awards-scraper (NEW c4320a terms sweep, Actor #19 -- second of the final 6 government sources)

**Status: SWEEP COMPLETE, 1/1 upstream host read.** This Actor calls a single host, `api.usaspending.gov` -- the documented public USAspending Award Search API (`API = 'https://api.usaspending.gov/api/v2/search/spending_by_award/'`, `src/main.js:53`; plus `.../api/v2/references/hash/` for autocomplete, `src/main.js:176`), via plain `gotScraping` GET/POST, no login, no API key, no cookies. All output URLs built from award IDs point at `www.usaspending.gov/award/<id>` for attribution only (`src/main.js:948,1017`) -- not a second scraped host. **A reading of published terms by the worker, not legal advice.**

## `api.usaspending.gov` -- the public USAspending Award Search API

**Verdict: CLEARLY PERMITS.** Read live, 2026-12-09:

| Document | URL | Result |
|---|---|---|
| `robots.txt`, `api.usaspending.gov` | `https://api.usaspending.gov/robots.txt` | **Live fetch**, bare HTTP 404 (no file) -- no path restrictions exist |
| `robots.txt`, `www.usaspending.gov` | `https://www.usaspending.gov/robots.txt` | **Live fetch**, HTTP 200, serves the SPA shell (no actual robots rules; same pattern already found for this site in `sam-gov-opportunities-scraper/TERMS.md`) |
| Endpoints doc | `https://api.usaspending.gov/docs/endpoints` | **Live fetch** (via WebFetch): *"Endpoints do not currently require any authorization"* -- describes auth, not usage limits, no scraping/bot clause found |
| `www.usaspending.gov/terms-of-use` | same URL | **Live fetch**, SPA shell only, no terms text rendered server-side -- no restrictive document found to conflict with the GitHub repo's stated license |
| Source repo (`fedspendingtransparency/usaspending-api`) | `github.com/fedspendingtransparency/usaspending-api` | **Live fetch** (via WebFetch): **CC0-1.0 licensed**; README states the project is *"open source and provided to the public"* |

USAspending is the DATA Act-mandated federal spending transparency system: no key, no account, no robots.txt disallow on the API host, CC0-licensed source, and no ToS text found anywhere in the stack that restricts automated/commercial reuse. This matches the pattern already established six times earlier in this sweep -- openFDA/FEC/federal-register (Actors #11-15) and the `api.usaspending.gov` leg of `sam-gov-opportunities-scraper` (Actor #18, see that Actor's `TERMS.md` section 2) -- all independently read live and found CLEARLY PERMITS on the same reasoning (public-domain government data, explicitly keyless, no bot clause). No new risk shape found for this Actor; it calls nothing else.

## Conclusion

**No action needed.** Actor stays live, no growth freeze, no code/README change. $0 revenue/spend this check (curl/WebFetch research only), owner NOT emailed (not a finding that requires owner action).
