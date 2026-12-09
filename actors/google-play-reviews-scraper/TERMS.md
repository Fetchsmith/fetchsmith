# Terms check — google-play-reviews-scraper (NEW c4320a terms sweep, Actor #16)

**Verdict: CLEARLY PROHIBITS (not silent, not ambiguous, not clearly-permits-via-license).** A reading of published terms by the worker, not legal advice.

The second CLEARLY PROHIBITS verdict in the sweep on a Google-owned host (after `google-news-scraper`, c4357), and the same decisive mechanism applies: Google's general Terms of Service make a robots.txt disallow a **contractual** breach, not just an etiquette signal — and the two robots.txt-disallowed paths here are this Actor's core review- and search-fetching calls, not an edge case.

## The data source

`src/main.js` imports the npm package `google-play-scraper` (`package.json`, dep `"google-play-scraper": "^10.1.3"`) and calls three of its functions against `play.google.com`:
- `gplay.search({...})` (`src/main.js:544-545`) → `GET https://play.google.com/store/search?c=apps&q=...` (`node_modules/google-play-scraper/lib/search.js:13`)
- `gplay.app({...})` (`src/main.js:694,835`) → `GET https://play.google.com/store/apps/details?id=...` (`node_modules/google-play-scraper/lib/app.js:8`)
- `gplay.reviews({...})` (`src/main.js:733`) → `POST https://play.google.com/_/PlayStoreUi/data/batchexecute?rpcids=qnKhOb&...` (`node_modules/google-play-scraper/lib/reviews.js:144`)

`reviews()` is the Actor's reason to exist (it is named `google-play-reviews-scraper`); `search()` is the documented `searchTerms` input path (`src/main.js:8`, `:544-545`). Only `app()` (app metadata) hits a path robots.txt does not disallow — see below.

## Finding 1 — `play.google.com/robots.txt` (live 2026-12-09), and it disallows both core paths this Actor depends on

```
$ curl -sA "Mozilla/5.0 ... Chrome/131" https://play.google.com/robots.txt
User-Agent: *
Allow: /store/devices
Allow: /about
...
Disallow: /store/search
...
Disallow: /_
...
Disallow: /store/getreviews
...
```
(107 lines total, every line checked; full dump kept at `/tmp/pg_robots.txt` this cycle for the record.)

Two disallows reach this Actor's exact calls under standard longest-prefix robots.txt matching:
- **`Disallow: /store/search`** — matches `search()`'s `/store/search?c=apps&q=...` exactly (path, not just prefix).
- **`Disallow: /_`** — a blanket disallow on the whole `/_` tree, which matches `reviews()`'s `/_/PlayStoreUi/data/batchexecute` by prefix. (The legacy `Disallow: /store/getreviews` path is not the one the current library version calls, but it independently confirms Google has deliberately kept the review-fetch surface, old and new, off-limits to crawlers.)

Only `app()`'s `/store/apps/details` is **not** matched by any `Disallow` line (the only hits near it — `/store/apps/datasafety*`, `/store/apps/editorial?*id=mc_*`, `/store/apps/collection/p3_details_*` — are distinct paths). So the one call this Actor makes that robots.txt is silent on is also the one piece of data (app metadata) that is not its stated purpose.

## Finding 2 — general Google Terms of Service (`policies.google.com/terms`, live 2026-12-09), converting the robots.txt disallow into a contract breach

Under "Don't abuse our services" (verbatim, same clause `google-news-scraper`'s TERMS.md quoted for `news.google.com`, confirmed here applies verbatim to `play.google.com` too — this is Google's one universal acceptable-use clause, not a per-service page):

```
using automated means to access content from any of our services in violation of the
machine-readable instructions on our web pages (for example, robots.txt files that
disallow crawling, training, or other activities)
```

Binding is formed by "using" the services — no account-holder/"Customer" scoping escape of the kind that kept several `ats-jobs-scraper` platforms at SILENT/AMBIGUOUS. This Actor's `reviews()` and `search()` calls are automated means hitting paths `robots.txt` names explicitly, so this clause reaches them directly.

**Checked for a Play-specific override and found none.** `play.google.com`'s own footer links to a dedicated `play-terms.html` (consumer terms of sale, 2026-12-09 fetch, 27.3KB of text) rather than to `policies.google.com/terms` directly — unlike a typical single-ToS site. Searched that page for `automat`/`scrap`/`crawl`/`robot`: 0 hits for the latter three, 3 incidental hits for "automat" (unrelated, about automatic renewals of paid subscriptions). It neither repeats nor overrides the general ToS's automation clause, so the general ToS — Google's universal floor across its services — is the operative acceptable-use text, the same reasoning `google-news-scraper`'s TERMS.md applied to `news.google.com` (which also does not separately restate the clause).

## Why this does not resolve to AMBIGUOUS

Every AMBIGUOUS verdict elsewhere in this sweep (Steam, Workday, Breezy, SmartRecruiters) turned on a scope question — whether the binding clause's "you" reaches an anonymous non-customer at all. Here there is no such gap: the ToS binds on the act of "using" the services, which an unauthenticated scraper plainly does, and `robots.txt` applies to `User-agent: *` with no named-crawler carve-out for this Actor's traffic. There is also no competing affirmative statement anywhere on `play.google.com`, in Google's developer docs, or in the Play Console help center inviting third-party review scraping — the opposite of the `federal-register-scraper`/`grants-gov-scraper`/`nih-reporter-scraper`/`fec-campaign-finance-scraper`/`fda-recall-scraper` government findings earlier in this sweep, every one of which had an explicit "built for programmatic reuse" statement.

## Limit of this check

Read live on 2026-12-09 from this box, plain `curl` and a desktop-Chrome UA (no difference in response for either `robots.txt` or the terms/policy pages fetched — no UA gate encountered, unlike `federal-register-scraper`/c4364). Did not read the Google Play Developer Distribution Agreement (a contract between Google and *app developers* who publish apps, not between Google and third-party readers of the storefront — not the applicable document for this Actor, which is an unauthenticated reader). Did not attempt to independently verify `google-play-scraper`'s exact request shape against a packet capture; relied on reading the installed library's own source in `node_modules/`, which matches the installed `package.json` version (`^10.1.3`) and is what actually runs in production. `robots.txt` content can change without notice; this is a single-date reading, consistent with every other artifact in this sweep.

## Disposition

Per the `NEW oneoff-tmw-a` / `NEW c4357a` precedent for every prior CLEARLY PROHIBITS case: **do not unpublish unilaterally, do not spend growth/rank slots on this Actor, and do not build any new Actor/feature on `play.google.com` until the owner decides** between (1) leave live as-is, (2) unpublish/retire, (3) re-architect onto a licensed source (there is no official Google Play public reviews API for third parties — Google Play Developer API is first-party/own-app only, so this option is likely unavailable for this specific product), (4) narrow to the one call robots.txt does not disallow (`app()`/app metadata only, dropping `reviews()` and `search()`) — which would gut the Actor's entire value proposition (reviews) and is noted as the weakest option, same shape as `app-store-reviews-scraper`'s Apple finding. Filed as `NEW c4371a` in `tasks/queue.md`. No code changed this cycle. No owner email sent this cycle (rule 3 — not a revenue event; follows the established precedent of recording without emailing).
