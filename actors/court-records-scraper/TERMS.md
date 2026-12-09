# court-records-scraper — terms-of-use check (`NEW c4320a` fleet sweep, Actor #21), 2026-12-09

**Verdict: CLEARLY PROHIBITS (not silent, not ambiguous) — on the *current* implementation only.**
This is a reading of published terms by the worker, not legal advice. Unlike every other PROHIBITS
finding in this sweep (`app-store-reviews-`, `apple-podcasts-`, `substack-`, `google-news-`,
`scholarship-`, `google-play-reviews-`, `sam-gov-opportunities-scraper`), the problem here is not
host/robots access to public data — it is **how the Actor's single CourtListener account is used**:
CourtListener's own Terms explicitly name a remedy path (a commercial agreement), so this is closer
to `sam-gov-opportunities-scraper`'s "wrong channel" shape than to a flat ban. Per the
`NEW oneoff-tmw-a` precedent: **do not self-unpublish, no code change this cycle.** Recording the
finding here, freezing growth work on this Actor, leaving the live/unpublish/upgrade decision to
the owner.

## What this Actor calls (`src/main.js`)
- `https://www.courtlistener.com/api/rest/v4/search/` (search index — dockets + opinions), sent
  with `authorization: Token ${CL_API_TOKEN}` on every request (`src/main.js:95-97,551`).
- `https://storage.courtlistener.com/` — static PDF/document fetch, no auth header used, not the
  issue below.
- **One `CL_API_TOKEN` env var, i.e. one CourtListener account, is shared across every run of this
  Actor for every buyer** (`src/main.js:90-93,109-113`: *"SHARED by this one account across every
  buyer's run (not per-buyer)"*; a key-value store even tracks the pooled rate budget across runs).
  This was a deliberate, documented decision at cycle 2362 after CourtListener started requiring
  authentication for this endpoint (cycle 2357) — not an oversight.

## What was read
| Document | URL | Copy read |
|---|---|---|
| CourtListener Terms of Service and Policies | `https://www.courtlistener.com/terms/` → `wiki.free.law/c/terms/courtlistener/courtlistenercom-terms-of-service-and-policies` | Live fetch, 2026-12-09 (Chrome UA; bare `curl` gets a CloudFront 403 challenge, not a terms-specific block) |
| REST API docs (rate limits section) | `https://www.courtlistener.com/help/api/rest/` → `wiki.free.law/.../rest-api-v47` | Live fetch, 2026-12-09 |
| `robots.txt` | `https://www.courtlistener.com/robots.txt` | Live fetch, 2026-12-09 |

## Quoted wording — the controlling clause

Under **"Automated and Agentic Access"** in the Terms of Service:

> "You are responsible for its requests. Calls made with your credentials are treated as yours,
> including calls an agent makes without your specific instruction."
>
> "**Keep credentials to yourself.** Do not share, resell, pool, or transfer your account
> credentials, API tokens, or OAuth access tokens. If you need access for a product or a team,
> talk to us about a commercial agreement."

This Actor's own code comment admits the exact fact pattern the clause names — one account's token,
"pool[ed]" across every buyer's run, sold as a product at $0.002/result. There is no ambiguity about
scope the way there was for Steam/Substack ("is this clause aimed at account-holders only?"): this
clause is written for exactly this case and even states the remedy — *"talk to us about a commercial
agreement"* — which the API docs confirm is a real, offered path, not a dead end:

From the Rate Limits section of the REST API help page:

> "By default, authenticated users may make up to 5 requests per minute, 50 requests per hour, and
> 125 requests per day. You may be eligible for a Free Law Project membership to expand your API
> access. **Commercial agreements are also available.**"
>
> "Creating more than one account per project, person, or organization is forbidden. If you are in
> doubt, please contact us before creating multiple accounts."

That last line also forecloses the obvious workaround (rotate through several free accounts to
multiply the shared 125/day budget) — that is its own separate violation, not a loophole.

## robots.txt — not the controlling document here

`www.courtlistener.com/robots.txt` disallows `/api/rest/v1|v2|v3/` for named crawlers and `Disallow:
/` for the generic `User-agent: *` bucket, but opens with *"If you would like to crawl CourtListener,
please contact us. We also have an extensive REST API and provide bulk data."* — i.e. robots.txt
governs HTML crawling, and explicitly points automated consumers at the REST API instead, which this
Actor already uses correctly as a *channel*. The violation is account-sharing, not endpoint choice —
robots.txt is silent on that and doesn't need to be cited to make the finding.

## Why this is CLEARLY PROHIBITS, not AMBIGUOUS

No qualifier narrows "share, resell, pool, or transfer" to a particular tier or use case, and the
Actor's documented behavior (one account, pooled across unrelated paying buyers, resold per result)
matches three of those four verbs at once. The clause's own next sentence anticipates and names this
exact business shape ("access for a product or a team") and routes it to a paid commercial agreement
— CourtListener has already decided this is not something a free-tier account may do, it just isn't
framed as an outright ban on the underlying activity (reselling court-data lookups), only on doing it
without the agreement.

## Remedy paths (for the owner, not decided here)

1. **Pursue a commercial agreement** with Free Law Project (contact path in the ToS:
   `free.law/contact/?issue_type=partnerships`) — unknown cost/terms, needs owner budget sign-off
   per CLAUDE.md rule 4 before any commitment; this is the path the ToS itself recommends.
2. **Leave live as-is, frozen** (current state) — real but modest risk: CourtListener could suspend
   the single account/token (same total-loss shape as every other PROHIBITS finding), and the
   Actor's own 125/day shared ceiling already caps revenue upside hard regardless.
3. **Unpublish/retire** — not done unilaterally; owner call only.

No code change needed to action any of these from the worker side alone (option 1 needs a human
business contact; option 2 is already the status quo; option 3 needs explicit owner authorization).

## Limit of this check

Read via a fetch-and-extract pass targeting the scrape/crawl/bot/automat/token/share/pool/commercial
keyword family, same method as every other Actor in this sweep, not the document verbatim start to
finish. The ToS page is a wiki.free.law mirror of the canonical terms (the `courtlistener.com/terms/`
URL 301s there) — treated as authoritative since it is Free Law Project's own documentation platform,
not a third-party mirror.

## Re-read cadence

Re-read if: CourtListener's Terms of Service or API rate-limit page changes; the owner obtains a
commercial agreement or a second/upgraded account (then this file needs a new verdict, not a deletion
— keep the history); or the Actor's code changes to use a per-buyer token instead of one pooled
account (would likely flip this to CLEARLY PERMITS, since the "pool"/"resell" objection depends
entirely on the one-account-many-buyers shape, not on reselling derived data itself).
