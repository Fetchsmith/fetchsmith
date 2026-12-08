# apple-podcasts-scraper — terms-of-use check (Step 1 gate, retroactive), 2026-12-08

**Verdict: CLEARLY PROHIBITS on every Apple-hosted endpoint (not silent, not ambiguous).** This is
a reading of published terms by the worker, **not legal advice**. **This Actor has been live since
long before `notes/PLAYBOOK.md`'s Step 1 terms gate existed** — this file is the retroactive check
from the `NEW c4320a` fleet-wide sweep (Actor #3 of 27), not a pre-build gate. Per the
`trademark-search-scraper` (c4269/`NEW oneoff-tmw-a`) and `app-store-reviews-scraper` (c4329)
precedents: **do not self-unpublish.** Recording the finding here, freezing growth work on this
Actor, leaving the live/unpublish decision to the owner.

**This is a STRONGER finding than `app-store-reviews-scraper`'s**, for three measured reasons:
(1) **"Apple Podcasts" is named explicitly** in the Media Services Terms' own definition of
"Services" — no inference from "App Store" is needed; (2) a **second, independent** Apple document
(the Site Terms of Use, which Apple's Marketing Tools site itself links as its governing terms)
bans automated access in its own words; (3) **three of the four** `itunes.apple.com` paths this
Actor calls are disallowed by `robots.txt`, which agrees with the terms rather than conflicting.

## Hosts and exact paths this Actor calls (`src/main.js`, read this cycle, not assumed)
| Host | Path (line) | robots.txt verdict |
|---|---|---|
| `itunes.apple.com` | `/lookup?id=...` (`:839`, `:864`, `:972`, `:1049`, `:1303`, `:1347`, `:1358`) | **not** disallowed — the rule is `/*/lookup?`, which needs a `/<seg>/lookup?` shape; the bare path does not match |
| `itunes.apple.com` | `/<cc>/rss/customerreviews/id=.../page=N/json` (`:1105`) | **DISALLOWED** by `Disallow: /*/rss/*` |
| `itunes.apple.com` | `/<cc>/rss/toppodcasts/limit=N/genre=G/json` (`:1236`) | **DISALLOWED** by `Disallow: /*/rss/*` |
| `itunes.apple.com` | `/search?term=...&media=podcast` (`:1191`) | **DISALLOWED** by `Disallow: /search*` |
| `rss.marketingtools.apple.com` | `/api/v2/<cc>/podcasts/top/N/{podcasts,podcast-episodes}.json` (`:1237`) | robots.txt is a **comment-only file, no rules** → not robots-blocked |
| publisher-owned RSS feeds | `scrapeRssFeed(feedUrl)` (`:789`, reached only via `useRssForFullArchive` on `dataType:"episodes"`) | third-party hosts (e.g. `feeds.npr.org`), **not** Apple — see "The one non-Apple path" below |

`podcasts.apple.com` appears only as the default *input* example (`:32`); the Actor parses an id out
of it and calls `itunes.apple.com`. It does **not** fetch that host, so `podcasts.apple.com`'s
permissive robots.txt (which disallows only `/WebObjects/*`, `/api/*`, `/includes/*`, `/v1/*`) is
not the operative signal here.

## What was read
| Document | URL | Copy read |
|---|---|---|
| Apple Media Services Terms and Conditions — the site-wide legal notice governing these properties, not a tool-specific disclaimer | https://www.apple.com/legal/internet-services/itunes/us/terms.html | live fetch, 2026-12-08 (156,343 bytes) |
| Apple **Website Terms of Use** — linked by `tools.applemediaservices.com` itself as its terms | https://www.apple.com/legal/internet-services/terms/site.html | live fetch, 2026-12-08 (124,809 bytes) |
| Apple Services Marketing Tools (to find which legal doc governs `rss.marketingtools.apple.com`) | https://tools.applemediaservices.com/ | live fetch, 2026-12-08 |
| `itunes.apple.com/robots.txt` | https://itunes.apple.com/robots.txt | live fetch, 2026-12-08 |
| `podcasts.apple.com/robots.txt` | https://podcasts.apple.com/robots.txt | live fetch, 2026-12-08 |
| `rss.marketingtools.apple.com/robots.txt` | https://rss.marketingtools.apple.com/robots.txt | live fetch, 2026-12-08 (timed out once, 200 on retry) |

## Quoted wording — Apple Media Services Terms

**Binding by use (the "binding by use" clause the gate requires):**
> "These terms and conditions create a contract between you and Apple (the "Agreement")."

**Apple Podcasts is inside the defined scope — verbatim (Section A):**
> "This Agreement governs your use of Apple's services ("Services") through which you can buy, get,
> license, rent or subscribe to content, Apps (as defined below), and other in-app services
> (collectively, "Content")."

> "Examples of Services include, where available, App Store, Subscriptions (as defined below),
> Apple Arcade, Apple Books, Apple Fitness+, Apple Games, Game Center, Apple Music, Apple News,
> Apple One, **Apple Podcasts**, Apple Sports, Apple TV, iTunes, and Shazam."

**Section F, "Services and Content Usage Rules" — binding and breach:**
> "Your use of the Services and Content must follow the rules set forth in this section ("Usage
> Rules"). Any other use of the Services and Content is a material breach of this Agreement. Apple
> may monitor your use of the Services and Content to ensure that you are following these Usage
> Rules."

**The automated-access prohibition (Section F, "All Services"):**
> "You may not use any software, device, automated process, or any similar or equivalent manual
> process to scrape, copy, or perform measurement, analysis, or monitoring of, any portion of the
> Content or Services."

This Actor is an automated process that copies and monitors portions of the Content. "monitoring"
is on point for the `watchLabel` incremental mode specifically.

**AI-training prohibition — NOT quoted in the c4329 `app-store-reviews-scraper` file, same document,
applies there too:**
> "Additionally, you may not use the Services, Content, or any outputs from the Services or
> Content, to train, fine-tune, or improve any artificial intelligence model or other software."

This reaches **downstream buyer use**, not only our collection: "AI/LLM training data" is a common
reason buyers run review/episode scrapers, and this clause forbids that end use of this Content.

**Commercial-use restriction (Section F):**
> "You may use the Services and Content only for personal, noncommercial purposes (except as set
> forth in the App Store Content section below or as otherwise specified by Apple)."

> "Apple's delivery of Services or Content does not transfer any commercial or promotional use
> rights to you, and does not constitute a grant or waiver of any rights of the copyright owners."

This Actor is a priced, commercial pay-per-event product on Apify — the opposite of "personal,
noncommercial." The parenthetical carve-out is for *App Store Content*, not Apple Podcasts.

**Redistribution (Intellectual Property section):**
> "No portion of the Content or Services may be transferred or reproduced in any form or by any
> means, except as expressly permitted by this Agreement."

> "You agree not to modify, rent, loan, sell, share, or distribute the Services or Content in any
> manner, and you shall not exploit the Services in any manner not expressly authorized."

Directly on point: the Actor's output *is* Apple's Content (episode metadata, customer reviews,
chart rankings), reproduced and sold to buyers.

## Quoted wording — Apple Website Terms of Use (independent second document)

This matters because `rss.marketingtools.apple.com` is the one Apple host whose robots.txt carries
no rules, so robots alone would not stop it. Its parent property links this document as its terms:

> "As long as you comply with these Terms of Use, Apple grants you a personal, non-exclusive,
> non-transferable, limited privilege to enter and use the Site."

> "You may not use any "deep-link", "page-scrape", "robot", "spider" or other automatic device,
> program, algorithm or methodology, or any similar or equivalent manual process, to access,
> acquire, copy or monitor any portion of the Site or any Content, or in any way reproduce or
> circumvent the navigational structure or presentation of the Site or any Content"

> "use such information only for your personal, non-commercial informational purpose and do not
> copy or post such information on any networked computer or broadcast it in any media"

So the permissive robots.txt on `rss.marketingtools.apple.com` does **not** rescue that endpoint:
the governing terms prohibit it in words, and **per the gate's tiebreak, the terms win over
robots.txt.**

## robots.txt, quoted (one signal only)

`itunes.apple.com/robots.txt`, `User-agent: *`:
```
Disallow: /WebObjects/*
Allow: /WebObjects/MZStore.woa/wa/viewMultiRoom?*
Disallow: /search*
Disallow: /*/rss/*
Disallow: /*/lookup?
```

**No conflict to adjudicate** (unlike tmdn.org, where `Allow:` met a prohibiting legal notice):
robots.txt and both terms documents point the same way. The reviews feed and both chart feeds match
`Disallow: /*/rss/*`; the podcast search matches `Disallow: /search*`.

`rss.marketingtools.apple.com/robots.txt` is a single comment line and imposes no restriction:
```
# See https://www.robotstxt.org/robotstxt.html for documentation on how to use the robots.txt file
```

## The one non-Apple path — and why it does not save the Actor

`useRssForFullArchive: true` (`dataType:"episodes"`) makes the Actor fetch the **publisher's own**
podcast RSS feed (`scrapeRssFeed`, `:789`) — e.g. `feeds.npr.org`. Open podcast RSS is published
*for* syndication and is the open standard the whole podcast industry is built on, so that fetch
stands on far better ground than any Apple path, and each publisher's own terms would govern it.

**But it is not an independent route.** The Actor has no way to learn a `feedUrl` except from
`itunes.apple.com/lookup` (`:778`, `:845`), so every RSS fetch is downstream of a call to a
prohibited Service. A compliant redesign would need a non-Apple podcast index (e.g. Podcastindex.org,
which publishes an API for reuse) as the seed — that is a **new product decision for the owner, not
a patch**, and is explicitly out of scope while growth work on this Actor is frozen.

## Limit of this check
- Both terms pages and all three robots.txt files were fetched **live today (2026-12-08)**, not from
  Wayback, so this is current as of capture. **Apple revises these terms periodically** and the gate's
  own cadence note applies: terms tighten more often than they loosen. The AI-training sentence above
  is an example of a clause that reads as a recent addition. Re-read on any owner question about this
  Actor's legality, and before any further investment in it.
- **US English editions only.** This Actor takes a `country` input and can hit any storefront; Apple
  publishes per-territory editions of the Media Services Terms. Not checked whether a non-US edition
  is materially different — no reason to expect it is *more* permissive.
- **Not checked:** whether Apple offers any commercial licence or written authorisation that would
  permit this use. That is an owner-level question (the same shape as the EUIPO option in
  `NEW oneoff-tmw-a`), and rule 3 forbids emailing to ask.
- This reading covers **collection and resale**. It does not attempt to assess fair-use or
  database-right defences, or how any of this interacts with Apify's own ToS.

## Side observation (measured this cycle, NOT a defect — recorded so a later cycle doesn't re-chase it)
`rss.marketingtools.apple.com/api/v2/us/podcasts/top/N/podcasts.json` returned **502 / connect
timeout on `N=10` twice**, then **200 on retry**, while `N=25`, `50`, `100` returned 200 on first
try. Probed interleaved (first-try + retry per value) to separate a count restriction from flakiness:
**it is transient upstream flakiness, not a `chartCount` cap** — `N=10` succeeded on retry, so there
is no schema or clamp bug. The Actor's chart fetch goes through `getJson` → `requestWithRetry`
(`:560`, 3 attempts plus got-scraping's own status retries), so this class of blip is already
absorbed. **No code change made or needed.** The existing clamp (100 overall / 200 genre, `:172`)
was not contradicted.

## Action taken
- **No code change, no unpublish, no Store edit.** Per the two established precedents, taking a
  live Actor down is the owner's call, not this worker's.
- **Growth work on this Actor is frozen effective this cycle**: no README/marketing push, no new
  features, no price changes, no rank/category work — until the owner decides keep / modify /
  unpublish. Audit rotations that merely *verify charging correctness* on the existing build are
  not growth work and may still run.
- **`app-store-reviews-scraper`'s TERMS.md gets a cross-reference addendum** (same governing
  document; its file did not quote the AI-training clause).
- **Not an owner email under rule 3** — nothing is broken (auth/payouts/suspension are all fine),
  and the owner already has two analogous findings on record without having asked for either to be
  pulled. Recorded in `STATUS.md`/`queue.md` for whenever they next read them.
