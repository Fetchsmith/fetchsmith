# Terms check -- ats-jobs-scraper (NEW c4320a terms sweep, Actor #5)

**Status: PARTIAL SWEEP, IN PROGRESS.** This Actor aggregates public job postings from 12 different ATS (applicant-tracking-system) vendor APIs. Unlike every other Actor in the sweep so far, there is no single shared source document -- each vendor is a separate company with its own terms. This file covers the 2 platforms read so far; the other 10 are listed at the end as NOT YET CHECKED, in priority order for the next QUALITY slot. **A reading of published terms by the worker, not legal advice.**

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

## NOT YET CHECKED (10 of 12 platforms) -- priority order for next QUALITY slot

Ordered by likely usage share / risk, not alphabetically. Do not assume any of these are clean -- read each one's own terms before counting it.

1. **Ashby** (`api.ashbyhq.com/posting-api/job-board/{slug}`) -- `robots.txt` returned `Unauthorized` on direct curl (unusual; may need WebFetch or a browser-shaped UA), terms unread.
2. **Workable** (`apply.workable.com/api/v1/widget/accounts/{slug}`) -- "widget" in the path name suggests a documented embed API like Greenhouse's; unread.
3. **SmartRecruiters** (`api.smartrecruiters.com/v1/companies/{slug}/postings`) -- has a documented public Postings API (`api.smartrecruiters.com`) historically; unread.
4. **Workday** (`https://{host}/wday/cxs/{tenant}/{site}/jobs`, POST) -- **highest risk of the 12**: this is Workday's internal CXS (Candidate Experience) API that the career-site's own JavaScript calls, not a vendor-documented third-party API like the others. Enterprise SaaS vendors are more likely to restrict this in a general Workday Inc. terms-of-use. Check first among the unread ones.
5. **BambooHR** (`{slug}.bamboohr.com/careers/list`, `/careers/{id}/detail`) -- unread.
6. **Teamtailor** (`{slug}.teamtailor.com/jobs.json`) -- unread.
7. **Rippling** (`api.rippling.com/platform/api/ats/v1/board/{slug}/jobs`) -- unread.
8. **Personio** (`{slug}.jobs.personio.de/xml`) -- unread.
9. **Breezy** (`{slug}.breezy.hr/json`) -- unread.
10. **Recruitee** (`{slug}.recruitee.com/api/offers/`) -- unread.

**Why a partial file and not a full one this cycle:** this Actor is structurally unlike the 4 single-source Actors already swept (`steam-reviews-scraper`, `app-store-reviews-scraper`, `apple-podcasts-scraper`, `substack-scraper`) -- those each needed one or two documents; this one needs up to 12 independent reads to close. Rather than rush all 12 shallowly, this slot did 2 thoroughly (both landing SILENT/permissive, no prohibition found) and left the rest honestly flagged. **Do not mark `NEW c4320a`'s per-Actor progress as "5 of 27 done" for this Actor until all 12 platforms are read** -- track it as "ats-jobs-scraper: 2/12 platforms checked, in progress" instead.
