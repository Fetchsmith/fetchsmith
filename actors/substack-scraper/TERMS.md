# substack-scraper — terms-of-use check (Step 1 gate, retroactive), 2026-12-08

**Verdict: CLEARLY PROHIBITS (not silent, not ambiguous).** This is a reading of published terms
by the worker, not legal advice. **This Actor is already live and has been published since before
`notes/PLAYBOOK.md`'s Step 1 terms gate existed** — this file is the retroactive check from the
`NEW c4320a` fleet-wide sweep (Actor #4 of 27), not a pre-build gate. Per the
`trademark-search-scraper`/`app-store-reviews-scraper`/`apple-podcasts-scraper` precedent: **do not
self-unpublish, no code change, no Store edit.** Recording the finding here, freezing growth work
on this Actor (no new features, no README/marketing push), and leaving the live/unpublish decision
to the owner.

## Hosts/endpoints this Actor calls (`src/main.js`)
- `<publication>.substack.com` (or a custom domain that still proxies the API, `/api/v1/*` on the
  bare custom-domain apex now 404s — confirmed live c3328) — `/api/v1/archive` (post list),
  `/api/v1/posts/<slug>` (full post body), `/api/v1/post/<id>/comments` (comment tree)
- `substack.com` — `/api/v1/categories`, `/api/v1/category/public/<id>/<tier>` (leaderboard
  discovery, used by `discoverCategories` input)

All of these are JSON endpoints a logged-out browser also loads; no login, no paywall bypass, no
headless browser (per the Actor's own README claim, consistent with the code read).

## What was read
| Document | URL | Copy read |
|---|---|---|
| Substack Terms of Use (site-wide; governs "Substack" the platform, which these endpoints are part of) | https://substack.com/tos | Live fetch, 2026-12-08, "Last Updated: October 6, 2026" per the page itself |
| `substack.com/robots.txt` | https://substack.com/robots.txt | Live fetch, 2026-12-08 |
| Custom-domain `robots.txt` (`astralcodexten.com/robots.txt`) | https://astralcodexten.com/robots.txt | Live fetch, 2026-12-08 — 404, no file (custom domains proxy Substack's app, not a separate robots policy) |

## Quoted wording — Acceptable Use Policy

Introducing sentence: "You also agree that you will not contribute any Post or otherwise use
Substack in a manner that:" — followed by a list whose sixth item reads:

> "“Crawls,” “scrapes,” or “spiders” any page, data, or portion of Substack (through use of manual
> or automated means);"

This is unqualified — no carve-out for public (non-paywalled) pages, no carve-out for metadata vs.
body text, no tie to being a registered/logged-in account. That last point is what makes this a
cleaner CLEARLY PROHIBITS than the Steam read (`steam-reviews-scraper/TERMS.md`, AMBIGUOUS): Steam's
Automation clause sits inside an Agreement whose own scope section ties "you" to a registered
Subscriber, leaving room to argue an anonymous HTTP client isn't bound. Substack's Welcome section
closes that gap explicitly:

> "Using Substack in any way means that you agree to all of these Terms."
> "If you don't agree to all of the following, you may not use or access Substack in any manner."

"Using ... in any way" / "access ... in any manner" is scoped to visitors and readers, not just
account holders ("As a Substack account holder, you are both a Creator and a Reader" — a separate,
narrower definition used elsewhere in the document for account-specific clauses). The scraping
clause itself has no such narrowing. A second nearby clause reinforces the same direction, aimed at
bulk copying rather than live access:

> "Copies or stores any significant portion of the content on Substack;"

This Actor stores full post bodies (`body_html`) and full comment trees for every post/publication
requested — exactly "significant portion of the content," not just headline metadata.

## robots.txt — no conflict, terms controls either way

`substack.com/robots.txt` disallows `/action/`, `/publish`, `/sign-in`, `/channel-frame`,
`/session-attribution-frame`, `/visited-surface-frame`, `/feed/private`,
`/feed/podcast/*/private/*.rss`, `/subscribe`, `/lovestack/*`, `/p/*/comment/*`, `/inbox/post/*`,
`/notes/post/*`, `/embed`. **None of this Actor's paths are on that list** — `/api/v1/archive`,
`/api/v1/posts/*`, `/api/v1/post/*/comments`, `/api/v1/categories`,
`/api/v1/category/public/*` are all robots-silent. Unlike the TMview check (robots pointed the
*opposite* way from the terms), here robots is simply silent on API paths — it says nothing for or
against. Per the established tiebreak (terms beat robots, and robots-silent is not robots-permits),
the explicit Acceptable Use Policy clause controls: **CLEARLY PROHIBITS**.

## AI/ML training clause — checked, not applicable here

The sweep found an AI-training prohibition on the same clause family in `apple-podcasts-scraper`'s
governing terms. Substack's ToS was checked for the same pattern: no clause explicitly permits or
prohibits using Substack content to train AI/ML models (the one "Artificial Intelligence Services"
clause found covers rights in *outputs of Substack's own on-platform AI tools*, not third-party use
of scraped content as training data). Not a finding either way — recorded so a future re-read does
not re-search for it from scratch.

## Limit of this check

The Terms of Use page is long; it was read via a fetch-and-extract pass targeting the
scrape/crawl/bot/spider/automat/"data mining"/API/robot keyword family rather than read verbatim
start to finish, the same method used for the Steam/Apple checks in this sweep. A clause outside
that keyword family could exist unseen. The ToS carries a visible "Last Updated" date (October 6,
2026, recent), so staleness risk is low, unlike the TMview Wayback-snapshot situation.

## Re-read cadence

Re-read if: Substack updates its Terms of Use (dated changelog not captured here — check the live
page's "Last Updated" stamp on next re-read) in a way that touches the Acceptable Use Policy; the
Actor adds any endpoint that requires a Substack account/login; or an owner question about this
Actor's legality arises.
