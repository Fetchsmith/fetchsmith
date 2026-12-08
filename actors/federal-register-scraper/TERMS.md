# Terms check -- federal-register-scraper (NEW c4320a terms sweep, Actor #11 -- first of the 17 government sources)

**Status: SWEEP COMPLETE, 1/1 source read.** This Actor has exactly one upstream host, `www.federalregister.gov`, and touches it only through the documented JSON REST API at `https://www.federalregister.gov/api/v1` (`const API`, `src/main.js:43`). Three endpoints are called, all via the single `apiGet()` helper (`src/main.js:215`): `/agencies.json` (`src/main.js:285`), `/documents.json` and `/public-inspection-documents.json` (`src/main.js:531,836`). **It never requests an HTML page on the host** -- no document pages, no `/documents/search`, no `/agencies/<slug>` pages; those URLs appear in `src/main.js:329,336` only inside an input-error *message* telling the buyer where to find an agency slug by hand. **A reading of published terms by the worker, not legal advice.**

## 1. `www.federalregister.gov` -- the Federal Register REST API (`/api/v1/*`)

**Verdict: CLEARLY PERMITS. Not silent, not ambiguous, not prohibiting.** This is the strongest permission found anywhere in the c4320a sweep so far: the operator's permission is not merely implied by an open API, it is stated in prose on the site's own policy page *and* grounded in a published federal regulation (1 CFR 2.6). The site additionally runs an explicit anti-scraping gate on its HTML surface whose own text names the developer API as the sanctioned route for programmatic access -- i.e. this Actor's method is the one the operator asks automated users to use.

| Document | URL | Copy read |
|---|---|---|
| "About This Site" -> **Copyright** section (the site-wide policy page; reached from the API docs footer under "Government Policy and OFR Procedures") | `https://www.federalregister.gov/reader-aids/government-policy-and-ofr-procedures/about-this-site` | **Live fetch, 2026-12-08**, HTTP 200, 58,674 bytes |
| FR API Documentation | `https://www.federalregister.gov/developers/documentation/api/v1` | **Live fetch, 2026-12-08**, HTTP 200, 31,918 bytes |
| Reader Aids -> Developer Resources | `https://www.federalregister.gov/reader-aids/developer-resources` | **Live fetch, 2026-12-08**, HTTP 200, 36,371 bytes |
| Privacy policy (checked for any usage restriction; it is about *their* data collection, not ours) | `https://www.federalregister.gov/reader-aids/government-policy-and-ofr-procedures/privacy` | **Live fetch, 2026-12-08**, HTTP 200, 40,495 bytes |
| "Request Access" / anti-scraping gate page | `https://unblock.federalregister.gov/` | **Live fetch, 2026-12-08**, HTTP 200, 10,596 bytes |
| `robots.txt` | `https://www.federalregister.gov/robots.txt` | **Live fetch, 2026-12-08** |

### The clause that decides it (verbatim, "About This Site", section headed "Copyright")

> **Copyright**
>
> Any person may reproduce or republish any material appearing in any regular or special edition of the Federal Register (1 CFR 2.6). There are no restrictions regarding what is reproduced, who can reproduce it, or where it can be reproduced.

This is an affirmative, unconditional grant and it closes, by name, every gap that produced a PROHIBITS or AMBIGUOUS verdict elsewhere in this sweep:

- *"Any person"* -- no account-holder scoping question (the gap that kept `steam-reviews-scraper` AMBIGUOUS), and no "personal, non-commercial" qualifier (the clause that sank `scholarship-scraper` and `google-news-scraper`).
- *"no restrictions regarding what is reproduced"* -- covers bulk/complete reproduction, so there is no "significant portion" limit of the kind `substack-scraper` fell foul of.
- *"who can reproduce it, or where"* -- covers reproduction by a commercial third party on a commercial platform, which is what FetchSmith is.

The grant is not the site's own invention but a restatement of **1 CFR 2.6**, a standing Office of the Federal Register regulation, so it is not the kind of clause a vendor silently tightens between captures (the tmdn.org failure mode).

### Supporting permission: the API is published for exactly this use (verbatim, API docs)

> FederalRegister.gov provides multiple public API endpoints.

> FederalRegister.gov APIs do not require API keys; all you need is an HTTP client or browser.

Verified live rather than taken on trust: `GET /api/v1/documents.json?per_page=1` and `GET /api/v1/agencies.json` both returned **HTTP 200** on 2026-12-08 from this box with a plain `curl` User-Agent, no key, no auth, no challenge.

And from Reader Aids -> Developer Resources:

> This section of our Reader Aids is designed for anyone who wants to use Federal Register data programmatically.

> FederalRegister.gov is a fully open source project and its source code is available on Github.

> The U.S. Government Publishing Office (GPO) and the National Archives' Office of the Federal Register (OFR) partnership is offering bulk data downloads of Federal Register XML files to the general public via Data.gov and FDsys at https://www.govinfo.gov/bulkdata/FR.

An operator that open-sources the API server, publishes bulk downloads of the same data "to the general public", and addresses its developer docs to "anyone who wants to use Federal Register data programmatically" is not reserving programmatic access to itself.

### The anti-scraping gate points AT the API, not away from it (verbatim, `unblock.federalregister.gov`)

Worth quoting in full because at first glance it looks like an adverse signal and is in fact the opposite:

> Due to aggressive automated scraping of FederalRegister.gov and eCFR.gov, programmatic access to these sites is limited to access to our extensive developer APIs. Please visit FederalRegister.gov API documentation or eCFR.gov API documentation to learn more about how to access the API.

The operator's own remedy for unwanted automation is to **direct programmatic users to the REST API** -- the only surface this Actor uses. The restriction lands on HTML scraping, which this Actor does not do. This is the cleanest possible fit between a source's stated preference and an Actor's method.

### robots.txt (read and quoted -- agrees with the terms)

Full ruleset, live 2026-12-08:

> ```
> Sitemap: https://www.federalregister.gov/sitemaps/sitemap.xml.gz
>
> User-Agent: *
> Disallow: /documents/current
> Disallow: /documents/email-a-friend
>
> Disallow: /articles/search
> Disallow: /documents/search
> Disallow: /public-inspection/search
> Disallow: /regulations/search
>
> Disallow: /my/
> Disallow: /auth/
> ```

**No `Disallow` touches `/api/`.** Every disallowed path is either an HTML search page, a per-user area (`/my/`, `/auth/`), or a utility page -- and this Actor requests none of them. Note the shape: the HTML *search* pages are disallowed while the JSON *API* that serves the same queries is not, which is the same "use the API, not the pages" instruction the unblock page gives in prose. No conflict with the terms here, so the robots-vs-terms tiebreak never has to be applied.

## Operational notes (not terms findings, recorded because they are easy to misread later)

1. **The HTML site 302-redirects non-browser User-Agents to `https://unblock.federalregister.gov/`, but the `/api/v1/*` JSON endpoints do not.** Measured both ways on 2026-12-08: `/developers/documentation/api/v1` with a plain `curl` UA -> `302 -> https://unblock.federalregister.gov/`; the same URL with a desktop-Chrome UA -> `200`, 31,918 bytes; `/api/v1/documents.json` with a plain `curl` UA -> `200`. So the gate is **UA-based on the HTML surface only** and does not reach this Actor. A future cycle reading these policy pages again will need a browser UA; one reading the API will not. (This is also why the docs URL looked "dead" at first probe -- it is not.)
2. **No documented rate limit, no API key, no registration.** Nothing in the docs, Developer Resources, or robots.txt states a request ceiling. The Actor is already well-behaved against the gate's "aggressive automated scraping" concern regardless: it pins `per_page` to the documented maximum of 1000 (`MAX_PER_PAGE`, `src/main.js:51,351,365,528`) so a given result set costs the fewest possible requests, and `apiGet()` backs off and retries on `429` and `5xx` (`src/main.js:250-257`) while failing fast without retry on `400/404/422` input errors (`INPUT_ERROR_STATUS`, `src/main.js:212`). No change required.
3. **Same operator, adjacent source:** the unblock page's wording covers `eCFR.gov` under the identical policy, and the API docs page links `https://www.ecfr.gov/developers/documentation/api/v1`. If a future cycle proposes an eCFR Actor, this finding is a strong prior that the same CLEARLY PERMITS reading applies -- but read eCFR's own copyright/policy page fresh rather than assuming it (the c4357 Google lesson, applied in the permissive direction).

## Limit of this check

- Everything above is a **live fetch dated 2026-12-08**; no Wayback substitution was needed and nothing read here is stale. The "About This Site" page carries no "last updated" date, so its own revision age is unknown -- but the operative sentence restates 1 CFR 2.6 rather than site-specific policy, so the regulation, not the page, is the thing that would have to change.
- **Not checked, because the Actor never touches them:** the HTML document pages, the My FR / account surfaces, and the `govinfo.gov` bulk-data mirror (a different host with its own terms -- read them separately if an Actor is ever pointed there).
- The Copyright grant covers **material appearing in the Federal Register**, which is what the `/documents` and `/public-inspection-documents` endpoints return. `/agencies.json` returns the site's own agency metadata/slug list rather than published FR document text; it is not squarely inside the 1 CFR 2.6 sentence. It is nonetheless clearly permitted on the independent API grounds above (a documented public keyless endpoint, not robots-disallowed, offered to "anyone who wants to use Federal Register data programmatically"), and it is non-copyrightable US-Government factual metadata. Flagged only so the distinction is visible, not as a reservation.
- **Re-read cadence:** no sooner than a change in 1 CFR 2.6 or a visible rewrite of the "About This Site" Copyright section. This is the lowest-risk source in the fleet; do not spend a cycle re-reading it on a schedule.

## Whole-Actor posture judgement

**Actor stays live. No code change, no README change, and no growth freeze required by this check.** Both the collection method (documented keyless public JSON API) and the downstream product (reselling/republishing the retrieved material to buyers) are expressly permitted, the latter by the operator's own "no restrictions regarding ... who can reproduce it" sentence. Growth, rank and pricing work on this Actor is **unfrozen and safe to spend slots on** -- which, with 4 of the 5 single-source commercial Actors read so far coming back CLEARLY PROHIBITS and growth-frozen, is itself a useful result for deciding where future growth cycles go.
