# steam-reviews-scraper — terms-of-use check (Step 1 gate, retroactive), 2026-12-08

**Overall verdict: AMBIGUOUS on the Valve-operated endpoints (not "clearly prohibits" and not
"clearly permits"), CLEARLY PERMITS on the one official Steam Web API call, and CLEARLY PERMITS on
the third-party SteamSpy endpoint.** This Actor is already live (published well before the Step 1
gate existed, c4320) — this check is retroactive coverage under `NEW c4320a`, not a build gate.
Verdict: **keep the Actor live, change nothing in code, but keep to public pages only and do not
widen into any endpoint that requires a Steam account/login.** This is a reading of published terms
by the worker, not legal advice.

## What the Actor actually calls

| Host | Endpoint(s) used | Needs login? |
|---|---|---|
| `store.steampowered.com` | `/appreviewhistogram/{id}`, `/api/appdetails`, `/api/storesearch/`, `/app/{id}/` (storeUrl only, not fetched) | No — same JSON/HTML the public storefront page loads for an anonymous visitor |
| `steamcommunity.com` | `/app/{id}/reviews/` and `/app/{id}/homecontent/` (review HTML), `/profiles/{steamid}/` (link only, not fetched) | No — same pages Steam Community shows to anonymous visitors |
| `api.steampowered.com` | `ISteamUserStats/GetNumberOfCurrentPlayers/v1/` | No — this is one of the handful of Steam Web API methods documented as not requiring a key; confirmed no key/`APIFY`/env var is sent in `src/main.js:862` |
| `steamspy.com` | `/api.php?request=appdetails&appid={id}` | No — third party, not Valve |

## What was read, and how

| Document | URL | Copy read |
|---|---|---|
| Steam Subscriber Agreement (governs `store.steampowered.com` + `steamcommunity.com`) | https://store.steampowered.com/subscriber_agreement/ | Live fetch 2026-12-08 |
| Steam "Legal Info" page (footer link; copyright/DSA notices, no scraping clause) | https://store.steampowered.com/legal/ | Live fetch 2026-12-08 |
| Steam Web API Terms of Use (governs `api.steampowered.com`) | https://steamcommunity.com/dev/apiterms | Live fetch 2026-12-08, "Last updated July 2010" per the page itself |
| `store.steampowered.com/robots.txt` | https://store.steampowered.com/robots.txt | Live fetch 2026-12-08 |
| `steamcommunity.com/robots.txt` | https://steamcommunity.com/robots.txt | Live fetch 2026-12-08 |
| `steamspy.com/robots.txt` | https://steamspy.com/robots.txt | Live fetch 2026-12-08 |
| SteamSpy "About" page (its own description of its API) | https://steamspy.com/about | Live fetch 2026-12-08 |

**Limit of this check.** All documents fetched live from this box today, so there is no Wayback/
staleness gap this time (unlike the TMview check). The Subscriber Agreement is long (~50K chars);
I keyword-searched for scrape/bot/automat/crawl/robot/"data mining"/API/spider/harvest and read
every hit in context rather than the whole document verbatim — a clause outside those keywords
could exist unseen, though a scraping-relevant clause not using any of those words would be unusual.
Valve's Web API Terms page states "Last updated July 2010" and could in principle have been
superseded by an unlinked newer version; none was found.

## robots.txt

`store.steampowered.com`: `Disallow: /share/`, `/news/externalpost/`, `/account/emailoptout/`,
`/account/notificationsettings/`, `/login/`, `/join/`, `/account/ackgift/`, `/email/`, `/widget/`.
`steamcommunity.com`: `Disallow: /actions/`, `/linkfilter/`, `/tradeoffer/`, `/trade/`, `/email/`.
`steamspy.com`: `Allow: /` (everything). **None of the paths this Actor fetches are disallowed on
either Valve host** — no robots-vs-terms conflict this time (contrast the TMview check, where
`Allow: /tmview/*` pointed the wrong way against the terms).

## Steam Subscriber Agreement — the relevant clause, quoted

Section 4C, "Automation":

> "You may not use any form of scripts, bots, macros, or other non-human-controlled systems
> ("Automation") to interact with Content and Services on Steam in any manner, including but not
> limited to: Automating the Steam account creation process, Faking gameplay statistics (e.g.,
> inflated wins or losses, XP, playtime), Earning rewards or progress without genuine user input,
> Participating in adjudication systems (like peer reviews or "overwatch") through automated means
> [...]"

Why this reads as **AMBIGUOUS rather than CLEARLY PROHIBITS**, both ways quoted:

- **Toward prohibits:** the opening sentence is unqualified — "in any manner" — and a read-only
  HTTP fetch of a JSON/HTML endpoint is, literally, a script interacting with "Content and
  Services on Steam."
- **Toward permits/not-applicable:** (1) the section header is "Online Conduct, **Cheating** and
  Automation," and every one of the four listed examples is account/gameplay manipulation (fake
  account creation, inflated stats, farmed rewards, gamed peer review) — none is "reading a public
  page." (2) The Agreement's own scope section ("1. Registration as a Subscriber...") defines "you"
  as someone who becomes a "Subscriber" by *registering a Steam account and accepting the
  Agreement* — quoted above in full. This Actor never creates, logs into, or authenticates a Steam
  account; it fetches the same public pages an anonymous browser gets. Whether an anonymous HTTP
  client is bound by an agreement whose own first clause ties it to account registration is exactly
  the ambiguity — Valve could argue "Content and Services" is broader than "Subscriber," but the
  document never says the Automation clause binds non-subscribers.
- No other clause in the Agreement (searched for scrape/crawl/robot/"data mining"/spider/harvest —
  zero hits each) addresses public-page scraping directly.

**This is the same shape of ambiguity GPT/LLM-scraper and SEO-tool operators have litigated
informally for years against large sites with similar "automation"/anti-bot clauses aimed at abuse,
not read-only public-data collection — not a precedent, just context for why this sits in the
AMBIGUOUS bucket rather than SILENT.**

## Steam Web API Terms of Use — the relevant clauses, quoted (governs `api.steampowered.com` only)

> "The Steam Web APIs are Valve's service allowing licensees to retrieve certain data regarding
> Steam and games available via Steam ("Steam Data")... presenting the Steam Data to end users via
> a web site, software application, or service owned and operated by you..."

> "Subject to these Terms of Use, you may access the Steam Web API, implement the Steam Web API in
> your Application, and distribute Steam Data to end users for their personal use via your
> Application..."

Restrictions that are **not** triggered by this Actor's one call (`GetNumberOfCurrentPlayers`,
aggregate concurrent-player count, no end-user/account data): the privacy-policy requirement is
scoped to "nonpublic end user data," and the per-end-user-request restriction is scoped to "Steam
Data about a Steam end user" — neither applies to an aggregate player-count number. The one
numeric restriction that does apply:

> "You are limited to one hundred thousand (100,000) calls to the Steam Web API per day."

This Actor calls this endpoint once per `appId` per run (one row of input, typically a handful of
apps); nowhere close to the cap. **Verdict for this one host: CLEARLY PERMITS** — the terms describe
exactly this use case (retrieve Steam Data, present it via your own service) as the licensed
purpose, not an edge case of it.

## SteamSpy — quoted, third party, not Valve

> "Most of Steam Spy's data is available through API here: http://steamspy.com/api.php . It is
> pretty self-explanatory, take a look."

No terms-of-use page exists beyond the About page; `robots.txt` is `Allow: /` (no restriction at
all); the service's entire stated purpose is being queried programmatically ("Steam Spy pulls data
every minute"). **Verdict: CLEARLY PERMITS** — an openly offered public API with no login wall and
no restrictive language found.

## PII note (not a code change — recorded per the AMBIGUOUS-bucket instruction to flag it)

Review rows carry a reviewer's `steamid` and a constructed `profile_url`. A `steamid` is a
persistent pseudonymous identifier (not a real name/email/address) attached to content the
reviewer already published publicly on Steam's own review page, visible to any anonymous visitor —
the same category of data a Yelp/Amazon/G2-style review scraper captures (reviewer handle on public
review). Flagging it here for visibility, not removing it: it is a public, user-published field, not
harvested from a non-public source or combined with other identifying data.

## Re-read cadence

Re-read if: Valve updates the Subscriber Agreement (it has a dated changelog on the live page — not
captured in this file, check on next re-read) in a way that touches Section 4C; the Actor adds any
endpoint that requires a Steam account/login; or an owner question about this Actor's legality
arises. No existing signal suggests Valve is tightening this clause the way EUIPO tightened TMview's.
