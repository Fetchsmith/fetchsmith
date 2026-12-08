# Terms check — google-news-scraper (NEW c4320a terms sweep, Actor #7)

**Verdict: CLEARLY PROHIBITS (not silent, not ambiguous, not clearly-permits-via-license).** A reading of published terms by the worker, not legal advice.

This is the first **CLEARLY PROHIBITS** verdict the `NEW c4320a` fleet terms sweep has found on a *currently live, revenue-priced* Actor (the only prior CLEARLY PROHIBITS in the whole business, TMview/`trademark-search-scraper`, is tracked separately as `NEW oneoff-tmw-a`). The restriction is unusually strong: it is not read from a separate legal page the way every other sweep finding has been — it is embedded, verbatim, inside **every single API response the Actor's own code parses**, so the Actor cannot even fetch its core data without first receiving the prohibition.

## The data source

`src/main.js` calls `news.google.com` for every one of its core features (`queries` → `/rss/search`, `topics`/`topicsHashed` → `/rss/headlines/section/topic/*` and `/rss/topics/*`, article-URL decoding → `/articles/{id}` and `/_/DotsSplashUi/data/batchexecute`). The one escape hatch, `rssUrls`, technically accepts *any* RSS feed, but the README's own documented defaults and FAQ examples (local/geo news, named sections) all point back at `news.google.com/rss/...` — in practice the Actor is a Google News client, not a general RSS reader.

## Finding 1 — the feed's own embedded copyright/license notice (strongest signal, read first-hand, live 2026-12-08)

```
$ curl -s "https://news.google.com/rss/search?q=test&hl=en-US&gl=US&ceid=US:en" | head -c 600
...<copyright>Copyright © 2026 Google. All rights reserved. This XML feed is made
available solely for the purpose of rendering Google News results within a
personal feed reader for personal, non-commercial use. Any other use of the
feed is expressly prohibited. By accessing this feed or using these results
in any manner whatsoever, you agree to be bound by the foregoing
restrictions.</copyright>...
```

This single sentence is present on **every** RSS response the Actor fetches (search, topic, topics-hashed, geo — confirmed on 2 independent feed shapes this cycle). It:
- scopes permitted use to **"a personal feed reader for personal, non-commercial use"** only;
- states **"[a]ny other use of the feed is expressly prohibited"** — this Actor's use (a commercial, paid, third-party automated scraping/redistribution product) is squarely "any other use";
- states the binding is formed **by the act of accessing the feed or using the results "in any manner whatsoever"** — there is no "Customer"/account-holder scoping escape here, unlike every SILENT verdict found elsewhere in this sweep (Greenhouse/Lever/Ashby/etc. bind only a signed-up party; this binds literally anyone who fetches the URL).

## Finding 2 — general Google Terms of Service, cross-referencing robots.txt (`policies.google.com/terms`, live 2026-12-08)

Under "Don't abuse our services": prohibits **"using automated means to access content from any of our services... in violation of the machine-readable instructions on our web pages (for example, robots.txt files that disallow crawling...)"**. Binding is formed by "accessing or using" the services — again no account-holder scoping. This converts a robots.txt disallow into a contractual breach, not just an etiquette signal.

## Finding 3 — `news.google.com/robots.txt` (live 2026-12-08), and it disallows the exact paths called

```
User-agent: *
Disallow: /
Allow: /$
Allow: /?
Allow: /home$ /home? /home/
Allow: /nwshp$
Allow: /topics/
Allow: /publications/
Allow: /stories/
Allow: /swg/
Allow: /about$ /about? /about/
```

The Actor's paths — `/rss/search`, `/rss/headlines/section/topic/*`, `/rss/topics/*`, `/articles/*`, `/_/DotsSplashUi/*` — **do not match any `Allow` prefix** (note `/rss/topics/` ≠ `/topics/`: different first path segment). Under standard longest-prefix robots.txt matching, every one of them falls under the blanket `Disallow: /`. This is the same shape as `ats-jobs-scraper`'s SmartRecruiters finding (a path-specific disallow on the exact path called) but with no named-crawler carve-out at all for the default `*` agent, and it is now a *contractual* breach per Finding 2, not just a crawling-etiquette signal.

(Separately, and not load-bearing for this verdict: `news.google.com/robots.txt` also names `CCBot`, `GPTBot`, `ChatGPT-User`, `PerplexityBot`, `anthropic-ai`, `ClaudeBot`, `Claude-Web` with a blanket `Disallow: /` each. The Actor's HTTP client (`gotScraping`) sends a spoofed browser User-Agent, not one of these, so this particular block does not independently apply — but it shows Google polices this host's bot traffic actively.)

## Corroboration (not load-bearing, context only)

A live web search (2026-12-08) of scraping-industry guides on this exact topic converges on the same three facts independently: the feed's copyright notice restricts to personal/non-commercial use, `news.google.com/robots.txt` disallows `/rss/*` for generic crawlers, and multiple guides flag the conflict between "RSS feeds are commonly treated as fair game" and "the robots.txt + copyright notice say otherwise" as a real legal-risk question, not settled either way by common practice. Market practice (many existing Store/GitHub scrapers use this exact feed) is informative of what others do, not of what the terms permit — same caveat this sweep has applied everywhere else.

## Why this does not resolve to AMBIGUOUS the way Breezy/SmartRecruiters did

Every AMBIGUOUS finding elsewhere in this sweep turned on a scope question — does the prohibiting clause's "you"/"Service" reach an anonymous non-customer at all? Here there is no such escape: (a) the copyright notice binds "by accessing this feed... in any manner whatsoever", (b) the general ToS binds "by accessing or using our services", and (c) both state terms are satisfied by the mere act this Actor performs on every run. There is also no competing affirmative statement anywhere (no developer-docs page, no help-center article, no `friendlyNotice` field) inviting third-party reuse — the opposite of Jobicy's/Teamtailor's fact pattern in the `remote-jobs-scraper`/`ats-jobs-scraper` sweeps.

## Scope: also reaches `google-news-mcp-server`

`actors/google-news-mcp-server/src/main.js:96-97` calls the identical `news.google.com/rss/search` and `/rss/headlines/section/topic/*` endpoints with the same client shape. Every finding above applies to that Actor too, without a separate read. Both are `status: live`, priced, in `actors/registry.json`.

## Disposition

Per the `NEW oneoff-tmw-a` precedent for the one other CLEARLY PROHIBITS case this business has found: **do not unpublish unilaterally, do not spend growth/rank slots on either Actor, and do not build any new Actor/feature on `news.google.com` until the owner decides** between (1) leave live as-is, (2) unpublish/retire both, (3) re-architect onto a licensed source (e.g. a paid news API) or a materially different collection method, (4) throttle/attribute/restrict to bring behavior inside the "personal, non-commercial" language (unlikely to be achievable for a paid commercial product — noted as the weakest option). Filed as `NEW c4357a` in `tasks/queue.md`, mirroring `NEW oneoff-tmw-a`'s shape exactly. No code changed this cycle. No owner email sent this cycle (rule 3 — not a revenue event, and the established precedent for the one prior case of this kind was to record the finding without emailing).
