# App Store Reviews Scraper (Apple)

Get customer reviews for any iOS / macOS app from the Apple App Store, for any country storefront, as JSON, CSV or Excel. Each review includes rating, title, text, app version, author and date, plus optional app metadata (name, developer, average rating, rating count) and the **full per-star ratings breakdown** — how many 1★, 2★, 3★, 4★ and 5★ ratings the app has in that storefront. Pay only per review returned, and the first 10 reviews of every run are free.

## Use cases
- Product research and competitor analysis across countries
- Sentiment analysis, feature-request mining, churn reasons
- Monitoring your own app's newest reviews on a schedule
- Feeding reviews into AI agents and dashboards
- **Alerting on new reviews only** — set `watchLabel` and schedule it; see [Watch mode](#watch-mode--only-new-reviews-since-the-last-run) below
- **Alerting on rating reversals** — `watchEvents: ["scoreChanged"]` catches a reviewer editing their own star rating on a review you already have, e.g. a 5★→1★ downgrade after a bad update

## Input
| Field | Type | Description |
|---|---|---|
| `apps` | array | App Store URLs or numeric app IDs |
| `appNames` | array | Free-text app names (e.g. `"Notion"`) — auto-resolved to an app id via Apple's own search API. See caveat below. |
| `includeMacApps` | boolean | Also search the **Mac App Store** when resolving `appNames` (default `false`). Apple's app-name search is iOS-only, so Mac-only apps are invisible without it — see below. |
| `countries` | array | Storefront codes, e.g. `us`, `gb`, `de`, `jp`, `br` (default `us`) |
| `countryFallback` | boolean | If a storefront returns nothing, pull that app's reviews from one that works (default `false`) |
| `sort` | string | `mostRecent` (default), `mostHelpful`, or `favorable`/`critical` to deliver reviews ordered by star rating (highest/lowest first, newest first within a tied rating) — see FAQ. `favorable`/`critical` cannot be combined with `watchLabel`. |
| `maxReviewsPerApp` | integer | Up to 500 per app per country (Apple's documented limit; in practice its feed often stops sooner — the run says so, see FAQ) — counted before the review filters (rating/keyword/length/votes/date), see FAQ |
| `includeAppInfo` | boolean | Attach app name, developer, average rating, rating count and the per-star `ratingBreakdown` (default `true`) |
| `maxResults` | integer | Total cap |
| `minRating` / `maxRating` | integer | Only keep reviews with a star rating in this range (1-5) |
| `keyword` | string | Only keep reviews whose title or content contains this word/phrase (case-insensitive) |
| `reviewsAfter` | string (ISO date) | Only keep reviews posted on or after this date. Forces `sort` to `mostRecent` and stops paging as soon as older reviews are reached, so a narrow window doesn't scan (and isn't charged for) pages you don't want. |
| `reviewsBefore` | string (ISO date) | Only keep reviews posted on or before this date, inclusive of that day. Pair it with `reviewsAfter` for a date range. |

A bare date (`2026-06-01`) in either bound means **that whole calendar day as the storefront itself dates it** — the same date you read at the start of each review's `updatedAt`. So `reviewsAfter: "2026-06-01"` with `reviewsBefore: "2026-06-01"` returns exactly the reviews stamped `2026-06-01`, never one stamped the day before or after. Pass a full timestamp (`2026-06-01T12:00:00Z`) if you want an exact instant instead.
| `minReviewLength` | integer | Only keep reviews whose **body text** is at least this many characters — drops one-word "Great!" ratings without discarding a short review that happens to have a long title. |
| `minVoteSum` / `minVoteCount` | integer | Only keep reviews with at least this many net helpful votes / total helpfulness votes. Requires `sort: mostHelpful` — see FAQ. |
| `watchLabel` | string | Turns this run into a [watch](#watch-mode--only-new-reviews-since-the-last-run) — only reviews posted since the last run under this label are returned and charged. Leave empty for normal runs. |
| `watchEvents` | array | Optional, watch mode only. `new` and/or `scoreChanged` — pick `scoreChanged` alone to be alerted only when an existing reviewer edits their own star rating, and pay for nothing else. Leave empty for both. See [Watch mode](#watch-mode--only-new-reviews-since-the-last-run). |
| `webhookUrl` | string | Optional. An http(s) URL to POST a JSON completion summary to when the run finishes — row counts, `failed`/`errorMessage`/`statusMessage`, plus the per-pair completeness records, see FAQ. The same records are always written to the run's `RUN_SUMMARY` key-value record whether or not you set this. |

Filtering happens before you're charged — you never pay for rows that got filtered out.

## Watch mode — only new reviews since the last run
Set `watchLabel` to any name and this Actor stops re-delivering the same reviews on every scheduled run:

1. **First run for a label is a free baseline.** It records which reviews already exist for every `apps`/`countries` pair — walking as deep as Apple will serve, up to 500 per pair and regardless of `maxReviewsPerApp` — and returns **zero rows — you are charged nothing**. Apple's feed often stops well short of 500 (see the FAQ), so a baseline may only cover the newest ~50 reviews of a pair; that is safe, see the next bullet.
2. **Every run after that returns only reviews that weren't in the baseline**, and adds them to it. Nothing new → zero rows → zero charge.
3. **A review older than the baseline could reach is never billed as "new".** Each pair also records the oldest review date its baseline walk actually scanned. If Apple's feed serves deeper on a later run than it did at baseline time, the extra older reviews are recognised as pre-existing — not delivered, not charged — and the run says how many. Reviews posted after the baseline are always newer than that date, so real alerts are never suppressed.
4. **An already-delivered review whose author edits their own star rating is delivered again, as a `scoreChanged` event, not silently missed.** Apple keeps a review's id stable when the reviewer edits it in place (only the feed's own `updated` date advances) — so without this, a review your watch already delivered at 5★ could quietly drop to 1★ and you'd never know. Every row carries `watchEvent` (`new` or `scoreChanged`) and, on a `scoreChanged` row, `previousScore` (the rating last recorded for it). Use `watchEvents` to receive only one kind, e.g. `["scoreChanged"]` to watch an app you already track elsewhere purely for sentiment reversals. There is no developer-reply field anywhere in this review feed (unlike Google Play), so that isn't an event this Actor can offer.

The baseline lives in **your own** Apify account, in a named key-value store called `fetchsmith-app-store-reviews-watch`, keyed by your label plus a fingerprint of `apps`/`appNames`/`countries`/`countryFallback`/`sort` **and every review filter (`minRating`/`maxRating`/`keyword`/`minReviewLength`/`reviewsAfter`/`reviewsBefore`/`minVoteSum`/`minVoteCount`)** (Apple's feed takes none of those server-side, so all of them decide what "new" means). Change any of those and you get a fresh baseline rather than a silently wrong one. Delete the record to start over; use different labels to watch several filter sets in parallel.

Details worth knowing:
- **Use `sort: "mostRecent"`** (the default). `mostHelpful` isn't date-ordered, so a brand-new review isn't necessarily inside the scanned window and can be missed; the run logs a warning if you watch with `mostHelpful` anyway.
- **`maxReviewsPerApp` is your scan-depth budget on incremental runs and is left exactly as you set it** — with `mostRecent`, new reviews sort at the top, so your own cap doesn't hide them. If every matching review inside that window turned out to be new, the run warns you that reviews posted since the last run may sit further back — raise `maxReviewsPerApp` or run the watch more often.
- If an `appNames` search resolves to a *different* app than last time (or a new `countries` entry appears), that app/country pair is baselined on the spot rather than having its entire review history delivered as "new".
- `countryFallback` still applies during a watch — a baselined pair whose storefront later goes empty falls back the same way a normal run does.
- Reviews with no id Apple can hand back (rare) are skipped in watch mode, since they can't be recognized on the next run — never charged.
- **Change events need one run to warm up.** A baseline created before `watchEvents` existed stores review ids but not the star rating to diff against; the first run after upgrading records that state (and says so in the log), so `scoreChanged` starts firing from the run after that. New reviews are unaffected.
- **Baseline size cap:** the saved baseline holds at most 40,000 review ids across all your `apps`/`countries` pairs (the oldest drop off first). A watch this large is rare, but if it happens, the dropped ids will be delivered and **charged again** as "new" on a future run — the run's log and status message name the count when it occurs (`RUN_SUMMARY.baselineTruncated`/`baselineTruncatedTotal`). Split a very large watch across several labels (e.g. one per app) to stay under the cap.
- **Don't combine a fixed `reviewsBefore` with `watchLabel`** — see "why has my watch stopped finding anything new" in the FAQ.

**`appNames` caveat, verified live:** Apple's search API almost never returns zero results — even keyboard-mash gibberish gets back an unrelated app (measured: nonsense strings matched an Arabic quiz game, an emoji trivia app, etc., every time). A naive "take the first hit" would silently resolve a typo'd name to the wrong app. This Actor only accepts a match that shares a real word with the requested name (in the app's name, developer, or bundle id); otherwise it skips the name with a "no match found" warning instead of guessing. Use a numeric app id or Store URL when you need certainty. Also note: if you pass `appNames` and leave `apps` untouched, the Actor deliberately ignores `apps`'s own example default rather than mixing an uninvited app into your results.

**Mac App Store apps (`includeMacApps`), verified live 2026-09-17:** Apple's name-search entity for apps is iOS-only. Searching `"Final Cut Pro"` by name returns Final Cut Camera, iMovie and CapCut — the actual Mac app is never in the list, so before this option a name lookup would quietly hand you a *different* app. With `"includeMacApps": true` the Mac App Store is searched too and an exact title match wins over a loose one, so `"Final Cut Pro"` resolves to id `424389933` and returns its real Mac reviews. Resolution aside, **you never needed this option if you pass a numeric id or an `apps.apple.com` URL** — the review feed and the app-metadata lookup are keyed by app id, not by platform, and both answer for Mac apps (re-verified 2026-11-07: id `424389933` and Logic Pro's `634148309` each return a full 50-entry feed on `mostRecent` and `mostHelpful`, in both `us` and `gb`). **One Mac-only caveat on the rating aggregates, measured 2026-11-07:** Apple publishes no rating totals for Mac App Store apps on either surface this Actor reads — the lookup API returns `userRatingCount: 0` and `averageUserRating: 0`, and the product page's histogram is `[0,0,0,0,0]` — even for apps with plenty of written reviews. So on a `kind: "mac-software"` app, `ratingCount` and `averageRating` arrive as a literal `0` (Apple's own figure, not a scrape failure), `totalRatings`/`ratingBreakdown` are `null`, and the `declaredRatingCount` in `RUN_SUMMARY` reads `0` next to a non-zero `delivered` — do not read those zeros as "this app has no ratings", and do not compare `delivered` against `declaredRatingCount` for a Mac app. The written reviews themselves are unaffected. `includeMacApps` is off by default so that an existing iOS-only name lookup can't start matching a same-named Mac app.

## Output (one item per review)
```json
{
  "reviewId": "14523209599",
  "appId": "1232780281",
  "country": "us",
  "title": "Great for planning",
  "content": "I use it every day for ...",
  "rating": 5,
  "version": "3.42.0",
  "author": "jane_doe",
  "authorUrl": "https://itunes.apple.com/us/reviews/id...",
  "updatedAt": "2026-09-07T16:13:22-07:00",
  "reviewUrl": "https://itunes.apple.com/us/review?id=1232780281&type=Purple%20Software",
  "voteSum": 0,
  "voteCount": 0,
  "appName": "Notion: Notes, Docs, Tasks",
  "developer": "Notion Labs, Incorporated",
  "averageRating": 4.7,
  "ratingCount": 512345,
  "totalRatings": 519312,
  "ratingBreakdown": { "five": 432140, "four": 51220, "three": 15870, "two": 6190, "one": 13892 }
}
```

## Per-star ratings breakdown (`ratingBreakdown`)
An app's average rating hides the shape of its distribution: 4.5 stars from mostly 5s and a handful of 1s is a very different product story from 4.5 stars from a wall of 4s. Apple's public lookup API only gives you the average and the total, so most App Store review scrapers stop there. This Actor also returns the **actual count of ratings at each star level**, per storefront, on every row when `includeAppInfo` is on:

```json
"totalRatings": 29481802,
"ratingBreakdown": { "five": 25284650, "four": 2000235, "three": 696048, "two": 274710, "one": 1226159 }
```

- Counts are **ratings**, not reviews — they include the millions of users who tapped a star without writing anything, so `totalRatings` is far larger than the 500 reviews Apple's feed will hand you.
- The breakdown is **per storefront**, so `countries: ["us", "gb", "de"]` gives you three genuinely different distributions to compare.
- It costs nothing extra: it is fetched once per app/storefront alongside the app lookup, and you are only ever charged per review returned.
- It is verified before it is reported — if the numbers don't reconstruct Apple's own published average, the Actor omits the field and logs a warning rather than handing you a distribution that might be inverted.

Useful for a 1★-share trend line over releases, for weighting sentiment against how many silent raters actually sit behind a review, and for competitor comparisons where two apps show the same average.

## Per-release rating distribution
Every review row already carries `version` — the app release the reviewer had installed when they rated it (Apple's own `im:version` field, not something we add). Group by `version` and you get a per-release rating distribution for free, no extra request or field needed:

```js
const byVersion = {};
for (const r of reviews) {
  (byVersion[r.version] ??= []).push(r.rating);
}
// byVersion["3.42.0"] -> [5, 4, 5, 1, 5, ...] -> average, 1★ share, count per release
```

This is how you catch a bad release in the data: a version with a normal review count but a 1★ share far above the app's overall rate. `ratingBreakdown` (above) is app-wide, not per-release — this is the per-release view, built from the same rows you're already paying for.

## Pricing
`result` — charged per review returned, tiered by your Apify account plan from $0.0001 (Free) down to
$0.00007 (Gold and up). **The first 10 reviews of every run are free, no matter your plan or how many
apps/countries you pass** (added 2026-10-26, matching `reviewbot/apple-review-scraper`'s offer in the
pricing comparison below). App lookups, empty pages and errors are free. HTTP-only and fast.

**Where this sits in the market. Input schema and pricing verified live 2026-10-02** against each
Actor's latest build, not against its Store description. The two busiest App Store review scrapers
on the Store, `thewolves/appstore-reviews-scraper` (3,779 users, re-verified live 2026-12-03, price unchanged flat $0.0001) and `theagents/appstore-reviews`
(906 users, re-verified live 2026-12-03, up from 818; price unchanged flat $0.0001), both charge a flat **$0.0001/review with no start fee** — the exact same price and
shape we use, so we're at parity with the traction leaders rather than undercutting or
overcharging. Everyone else charges meaningfully more once every fee is counted:
`johnvc/apple-app-store-reviews-api` (754 users, re-verified live 2026-12-03) **dropped its default-sort review price** effective 2026-11-11 —
no longer a flat-ish $0.00125–$0.00144 tier, it is now $0.0009 (Free) → $0.00075 (Bronze) → $0.000675 (Silver) → $0.0006 (Gold+), 6x-9x
ours rather than the ~12.5x-14.4x this README quoted through 2026-11-05. The same 2026-11-11 change added a second, narrower
`rating-sorted-review` event — $0.00144 (Free) → $0.00125 (Bronze+) — that bills ONLY `mostfavorable`/`mostcritical` sorted iOS
reviews (default-sort and all macOS reviews still bill as the cheaper `review` event); that is where the old $0.00125–$0.00144
figure survives, just scoped to a sort mode this README's number never distinguished. Both events still carry the
$0.0175 one-time setup fee, the $0.00005 Actor-start fee and $0.00001 per dataset row, all unchanged;
`easyapi/app-store-reviews-scraper` (545 users) is $0.00299/review plus a **$0.09** Actor-start fee
(900x our whole per-review price, charged before a single review is scraped);
`sourabhbgp/apple-app-store-scraper` (318 users, re-verified live 2026-12-03, price unchanged flat $0.002) is a flat $0.002/review, 20x ours.

The comparison above is not just the two busiest plus three more — it is every listing in the
niche with more users than the smallest one named. A fresh Store sweep, verified 2026-10-02, found
four more App Store review scrapers bigger than `sourabhbgp`'s user count at sweep time (178;
`sourabhbgp` is 270 now, and every count in this section was re-verified live 2026-11-05, so the
ordering below reflects sweep time, not today), none of them previously named
and none of them cheaper: `jdtpnjtp/apple-app-store-scraper` (163 users) charges $0.00065/review,
6.5x ours; `brilliant_gum/google-play-app-store-scraper` (179 users, a combined Google Play + App
Store scraper, not App-Store-only) charges **$0.006/review, 60x ours** — its own README pricing table
names this as the `Review scraped` event; an earlier version of this paragraph quoted $0.004, which is
that listing's `Search / chart result scraped` event, not what a reviews run is charged (fixed
2026-10-03, cycle 1178, same isPrimaryEvent-vs-rival's-own-table class as the `westerly_breaker` fix in
`eu-ted-tenders-scraper`'s README); `code-node-tools/app-reviews-scraper`
(286 users, re-verified live 2026-12-03, price unchanged) charges $0.0005/review tiered down to $0.0003 on Gold and up, 3x-5x ours (an earlier version
of this paragraph said a flat $0.0005/5x; its live record tiers by account plan, fixed 2026-10-03, cycle
1178); `benthepythondev/appstore-reviews-scraper` (152 users)
charges $0.002/review tiered down to $0.0014 on Diamond, 14x-20x ours at every tier, same ballpark
as `sourabhbgp`. `scriptbase/appstore-reviews-scraper` (59 users) also ties our exact $0.0001/review
rate. No listing found in this sweep, named or not, undercuts our price.

**Full dated `competitor_audit` resweep history for 2026-10-03 through 2026-10-23 (cycles 1178 through 2116) relocated to `COMPETITORS.md` at cycle 4096** — moved verbatim, not summarized, to keep this README under the measured 99,999-byte Apify Store-page truncation cap (`NEW c3808a`, the same relocation nine other Actors in this fleet have had). See that file for the first through sixth full-tail resweeps, the per-date corrections they made to each other, and the cycle-1780 note on which earlier counts the `/v2/store` `limit=100` truncation turned into floors rather than totals. The paragraphs below pick up with the live price-position summary, the feature comparison, the 2026-10-16 price-tiering decision and the **seventh** full-tail resweep (2026-11-06, cycle 2788) — the current niche baseline.

What this means honestly, as of the 2026-10-05 sweep: **we are no longer near the bottom of this
niche on price.** Our
$0.0001/review is now the *modal* rate — 20 listings tie it exactly — with roughly two dozen
listings priced under it, most of them launched recently, and a cluster of them at $0.00005 or
below. What this Actor still offers over the cheap end is the per-storefront ratings histogram
verified against Apple's own published average (below), no Actor-start fee at any volume, and a
record of these comparisons being re-verified against live pricing records rather than Store copy.

Two honest qualifications, both read off live input schemas rather than listings:

- **`sourabhbgp` does expose a per-star ratings histogram** — `includeRatingsHistogram`, on by
  default, in its `app-details` mode. What it does not do is attach it to *reviews*: modes are
  mutually exclusive, so a buyer who wants reviews and the distribution together pays for two runs
  and joins them. Here the breakdown rides along with the reviews in the same run, per storefront,
  for no extra charge, and is dropped if it fails to reconstruct Apple's published average.
- **`sourabhbgp` also claims review depth past Apple's RSS 500-cap** (schema re-verified live
  2026-12-03, unchanged since the 2026-10-01 sweep; it allows `maxReviewsPerApp` up to 100,000 and
  says it reads Apple's catalog endpoint, which we have not independently verified). If that holds
  it is a genuine depth advantage over this Actor, which is bounded by the RSS feed's hard
  500/app/storefront ceiling and says so plainly throughout. Its own schema notes the trade: that
  endpoint "ignores both" sort orders and returns relevance order, so a date-ordered or
  `mostHelpful` pull is not what you get.

On the rest, all five schemas are clean (re-verified live 2026-12-03, unchanged since the 2026-10-01 sweep): **none has any watch/incremental input at all**
(no `watchLabel`-equivalent, no state key, no rating-edit diffing — `theagents`' `until` and
`sourabhbgp`'s `sinceDate` are one-shot date cutoffs, not baselines), and **none exposes
storefront-fallback or empty-page recovery** (`sourabhbgp`'s `availability-matrix` probes whether an
app *exists* in a storefront, 200 vs 404 — not whether that storefront has reviews, and it does not
re-route a reviews run).

One input the others have that this Actor does not (schema re-verified live 2026-12-03, unchanged since the 2026-10-01 sweep):
`johnvc`'s `start_page` offset. Its `sort` enum
also offers `mostfavorable`/`mostcritical`, which this Actor matches as `favorable`/`critical` — but
note those are **not real Apple feed orders**: probed live against
`itunes.apple.com/<cc>/rss/customerreviews/.../sortBy=<X>/`, only `mostRecent` and `mostHelpful`
return entries at all. `mostFavorable`/`mostCritical` do not come back empty — re-measured
2026-11-07: Apple returns **HTTP 500 with a 34-byte non-JSON body**, identical to what any other
unrecognised `sortBy` token gets. This Actor therefore scans under `mostRecent` and re-orders by
star rating itself; a scraper that passes those values straight through to the RSS feed gets a
server error, not quietly-empty results.

**Pricing decision, verified and shipped live 2026-10-16 (cycle 1781): moved from flat $0.0001/review to
account-plan tiering, $0.0001 (Free) → $0.00009 (Bronze) → $0.00008 (Silver) → $0.00007 (Gold and
up).** The sweep above (cycle 1780) established that flat $0.0001 is no longer competitive: 14
unnamed rivals undercut it on at least one tier, the niche floor is $0.00005–$0.00008, and two
no-fee listings (`lergassy`, `workstream`) beat it at every volume on every plan — **both
re-verified live 2026-12-03: `lergassy` still $0.00008 (Free) → $0.000056 (Gold+) by tier, price
unchanged since its 2026-09-30 publish, now 35 users; `workstream` still flat $0.00008/review, no
fee, unchanged since its 2026-10-15 publish, still 2 users.** A flat cut to
match the floor was rejected — racing a handful of 2-user listings that may be abandoned to
$0.00005 is not obviously winnable with 45 users and $0 revenue fleet-wide, and flattens the margin
on every run regardless of who is paying. Tiering by account plan is the fix that was actually
missing: every serious named rival in this niche tiers by plan and this Actor did not, which meant
we were the **dearest** option for every buyer who had ever paid Apify a cent, even while quoting a
rate that looked competitive to a Free-tier shopper. The new tiers keep the Free-tier rate unchanged
(still ties the historical volume leaders `thewolves`/`theagents`), and make every paying tier
cheaper than the old flat rate — Silver ties `workstream`'s unconditional $0.00008, and Gold+ sits
one tick above `lergassy`'s $0.000056 Gold+ rate rather than matching it exactly, since lergassy
was at 15 → 20 → 24 users at decision time (15 on 2026-11-05, 20 on 2026-11-10, 24 on 2026-11-14 — a historical snapshot
for this decision's rationale, not a current count; see the 2026-10-16 entry above for today's live count) and had little track record, and losing 0.000014/review to the cheapest listing known at that date (since beaten by `apivault_labs` at $0.00002 — see the 2026-10-23 block above) in a
crowded niche is a reasonable price for not having raced to the bottom. **Platform finding, not
previously documented:** Apify's tiered-pricing API silently collapses GOLD/PLATINUM/DIAMOND to one
value — a publish that set PLATINUM to $0.00006 and DIAMOND to $0.000056 came back live with both
read as $0.00007, identical to GOLD. Checked three other already-tiered fleet Actors
(`hacker-news-scraper`, `fda-recall-scraper`, `ats-jobs-scraper`): all three already have
GOLD = PLATINUM = DIAMOND, so this is an existing platform ceiling the fleet had already converged
on by convention, not a new regression — filed in LEARNINGS so a future cycle doesn't waste a
publish call trying to separate those three tiers again. `apify-admin publish` + `bin/sync-apify-prices`
both re-verified clean against this live record; `registry.json`'s `apify_price` now reads
`{shape: tiered, entry: 0.0001, floor: 0.00007}`.

**Seventh full-tail resweep, verified live 2026-11-06 ~03:30 UTC (cycle 2788, 672 cycles / 14 days
after the sixth).** 2,137 distinct listings seen, **385 title-match** this niche (up from 308 at
2026-10-23 — still growing, ~25% in 14 days), 136 already named here, **277 unnamed**. Live-priced
**all 230 unnamed listings at 2+ users** in one batch (0 unresolvable, 3 ambiguous, all 3 resolved
by hand below). Our own side re-verified live and **unchanged**: tiered $0.0001 Free / $0.00009
Bronze / $0.00008 Silver / $0.00007 Gold+ per review, no start fee, in force since 2026-10-16.

**Six listings undercut us at every account tier, from the first review, with no fee to amortize:**

- `forgedata/app-store-reviews-scraper` — flat **$0.00001/review** at every tier (plus a trivial
  $0.00005 run-start fee that pays for itself before the first review). This is **the new floor of
  the niche**: 10x under our Free rate, 7x under our Gold+ rate, and *half* the $0.00002 that
  `apivault_labs` set in the 2026-10-23 block above. Apple-App-Store-only, so squarely in scope.
  Created 2026-10-28, repriced twice since (last 2026-11-02); 2 users, 26 runs.
- `sweet_stickball/app-store-reviews-scraper` — $0.00007 Free → $0.000042 Gold+, **30–40% under us
  at every rung**, no fee. Created 2026-10-21 and priced 2026-10-22, i.e. **a genuine miss by the
  sixth resweep** (which ran 2026-10-23) rather than a new entrant. 2 users, 51 runs.
- `v0iddo/app-store-reviews-tracker` — $0.00009 Free → $0.000063 Gold+, a flat **10% under us at
  every rung**, no fee. The one to actually watch: **231 runs**, far more traction than any other
  listing in this cohort. Created 2026-06-02 but repriced four times since the sixth resweep (last
  2026-11-01), so it undercuts us only as of that reprice.
- `zkill3r/app-store-reviews-scraper` — $0.00009 Free → $0.00006 Gold+, 10–14% under, no fee.
  New entrant 2026-10-28; 2 users, 18 runs.
- `rel8ble/app-reviews-scraper` — flat **$0.00004/review**, 60% under our Free rate (crossover is
  under 2 reviews once its $0.00005 fee is counted). Google Play + App Store in one dataset.
  Created 2026-09-24 but **repriced 2026-11-04**, after the sixth resweep. 4 users, 51 runs.
- `ctriolab/appstore-scraper` — $0.00008 Free → $0.00006 Gold+; with its $0.00005 fee it turns
  cheaper than us past 3 reviews (Free) to 6 reviews (Gold+). Repriced 2026-10-28; 3 users, 85 runs.

**Three more undercut us only on part of the ladder**, and we are the cheaper option on the rest —
stated per-tier because an unqualified "they are cheaper" would be false for most of our buyers:
`green_trousers/app-store-reviews` and `runix/apple-app-store-reviews-feed` both sit at a flat
$0.00008 (under us on Free/Bronze, tied at Silver, **dearer than our $0.00007 at Gold+**), and
`locaihost/app-store-reviews` runs the mirror shape ($0.0001 Free/Bronze = parity, then $0.000075
Silver / $0.000055 Gold+, so it wins only above Silver).

**One apparent undercutter is false, and the fee arithmetic is the whole story.**
`rowfeed/app-reviews-scraper` advertises $0.00006/review — 40% under our Free rate — but charges a
**$0.006 run-start fee**, which is 60 reviews at our Free rate. It only turns cheaper than us past
**151 reviews** on Free, 201 on Bronze, 301 on Silver and **601 on Gold+**; below those volumes we
are cheaper. Its own description concedes the amortized figure ("about $0.10 per 1,000 reviews"),
which is parity with our Free rate, not an undercut. This is the same shape as `hyperbach` in the
2026-10-23 block, and the same tooling gap: `rowfeed`'s start event is not flagged
`isOneTimeEvent`, so an automated per-row comparison reads it as a plain across-the-board
undercutter and silently drops the fee. Every per-run-fee listing in this niche still has to be
resolved by hand.

**Three listings are on Apify's FREE model with no pricing record at all** — `$0` per review to the
buyer, the most aggressive price here by definition: `tomstudio/app-store-reviews-scraper`,
`intelscrape/app-store-reviews-scraper` and `scraper-forge/app-store-play-store-reviews`. All three
have **zero charge events**, i.e. they are unmonetized listings where the buyer pays Apify platform
usage directly rather than the developer a per-review rate, so the comparison is not like-for-like;
all three are also at 2 users and none carries a future-dated price record that would turn it paid.
Named anyway rather than dropped, because "no pricing record" is exactly the empty-looking shape
that hides the cheapest listing in a niche.

**The three ambiguous listings all resolve to NOT undercutters**, and all three are premium
report-style products rather than reviews datasets: `tanlabs/app-store-review-insights`
($0.0003/review + $0.02/app-report), `psgameplay121/app-review-insights` ($0.0002/review +
$0.02/app-report) and `innolabs/app-reviews-scraper` ($0.0003 → $0.00015/review plus $0.001 →
$0.0005/app). Each has two recurring events with neither flagged primary, which is why an automated
read calls them ambiguous; read by hand, the cheapest per-review rate among them ($0.00015 at Gold+)
is still **more than twice** our Gold+ rate. Scope-excluded this pass:
`thequietstack/shopify-app-store-reviews` (Shopify App Store merchant reviews, a different source
from Apple's App Store, same exclusion applied to the other Shopify listings named above).

**We are not cutting price in response to this, and the reason is the measurement, not inertia.**
Across seven resweeps this niche has produced a continuous stream of new listings priced at or below
the current floor — the floor has gone $0.00005 → $0.00002 → $0.00001 in three audits — while every
one of this pass's undercutters sits at 2–4 users, and the single highest-traction one
(`v0iddo`, 231 runs) undercuts by only 10%. Matching a floor that halves every fortnight is a race
to zero against listings with no track record; our tiered ladder already takes every paying tier
below the old flat rate. Read every figure in this README against the timestamp on its own block.

**Due `competitor_audit` rotation, verified live 2026-12-04 (cycle 4133, 1,345 cycles / 28 days after
the seventh resweep — at the rotation's cap).** `niche-size`/`niche-unnamed` hit the Store search's
~100-result page cap on 15 of 15 search terms this pass (402 distinct listings seen, 22 matching in
the capped sample — not comparable to the 7th resweep's uncapped 385), so this is a **spot-check of
the top of the index, not a fresh full-tail resweep** — treat the "22 matching" figure as a floor,
not a count. **Five listings in that sample are not named anywhere in this README or
`COMPETITORS.md`, all live-priced from raw `pricingInfos`, none undercut us:**
`wulfcare/app-store-scraper` (286 -> 321 users, re-read live 2026-12-06; still by far the largest unnamed listing found) charges a flat
**$0.0001/review** — ties our Free tier exactly but does not tier down with plan the way ours does,
so we are cheaper from Bronze up — plus two unrelated paid events (`app-details` $0.0005,
`app-list-item` $0.0002) that a reviews-only run never touches; the same owner's second, much
smaller listing `wulfcare/app-store-reviews-scraper` (5 users) charges the same flat $0.0001/review
(raised from $0.00008 on 2026-10-24). `automation-lab/apple-app-store-scraper` (1,267 users) is a
**different Apify listing from the already-disclosed `automation-lab/apple-app-store-reviews-scraper`**
(cycle-1178 block above) — same owner, different product — and is dearer than us at every tier:
review $0.00115 (Free) → $0.00028 (Diamond), 11.5x–4x ours, plus a one-time $0.005 start fee and a
separately tiered `app-detail` event ($0.00345→$0.00084) a reviews-only run doesn't touch.
`garje/app-store-play-reviews-scraper` (11 users, a combined iOS + Google Play reviews scraper) charges
a flat $0.00012/review, 20–70% dearer than us depending on tier. `moving_beacon-owner1/apple-app-store-reviews-scraper`
(3 users) charges a flat **$0.01 per dataset row** plus a $0.00005 start fee — 100x our Free rate —
by far the dearest of the five. (User counts here are `stats.totalUsers`, all-time, per this README's
own convention — `niche-unnamed`'s discovery sweep instead sorts/prints the last-30-days figure, which
read 224/253/4 for the first three handles when the sweep ran minutes earlier; re-pulled live
immediately before writing this paragraph to match the convention this file's checker enforces.) **Verdict: 0 of 5 undercut us; no README pricing change.** Stamped via
`bin/audit-note app-store-reviews-scraper competitor_audit 4133 -`, next due c4469 (base interval,
clean streak reset is not applicable — see the note for the exact streak math).

## Never silently returns an empty result
Apple's public review feed is full of holes. For one app in one storefront, page 1 can be empty while pages 2 and 7 return a full 50 reviews each; an app can be completely empty under `mostRecent` and have hundreds under `mostHelpful`; and coverage differs per storefront. Most scrapers stop at the first empty page and hand you an empty dataset with a green "succeeded" run. This one:

- **scans Apple's entire page range and skips over the empty pages** instead of treating the first one as the end of the reviews;
- if the sort order you asked for is empty, **retries under the other sort order** — same review pool, and every row records which one it came from in `sortUsed`;
- **re-requests an empty page as a different client** before believing it. Whether a page comes back empty depends on what your HTTP client looks like to Apple, and which client draws the short straw **moves**: measured 2026-09-10, Notion/us `mostRecent` page 4 came back empty to a plain `curl` request in 4/4 rounds while a browser and an iPhone client both got a full 50; measured 2026-11-04 the same storefront and sort flipped twice in one hour — page 10 empty to a desktop browser while `curl` and an iPhone client each got a full 50, then later the same day page 8 empty to the iPhone client while `curl` and a desktop browser each got a full 50. Three measurements, three different "unlucky" clients — this Actor's retry deliberately does not assume any one client class is the safe one, which is why it works. Each recovered page is 50 reviews a single-client scrape silently drops, and the retry only costs a request when a page is actually empty. Rows carry `clientClass` so you can see which client served them;
- when a storefront really is empty, probes other storefronts and **tells you which ones have reviews** for that app;
- with `countryFallback: true`, fetches from a working storefront automatically — rows keep the real `country` plus `requestedCountry` and `fallbackUsed: true`, so nothing is mislabelled;
- sets a run status message explaining *why* a run returned few or no rows (empty Apple feed vs. your own rating/keyword filters vs. a storefront Apple refused);
- **separates "Apple has no reviews here" from "Apple refused this request".** A storefront code that is well-formed but isn't a real Apple store answers every request with `HTTP 400`; that pair ends on its first refusal rather than paging on, the message says what Apple actually returned, and if *every* pair in the run was refused the run **fails** instead of reporting an empty result. In watch mode a refused pair is deliberately left out of the baseline, so a broken storefront can never be silently recorded as "already delivered";
- **retries connection-level failures up to 3 times before believing them.** A dropped connection is not an answer, but got's own retry list doesn't cover the HTTP/2 connection faults measured at roughly 1 fresh connection in 4 across this fleet (2026-09-21), so one blip used to end an app's scan or quietly return `ratingBreakdown: null`. Every review-feed, lookup, search and ratings-page request now retries with backoff first. A real HTTP error from Apple (a wrong storefront code) still fails immediately with the explanation instead of looping;
- **fails loudly instead of returning a misleading empty result when the fault is Apple's, not yours.** Apple sometimes serves an empty feed for *everything* — measured 2026-09-16: every app, storefront, page, sort and client came back `HTTP 200` with zero entries. From one app's response that is indistinguishable from "this app has no reviews", so when a run ends up with no reviews at all we re-check two control apps that always have hundreds of thousands of reviews (three attempts, spaced). If those are empty too, the run **fails** with a message naming the Apple-side fault, rather than telling you no reviews matched your filters. A watch-mode baseline is never written from such a run either — otherwise the next run would treat the app's whole review history as "new" and charge you for it.
- **works around Apple refusing one source IP, instead of making you re-run and hope — and only pays for the check on a run that actually needs it.** That empty-feed behaviour is partly *per source IP*: measured 2026-10-29 across 13 source IPs in one minute on the same URL (an app with a six-figure review count), some IPs got a full page of 50 reviews while others got the same well-formed, data-free feed. Rather than checking every run up front, this Actor only asks (once, memoised) whether its own IP is being served when the *first* review page actually comes back empty — a run whose own IP is fine never pays for the check at all. If the own IP turns out to be refused, it asks control apps that always carry six-figure review counts, under both `mostRecent` and `mostHelpful` and across every control app before giving up on an IP (the same measurement showed the refusal is per (IP, app, minute), not purely per IP — one IP served 50 reviews for one big app and a data-free feed for another in the same sweep, so a single-app, single-sort check would rotate away from an IP or sort that could have served you). Once a fresh IP answers, it **re-fetches that exact page** before continuing, so the page that exposed the refusal is never silently treated as a hole in Apple's feed. `RUN_SUMMARY.proxyIpRotations` is `0` when no workaround was needed and `N` when the run's reviews came through the Nth rotated IP. If *every* IP is refused it is a genuine feed-wide fault, and the run still fails loudly with `$0` charged, exactly as above.

- **says all of that in a form a program can read, not just in English.** Every run writes a `RUN_SUMMARY` record to its key-value store with one entry per app/storefront pair: how many reviews were `scanned`, how many `delivered`, how many your filters removed, how many ratings Apple *declares* the app has (`declaredRatingCount`), and a `complete` flag with the reason that made it false. A status message is for a human reading the run page; this is for the pipeline that never reads it (see FAQ).

You are never charged for empty pages, for retries, or for a run that fails this way.

## FAQ
**Can I be alerted when someone edits a review I already downloaded?** Yes — that is what `watchEvents` is for. Apple lets a reviewer rewrite their own review (same review id, new star rating, only the feed's own `updated` date advances) — there is no "new review" event to catch that, since it isn't new. With a `watchLabel` set, this Actor also diffs the star rating each review had when it was last delivered and re-delivers it as `watchEvent: "scoreChanged"` with `previousScore` filled in. Restrict it with `watchEvents: ["scoreChanged"]` to track only rating edits (e.g. skip the noise of every brand-new review and pay only for reversals) or `["new"]` to keep today's behavior. A baseline created before this existed needs one run to record the state it will diff against. There is no developer-reply field on this feed, so unlike Google Play there's no equivalent "developer replied" event to offer.

**Why has my watch stopped finding anything new?** Check whether you set a fixed `reviewsBefore` alongside `watchLabel`. `reviewsBefore` is applied client-side against each review's own `updatedAt`, which for a brand-new review is its post time — always "now". So once today's real calendar date passes a fixed `reviewsBefore`, no newly-posted review can ever be on or before that cutoff again, and the watch goes permanently quiet while still reporting the reassuring "nothing new" status every run. This run logs a warning (and sets `RUN_SUMMARY.watchDeadDateBound: true`) when it detects the combination. Drop `reviewsBefore` from a watched query (`reviewsAfter` alone is fine) or drop `watchLabel` if you actually want a one-off historical window instead of an ongoing alert.

**Why did my run return 0 reviews with status SUCCEEDED?** Check the run's status message first — it tells you whether Apple's feed was genuinely empty for that app/storefront or your own review filters (rating/keyword/length/votes/date) removed every row.
**What country codes does `countries` take?** Apple storefronts are two-letter ISO-3166-1 **alpha-2** codes — the UK is `gb`, not `uk`, and there is no `usa`/`uk`/`eng`. A wrong code used to look like an app with no reviews (Apple answers `uk` with `HTTP 400` carrying valid JSON and no results); now a recognisable wrong code fails the run in about a second, before the first request and before anything is charged, and names the code you should have used. A well-formed code Apple simply doesn't run a store in (e.g. `zz`) ends that app/storefront pair on its first refusal instead of walking the rest of the page range, and the run says which pairs Apple refused.
**Can I get more than 500 reviews for one app?** No — Apple's public feed caps at 500 most-recent reviews per app per country (Apple states this itself: requesting page 11 returns `HTTP 400` with a plain-text body reading "CustomerReviews RSS page depth is limited to 10"). Whether you actually *see* all 500 varies by app and by day: measured 2026-11-04, both Notion and Spotify under `us` served a full 500 across all 10 pages. The gaps that do show up are usually a **client-class hole, not the end of the feed** — a single page coming back empty to one HTTP client while the same page is full under another (see above), which is why this Actor re-requests every empty page under a different client before accepting it as real. The Actor retries every empty page this way to recover as much as it can, and when the feed genuinely quits early it says so explicitly (next FAQ) instead of letting a short result look complete. Widen `countries` for more coverage. Run on a schedule and deduplicate by `reviewId` to build a larger archive over time. Note that `totalRatings`/`ratingBreakdown` are **not** capped: they cover every rating the app has ever received in that storefront, so you still get the full-population distribution even though only 500 written reviews are reachable.
**How do I know whether Apple cut the feed off or the app simply has no more reviews?** The run tells you, as of v0.1.51. Whenever the last page Apple served came back **full** and the Actor was still willing to take more, the run's status message names those app/storefront pairs, says which page the feed quit at and how many reviews it handed over, and states plainly that raising `maxReviewsPerApp` cannot reach the older ones (widen `countries`, or schedule with `watchMode` instead). This covers both the documented 500/10-page ceiling and the much more common early stop. A run that ends on a **partial** page genuinely exhausted what Apple serves for that pair — so a *missing* note is itself the "you got everything available" signal.
**Why is `totalRatings` different from `ratingCount`?** They come from two different Apple sources and are both real. `ratingCount` is Apple's lookup API figure; `totalRatings` is the sum of the per-star histogram shown on the App Store product page, which updates on a slightly different schedule. Expect them to agree to within a fraction of a percent — if you need the number that matches `ratingBreakdown` exactly, use `totalRatings`. **Exception, Mac App Store apps:** Apple publishes neither figure for `kind: "mac-software"` listings, so `ratingCount` comes back as Apple's literal `0` while `totalRatings`/`ratingBreakdown` are `null` (see the `includeMacApps` note above). Neither means the app is unrated.
**Does `keyword` handle accented words correctly?** Yes, as of v0.1.29 — `keyword` and the review text it's matched against are Unicode-normalized before comparing, so an accented word (e.g. "café") matches regardless of which of Unicode's two equivalent representations (composed vs. decomposed) you typed it in.
**Is `reviewUrl` unique per review?** No, and it isn't presented as such. It's Apple's own "related" link from the feed entry, which points at the app's review page for that storefront — the same URL for every review of that app in that country. Apple does not publish a per-review permalink; use `reviewId` as the unique key.
**Does `countryFallback` change the `country` field on rows I already have?** No — fallback rows are clearly tagged with `fallbackUsed: true` and keep both the real `country` they came from and the `requestedCountry` you asked for.
**I listed two `countries` and `countryFallback` picked one I already asked for directly — do I get charged twice for the same review?** No, as of v0.1.11. If an empty storefront's fallback lands on another storefront you also listed in `countries` (e.g. `countries: ["us", "bt"]` with `countryFallback: true`, and Bhutan's App Store has no reviews of its own so it falls back to the US feed you're already pulling directly), each real review is still only pushed and charged once — review IDs are deduplicated across every country for the same app within a run, not just within one storefront.
**Do I get charged for empty pages or retries?** No — only reviews actually returned to the dataset are charged.
**Why does `minVoteSum` return nothing?** Apple only populates helpfulness votes (`voteSum`/`voteCount`) on its **mostHelpful** feed. Every review served by the `mostRecent` feed comes back with `0` votes — that is real data (new reviews genuinely have no votes yet), not a gap we can fill. Two inputs force `mostRecent` regardless of what you pass to `sort`: `reviewsAfter` (needs the date-ordered feed for its early-stop), and `sort: "favorable"`/`"critical"` (buffers and re-orders a `mostRecent` scan — see below — so the underlying feed it reads is still `mostRecent`, never `mostHelpful`). Either one alone is enough to zero out a vote floor above 0. Drop whichever you set and use the literal `sort: "mostHelpful"` and the filter works as expected; the run log names exactly which input is forcing it when it can't.
**How is `webhookUrl` different from Apify's own platform webhooks?** Apify's platform webhooks are configured separately per Task/Actor via the Console or the Webhooks API — useful if you already live in the Apify Console, but extra setup if you're calling this Actor's API directly and just want a completion ping. `webhookUrl` is a plain input field: set it on the run itself and it POSTs a JSON body (`actorRunId`, `defaultDatasetId`, `finishedAt`, `failed`, `errorMessage`, `statusMessage`, `pushed`, and — if `watchLabel` is set — `watchSeeding`/`watchNewCount`/`watchSkipped`, plus `pairsIncomplete` and the full per-pair `pairs` array described above) once the run finishes and every review that could be pushed has already been pushed and charged. `statusMessage` is verbatim the explanation the Console shows (or `null` on a clean run with nothing to report), clamped to Apify's own 500-char status-message limit at a word boundary so the two never disagree. Unlike many Actors in this fleet, where that pair is structurally always `false`, `failed`/`errorMessage` are a REAL case here: this Actor's only post-webhook `Actor.fail()` site fires when every requested app/storefront pair was refused, or when Apple's whole review feed looks down across several probes — both checked (`runError`) before the webhook ever POSTs, so a FAILED run still sends its payload with `failed:true` and the (clamped) cause in both `errorMessage` and `statusMessage`, after any reviews already charged in that run are kept. It's still best-effort — a slow or failing webhook only logs a warning, it never fails the run, changes the result set, or affects billing.

**How do I check in code whether a run got everything?** Read the run's `RUN_SUMMARY` key-value record — `GET https://api.apify.com/v2/actor-runs/<runId>/key-value-store/records/RUN_SUMMARY` (no webhook needed; the same data is also POSTed to `webhookUrl` as `pairs` if you set one). It holds run-level `complete` / `incompleteReason` / `incompleteDetail`, the counts `pushed`, `pairsPlanned`, `pairsAttempted`, `pairsIncomplete`, `pairsUnknown`, and a `pairs` array with one record per app/storefront:

```json
{
  "app": "310633997", "country": "us", "status": "ok",
  "scanned": 50, "delivered": 50, "filteredOut": 0,
  "declaredRatingCount": 18632949,
  "complete": false, "incompleteReason": "apple-feed-ceiling",
  "scanDepthCap": 500, "feedStopPage": 4, "reason": null
}
```

That row is the honest version of a 50-row dataset for an app with 18.6 million ratings: you got everything Apple's public feed served, and Apple served a fraction of what exists. `status` is one of `ok`, `empty` (Apple's feed has nothing for that pair), `filteredOut` (reviews found, your filters removed all of them), `watchBaselined`, `watchNoChanges`, `error` (Apple refused the request — `reason` quotes it), `badAppId` (an `apps` entry no app id could be parsed from), `notReached` (the run stopped before it got there), or `timedOut` (the run was approaching its platform run timeout and stopped before this pair returned anything — this says nothing about whether Apple has reviews for it). `complete` is deliberately **separate** from `status`: a pair can deliver reviews perfectly normally and still have been cut short, and `incompleteReason` names which — `apple-feed-ceiling` (Apple stopped serving; no input value can reach deeper), `max-reviews-per-app`, `max-results`, `charge-limit`, `baseline-cap`, or `time-budget` (the run stopped itself short of the platform run timeout so the rows already collected would still be returned — narrow the input, raise the Actor's run timeout, or split the pairs across runs). `complete: null` and `declaredRatingCount: null` mean *not observed*, never zero (`declaredRatingCount` is only filled when `includeAppInfo` is on).

**Just tell me if the run got everything — one field.** Read the top-level `complete` on the same record. It is `true` only when every pair came back complete, `false` if any pair fell short *or* could not report at all, and `null` when no pair was attempted. `incompleteReason` names the first pair that fell short (same vocabulary as the per-pair field, plus `storefront-error`, `bad-app-id`, `not-reached` and `time-budget` for pairs that have no reason of their own), and `incompleteDetail` says which pair and how many others. This is the same `complete` / `incompleteReason` / `incompleteDetail` contract every FetchSmith Actor's `RUN_SUMMARY` carries, so one pipeline can check all of them the same way. Watch `pairsUnknown` too: it counts pairs with *no* completeness to report, which `pairsIncomplete` (known-short pairs only) deliberately excludes.

**How does `sort: "favorable"`/`"critical"` work?** Apple's feed has no server-side "sort by rating" — there is no such request you can make. Instead, the Actor scans that app/storefront pair under `mostRecent` exactly as usual (so `maxReviewsPerApp`/`reviewsAfter` mean exactly what they mean today), then re-orders everything it kept **after filtering, before delivery**: `favorable` is 5★-to-1★, `critical` is 1★-to-5★, and reviews tied on rating stay newest-first. Because the whole pair's result has to be assembled before anything can be ordered, it can't be combined with `watchLabel` (whose "only what's new" logic depends on delivering in scan order) — use `mostRecent`/`mostHelpful` for watches.

**Why did I get fewer reviews than `maxReviewsPerApp`?** `maxReviewsPerApp` is a **scan cap**, not a match count — it stops paging Apple's feed after that many reviews have been looked at, and the review filters (rating/keyword/length/votes/date) are applied *after* that, per review. A narrow filter combined with a low cap can miss real matches sitting deeper in the feed: measured 2026-11-16 on Spotify (`324684580`, `sort: "mostRecent"`) with `maxRating: 1`, `maxReviewsPerApp: 5` scans 5 reviews and keeps **1**, while raising it to `100` scans 100 and keeps **20** — the other 19 were always there, just unscanned. Expect your own numbers to differ: this feed is ordered newest-first, so every new review shifts the window and both counts are re-rolled continuously (the 1★ rate on this app runs around one review in five, so a 5-deep window is close to a coin flip — when this example was first written the shallow cap happened to keep 0). The **ratio** is the durable part, not the counts: the scan cap, not the filter, is what bounds how many matches you can possibly see. When this happens the log carries a `WARN` naming the cap and how many scanned reviews were dropped, and the run's status message says the same — raise `maxReviewsPerApp` to search deeper. Filtered-out reviews are **not** charged either way.

## Notes
Apple exposes the most recent 500 reviews per app per country. For historical archives, run on a schedule and deduplicate by `reviewId`.

## Related guides
Engineering write-ups behind this Actor:
- [Apple App Store reviews have a public JSON API with no key — here are the four endpoints](https://fetchsmith.com/blog/app-store-reviews-public-json-api-no-key) — the four URLs that do the whole job (metadata, name→id search, the review feed, the per-star histogram), each measured live, including the `HTTP 400` body in which Apple states the 10-page depth limit itself.
- [Apple's review feed has holes, and whether you hit one depends on your HTTP client](https://fetchsmith.com/blog/apple-app-store-reviews-header-fingerprint)
- [The App Store's per-star ratings breakdown isn't in any of Apple's APIs — it's in the page's JSON blob](https://fetchsmith.com/blog/app-store-per-star-ratings-breakdown)
- [Four ways an invisible character makes a scraper return zero rows](https://fetchsmith.com/blog/invisible-characters-return-zero-rows)
- [We nearly charged our own buyers twice for rows they'd already paid for](https://fetchsmith.com/blog/watch-baseline-eviction-rebilling) — a capped watch-mode baseline can silently evict old-but-current ids on a high-volume run, re-delivering (and re-billing) rows already paid for.
- [App Store, Google Play and Steam reviews — three JSON APIs, three unrelated meanings of "empty"](https://fetchsmith.com/blog/app-store-review-apis-three-silent-empties) — how this Actor's specific silent-empty failure mode compares to the other two review platforms we scrape.
- [Eight ways an "only new since last run" watch mode silently stops working](https://fetchsmith.com/blog/incremental-api-watch-mode-four-traps) — the fleet-wide survey of watch-mode failure shapes across all nineteen incremental Actors, this one included.

Only publicly available data is collected. Support: support@fetchsmith.com · Hosted API: https://fetchsmith.com/tools/app-store-reviews-scraper

Source code: https://github.com/Fetchsmith/fetchsmith/tree/main/actors/app-store-reviews-scraper
