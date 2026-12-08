# Terms check -- ats-jobs-scraper (NEW c4320a terms sweep, Actor #5)

**Status: PARTIAL SWEEP, IN PROGRESS.** This Actor aggregates public job postings from 12 different ATS (applicant-tracking-system) vendor APIs. Unlike every other Actor in the sweep so far, there is no single shared source document -- each vendor is a separate company with its own terms. This file covers the 3 platforms read so far (Greenhouse, Lever both SILENT-leaning-permissive; Workday AMBIGUOUS); the other 9 are listed at the end as NOT YET CHECKED, in priority order for the next QUALITY slot. **A reading of published terms by the worker, not legal advice.**

**Key structural point that differs from every prior sweep Actor:** the Actor never touches the vendor's own marketing/product site -- it calls each vendor's own documented, unauthenticated **public job-board data API** (e.g. `boards-api.greenhouse.io`, `api.lever.co`), which exists specifically so that a hiring company's own careers page (or a third party acting for it) can display that company's public job listings. This is architecturally different from Apple's closed review feed or Substack's authenticated content -- these are vendor-published, intentionally-public, unauthenticated read APIs. That does not make every one of them CLEARLY PERMITS by default (a vendor can still publish an API and separately forbid bulk/automated reuse in its general terms), so each vendor's own terms must still be read individually.

## 1. Greenhouse (`boards-api.greenhouse.io`) -- endpoints used: `/v1/boards/{slug}/departments`, `/v1/boards/{slug}/jobs?content=true`

**Verdict: SILENT (not prohibits, not clearly-permits-via-license, not ambiguous) -- leans permissive.**

| Document | URL | What it says |
|---|---|---|
| Terms of Service index | https://www.greenhouse.com/legal | Lists Privacy policy, Bias audit statement, Cookie notice, CCPA/CPRA notice, Master subscription agreement, Data processing addendum, Subprocessors, Sustainability statement. **No general "Terms of Use"/"Acceptable Use Policy" for website visitors exists on this index** -- fetched live 2026-12-08. |
| Job Board API docs | https://docs.greenhouse.io/job-board.html | Live fetch 2026-12-08. Describes the API as for building "careers pages with a unique look and feel" from "your company's offices, departments, and published jobs." Only the application-submission endpoint requires Basic Auth (an API key); the read/listing endpoints the Actor calls require none. States: "Requests may be rate limited for security and traffic reasons." **No license, terms-of-service, or usage-limit language beyond rate limiting.** |
| `boards-api.greenhouse.io/robots.txt` | (live) | `User-agent: * / Disallow: /embed/`. The Actor's paths (`/v1/boards/.../departments`, `/v1/boards/.../jobs`) are **not** under `/embed/` and are not disallowed. |

**Limit of this check:** found no general Terms of Use/AUP binding visitors or API callers at all (the only legal documents linked are the customer Master Subscription Agreement and privacy-related notices) -- so there is nothing prohibiting text to quote, but equally nothing that is an explicit reuse licence. The docs page's framing ("build careers pages") matches exactly what the Actor does (read-only, published job listings), and robots.txt does not conflict. Live as of 2026-12-08; no Wayback fallback was needed.

## 2. Lever (`api.lever.co`) -- endpoint used: `GET /v0/postings/{slug}?mode=json&skip=0&limit=N`

**Verdict: SILENT -- leans permissive, stronger robots.txt signal than Greenhouse.**

| Document | URL | What it says |
|---|---|---|
| Terms of Service | https://www.lever.co/terms-of-service/ | Live fetch 2026-12-08. Preamble: "by using the Lever website, a customer agrees to these Terms of Service" -- binds **"Customer,"** i.e. the paying hiring company, not an unauthenticated third party reading a posting via the public API. Section 9.5: "Lever will provide Customer with tools to pull their Customer Data at any time during the term via API functionality." Section 1.1 limits Customer's own use to "solely for Customer's internal use." Section 1.2 bars reverse engineering and "timesharing or service bureau purposes." Preamble separately bars Lever's direct competitors. **`api.lever.co` is never named**, and no clause addresses a non-Customer caller of the public postings API at all. |
| `api.lever.co/robots.txt` | (live) | `User-agent: * / Allow: / / Crawl-delay: 1` -- explicitly permissive, with a politeness delay rather than a disallow. The strongest positive robots signal of any source checked in this sweep so far (contrast Apple's "no rules at all" read as neutral-not-permissive; this is an affirmative `Allow: /`). |

**Limit of this check:** the Terms of Service document found is the Customer/vendor contract, not a general website Terms of Use for visitors -- it is plausible Lever has no public-facing AUP at all for the postings API, same shape as Greenhouse. Did not check whether a separate Lever "Documentation" or "Support Policy" (referenced but not linked in the ToS) imposes API-specific restrictions; flagged as a residual unknown, not assumed clean.

## 3. Workday (`https://{host}/wday/cxs/{tenant}/{site}/jobs`, POST) -- tenant career sites on `*.myworkdayjobs.com`

**Verdict: AMBIGUOUS -- the first genuinely mixed signal in the whole sweep (not SILENT-permissive like Greenhouse/Lever, not a clean PROHIBITS like Apple/Substack).** Three documents checked, pulling in different directions:

| Document | URL | What it says |
|---|---|---|
| Website Terms of Service | https://www.workday.com/en-us/legal/site-terms.html (fetched live 2026-12-08) | Defines **"Sites"** as "the website located at www.workday.com and all associated web pages, websites" plus "the Workday APIs (as defined below)," where Workday APIs means "application programming interfaces [Workday makes] available to you **on or through the Sites**" -- i.e. circularly anchored to www.workday.com. Binds any visitor, not just account holders ("by...using our Sites, you agree"). Explicitly prohibits "data mining, robots or similar data gathering or extraction methods designed to scrape," prohibits bypassing `robots.txt`, and states "you may not use any Workday APIs without authorization under a separate agreement with Workday." **Does not name CXS, Candidate Experience, or `myworkdayjobs.com` anywhere.** |
| Acceptable Use Policy (PDF) | https://www.workday.com/content/dam/web/en-us/documents/legal/acceptable-use-policy.pdf (downloaded + `pdftotext`'d live 2026-12-08, encrypted/no-copy PDF so WebFetch couldn't read it directly) | Prohibits "unauthorized data scraping, web crawling, or other similar data extraction activity through a web client" -- but its own scope section says it binds **"You"** only where "the applicable agreement or Order Form [between You and Workday] links to or references this AUP," i.e. **Workday's own customers and their Affiliates/Authorized Parties under a signed contract** -- not an unrelated third party with no agreement with Workday at all. Same shape as Lever's ToS: a customer contract, not a general public-API AUP. |
| Tenant career-site `robots.txt` (e.g. `okgov.wd1.myworkdayjobs.com/robots.txt`, live) | `User-agent: * / Allow: /okgovjobs/ / Disallow: /refreshFacet/`, no blanket `Disallow: /`. The Actor's actual endpoint path (`/wday/cxs/{tenant}/{site}/jobs`) is covered by neither the `Allow` nor the `Disallow` line, and with no catch-all disallow present the convention is that unlisted paths are permitted. Permissive, consistent across the one tenant sampled. |

**Why this doesn't resolve to SILENT or PROHIBITS cleanly:** the www.workday.com Terms carry explicit anti-scraping and "no Workday APIs without authorization" language that would clearly prohibit this Actor's method **if** the CXS API on a customer's `*.myworkdayjobs.com` tenant counts as part of the defined "Sites" -- but the document's own definition is textually anchored to www.workday.com, and a direct curl of a sample tenant career-site page found no reference to these Terms in the static HTML (the page is a JS SPA; a footer link that only renders client-side could not be ruled out by this method). The AUP's scraping ban is unambiguous in wording but its scope section binds Workday's contracted customers/authorized parties, not a no-agreement third party like this Actor. Net: a plausible argument exists on both sides, and 6+ existing competitor Apify Actors (`tensorust`, `registrydata`, `blackfalcondata`, `memo23` x2, `vamsi-krishna`, all "Workday Jobs Scraper") already operate this exact method publicly, several advertising around the same 2,000-row cap this Actor also had to work around (cycle 3692) -- informative as a market-practice signal, **not treated as a legal determination**.

**Limit of this check:** did not attempt to render the tenant career-site page's JS to check for a dynamically-inserted terms-of-use footer link; did not check whether Workday publishes a separate "API Terms" document referenced-but-not-linked from site-terms.html (same residual-unknown shape as Lever's unlinked "Documentation"/"Support Policy"). **Flag for owner attention if this Actor's revenue ever becomes material** -- of the 3 platforms read so far this is the only one where a credible prohibition argument exists, even though it doesn't resolve clean.

## NOT YET CHECKED (9 of 12 platforms) -- priority order for next QUALITY slot

Ordered by likely usage share / risk, not alphabetically. Do not assume any of these are clean -- read each one's own terms before counting it.

1. **Ashby** (`api.ashbyhq.com/posting-api/job-board/{slug}`) -- `robots.txt` returned `Unauthorized` on direct curl (unusual; may need WebFetch or a browser-shaped UA), terms unread.
2. **Workable** (`apply.workable.com/api/v1/widget/accounts/{slug}`) -- "widget" in the path name suggests a documented embed API like Greenhouse's; unread.
3. **SmartRecruiters** (`api.smartrecruiters.com/v1/companies/{slug}/postings`) -- has a documented public Postings API (`api.smartrecruiters.com`) historically; unread.
4. **BambooHR** (`{slug}.bamboohr.com/careers/list`, `/careers/{id}/detail`) -- unread.
5. **Teamtailor** (`{slug}.teamtailor.com/jobs.json`) -- unread.
6. **Rippling** (`api.rippling.com/platform/api/ats/v1/board/{slug}/jobs`) -- unread.
7. **Personio** (`{slug}.jobs.personio.de/xml`) -- unread.
8. **Breezy** (`{slug}.breezy.hr/json`) -- unread.
9. **Recruitee** (`{slug}.recruitee.com/api/offers/`) -- unread.

**Why a partial file and not a full one this cycle:** this Actor is structurally unlike the 4 single-source Actors already swept (`steam-reviews-scraper`, `app-store-reviews-scraper`, `apple-podcasts-scraper`, `substack-scraper`) -- those each needed one or two documents; this one needs up to 12 independent reads to close. Rather than rush all 12 shallowly, this slot did 1 (Workday, the flagged highest-risk one) thoroughly on top of the prior slot's 2. **Do not mark `NEW c4320a`'s per-Actor progress as "5 of 27 done" for this Actor until all 12 platforms are read** -- track it as "ats-jobs-scraper: 3/12 platforms checked, in progress (2 SILENT-permissive, 1 AMBIGUOUS)" instead.
