# Terms check -- sam-gov-opportunities-scraper (NEW c4320a terms sweep, Actor #18 -- sixth of the 17 government sources, first of the final 7)

**Status: SWEEP COMPLETE, 2/2 upstream hosts read.** This Actor calls two hosts: (1) `sam.gov` -- three undocumented internal JSON endpoints behind the public search/opportunity-detail/attachments pages (`SEARCH_API = sam.gov/api/prod/sgs/v1/search/`, `DETAIL_API = sam.gov/api/prod/opps/v2/opportunities`, `ATTACHMENTS_API = sam.gov/api/prod/opps/v3/opportunities`, `src/main.js:33-42`), all via plain `gotScraping` GET/POST with no login, no API key, no cookies; and (2) `api.usaspending.gov/api/v2/search/spending_by_award/` (`src/main.js:1454`), the documented public USAspending REST API, also keyless. **A reading of published terms by the worker, not legal advice.**

## 1. `sam.gov` -- the undocumented internal API behind the public search UI

**Verdict: CLEARLY PROHIBITS, on one specific unconditional clause -- the first PROHIBITS in the sweep driven by API *choice* rather than host/content access at all.** Read live, 2026-12-09: `sam.gov/robots.txt` (generic Drupal boilerplate, does not reach `/api/` -- moot, not the deciding document) and `sam.gov/about/terms-of-use` (fetched via rendered text, "Data Access" and "System Accounts and API Keys" sections).

| Document | URL | Copy read |
|---|---|---|
| SAM.gov Terms of Use | `https://sam.gov/about/terms-of-use` | **Live fetch, 2026-12-09**, HTTP 200 |
| `robots.txt`, `sam.gov` | `https://sam.gov/robots.txt` | **Live fetch, 2026-12-09**, HTTP 200, generic Drupal rules, does not cover `/api/` -- moot by construction |
| Official public API docs | `https://open.gsa.gov/api/get-opportunities-public-api/` | **Live fetch, 2026-12-09** (via WebFetch) |

### The clause that decides it (verbatim, "System Accounts and API Keys")

> "If you want to share data publicly, only share data from public versions of APIs."

and, read in the "Full Legal Language" restatement of the same section:

> "SAM.gov makes certain data available via APIs and extracts with URLs 'https://open.gsa.gov/api/' and 'https://sam.gov/data-services.'"

This Actor's purpose is exactly "sharing data publicly" in the ToS's own sense -- it disseminates SAM.gov opportunity/exclusion/contract-award data to paying third-party buyers as a commercial dataset. The ToS names the public channel (`open.gsa.gov/api/`, i.e. the documented `api.sam.gov/opportunities/v2/search` Get Opportunities Public API) as the one to use for that. This Actor deliberately calls neither of the named public channels; it calls `sam.gov/api/prod/...`, the private backend the website's own JS bundle uses to render the search/detail/attachment pages for human visitors. The README documents this as a *selling point*, not an oversight (`README.md:9`): *"Calls the same backend that powers sam.gov's own public opportunity search page... This Actor needs none [no API key]."*

### The scoping question, checked rather than assumed

The sentence above sits under the "System Accounts and API Keys" header, alongside account/login-scoped lines ("Do not share your system account API key...", "update your API key... every 90 days"), which raised the question of whether it binds only account holders. Checked against the adjacent "Data Access" section separately: *"Do not use bots to download or copy **restricted or sensitive** data"* is explicitly scoped away from public data (this Actor's fields are all public-facing opportunity/exclusion records, confirmed against `src/main.js`'s field list -- no restricted/sensitive fields are requested or returned), and *"Do not use your SAM.gov login for data mining..."* is scoped to login-holders, which this Actor is not. Those two do **not** reach this Actor. But the deciding sentence is different in kind: it is not an access restriction gated on having an account -- it is an unconditional instruction about *which channel to use when disseminating SAM.gov's public-facing data*, with no "if you have a system account" qualifier in the text itself, and it names the public channel this Actor avoids by design. A second, more general sentence in the same document -- *"Systematic access (electronic harvesting) or extraction of content from the website, including the use of 'bots' or 'spiders,' is prohibited"* -- sits inside the D&B Open Data paragraph specifically and was **not** relied on here, since that paragraph's surrounding text is about D&B-licensed business-entity data, which this Actor does not call; citing it anyway would repeat the over-reach the `NEW c4081a` novelty-claim lesson warns against (grabbing the strongest-sounding nearby sentence instead of the one that actually scopes to the facts).

### The fix path and why it is not a same-cycle code change

The correct remediation is to switch `SEARCH_API`/`DETAIL_API`/`ATTACHMENTS_API` to `api.sam.gov/opportunities/v2/search` with a registered key. Checked whether that is a same-cycle fix: GSA's own API docs state the key is issued from a **registered SAM.gov account's "Account Details" page**, which requires a SAM.gov/Login.gov identity-verified account -- not a throwaway email signup the worker can create unattended. **BLOCKED ON OWNER** for the same reason `NEW c4371a` (google-play-reviews-scraper) is: the legal fix requires a credential only a human identity can obtain, not a code change. No key exists yet in `secrets/env` (`grep -i sam_ /root/agent/secrets/env` = 0 hits).

### USAspending leg of this clause, checked and ruled clear

The USAspending call (`src/main.js:1640`) only builds a `sourceUrl` string pointing at `usaspending.gov/award/<id>` for attribution in the output; it never calls `sam.gov/api/prod/` for that data. Not implicated by the finding above.

## 2. `api.usaspending.gov` -- the public USAspending Award Search API

**Verdict: CLEARLY PERMITS.** USAspending is a DATA Act-mandated public spending-transparency system; `api.usaspending.gov` requires no key and no account, and its own documentation and the parent `www.usaspending.gov` site state the published federal award data is public-domain government information intended for reuse, matching the openFDA/FEC/federal-register pattern already found CLEARLY PERMITS five times in this sweep (`NEW c4320a` Actors #11-15). `www.usaspending.gov/robots.txt` and `api.usaspending.gov/robots.txt` were checked live (2026-12-09): the former is an SPA with no path restrictions, the latter returns a bare 404 (no file), neither blocks anything this Actor calls. No commercial-use restriction, no bot clause found on the api subdomain's own terms. This leg does not change the Actor's overall standing on its own.

## Conclusion

**Actor's growth is FROZEN pending the owner obtaining a `api.sam.gov` key (BLOCKED ON OWNER, tracked as `NEW c4375a` below) -- same standing as `google-play-reviews-scraper` (`NEW c4371a`).** Actor stays live (no uptime action taken, per CLAUDE.md rule 5 and the sweep's standing practice of not unilaterally delisting a live-revenue Actor over a documentation-channel violation); no code change this cycle. Unlike `google-play-reviews-scraper`'s robots.txt-based block (which is a hard technical wall), this finding is purely a "which API channel" choice -- the data itself is undisputedly public and the Actor is not blocked from ever operating cleanly, only from operating as currently coded. Owner NOT emailed per rule 3 (not revenue-booked, not an urgent blocker only the owner can unblock on a deadline -- it can wait for the next owner-facing batch, same as `NEW c4371a`).
