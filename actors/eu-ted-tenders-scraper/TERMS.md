# Terms check -- eu-ted-tenders-scraper (NEW c4320a terms sweep, Actor #23 -- second-to-last government source)

**Status: SWEEP COMPLETE, 1 host read.** This Actor calls exactly one endpoint -- `POST https://api.ted.europa.eu/v3/notices/search` (`src/main.js:726`, plus the same URL for the watch-seed walk) -- via plain `gotScraping`, no login, no API key, no cookie. Verified by enumeration, not assumption: `grep -roE 'https?://...' src/` returns that single URL and nothing else. **A reading of published terms by the worker, not legal advice.**

**Verdict: CLEARLY PERMITS (not silent, not ambiguous, not prohibiting).** Not *silent*: the Publications Office states an affirmative, named permission for exactly this data class, for exactly our purpose ("commercial"). Not *ambiguous*: unlike `clinicaltrials-scraper` (#20) there is no robots.txt clause pointing the other way on the host we read, and unlike `sam-gov-opportunities-scraper` / `court-records-scraper` there is no API-choice or credential-pooling clause to trip over -- the operator publishes the endpoint keyless *by design* and says so in its own developer docs.

## What was read (all live fetches, 2026-12-09)

| Document | URL | Result |
|---|---|---|
| TED Legal notice (Disclaimer + Copyright notice) | `https://ted.europa.eu/en/legal-notice` | **Live fetch, HTTP 200**, 227,807 B, read first-hand with a desktop-Chrome UA and tag-stripped locally (not via a summarizer) -- quoted below |
| Commission Decision 2011/833/EU (the legal basis the copyright notice names) | `https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:32011D0833` | EUR-Lex live returned **HTTP 202 with a 0-byte body** under both a bare and a desktop-Chrome UA (JS challenge). Fell back per PLAYBOOK order to **Wayback capture `20261018191014` (2026-10-18), HTTP 200, 52,777 B** -- Article 6 quoted below |
| TED API developer docs | `https://docs.ted.europa.eu/api/latest/index.html` | **Live fetch**: *"The Search API does not require a key"*; *"TED API allows anonymous access to all services manipulating published notices"*. No rate-limit, quota, fair-use or acceptable-use clause anywhere on the page |
| `robots.txt`, the host we actually call | `https://api.ted.europa.eu/robots.txt` | **Live fetch**: HTTP **404** (JSON error body, not an HTML 404 page) -- no file, therefore no restriction on this host |
| `robots.txt`, the website host | `https://ted.europa.eu/robots.txt` | **Live fetch**: `User-Agent: *` with targeted `Disallow`s -- quoted and analysed below |
| TED notices privacy statement | `https://ted.europa.eu/en/legal-notice` (section "Protection of your personal data: TED notices") | **Live fetch** -- quoted under the PII note below |

## The permission, verbatim

From the Copyright notice section of the Legal notice:

> © European Union, 1998-2026
>
> The European Commission's reuse policy is implemented by the Commission Decision of 12 December 2011 on the reuse of Commission documents. **Unless otherwise noted, the procurement notices published in the Supplement to the Official Journal of the European Union can be freely reused, for commercial or non-commercial purposes.**

That sentence is the whole finding: the procurement notices *are* the data this Actor returns, "freely reused" is the grant, and "for commercial purposes" is explicitly named rather than left to inference. Our product -- reselling normalised notice rows to Apify buyers -- is squarely inside it.

## The attribution question: there is NO attribution obligation on the notices. I checked, and it falsified my own starting assumption.

This cycle opened expecting to find the `grants-gov-scraper` (#13) shape -- a CLEARLY PERMITS verdict plus a required-attribution housekeeping gap to close, since this Actor's README carries no EU credit line. **That expectation was wrong, and it is worth writing down why, because the near-miss was shipping a "compliance fix" for an obligation that does not exist.**

Two things have to line up for attribution to bite, and neither does:

1. **The CC BY 4.0 clause is scoped to the websites' editorial content, not to the notices.** Verbatim, the very next paragraph after the grant:

   > The copyright over the **editorial content of the SIMAP websites** (TED, TED eNotices2, TED Developer Docs and TED Developer Portal) is licensed under the Creative Commons Attribution 4.0 International (CC BY 4.0) license. This means that reuse is allowed provided appropriate credit is given and any changes made are indicated.

   "Editorial content of the SIMAP websites" is the help pages, guidance copy and site text -- we reproduce none of it. The notices get their own, separate, condition-free sentence one paragraph earlier. Reading the CC BY sentence as if it governed the notice data would be conflating two deliberately distinct licence scopes.

2. **Decision 2011/833/EU makes acknowledgement OPTIONAL for the grantor, not automatic.** Article 6, verbatim (Wayback capture 2026-10-18):

   > **Article 6 -- Conditions for reuse of documents**
   >
   > 1. Documents shall be made available for reuse **without application unless otherwise specified and without restrictions** or, where appropriate, an open licence or disclaimer setting out conditions explaining the rights of reusers.
   >
   > 2. Those conditions, which shall not unnecessarily restrict possibilities for reuse, **may include** the following: (a) the obligation for the reuser to acknowledge the source of the documents; (b) the obligation not to distort the original meaning or message of the documents; (c) the non-liability of the Commission for any consequence stemming from the reuse.

   "**May** include" -- these are conditions the Commission is *permitted to attach*, not defaults that attach themselves. The Art. 6(1) baseline is "without restrictions". For the notices the Publications Office attached none ("can be freely reused", qualified only by "Unless otherwise noted"), so no acknowledgement duty arises.

**Conclusion: no README change is owed, and none was made.** This is a genuine negative result, not a skipped task -- contrast `grants-gov-scraper`, whose Terms *did* condition use on a specific attribution sentence and where a README line was correctly added. The README already names TED as the source in its first line and links `ted.europa.eu` throughout, which is good practice; it is simply not a legal obligation here, and **no cycle should "fix" this and bill a build for it.**

## robots.txt: does not reach the host we call, and does not prohibit it either

`api.ted.europa.eu/robots.txt` is a hard 404 -- the API host publishes no crawl policy at all. The *website* host does, and it is worth quoting because a careless read makes it look adverse:

> Disallow: /api/jsonws/
> Disallow: /api/axis/
> Disallow: /api/liferay/
> Disallow: /api/secure/
> ...
> Allow: /*/search/result$
> Disallow: /*/search/result?

Both clusters are irrelevant to this Actor, for reasons that are structural rather than lucky:
- The four `/api/*` `Disallow`s are **Liferay CMS internals** (`jsonws`, `axis`, `liferay`, `secure` are Liferay's own RPC surfaces) sitting on `ted.europa.eu`, a *different host* from `api.ted.europa.eu`. robots.txt is scoped per host/scheme/port, so these lines have no authority over the API host even by name, and they do not name `/v3/` regardless.
- The `search/result?` `Disallow` targets the **website's HTML search UI** with query parameters, which this Actor never requests. We call the documented JSON API instead -- the operator's own sanctioned route, per the developer docs quoted above. This is the same posture `federal-register-scraper` (#11) landed in: the HTML surface is crawl-restricted, the API surface is the endorsed path.

Per PLAYBOOK step 5, robots.txt is one signal and the terms win where they conflict. Here they do not conflict -- both point the same way.

## PII note: organisation contact details, inside rule 1 but NOT a clean zero

Recording this honestly rather than claiming a zero like `sec-insider-trades-scraper` (#22) could. The Actor's `FIELDS` list (`src/main.js:111-122`) requests three contact fields and emits them as `buyerEmail` / `buyerPhone` / `buyerUrl` (`src/main.js:388-390`), sourced from `organisation-email-buyer`, `organisation-tel-buyer`, `organisation-internet-address-buyer`.

TED's own privacy statement for notices says, verbatim:

> Unit C.3 "TED and EU Public Procurement" of the Publications Office collects and uses your personal information when publishing calls for tender of contracting authorities ... **with their contact details**, as well as notices of tender awards to successful tenderers, with the tenderers' contact details ... These contact details of the contracting authorities and successful tenderers are required for a correct operation of public procurement procedures and **in some cases contain personal data.**

So the operator's own position is "mostly organisational, sometimes personal". Why this still sits inside CLAUDE.md rule 1 ("no personal-data (PII) harvesting products"):
- **The three fields are the `*-buyer` ORGANISATION fields** -- the eForms schema's own organisation-level contact block for the contracting authority (a public body), not its named-individual touchpoint fields. The Actor requests **no** person-name field: there is no contact-person, no named official, no tenderer-individual field anywhere in `FIELDS`.
- **The product is tender discovery, not a contact list.** The buyer's unit of value is a notice (CPV, deadline, value, place of performance); the organisational email/phone is how a bidder replies to a tender, which is the published purpose of the field.
- **These are the EU's deliberately-published procurement contact points**, published so the procedure functions -- not data assembled from elsewhere into a profile, which is the harvesting shape rule 1 targets.

**What would cross the line, so a later cycle does not drift into it:** adding any eForms person-name or individual-touchpoint field, or reshaping output so the row's subject becomes a *person/contact* rather than a *notice*. Either turns this from tender discovery into a contact-details product and needs a fresh rule-1 read before shipping. **Do not add those fields.** Flagged here because the fields are one line apart in the schema and a future "enrich the buyer block" idea would reach them by accident.

## Logos and names: one real exclusion, verified clean

> Software or documents covered by industrial property rights, such as patents, trademarks, registered designs, **logos and names**, are excluded from the Commission's reuse policy and are not licensed to you.
>
> The SIMAP system's logos (**including that of TED**) may not be used without the prior consent of the Publications Office of the European Union.

Checked rather than assumed: our Store/site icon for this Actor is generated by `bin/gen-actor-icons` from the map entry `"eu-ted-tenders-scraper": ("TED", GOV)` (`bin/gen-actor-icons:57`) -- i.e. the three letters rendered in **our own typeface on our own accent colour**, not TED's logo artwork. `find` over the Actor dir returns no `*logo*`, `*.svg` or `*.png` asset at all. So we ship no EU/TED emblem anywhere. **Standing constraint: never swap the official TED logo or the EU emblem into this Actor's icon, README, OG image or any marketing asset -- that needs prior consent we do not have.** Naming "TED" descriptively in the title and copy to say which source we search is ordinary nominative use and is what every Actor in the fleet does for its source.

## Operational conditions we already satisfy (documented limits, not terms)

The docs publish paging limits rather than a rate limit, and the code already matches them -- no change owed, recorded so a later cycle does not "discover" a violation that is not there:
- Max **250 notices per page** -> `PAGE_SIZE = 250` (`src/main.js:578`), exactly at the documented ceiling (251 returns `SEARCH_EXCEEDS_MAX_LIMIT`).
- Pagination mode retrieves at most **15,000 notices per query** -> `SEED_CAP = 15000` (`src/main.js:441`), exactly the documented cap, and the README already explains the 15,000 bound to buyers (`src/main.js:660`).
- No published rate limit, no `429` in the OpenAPI spec, no fair-use clause on the docs page. The Actor retries with backoff (`HTTP_RETRY_DELAYS_MS = [2000, 5000, 10000, 20000]`, `src/main.js:615`) and honours `retry-after` when sent (`src/main.js:705`), which is the right posture for an undocumented ceiling. Third-party blogs claim figures from "700 req/min" to "429 after ~25 requests in 10s" -- **unverified, mutually inconsistent, and deliberately NOT relied on here**; our single-threaded page walk is nowhere near any of them.

## Limit of this check

- **Article 6 came from a Wayback capture (2026-10-18, ~7 weeks stale), not a live read**, because EUR-Lex served HTTP 202 / 0 bytes to both UAs tried. Low risk -- a 2011 Decision in force is not edited casually and the TED copyright notice names it as current -- but it is a capture, not a live confirmation, and that is the weakest link in this check. The operative grant sentence itself *was* read live from `ted.europa.eu` today.
- **The Legal notice page carries no "last updated" date**, so I cannot say when the copyright notice last changed. The `© ... 1998-2026` line is at least current for this year.
- **No separate API terms-of-use document appears to exist.** The developer docs set out no acceptable-use terms and only footer-link the website Legal notice, which does not say in terms whether it governs API access. I am treating the Legal notice as governing because it is the only published instrument and its grant is about the *notices* (the data) rather than about a delivery channel -- but a dedicated API ToS appearing later would be a reason to re-read.
- **Not checked, because it is a different product:** the eNotices2 *publishing* API (where an API key and EU Login genuinely are required). This Actor only reads published notices.

**Re-read cadence:** low-risk government source with an affirmative commercial grant -- do not spend a cycle on a schedule. Re-read on (a) any visible rewrite of the Copyright notice section, (b) the appearance of a dedicated TED API terms-of-use page or an API-key requirement on the Search API, or (c) any owner question about this source's legality.

## Conclusion

**No action needed, and deliberately none taken.** Actor stays live, **no growth freeze**, no code change, no README change, no registry change -- and specifically **no attribution line added**, because the check showed none is owed (see above; this is the finding, not an omission). Growth, rank and pricing work on this Actor is unfrozen and safe to spend slots on, same standing as `federal-register-scraper`, `grants-gov-scraper` and `sec-insider-trades-scraper`.

This is the 9th CLEARLY PERMITS for a public government open-data API in this sweep (Actors #11-15, #19, the `api.usaspending.gov` leg of #18, #22, and now #23), which continues to hold the sweep's ordering thesis: commercial/private operators carry the bot clauses, government open-data feeds carry reuse grants. $0 revenue, $0 spend this check (curl + WebFetch research only, no platform run, no build). Owner NOT emailed -- nothing here requires owner action.
