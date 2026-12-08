# Terms check -- grants-gov-scraper (NEW c4320a terms sweep, Actor #12 -- second of the 17 government sources)

**Status: SWEEP COMPLETE, 1/1 source read.** This Actor has exactly one upstream host, `api.grants.gov`, and touches it only through the documented, keyless, unauthenticated REST API at `https://api.grants.gov/v1/api` (`const API`, `src/main.js:30`). Every network call runs through the single `gotScraping` call site at `src/main.js:58-59`, built as `${API}${path}` — confirmed by grep: the only other `grants.gov`/`www.grants.gov` strings in the source are URLs **constructed for buyer-facing output fields** (`search-results-detail/<id>`, `grantsws/rest/opportunity/att/download/<id>`), never fetched by the Actor itself. **A reading of published terms by the worker, not legal advice.**

## 1. `api.grants.gov` -- the Grants.gov RESTful API (`/v1/api/*`)

**Verdict: CLEARLY PERMITS**, with one actionable housekeeping gap (an attribution notice, not a prohibition — see "Action taken" below). This is the second of the 17 US/EU government sources read in this sweep and, like `federal-register-scraper` (#11), the operator states an affirmative permission in its own published API terms rather than leaving third-party use to inference.

| Document | URL | Copy read |
|---|---|---|
| API Resources (links the Terms page) | `https://www.grants.gov/api` | **Live fetch (via read-through proxy, the site is a client-rendered Nuxt app), 2026-12-08** |
| **API Terms of Service** | `https://www.grants.gov/api/terms-conditions` | **Live fetch, 2026-12-08**, full text read below |
| `robots.txt` | `https://www.grants.gov/robots.txt` | **Live fetch, 2026-12-08** -- `User-agent: *` / `Allow: /` (unconditional allow, no path ever disallowed) |
| XML Extract (corroborating signal, not a separate grant) | `https://www.grants.gov/xml-extract` | **Live fetch, 2026-12-08** |
| Privacy Policy (checked for any usage restriction; it is about *their* data collection, not ours) | `https://www.grants.gov/privacy-policy` | **Live fetch, 2026-12-08** |

### The clause that decides it (verbatim, API Terms of Service)

> ### Use
>
> You may use the Grants.gov API to search, display, analyze, retrieve, view and otherwise "get" information from grants data.

An affirmative, unconditional grant naming exactly this Actor's method (`search` + `retrieve` + `display`/resell to buyers). No "personal, non-commercial" qualifier of the kind that sank `scholarship-scraper` and `google-news-scraper`; no account-holder scoping question of the kind that kept `steam-reviews-scraper` AMBIGUOUS — the grant is addressed to "you," unconditioned on registration, and this Actor never authenticates (confirmed: no API key/token anywhere in `src/main.js`).

### The one actionable clause: a required attribution notice (verbatim)

> ### Attribution
>
> All services, which utilize or access the API, should display the following notice prominently within the application: "This product uses the Grants.gov API but is not endorsed or certified by the U.S. Department of Health and Human Services." You may use the Grants.gov name in order to identify the source of API content subject to these rules. You may not use the Grants.gov name, or the like to imply endorsement of any product, service, or entity, not-for-profit, commercial or otherwise.

This Actor's README did not carry this notice before this cycle (grepped `README.md` for "endorsed"/"HHS" prior to the fix: 0 hits on the required phrase). **Fixed this cycle** — see "Action taken" below. This is a compliance gap closed, not a defect found in the permission itself: the Terms do not condition the "Use" grant on attribution being present (there is no "you may use the API only if..." construction), so the Actor was never out of bounds to run, but it is now fully compliant rather than partially so.

### Other clauses read, none adverse

> ### Right to Limit
> Your use of the API may be subject to certain limitations on access, calls, or use... If Grants.gov reasonably believes that you have attempted to exceed or circumvent these limits, your ability to use the API may be temporarily or permanently blocked.

No documented numeric rate limit exists anywhere in the Terms, the API page, or the API Guide (none was found to quote); this is a reserved-right, not a stated ceiling. Operational note, not a terms finding: the Actor already chunks large `agencies` filters into sub-searches (`src/main.js:393` area) rather than issuing one unbounded call, which is friendly to this clause regardless of what the real limit turns out to be.

> ### Modification or False Representation of Content
> You may not modify or falsely represent content accessed through the API and still claim the source is the U.S. Department of Health and Human Services...

Not implicated: the Actor passes through fields the API returns (plus computed/derived fields clearly the Actor's own, e.g. agency-code expansion) and does not attribute its own transformations to HHS.

### robots.txt (read and quoted -- agrees with the terms)

> ```
> User-agent: *
> Allow: /
> ```

Unconditional allow, no path ever disallowed — the strongest possible robots.txt signal, and it does not conflict with the Terms' affirmative "Use" grant, so the robots-vs-terms tiebreak never has to be applied.

### Corroborating signal: a daily bulk XML extract "for... power users" (verbatim, XML Extract page)

> Once a day, the Grants.gov database of grants is exported to an XML file. This file may be downloaded and imported into your database... This XML extract service is primarily used by power users and database owners.

An operator that publishes a full daily database dump explicitly for third-party "power users and database owners" to import into their own systems is not reserving programmatic/bulk access to itself — the same shape as `federal-register-scraper`'s GPO/OFR bulk-download finding, corroborating rather than deciding the verdict (the API Terms' "Use" clause already decides it on its own).

## Action taken: README attribution notice added

Added the required notice verbatim to `README.md`'s top-of-file disclosure area: *"This product uses the Grants.gov API but is not endorsed or certified by the U.S. Department of Health and Human Services."* No code/schema change — this is a documentation-only compliance fix, not a defect in collection or output. Build pushed and verified (see cycle report).

## Limit of this check

- Everything above is a **live fetch dated 2026-12-08** (the HTML pages via a read-through proxy, since `www.grants.gov` is a client-rendered Nuxt app that `curl`/plain-UA fetches cannot render — the content itself carries no paywall or UA gate, unlike `federal-register-scraper`'s 302 gate; this is a rendering limitation of this box, not an access restriction by the operator).
- **No "last updated" date on the Terms page itself** — re-read cadence: no sooner than a visible rewrite of the "Use" or "Attribution" sections; this is a low-risk government source, do not spend a cycle re-reading it on a schedule.
- **Not checked, because the Actor never touches them:** the S2S/SOAP web services (a different integration path for Applicant/Grantor system-to-system use, not the REST search API this Actor calls), the mobile app, and the `prod-grants-gov-chatbot.s3.amazonaws.com` bulk-extract host (a different AWS-hosted mirror with no separate terms found — if an Actor is ever pointed at the bulk XML extract directly instead of the REST API, read that path's own access terms, if any, fresh).

## Whole-Actor posture judgement

**Actor stays live. No growth freeze.** The collection method (documented keyless public REST API) and the downstream product (reselling/republishing retrieved grants data to buyers) are both expressly permitted by the "Use" clause's "search, display, analyze, retrieve, view and otherwise 'get'" language. The one actionable item — the attribution notice — is a documentation fix, now shipped, not a restriction on the business model. Growth, rank and pricing work on this Actor is unfrozen and safe to spend slots on, same standing as `federal-register-scraper`.
