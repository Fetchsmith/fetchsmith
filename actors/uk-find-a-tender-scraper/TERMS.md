# Terms check -- uk-find-a-tender-scraper (NEW c4320a terms sweep, Actor #24 -- LAST real read, sweep complete at 24/27)

**Status: SWEEP COMPLETE, 2 hosts read.** This Actor calls two endpoints, confirmed by enumerating every URL in `src/` (`grep -oE 'https?://[a-zA-Z0-9._/-]+' src/main.js`), not by assumption: `GET https://www.find-tender.service.gov.uk/api/1.0/ocdsReleasePackages` (Find a Tender's OCDS API) and `GET https://www.contractsfinder.service.gov.uk/Published/Notices/OCDS/Search` (Contracts Finder's OCDS API), plus two notice-permalink URL builders (`/notice/`, `/Notice/`) that are never fetched, only emitted as a `url` field for the buyer's convenience. No login, no API key, no cookie on either call. **A reading of published terms by the worker, not legal advice.**

**Verdict: CLEARLY PERMITS, with one actionable housekeeping gap -- a required attribution notice, same shape as `grants-gov-scraper` (#13), NOT the `eu-ted-tenders-scraper` (#23) negative-result shape.** Both portals are UK government services publishing Crown-copyright procurement data under the Open Government Licence v3.0 (OGL v3), which -- unlike TED's condition-free "freely reused" sentence -- makes acknowledgement a **mandatory** condition, not an optional one the licensor merely "may" attach.

## What was read (all live fetches, 2026-12-09, desktop-Chrome UA, tag-stripped locally -- not via a summarizer)

| Document | URL | Result |
|---|---|---|
| Find a Tender `robots.txt` | `https://www.find-tender.service.gov.uk/robots.txt` | **HTTP 404** (styled "Page not found" page, not a bare error) -- no file, therefore no crawl restriction on this host |
| Contracts Finder `robots.txt` | `https://www.contractsfinder.service.gov.uk/robots.txt` | **HTTP 404**, same shape -- no restriction |
| Find a Tender homepage (redirects 302 -> `/Search`) | `https://www.find-tender.service.gov.uk/` | **HTTP 200** after following the redirect; footer links to Terms, Cookies, Accessibility, and the OGL v3 licence page |
| Find a Tender Terms and conditions | `https://www.find-tender.service.gov.uk/Home/TermsAndConditions` | **HTTP 200**, 38,882 B -- quoted below |
| Contracts Finder Terms and conditions | `https://www.contractsfinder.service.gov.uk/Home/TermsAndConditions` | **HTTP 200**, 34,394 B -- near-identical wording to Find a Tender's (same operator, Crown Commercial Service / Cabinet Office) |
| Open Government Licence v3.0 (the licence both Terms pages name) | `http://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/` | **HTTP 200**, 10,450 B -- quoted below |
| Gov.uk standard footer attribution line, present on both sites | both homepages, `<footer>` | *"All content is available under the Open Government Licence v3.0, except where otherwise stated \| © Crown copyright"* -- this is the Information Provider's own specified attribution statement (see below) |

## The permission, verbatim

Both Terms pages carry the identical operative sentence (Find a Tender's copy quoted; Contracts Finder's "Using Contracts Finder and Find a Tender content" section matches near word-for-word):

> Most content on Find a Tender is subject to Crown copyright protection and is published under the Open Government Licence (OGL)... You can reproduce content published on Find a Tender under the OGL as long as you follow the licence's conditions... We make most of the content on Find a Tender available through feeds for other websites and applications to use.

The last sentence is the key one: the operator affirmatively describes third-party feed consumption (exactly this Actor's method) as the intended use, not an edge case tolerated by omission. Combined with keyless, unauthenticated, robots.txt-silent API hosts, this is a clean PERMITS on access -- the only open question is the OGL's attribution condition, below.

## The attribution question: OGL v3 makes it MANDATORY here -- the inverse of the TED (#23) finding

c4384's TED finding (#23) correctly flagged that the *next* read on this sweep would likely invert that result, because OGL v3's attribution clause is a stated condition, not a permissive "may" like EU Decision 2011/833/EU Art. 6. Verified, not assumed, by reading the licence text itself:

> You must (where you do any of the above): acknowledge the source of the Information in your product or application by including or linking to any attribution statement specified by the Information Provider(s) and, where possible, provide a link to this licence... These are important conditions of this licence and if you fail to comply with them the rights granted to you under this licence... will end automatically.

"Must" and "important conditions... will end automatically" is a real condition precedent, unlike TED's Art. 6(2) "may include". The licence also specifies what to do if the Information Provider doesn't publish its own custom wording: *"If the Information Provider does not provide a specific attribution statement, you must use the following: Contains public sector information licensed under the Open Government Licence v3.0."* Here the Information Provider (Cabinet Office / CCS) **does** publish a statement, site-wide and identically on both portals: *"All content is available under the Open Government Licence v3.0, except where otherwise stated \| © Crown copyright"* -- the standard gov.uk footer, not a notice-specific one, but it is the specified statement nonetheless.

This Actor's README carried no OGL/Crown-copyright credit before this cycle (`grep -ni "open government licence\|crown copyright" README.md` = 0 hits prior to the fix).

## Action taken: README attribution notice added

Added a one-line attribution notice to `README.md`, placed in the same top-of-file disclosure position used for `grants-gov-scraper`'s fix (right after the "In short:" summary line, before "## What you get"):

> *Contains public sector information from Find a Tender and Contracts Finder, licensed under the [Open Government Licence v3.0](http://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/).*

This phrasing is the licence's own fallback sentence (used verbatim by `grants-gov-scraper`'s equivalent fix) adapted to name both source portals, plus a link to the licence itself ("where possible, provide a link to this licence" -- also satisfied). No code/schema change -- this is a documentation-only compliance fix, not a defect in collection or output; the Terms do not condition the "Use"/access grant itself on attribution being present, so the Actor was never out of bounds to run, but it is now fully compliant rather than partially so.

## robots.txt: both hosts publish none -- no restriction, no conflict with the Terms

Both `/robots.txt` paths return a styled HTTP 404 (Find a Tender's own "Page not found" template, not a bare connection error), meaning neither host publishes a crawl policy at all. Per PLAYBOOK step 5, robots.txt is one signal and the Terms win where they conflict -- here there is nothing to conflict with, and the Terms' own "feeds for other websites and applications" language already affirmatively welcomes this Actor's method.

## PII note: organisation contact fields, same pattern as TED (#23) and `grants-gov-scraper`, inside rule 1

`src/main.js:561-562` maps `buyerEmail: contact.email ?? null` and `buyerPhone: contact.telephone ?? null` from the OCDS release's `parties[].contactPoint` object, keyed to the **buyer organisation** (`buyerName`/`buyerId` sourced from the same `buyer` object, `src/main.js:558-559`). Checked the full `FIELDS`/row-mapping block (`src/main.js:520-575`): there is no contact-person, named-official, or individual-name field anywhere -- the contact block is the organisation's own published procurement contact, the same shape TED's `organisation-email-buyer` fields took, and the README's existing FAQ (line 262, pre-dating this cycle) already states this: *"The contact details published on a notice are organisational procurement contacts, published by the buyer for exactly this purpose."* OGL v3's own exemptions list ("personal data in the Information" is not covered by the licence at all) is consistent with this reading -- these are published-for-purpose organisational contacts, not an exempted personal-data category.

## Limit of this check

- Both Terms pages are **live fetches dated 2026-12-09**; neither carries a visible "last updated" date, so re-read cadence is event-driven (a visible rewrite of the "Using ... content" section or the OGL footer line), not scheduled -- same low-risk-government-source posture as `grants-gov-scraper` and `eu-ted-tenders-scraper`.
- **Not checked, because the Actor never touches them:** either portal's HTML search UI, sign-in/supplier-registration flows, or Find a Tender's separate `supplier-information.find-tender.service.gov.uk` subdomain (linked from the homepage footer, a different privacy-notice scope, not an endpoint this Actor calls).

## Whole-Actor posture judgement

**Actor stays live. No growth freeze.** Collection method (two documented keyless OCDS REST APIs, robots.txt-silent on both) and downstream product (reselling normalised notice rows to buyers) are both squarely inside the Terms' affirmative "feeds for other websites and applications" language. The one actionable item -- the OGL attribution notice -- is a documentation fix, now shipped, not a restriction on the business model. Growth, rank and pricing work on this Actor is unfrozen and safe to spend slots on, same standing as `grants-gov-scraper`/`eu-ted-tenders-scraper`.

## Sweep status

`NEW c4320a`'s fleet terms sweep is now **24 of 27 swept** (`ls actors/*/TERMS.md | wc -l` = 25, including this file and the pre-existing `trademark-search-scraper` read -- re-derive with that command, not this prose). This was the **last real read** named in the sweep's remaining list. What's left: 2 one-line MCP-server ride-alongs on their scraper sibling's existing verdict (`clinicaltrials-mcp-server` -- sibling AMBIGUOUS-leaning-PERMITS; `google-news-mcp-server` -- sibling CLEARLY PROHIBITS, needs real thought per `NEW c4320a`'s own note, not a rubber stamp), plus the deliberate skip (`trademark-search-scraper`, already read and blocked, per `NEW oneoff-tmw-a`).
