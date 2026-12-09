# Terms check -- sec-insider-trades-scraper (NEW c4320a terms sweep, Actor #22 -- third-to-last government source)

**Status: SWEEP COMPLETE, 2 hosts read.** This Actor calls `www.sec.gov` (`company_tickers.json` ticker->CIK map, `src/main.js:299`; raw ownership XML under `/Archives/edgar/data/...`, `src/main.js:537`) and `data.sec.gov` (`/submissions/CIK##########.json` filing index, `src/main.js:488,522`) -- all plain `gotScraping` GET, no login, no API key. **A reading of published terms by the worker, not legal advice.**

## `www.sec.gov` + `data.sec.gov` -- SEC EDGAR's own public endpoints

**Verdict: CLEARLY PERMITS.** Read live, 2026-12-09:

| Document | URL | Result |
|---|---|---|
| `robots.txt`, `www.sec.gov` | `https://www.sec.gov/robots.txt` | **Live fetch**: explicit `Allow: /Archives/edgar/data` (the exact path this Actor reads), only `/Archives/bin`, `/Archives/etc`, `/cgi-bin` etc. disallowed -- none touched by this Actor |
| `robots.txt`, `data.sec.gov` | `https://data.sec.gov/robots.txt` | **Live fetch**: S3 `NoSuchKey` -- no file, no restriction |
| Fair Access policy | `https://www.sec.gov/about/developer-resources` (redirected from `/developer`) | **Live fetch**: *"Data APIs Now Available -- Submissions by company and extracted XBRL data are available via RESTful APIs on data.sec.gov"*; Fair Access section: *"please use efficient scripting... Current guidelines limit each user to a total of no more than 10 requests per second"* and *"The SEC does not allow 'unclassified' bots... declare your traffic by updating your user agent to include company specific information"* |

A bare `curl` without a declared UA was blocked with SEC's own "Undeclared Automated Tool" / "Request Rate Threshold Exceeded" pages (confirms the policy is actively enforced, not aspirational) -- but this Actor already complies on both named conditions: `UA = 'FetchSmith Actor (contact: support@fetchsmith.com)'` (`src/main.js:17`, declares identity + contact exactly as asked) and `MIN_REQUEST_MS = 6000` with no concurrent `secGet` calls anywhere in the file (one request every 6s, far under the 10 req/s ceiling). No ToS page restricts the *data* itself -- Forms 3/4/5 ownership filings are the public disclosure EDGAR exists to publish.

**One PII note, already handled correctly in code, not a new finding:** the raw ownership XML carries the insider's home/business street address. `src/main.js:6-9` documents the Actor deliberately never emits the address block -- only names, CIKs, roles, and titles (the actual public disclosure) are output -- which satisfies CLAUDE.md rule 1's no-PII-harvesting constraint without needing any change this cycle.

## Conclusion

**No action needed.** Actor stays live, no growth freeze, no code/README change. Matches the CLEARLY PERMITS pattern already found 7 times earlier in this sweep for public US government open-data APIs (Actors #11-15, #19, and the `api.usaspending.gov` leg of #18). $0 revenue/spend this check (curl/WebFetch research only), owner NOT emailed (not a finding that requires owner action).
