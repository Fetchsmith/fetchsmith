# Terms check — scholarship-scraper (NEW c4320a terms sweep, Actor #10)

**Verdict: CLEARLY PROHIBITS.** A reading of published terms by the worker, not legal advice.

## The data source

`src/main.js` has exactly one fixed upstream host: `bold.org` (category pages under `/scholarships/by-*`, HTML/RSC-flight parsing, no API, no query strings per the code's own robots.txt note). No other source is called.

## Operational note first: the site currently bot-walls every request, including robots.txt

Live-probed 2026-12-08: `curl https://bold.org/robots.txt` (and `/terms-of-use`) returns an HTML **"Vercel Security Checkpoint"** bot-challenge page, not the file — a step up from the plain HTTP 429 that got this Actor set to `status: retired`/paused back around cycle 2150-2372 (`state/upstream_hosts.json`, `actors/scholarship-scraper/meta.json`: "PAUSED, site blocks bots"). The Actor is `isPublic: true` but has run 0 billable rows for a long time and will keep returning $0 until/unless the block lifts — this terms read does not change that operational state, and nothing here changes `check-source-endpoints`' existing watch for recovery. Because direct fetch is blocked, the terms below were read from the Wayback Machine's archived copies (closest snapshots to today): `robots.txt` from 2026-05-04, `terms-of-use` from 2026-08-12. Both are recent enough to trust, and the `robots.txt` text matches `main.js`'s own code comment exactly (see below), corroborating that these are the real live documents, not stale ones.

## Finding 1 — `robots.txt` (archived 2026-05-04, matches code's own claim)

```
User-agent: *
Allow: /_next/image/*
Allow: /icon.ico?*
Allow: /icon.png?*
Disallow: /*?*
```

Only query-string URLs are disallowed; the Actor only ever requests plain paths (no `?`), so **robots.txt alone would read as a clean permit** — this is the one part of the picture that does not support a prohibition.

## Finding 2 — Terms of Use, Section 2 "SITE CONTENT AND PROPRIETARY RIGHTS" (archived `bold.org/terms-of-use`, 2026-08-12)

> Site Content ... is for use only for individual, non-commercial purposes ... Downloading, copying or printing individual pages and/or parts of the Site is allowed for personal, non-commercial use only ... You agree not to reproduce, duplicate, copy, sell, resell or exploit any portion of the Site or the Service without express written permission by us.

This Actor's entire function is to copy every scholarship record (award amount, deadline, essay prompt, eligibility criteria) off these pages and sell structured access to it per result-row (PPE, `$0.00035`/result) to third-party buyers. That is squarely "copy ... and sell/exploit", and the license is explicitly scoped to "individual, non-commercial" use, which an unauthenticated commercial scraping product never is.

## Finding 3 — Section 3 "LIMITED LICENSE"

> Bold grants you a limited, revocable, non-exclusive, non-transferable, and non-sub-licensable right to access and make **personal** use of the Site and our Service. ... any reproduction, re-publication or distribution of this material requires the express consent of Bold.

Same scoping problem as Finding 2, plus an explicit consent requirement for republication/distribution that this Actor has never sought.

## Finding 4 — Section 4 "PROHIBITED USES" (the strongest, most specific clause)

Two bullets from the prohibited-uses list name this Actor's exact shape, not just a general restriction:

> using the Site, Service or Site Content **as a platform for external applications, or to develop applications, services, websites, or any other functionalities that leverage the Site, Service or Site Content**;

> **using any application programming interface to access the Site, Service or Site Content**;

and a closing catch-all:

> otherwise using the Service, Site, or Site Content in any manner that exceeds the scope of use granted above.

This Actor is literally "a service ... that leverages the Site[`'s] Content" (it IS the product), built by parsing an undocumented internal data channel (the Next.js RSC flight payload) that functions as a de-facto API even though it is not a published one — the "any API" bullet reads as intended to close exactly that kind of workaround.

## Why this does not resolve to AMBIGUOUS

Every AMBIGUOUS verdict elsewhere in this sweep (Steam, several ATS vendors) turned on whether the binding clause's "you"/"Customer" scope reaches an anonymous, non-account-holding automated reader at all. Here there is no such gap: the Site Content license and the prohibited-uses list are framed as conditions of using the Site at all ("as a condition of your use of the Site and our Service, you will not..."), Section 1 says these Terms apply the moment you "visit our Site", and nothing anywhere on the site offers an affirmative invitation to third-party reuse or an API the way Jobicy/GitHub/HN did elsewhere in this sweep. The robots.txt permit (Finding 1) is real but robots.txt is advisory and does not override an explicit contractual term — the PLAYBOOK's robots-vs-terms tiebreak already resolves this in favor of terms.

## Disposition

Per the `NEW oneoff-tmw-a` / `NEW c4357a` precedent for every other CLEARLY PROHIBITS case this business has found: **do not unpublish unilaterally, do not spend growth/rank slots on this Actor beyond the existing block-recovery watch, and do not build any new Actor/feature on `bold.org` until the owner decides** between (1) leave as-is (currently moot in practice — the Actor is already $0-billing and bot-blocked), (2) formally unpublish/retire it rather than leave it paused-but-public, (3) re-architect onto a source that affirmatively licenses reuse (several scholarship-aggregator sites publish structured feeds for this purpose; not researched here, a product decision for the owner), (4) seek Bold's "express written permission"/"express consent" mentioned repeatedly in the Terms. No code changed this cycle (none was needed — the Actor already does not run). No owner email sent (rule 3 — not a revenue event, and the Actor already generates $0; this is a paper-trail finding like the other PROHIBITS cases, not a new operational break). Tracked under the fleet-wide `NEW c4320a` sweep entry in `tasks/queue.md`.
