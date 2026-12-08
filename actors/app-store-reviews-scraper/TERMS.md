# app-store-reviews-scraper — terms-of-use check (Step 1 gate, retroactive), 2026-12-08

**Verdict: CLEARLY PROHIBITS (not silent, not ambiguous).** This is a reading of published terms
by the worker, not legal advice. **This Actor is already live and has been published since before
`notes/PLAYBOOK.md`'s Step 1 terms gate existed** — this file is the retroactive check from the
`NEW c4320a` fleet-wide sweep, not a pre-build gate. Per the `trademark-search-scraper` precedent
(c4269/`NEW oneoff-tmw-a`): **do not self-unpublish.** Recording the finding here, freezing growth
work on this Actor (no new features, no README/marketing push), and leaving the live/unpublish
decision to the owner.

## Hosts this Actor calls (`src/main.js`)
- `itunes.apple.com` — `/search` (app lookup), `/lookup` (by id), `/<cc>/rss/customerreviews/...`
  (the actual review feed — this is the core mechanism the Actor is built around)
- `apps.apple.com` — `/<cc>/app/id<id>` (HTML app page, used as a fallback/enrichment)

## What was read
| Document | URL | Copy read |
|---|---|---|
| Apple Media Services Terms and Conditions (governs "Services" incl. App Store; this is Apple's site-wide legal notice for these properties, not a tool-specific disclaimer) | https://www.apple.com/legal/internet-services/itunes/us/terms.html | live fetch, 2026-12-08 |
| `itunes.apple.com/robots.txt` | https://itunes.apple.com/robots.txt | live fetch, 2026-12-08 |
| `apps.apple.com/robots.txt` | https://apps.apple.com/robots.txt | live fetch, 2026-12-08 |

## Quoted wording

**Binding by use / scope (Section A):**
> "These terms and conditions create a contract between you and Apple (the "Agreement")."

> "This Agreement governs your use of Apple's services" (Services defined to include "App Store,
> Subscriptions... Apple Music, Apple News... and Shazam")

The page does not limit the Usage Rules to registered/account-holding users; "you" is defined by
use of the Services, and it separately notes using the Services "may require an Apple Account."

**The prohibition on automated access (Section F, "Services and Content Usage Rules"):**
> "You may not use any software, device, automated process, or any similar or equivalent manual
> process to scrape, copy, or perform measurement, analysis, or monitoring of, any portion of the
> Content or Services."

> "Your use of the Services and Content must follow the rules set forth in this section... Any
> other use of the Services and Content is a material breach of this Agreement."

**Commercial-use restriction (Section F):**
> "You may use the Services and Content only for personal, noncommercial purposes."

This Actor is sold on Apify as a priced, commercial PPE product — the opposite of "personal,
noncommercial."

**Redistribution (Intellectual Property section):**
> "No portion of the Content or Services may be transferred or reproduced in any form or by any
> means, except as expressly permitted by this Agreement."
> "You agree not to modify, rent, loan, sell, share, or distribute the Services or Content in any
> manner."

This is directly on point: the Actor's entire output is Apple's review Content, reproduced and
sold to buyers.

**robots.txt — and it agrees with the terms, not just the terms alone:**

`itunes.apple.com/robots.txt`:
```
Disallow: /search*
Disallow: /*/rss/*
Disallow: /*/lookup?
```
The RSS customer-reviews feed this Actor's whole purpose depends on
(`itunes.apple.com/<cc>/rss/customerreviews/id=...`) matches `Disallow: /*/rss/*` exactly. The
`/search?entity=...` lookup also matches `Disallow: /search*`. (The bare `/lookup?id=...` call,
with no country-segment prefix, does not match the `/*/lookup?` pattern as written, since that
pattern needs a `/<something>/lookup?` shape — but this is a minor exception next to the two major
disallowed paths above.)

`apps.apple.com/robots.txt` disallows `/WebObjects/*`, `/api/*`, `/includes/*`, `/v1/*`,
`*/search?*` — it does **not** disallow the `/<cc>/app/id<id>` HTML page path this Actor fetches,
so that one fallback call is not itself robots-blocked.

**No conflict to adjudicate here** (unlike tmdn.org, where robots.txt said Allow and terms said
Prohibit) — robots.txt and the Media Services Terms point the same direction: the core RSS
mechanism is disallowed by both.

## Limit of this check
Both pages were fetched live today (2026-12-08), not from Wayback, so this is current as of
capture. Apple's terms are known to be revised periodically (the page itself is dated/versioned);
re-read on any owner question about this Actor's legality or before any further investment in it.

## Action taken
- **No code change, no unpublish.** Per the established precedent (`trademark-search-scraper`
  stayed live after its own CLEARLY PROHIBITS finding, c4269/c4320), the call to take a live,
  revenue-bearing Actor down is the owner's, not this worker's to make unilaterally.
- **Growth work on this Actor is frozen effective this cycle**: no README/marketing improvements,
  no feature additions, no price changes — until the owner decides to keep it live, modify it, or
  unpublish it.
- **Not an owner email under rule 3** — nothing is currently broken (auth/payouts/suspension), and
  the owner already has the analogous `trademark-search-scraper` situation on record without
  having asked for it to be pulled; recorded in `STATUS.md`/`queue.md` for them to see whenever
  they next read it.

## Addendum (cycle 4332) — one clause this file missed, same governing document

`apple-podcasts-scraper`'s own Step 1 check (c4332, `actors/apple-podcasts-scraper/TERMS.md`) read
the **same** Apple Media Services Terms page live on the same day and found one Section F sentence
that the c4329 read above did not quote. It sits immediately after the scrape prohibition already
quoted, and it applies to this Actor identically:

> "Additionally, you may not use the Services, Content, or any outputs from the Services or
> Content, to train, fine-tune, or improve any artificial intelligence model or other software."

Why it matters here and is not just more of the same: every other clause above governs **our
collection and resale**. This one reaches **the buyer's downstream use** — "LLM/AI training data"
is one of the common reasons someone runs an app-review scraper, so this clause forbids a headline
use case, not merely the fetch. It **strengthens** the existing CLEARLY PROHIBITS verdict and
changes nothing about it; no action beyond this record, the freeze already in force stands.

Also confirmed by that check: **Apple's separate Website Terms of Use**
(https://www.apple.com/legal/internet-services/terms/site.html) independently bans
`"page-scrape", "robot", "spider" or other automatic device ... to access, acquire, copy or
monitor any portion of the Site or any Content`. So there are **two** independent Apple documents
prohibiting this, not one.
