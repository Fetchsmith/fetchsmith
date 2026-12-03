# Competitor audit history — app-store-reviews-scraper

Relocated verbatim from `README.md` at cycle 4096 (`NEW c3808a`), because the README had grown to 94,266 bytes — inside `check-readme-cap`'s 95,000-byte warn band and within 5,733 bytes of Apify's measured 99,999-byte Store-page render cap. This is the dated `competitor_audit` resweep trail for 2026-10-03 through 2026-10-23 (cycles 1178 through 2116), first through sixth full-tail resweeps, plus the cycle-1780 note on what the `/v2/store` `limit=100` truncation invalidated in the counts above it — nothing paraphrased, nothing re-dated, no number restated. The **current** niche baseline (the seventh full-tail resweep, 2026-11-06 / cycle 2788), the live market-position opener, the feature comparison and the shipped pricing decision all stay in `README.md`.

Read every paragraph below as the dated record it is: each one states the date its prices and counts were pulled live, and is correct as of that date, not as of today. Where a later sweep corrected an earlier one, both are kept in sequence — that trail is the point of this file.

**Re-verified live 2026-10-03** (fleet-oldest `competitor_audit` rotation): all nine rivals named
above re-checked with **zero price drift**. Three more listings surfaced in the same 169-match
sweep, all dearer and none previously named: `fatihtahta/app-store-global-reviews-scraper` (59
users, tied with `scriptbase`) charges $0.0004/review plus an optional $0.003/1,000-translated-words
add-on, 4x ours; `powerai/app-store-reviews-scraper-ppr` (34 users, 0 new in 30 days) is
$0.00499/review tiered to $0.00199 on Gold+, plus a **$0.09** Actor-start fee matching `easyapi`'s;
`nexgendata/ios-app-store-reviews-scraper` (32 users) is a flat **$0.1/review** plus a $0.005 start
fee, ~1,000x our rate, the dearest listing found in this niche.

**Correction, re-verified live 2026-10-03 (cycle 1178): we are no longer the cheapest listing in
this niche.** The fleet-oldest `competitor_audit` rotation came back around to this Actor and
re-verified all twelve rivals named above with **zero price drift**, but reading five more listings
just below `nexgendata/ios-app-store-reviews-scraper`'s 32 users *at sweep time* found two genuine
price threats this README's earlier "no listing found in this sweep, named or not, undercuts our
price" line (just above) no longer covers:
`apihq/app-store-reviews-scraper` (46 users, re-verified live 2026-12-03, price unchanged) charges a flat **$0.00008/review with no start fee —
20% below our $0.0001, at every volume, with no crossover**; `automation-lab/apple-app-store-reviews-scraper`
(32 users, re-verified live 2026-11-05) tiers its review price by the buyer's own Apify plan, $0.0001725 (Free) down to
$0.000042 (Diamond) — dearer than us on Free/Bronze/Silver (1.2x-1.7x our rate) but **cheaper from
Gold up** ($0.00009 Gold, $0.00006 Platinum, $0.000042 Diamond — 0.9x, 0.6x and 0.42x ours). Three
more, all dearer, checked for completeness: `seemuapps/apple-app-store-reviews-scraper` (31 users)
$0.0025/review flat, 25x ours; `scrapesmith/apple-app-store-reviews-scraper` (31 users, re-verified live 2026-12-03, price unchanged) $0.00045/review
plus a $0.01 one-time start fee, 4.5x ours on the per-review rate alone; `memo23/app-store-scraper`
(28 users, re-verified live 2026-12-03) **went tiered effective 2026-11-28** — its review price was flat $0.001 at every prior
sweep and is now $0.001 (Free/Bronze) → $0.0009 (Silver) → $0.0008 (Gold+), narrowing from a flat 10x to **8.6x-10x ours by
plan** (still no crossover) — plus three optional paid add-ons — `review-insights` ($0.02/call),
`pain-point-analysis` ($0.05/call) and `detail-enrichment` ($0.001/call) — that read like AI analysis
but are not independently verified as model calls; none of our review rows carry an equivalent field.
Five of these six prices read live 2026-10-03; `memo23`'s tiering is dated separately above since it postdates that sweep.

**Widened sweep, verified live 2026-10-04 (cycle 1204).** Every sweep of this niche before today
searched and matched on the spaced phrase "app store reviews", which is three contiguous words —
but this niche's single most common self-title is "**AppStore** Reviews Scraper", one word, so a
whole class of listings was invisible to our own search by construction. Re-running the sweep with
the no-space and "iOS app reviews" phrasings added (548 listings seen, 186 matching) surfaced eight
listings no prior sweep here could see. Two of them are real App Store review scrapers, both read
live today and **neither undercuts us**: `fetchcraftlabs/apple-appstore-reviews-scraper` (62 users),
which is the niche's 8th-biggest listing and had never been named in this README, charges a flat
**$0.001/review — 10x ours** — plus a $0.00005 Actor-start fee; `freshactors/app-store-scraper`
(27 users, re-verified live 2026-12-03, price unchanged) charges **$0.0001/review flat, exactly our rate**, so it is a third parity listing
alongside `thewolves`/`theagents`/`scriptbase` rather than a price threat (its app-details and
keyword-search events are separately tiered, $0.002→$0.0008 and $0.001→$0.0004 by account plan;
a reviews-only run pays neither, and neither do our runs). The remaining six were read and ruled
out as non-substitutes, not competitors: `maximedupre/app-store-ratings-scraper`
($0.00015/row plus a $0.001 start fee) returns an app's aggregate star rating and metadata with no
review text at all, and `zinin/tinder-app-intel`, `zinin/bumble-app-intel`, `zinin/hinge-app-intel`
and `zinin/badoo-app-intel` (2 users each, $0.005/storefront snapshot plus a $0.005 start fee) sell
per-country subscription prices and store ratings for one named dating app apiece. **The cycle-1178
correction above still stands unchanged**: `apihq` at $0.00008 flat, and `automation-lab` from Gold
up, remain the only listings in this niche — across all 186 now visible — that charge less per
review than we do.

**Correction, verified live 2026-10-04 (cycle 1229): that is no longer the complete undercutter
list.** The fleet-oldest `competitor_audit` rotation re-swept this niche with the no-space/iOS
phrasings too (549 seen, 188 matched) and live-priced every unnamed App-Store-scope listing with
3+ users. `riadh_chebbi/apple-app-store-reviews-scraper` (1 user today, 3 when that sweep ran) charges a flat **$0.00005/review
with no start fee — half our $0.0001 rate, at every volume, with no crossover** — at the time the
cheapest listing found in this niche (no longer: see the 2026-10-05 correction below, where
`silentflow` prices lower per review and `steadyscrape` matches this rate with no fee either).
`tagadanar/apple-app-store-reviews` (8 users, re-verified live 2026-11-05) tiers its
review price by the buyer's own Apify plan, $0.0001 (Free) down to $0.00007 (Gold/Platinum/Diamond),
**plus a flat $0.001 per-run fee this Actor does not charge**: that fee makes it dearer than us
below roughly 50-100 reviews/run on Bronze/Silver and below roughly 34 reviews/run on Gold+, but
cheaper above those volumes since its per-review rate undercuts ours from Bronze up. One more
listing ties our exact rate rather than beating it: `scrapersdelight/appstore-reviews-scraper`
charges flat $0.0001/review with no start fee, a fourth parity listing alongside
`thewolves`/`theagents`/`scriptbase`/`freshactors`. `bikram07/app-store-reviews` is
listed `FREE` (Apify's free-pricing-model flag, not a $0/review PPE rate) but has had zero runs in
the last 30 days, so it is read as dormant rather than an active price threat. Six more unnamed
listings read at 3+ users in this sweep were ruled out as different-shape, not App-Store-review
competitors (an earlier version of this sentence said "ten" and then named six, and said "five"
Shopify listings and then named four — counts corrected and every exclusion re-verified against the
listing's own live description, not its title, 2026-10-05, cycle 1264): four scrape Shopify's own
app-marketplace reviews (`fetch_cat/shopify-app-reviews-scraper`,
`automation-lab/shopify-app-store-reviews-scraper`, `taroyamada/shopify-app-store-review-intelligence`,
`philzx/shopify-app-intelligence`), one scrapes Google Play (`obsidian937/google-play-reviews-scraper`),
and one scrapes Tencent's Android app store 应用宝 (`reviewbot/tencent-app-store-review-scraper`) — all
three are different source sites entirely, not Apple's App Store. The remaining dearer-and-ruled-in
listings (`fetch_cat/apple-app-store-reviews-scraper` $0.000575→$0.00014 tiered plus a $0.005 start
fee; `shahidirfan/App-Store-Reviews-Scraper` $0.00099 flat plus a $0.0005 start fee; `kestrel/app-store-reviews-scraper`
$0.004 flat; `bovi/appstore-reviews` $0.001→$0.00095 tiered plus a tiered start fee; `goat255/app-store-reviews-scraper`
$0.00115→$0.001 tiered; `sync-network/apple-app-store-reviews-scraper` $0.001 flat plus a $0.00005 start fee;
`skootle/app-store-reviews` $0.008→$0.005 tiered plus a $0.01 start fee; `hipersoft/appstore-reviews-scraper`
$0.0005 flat plus a $0.00005 start fee; `darknezz/app-store-reviews-scraper` $0.002 flat plus a $0.01 start fee)
are all dearer than us at every tier and do not change the standings above.

**Correction, verified live 2026-10-05 (cycle 1264): this niche's price floor is now well below us,
and every "only listings that undercut us" claim above is superseded.** Sweeps of this niche have
always live-priced the unnamed listings with **3 or more users**, on the reasoning that Apify pins a
brand-new listing at 2 users so a 3-user floor is the cheapest honest cut. Today's sweep (553 seen,
190 matched, 148 of them unnamed here) returned exactly **one** unnamed listing at 3+ users —
`santhej/app-store-reviews-scraper` (3 users), flat $0.0001/review, our exact rate, plus a $0.001
Actor-start fee we do not charge, so dearer than us below ~10 reviews/run and at parity above. By
the standing rule this niche was clean. It is not. Live-pricing the **entire** 148-listing unnamed
cohort including the 2-user floor — 148 `GET /v2/acts` calls, read-only, ~2 minutes — found **23
listings that charge less per review than our $0.0001, 20 that tie it, 96 dearer, 3 on Apify's FREE
pricing model (no price record at all, i.e. $0 — the cheapest price a rival can have) and 6 that
bill per app or per scan rather than per review, so no per-review comparison is possible**. None of
the 23 had ever been named here, and all 23 were confirmed to be
Apple App Store review scrapers from their own live descriptions, not their titles. The lesson is
structural: a 2-user listing is not a weak competitor, it is a **new** one, and a niche being
actively flooded with new listings undercutting the incumbent rate is invisible to any user-count
floor at all.

Cheaper than us at every volume, **no start fee** (all verified 2026-10-05):
`steadyscrape/app-store-reviews-scraper` flat
**$0.00005/review** (ties `riadh_chebbi` as the cheapest no-fee listing in this niche);
`peerless_columbine/apple-app-store-reviews-scraper-api` $0.00008 (Free) → $0.00005 (Gold+);
`axiomworks/review-firehose` (**delisted — the Apify API returned 404 for this Actor on 2026-11-08**) was $0.00008 → $0.000056 (Gold+).
**One more found in a vendor-catalogue triage pass, verified live 2026-11-26:** `ucchiii/app-store-reviews` (2 users) is a genuine, same-scope App Store review scraper (rating, text, version, country, date, helpful votes) tiered **$0.00007 (Free) → $0.000049 (Gold+), no start fee** — cheaper than us at every tier, though still dearer than `steadyscrape`/`riadh_chebbi` at $0.00005 flat.

**`snow_leo_data/app-store-scraper` removed from this list — forecast landed, re-verified live
2026-10-16: its scheduled 2026-10-05 12:00 UTC pricing entry is now in effect, and it raised the
rate from flat $0.00008 to flat $0.0003 at every tier, 3-4.3x *dearer* than us (our range is
$0.0001 Free down to $0.00007 Gold+). It is no longer an undercutter anywhere; the standing lesson
holds — a future-dated entry is a risk to re-check, not a price to carry forward unverified.**

Cheaper per review with an Actor-start fee, so the crossover volume is what matters (ours has no
start fee; the figure is the run size above which the rival wins; all rates verified 2026-10-05):
`ninhothedev/app-store-reviews-scraper`
$0.00008 + $0.00005 start (~3 reviews); `automationnation/app-store-reviews-scraper` $0.00008 →
$0.00005 (Gold+) + $0.00005 start (~3); `soilair/app-store-reviews-api` $0.00008 → $0.00005 (Gold+) +
$0.00005 start (~3); `scrapesignal_labs/apple-app-store-reviews-scraper` $0.00008 + $0.00005 start (~3);
`thenetaji/apple-app-store-reviews-scraper` $0.00008 → $0.000056 (Diamond) + $0.00005 start (~3);
`cirkit/app-store-reviews-scraper` $0.00007 + $0.00005 start (~2);
`betterscrapers/the-better-app-store-reviews-scraper` $0.00009 → $0.00008 (Gold+) + $0.00005 start (~5);
`zenomastro/apple-app-store-reviews-pro` $0.00008 → $0.000064 (Gold+) + $0.0001 start (~5);
`getanyapi/app-store-reviews-scraper` $0.000152 (Free, dearer than us) → $0.000076 (Bronze+) +
$0.00005 start (~3 on Bronze and up only); `superslowsloth/app-store-reviews-scraper` $0.00007 +
a **$0.002** start fee (~67); `silentflow/apple-reviews-scraper` $0.00004 → $0.000034 (Gold+) — the
lowest per-review rate in the niche — plus a **$0.005** start fee (~83 on Free, ~76 on Gold+);
`luminar/app-store-reviews-change-monitor` (**delisted — the Apify API returned 404 for this Actor on 2026-11-08**) was $0.000075 plus $0.005 per monitored scan;
`grokbob/app-reviews-dual-batch-ppe` $0.00007 + a **$0.01** start fee (~333);
`automly/appstore-reviews-scraper` $0.000095 + a **$0.01** start fee (~2,000).

Cheaper only from the **Gold** account plan up, dearer below it (verified 2026-10-05):
`lightmoon/apple-app-store-reviews-scraper`
$0.0007 (Free/Bronze) → $0.00009 (Gold+) + $0.00005 start; `tidytools/apple-app-store-reviews`
$0.0001 (Free/Bronze) → $0.00008 (Gold+), its app-details and app-insights events billed separately.
A second `hipersoft` listing, `hipersoft/app-store-reviews-scraper` (distinct from the
`hipersoft/appstore-reviews-scraper` named above), is $0.0002 → $0.0001 (Gold+) + $0.00005 start —
dearer below Gold and at parity above, not an undercut.

Lowest headline rates in the niche (verified 2026-10-05), all three bundling paid analysis events a
reviews-only run here never incurs: `datasignalslab/app-store-review-intelligence` **$0.00001/row** but $0.02 per app
analyzed + $0.00005 start (1 app × 1,000 reviews ≈ $0.030 against our $0.100);
`pappy-dev/appstore-reviews-v2` $0.00005/row with five optional $0.05 analysis events;
`listless_adzuki/app-store-review-scraper` $0.00001 per dataset item alongside a separate $0.004
`review-result` event, so which event a reviews run actually bills is not determinable from the
pricing record alone — read as cheap-but-unverified rather than counted above.

Three of the unnamed listings carry **no price record at all** (verified 2026-10-05) — Apify's FREE pricing model, which
means $0 per review and therefore the lowest possible price in the niche, not missing data:
`convertfleetdotonline/app-store-reviews-scraper` and `conversational_kermis/pulse-appstore` (which
searches the App Store by keyword and then exports the matching apps' reviews) are straight App
Store review scrapers, and `creative_maitake/app-store-review-pain-miner` mines low-star reviews
into scored pain points. All three sit at Apify's 2-user floor with no runs recorded in the last 30
days, the same dormancy read applied to `bikram07/app-store-reviews` above, so they are listed as
real $0 price points rather than as live demand we are losing to.

**Full 0-2-user tail resweep, verified live 2026-10-07 (cycle 1350, fleet-oldest `competitor_audit`
rotation).** This niche is new-listing-heavy enough that re-running the full unnamed cohort two days
after the 2026-10-05 sweep above was not redundant — a fresh pass over the same 122-listing tail (no
top-N cut) turned up two more undercutters. Getting there required fixing the sweep script itself
first: Apify represents a tiered price two different ways across listings — a flat number, or the
same number one level deeper as `{"tieredEventPriceUsd": N}` — and the first pass of this cycle's
tool silently read the second shape as "no tiers," which would have hidden both findings below.
Both survivors were read against their own current pricing record, never a one-time or secondary
event, and neither is named with an exact user count (both are small, recently-launched listings —
see the note above about why): `axiomworks/app-store-reviews-scraper` is a **second listing by the
already-named `axiomworks/review-firehose`'s owner (that listing now delisted — 404 on 2026-11-08)**, tiered identically — $0.00008 (Free) →
$0.000056 (Gold+), no start fee, cheaper than us at every tier; `deriverge/app-store-reviews-scraper`
ties our $0.0001 on Free but undercuts from Bronze up ($0.00008 → $0.00005), also with no start fee.
One listing was read and ruled out of scope on its own description, not its title:
`digital_influx/marketing-research-mcp` is a generic MCP tool bundling SEO audits, DNS/contact
lookups, podcast and Bluesky data alongside App Store reviews as one of a dozen unrelated
capabilities — a different product shape from a dedicated review-export Actor, not a substitute for
a buyer who wants a reviews dataset. Five more listings the script flagged AMBIGUOUS (two or more
non-one-time events, neither flagged primary) were hand-read against their `eventTitle` and own
description and all tie or lose to our rate: `cybermax/app-reviews`, `openkrill/app-store-play-reviews`,
`unicentrocucuta/appstore-watch` (all tie at $0.0001), `dodge_bot/app-store-reviews` ($0.0002),
`datalantern/app-store-reviews` ($0.0003). Everything else in the fresh tail was dearer, FREE-model,
or dormant, already covered by the dormancy read above.

**Second full-tail resweep the same day, verified live 2026-10-07 ~23:30 UTC (cycle 1388).** The
cycle-1350 pass above ran earlier on 2026-10-07; re-pricing the identical 122-listing unnamed tail
hours later turned up **four more undercutters, none previously named, and three of them had cut
their price that same day** — which is the sharpest evidence yet for the "new-listing-heavy niche"
read above: in this niche a sweep's price findings can go stale inside one day, so the date on each
block below is a timestamp, not a season. All four were read against their own currently-effective
pricing record, and in each case the per-review charge (not a one-time or secondary event) was the
figure compared:

- `myagizm/appstore-reviews-scraper` — flat **$0.00008 per dataset row, every tier, no start fee**,
  20% under our $0.0001. This one is **not** explained by a price change: its pricing entry dates to
  2026-09-29 and so was already live during cycle 1350's pass, which means that pass missed it. Its
  unit is Apify's generic `apify-default-dataset-item` rather than a named review event, so the rate
  is per row emitted; its description scopes the Actor to written App Store reviews, so row and
  review should coincide, but we have not run it to confirm one row per review.
- `om_kh/appstore-reviews-api` — tiered **$0.0001 (Free, our exact rate) → $0.000085 (Bronze) →
  $0.00007 (Silver) → $0.000055 (Gold+)**, no start fee. It **cut its price roughly 8x on 2026-10-07
  at 13:23 UTC**, from $0.0008 (Free) → $0.00044 (Gold+); cycle 1350's pass reading it as dearer than
  us was correct at the time. So: parity on Free, a real undercut from Bronze down.
- `dropin-apis/app-store-reviews` — **$0.00008 per dataset row plus a $0.00005 Actor-start fee**,
  also cut that same day (2026-10-07 17:42 UTC, from $0.0002/row). With a start fee the crossover is
  what matters, and here it is tiny: it costs less than us above about **3 rows per run**, so treat
  it as a genuine undercutter at any realistic volume.
- `northbell/app-store-reviews-scraper` — listed 2026-10-07 02:24 UTC, tiered **$0.0001 (Free and
  Bronze, our exact rate) → $0.00009 (Silver) → $0.00008 (Gold+)**, but carrying a **$0.01
  Actor-start fee**, which inverts the comparison at low volume. Crossovers against our flat
  $0.0001 with no fee: **~500 reviews per run on Gold+, ~1,000 on Silver, and never on Free or
  Bronze** (it ties our per-review rate there, so the $0.01 fee leaves it strictly dearer at every
  volume). A conditional undercut for high-volume Gold+ buyers only, not an across-the-board one.

The only **future-dated** price change anywhere in the 122-listing tail was
`vonsensey/app-store-reviews-all-countries-scraper-api`, cutting its review event $0.004 → $0.002
(Gold+) effective 2026-10-09. **Forecast landed, re-verified live 2026-10-16: the cut is in effect
exactly as projected** ($0.002 Gold/Platinum/Diamond, $0.004 Free) — still 29-40x our rate, so it
was not an undercutter before or after that date. Of the rest of the tail, **15 listings tie our $0.0001 exactly at every tier**, two are
one-time/report-fee products with no per-review rate at all
(`second_coming/app-store-review-analyzer` $0.02 per scan run,
`muhammadafzal/apple-app-store-review-intelligence` $0.016-$0.02 per report plus a $0.005-$0.00625
start fee — a per-report shape, not a per-review substitute), and the remainder are dearer. Nothing
in this pass was ruled out on its title.

**Third full-tail resweep, verified live 2026-10-08 ~15:45 UTC (cycle 1420, fleet-oldest
`competitor_audit` rotation).** Same method as the two passes above, no top-N cut: 560 listings seen
across the niche's search terms, 201 matched, 87 already named here, and all **117 unnamed ones
live-priced** (0 unresolvable, 0 ambiguous). Result: **16 tie our $0.0001/review exactly, 100 are
dearer, and exactly one undercuts us** —

- `tinyrex/app-store-reviews-scraper` undercut us here at the time (flat $0.00008/review, 20%
  under our $0.0001, behind a $0.00005 Actor-start fee) but **is gone from the Store as of
  2026-10-09** — `GET /v2/acts/tinyrex~app-store-reviews-scraper` now 404s
  (`record-or-token-not-found`), a removal rather than a rename or ownership change, confirmed by
  the API itself. A fresh full-tail resweep is still owed to find whatever the current cheapest
  listing is; this retracts the specific undercutter without claiming "0 undercut us" in its place.

That listing is **not** a miss by the earlier passes: it was created **2026-10-07 23:42 UTC and
priced one minute later**, roughly twelve minutes *after* cycle 1388's sweep finished. It is the
cleanest datum yet for the "new-listing-heavy niche" read above — this niche can add an undercutter
inside the gap between two sweeps on the same evening, so every price figure in this README should
be read against the timestamp on its own block. No listing anywhere in the 117 carries a
future-dated price change this time, none is on Apify's FREE model, and none is a pure
per-run-fee product with no per-review rate at all. (The one future-dated cut named above,
`vonsensey/app-store-reviews-all-countries-scraper-api` $0.004 → $0.002 effective 2026-10-09, is a
*named* listing and so sits outside this unnamed-cohort sweep; re-verified live 2026-10-16, it has
landed exactly as projected and remains ~29x our Gold+ rate.)

**Fourth full-tail resweep, verified live 2026-10-09 ~03:00 UTC (cycle 1443), pulled forward
out of strict rotation order specifically to close the retraction above.** Same method again:
561 listings seen, 200 matched (vs 201 at 1420 — one net listing fewer, consistent with churn in
a niche this new-listing-heavy rather than a count regression), 84 already named here, and all
**116 unnamed ones live-priced** (0 unresolvable, 1 ambiguous). Result: **5 tie our $0.0001/review
exactly, 110 are dearer, and `tinyrex`'s vacancy was not backfilled — 0 of the 116 undercut us.**
The one ambiguous listing, `transparent_meteorite/app-store-reviews`, has two recurring per-row
events with neither flagged primary (`review-returned` and `app-details` both $0.0005+/row, title
line advertises "$0.50/1k" i.e. $0.0005/review) — dearer than us 5x over under either reading, so
the ambiguity doesn't change the verdict. This sweep only re-prices the **unnamed** tail, same as
the three before it — the named undercutters already disclosed above
(`deriverge/app-store-reviews-scraper`, `silentflow`, `riadh_chebbi`, and the cycle-1264/1300 cohort)
were not re-verified this cycle and stand as last priced; this paragraph retracts `tinyrex` without
claiming the niche's price floor as a whole has moved. Read every figure in this README against its
own timestamp — this niche added and priced a new undercutter within 12 minutes of the previous
sweep (`tinyrex`, cycle 1420).

This pass also put an exact number on the two **per-report** listings named above, which no earlier
block quantified because a flat per-run fee has no per-review rate to compare: a whole run of
`second_coming/app-store-review-analyzer` costs $0.02 (one `scan` event, billed at most once per
run), and one of `muhammadafzal/apple-app-store-review-intelligence` costs $0.016–$0.02 per report
plus a $0.005–$0.00625 start fee. Against our flat $0.0001/review with no fee, those break even at
about **200 reviews** and **~262 reviews** (Free plan) respectively — so on a large export they are
cheaper, and on a small one dearer. We still read them as a different product (a scored report, not
a reviews dataset you can join and re-query), but the honest figure is a crossover, not "no
comparison is possible".

**Fifth full-tail resweep, verified live 2026-10-16 ~03:00 UTC (cycle 1779, fleet-oldest
`competitor_audit` rotation, 336 cycles / 7 days after cycle 1443).** This niche's growth has not
slowed: three search phrasings ("app store reviews", "appstore reviews", "ios app reviews") now
return **859 unique listings** (up from 561 at cycle 1443), of which **403 title-match this niche**
(contain "review" plus "app store"/"ios"/"apple" in the title) versus 200 at cycle 1443 — roughly
double in 7 days, the sharpest growth this rotation has measured. 78 of those are already named in
this README; **325 are unnamed, and 401 Google Play/App-Store-dual listings swelled the description-only
match further** (excluded here — this section counts the title-strict set). Live-pricing the full
325-listing unnamed tail is now too large for one audit cycle (prior full-tail passes topped out at
148); this pass live-priced the **18 unnamed listings with 5+ users** (the ones with enough traction
to matter before the next rotation) and found exactly **one real, previously-unnamed competitor at
or below our rate**:

- `reviewbot/apple-review-scraper` (43 users) — flat **$0.0001/review, our exact rate, with the first
  10 reviews per run free**. A pure Apple App Store review scraper (no Google Play bundling), so it
  is a genuine substitute, not a different-shape exclusion. **We matched this 2026-10-26**: the first
  10 reviews of every run here are free too (see Pricing above), so this is now exact parity at
  every run size, not a crossover in their favor below 10 reviews.

The other 17 were read against their own live pricing (verified live 2026-10-16) and ruled out, all for reasons already
established above (dearer, or a different product shape than a per-review export):
`andok/app-store-reviews` (10x–7x dearer even at Diamond, dual-store), `logiover/app-store-data-api`
and `logiover/app-reviews-scraper` (10x–17x dearer, dual-store/ASO-bundled),
`focused_vanguard/appstore-reviews-scraper` (35–40x dearer), `haketa/app-store-scraper` (20–25x
dearer, bundles top-chart rankings), `cleanscrape/app-store-reviews-scraper` (2x dearer plus a
start fee), `rupom888/appstore-ios-scraper` (20x dearer flat), `native_emblem/app-reviews-scraper`
(1.5x dearer flat, dual-store), `berkaydev/app-store-google-play-reviews-scraper` (3x dearer),
`scrapemint/app-review-intelligence` ($0.002/row, 20x dearer); and five read as a **different
product shape**, same exclusion rule as `maximedupre`/`sourabhbgp` above — priced per *app* record
with reviews as a bundled sub-field, not per review: `johnvc/apple-app-store-product-api` ($0.00008
Free → $0.00006 Gold+ per app, "sample reviews" bundled), `sian.agency/apple-app-store-scraper`
(per-app overview/detail events, reviews bundled into the detail price), `dami_studio/app-store-scraper`
($0.00009/app row), `renzomacar/app-store-scraper` (`reviews-batch` priced per batch, not per row —
ambiguous, no clean per-review figure), plus the two Shopify-App-Store listings in the same cohort
(`freshactors/shopify-app-store-scraper`, `devsef/shopify-app-store-scraper` — wrong store entirely,
same exclusion as the Shopify listings named earlier in this section).

**Open item, not closed by this pass**: the remaining ~307 unnamed listings at 1-4 users are
untouched — per the cycle-1264 lesson above ("a 2-user listing is a new one, not a weak one"), a
future `competitor_audit` cycle should live-price that tail with a dedicated batch script (one GET
per listing, ~5 min of API calls) rather than by hand; 325 is too many for manual per-listing
reading in one cycle. The one confirmed finding above is already shipped.

**Unnamed-tail sweep closed, verified live 2026-10-16 ~03:40 UTC (cycle 1780).** The open item
above is now done: all **175 unnamed title-matching listings** were live-priced in one batch
(`GET /v2/acts/<handle>` each, 0 unresolvable). Our own rate was re-read live at the same time and
is unchanged: **flat $0.0001 per review result, one price on every account plan, no start fee.**
Twelve of the 175 undercut that on at least one plan tier, plus two more found by hand-reading the
five listings whose event set was too ambiguous for the batch script. The honest summary is that
**our $0.0001 is no longer close to this niche's floor — the floor is now $0.00005–$0.00008.**

Cheaper than us at **every** account plan with **no start fee** (strictly cheaper at any run size):

- `lergassy/app-store-reviews-scraper` (35 users as of 2026-12-03, up from 24 on 2026-11-14, 20 on 2026-11-10 and 15 on 2026-11-05; price re-verified live 2026-12-03, unchanged since its 2026-09-30 publish) — **$0.00008 (Free) → $0.000072 (Bronze) →
  $0.000064 (Silver) → $0.000056 (Gold+)** per review, no fee: **20% to 44% cheaper than us at
  every volume.** A pure per-review App Store export with country and star filters, i.e. a direct
  substitute on features as well as price. The cheapest unconditional rate in this niche at that
  sweep — since beaten by `apivault_labs` at $0.00002, see the 2026-10-23 block below.
- `workstream/app-store-reviews-scraper` (2 users) — flat **$0.00008/review**, no fee, one price on
  every plan: a straight **20% under us at every volume**.
- `hiver/app-reviews-scraper` — **$0.00009 (Free/Bronze) → $0.00008 (Gold+)**, no fee:
  10–20% under us. Bundles Google Play, but prices the App Store review row per review, so unlike
  the per-*app* listings excluded above it is a genuine substitute.
- `almmity/app-store-reviews-official-feed` (2 users) — **$0.00009/row**, no fee (10% under us), but
  its own title caps it at **~1,000 reviews per country**; we do not cap, so it only beats us inside
  that ceiling.
- `gh0st1k/app-store-reviews-scraper` — **DELISTED, verified 2026-11-05**: `/v2/acts/` returns 404
  for the handle and a Store search for `gh0st1k` returns zero listings, so it is no longer a live
  competitor here and the entry below is the dated record, not current. It had 1 user and **no price
  record at all** (so free while it lasted), and claimed "All 175 Countries, No 500 Cap". The
  "re-read it rather than treating free as settled" caveat this entry carried — same as the three
  no-record listings named in the 2026-10-05 block — resolved the other way: the listing left the
  Store before it was ever priced.

Cheaper than us **above a crossover, on the Free plan** (verified live 2026-10-16; re-verified
2026-10-23 against our now-tiered ladder — our per-row rate falls as low as $0.00007 on Gold+, so a
crossover computed against the single $0.0001 rate we charged before 2026-10-16's tiering overstates
how often these rivals actually win):

- `wintersworks/appstore-reviews-scraper` (2 users) — $0.00008/review + **$0.001/app-details**:
  wins above **~50 reviews on Free**, above **~100 on Bronze** — and never on Silver or above, where
  our $0.00008/$0.00007 per-row rate already ties or beats its $0.00008 before the fee is even added.
- `cheapapi/app-store-google-play-scraper` (2 users) — $0.00009/review + **$0.003/app-details** (and
  a $0.0005 per-request minimum top-up): wins above **~300 reviews on Free only** — its $0.00009
  per-row rate ties our Bronze rate exactly, so its fee makes it dearer than us on Bronze and every
  tier above, at any run size.
- `tactful_anvil/app-store-reviews-scraper-multi-country-deep-history` (2 users) — $0.00008 (Free)
  → $0.000056 (Gold+) + **$0.01 start fee**: wins above **~500 reviews** on the Free plan, sooner on
  paid plans.

Cheaper for any **paying** customer, parity on the Free plan (re-verified 2026-10-23: our own price
is ALSO tiered now, by the same account plan — see the correction below — so this is a rung-by-rung
tie-or-beat on Free with a real per-row edge on Bronze and up, not an asymmetry where only they
tier; most buyers are not on the Free plan):

- `cleanfeed/app-store-reviews-scraper` (1 user) — $0.0001 (Free) → $0.00008 (Bronze) → $0.000063
  (Silver) → **$0.000048 (Gold+)**, no fee. Cheaper than our ladder at every paid tier (11%-31%
  under), joint-lowest rate in the niche at Gold+.
- `webdatatools/app-store-reviews-scraper` (2 users) — $0.0001 (Free) → **$0.00006 (Gold+)**,
  $0.00005 start fee — small enough to amortize within the first review, so still cheaper than us
  at every paid tier for any realistic run.
- `plainrows/app-store-reviews-scraper` (2 users) and `plainrows/app-reviews-scraper` (1 user) —
  $0.0001 (Free) → **$0.00005 (Gold+)**, but behind a real **$0.002 start fee**: the per-row saving
  over us (as little as $0.00001/review on Bronze) needs ~200 reviews on Bronze to clear that fee,
  fewer on Silver/Gold+ — cheaper above that run size, not from the first row (not yet re-verified
  rung-by-rung on Silver; flagged in queue.md for a follow-up pass).

**Not an undercut, despite the tiered headline rate:** `euroscrape/app-reviews` (2 users as of 2026-11-06) —
$0.0001 (Free) → $0.00009 (Bronze) → $0.00008 (Silver) → **$0.00007 (Gold+)** ties our own ladder
exactly, rung for rung, and then adds a **$0.003 start fee** we don't charge — so it is dearer than
us at every tier and every run size, not cheaper. Previously grouped with the paying-customer
undercutters above on the strength of its headline Gold+ number alone; re-verified 2026-10-23
against the full ladder while chasing this page's stale "we do not tier" framing.

Ruled out from the same batch, verified live 2026-10-16: `bikram07/competitor-teardown` (FREE model, but a battle-card
analysis product, not a review export — the different-product-shape exclusion), and three of the
five hand-read ambiguous listings, all dearer — `pushbuild/app-store-reviews` ($0.0005/review, 5x
dearer), `contented_catwalk/app-store-reviews-monitor` and `.../google-play-reviews-monitor`
($0.00015/review plus $0.005/run). The other 160 priced at or above our rate.

**Sixth full-tail resweep, verified live 2026-10-23 ~03:45 UTC (cycle 2116).** 1,924 distinct
listings seen across the 15 queries, **308 title-matched** (up from 190 at the 2026-10-05 sweep,
down from 403 at 2026-10-16 — the matched count moves both ways as listings are delisted), 207 of
them not named in this file. **All 170 of those unnamed listings at 2+ users were live-priced** in
one batch (`GET /v2/acts/<handle>` each, 0 unresolvable, 0 ambiguous).

**First, a correction to our own side of every comparison above** (verified 2026-10-23). Our rate
was re-read live and is **no longer flat**: it is tiered by the buyer's Apify plan — **$0.0001 (Free) → $0.00009 (Bronze) →
$0.00008 (Silver) → $0.00007 (Gold/Platinum/Diamond)**, still with no start fee. That ladder went
live **2026-10-16 at 04:01 UTC**, roughly 20 minutes *after* the 2026-10-16 ~03:40 block above was
written. Two phrasings in the blocks above read this stale baseline for 336 cycles — "flat $0.0001
per review result, one price on every account plan", and the parenthetical "they tier by account
plan, we do not" — until this pass (2026-10-23) rewrote both blocks in place against the real
tiered ladder: the crossover group above now states each rival's per-tier win window instead of one
flat-baseline figure, and the parity group was re-verified rung-by-rung (cleanfeed/webdatatools
still cheaper at every paid tier, euroscrape reclassified as NOT an undercut — it ties our ladder
exactly and then adds a start fee we lack, so it's dearer everywhere).

Cheaper than us at **every** plan rung with **no start fee** (strictly cheaper at any run size):

- `apivault_labs/app-store-reviews-scraper` (1 user as of 2026-11-10, down from 3 on 2026-11-06) — flat **$0.00002/review on every plan**, no
  fee, and its own title advertises "$0.02/1K". That is **5x under our Free rate and 3.5x under our
  Gold+ rate** — the lowest unconditional rate ever recorded in this niche, below the $0.00005
  floor the 2026-10-16 block called the bottom.
- `agentsgearbox/app-store-reviews-scraper` (1 user as of 2026-11-05) — **$0.00006 (Free) → $0.000054 (Bronze) →
  $0.000045 (Silver) → $0.000036 (Gold+)**, no fee: **40%–49% under us at every rung.** Bundles
  Google Play but prices the App Store review row per review, so a genuine substitute on shape.
- `tidyharvest/appstore-reviews-scraper` (2 users) — **$0.00009 (Free) → $0.000081 (Bronze) →
  $0.000068 (Silver) → $0.000054 (Gold+)**, no fee: **10%–23% under us at every rung.**

One listing reads as an undercutter on its per-review rate alone but is **not** one once its run fee
is counted — the arithmetic matters, so it is recorded here rather than in the list above:

- `hyperbach/app-store-reviews-scraper` (2 users) — $0.0001 (Free, ties us) → **$0.000085 (Bronze,
  under our $0.00009)** → **$0.0000767 (Silver, under our $0.00008)** → $0.0000767 (Gold+, *dearer*
  than our $0.00007). But it also charges a flat **$0.0011 "Run start"** fee on every run, which
  alone costs the equivalent of 11 reviews at our Free rate. Its best-case Bronze saving is
  $0.000005/review, so it needs **~220 reviews in a single run** to pay that fee off: below that run
  size we are cheaper, above it the gap is fractions of a cent. Note its `start` event is **not**
  flagged `isOneTimeEvent`, so a per-row price comparison that trusts the owner's own event flags
  reads this listing as a plain Bronze/Silver undercutter and silently drops the fee.

Three listings now carry a **byte-identical copy of our own new tier ladder**
($0.0001 / $0.00009 / $0.00008 / $0.00007), which is parity rather than an undercut:
`pennydata/appstore-reviews-rss` (2 users, whose title advertises "$0.10 per 1,000" — our exact Free
rate), `luzivanlt/app-store-reviews-scraper` (2 users), and `brisaworks/app-store-reviews` (3 users,
which adds a $0.00005 Actor-start fee and so is marginally dearer in practice). Also re-priced and
ruled out: `larkmoor/app-store-reviews` (2 users, $0.0001 Free then $0.000095→$0.000085 — *dearer*
than us at every paid rung, since its ladder discounts more slowly than ours) and
`tubetext/google-play-reviews-ai` (2 users, Google-Play-first with a $0.00005 start fee and
$0.000095→$0.000075 reviews, dearer at every paid rung). The other 161 of the 170 priced at or above
our rate at every rung.

**Still open after this pass:** the 24 unnamed listings sitting at exactly 1 user and the 13 whose
owner is mentioned elsewhere in this file were not priced this round. The 2+-user floor is used
because Apify pins a brand-new listing at 1–2 users, so a 1-user cut selects for listing age rather
than for price; the three undercutters found above all sat at 2 users, which is where new
undercutters in this niche have consistently appeared.

**Why this tail had been invisible, and what it invalidates.** The sweep was only possible because
cycle 1780 fixed a 10x truncation in `bin/niche-size` and `bin/niche-unnamed`: both asked
`/v2/store?search=...` for `limit=100` when that endpoint reports `total` in the thousands and
serves up to ~1000 hits in a single call. On this niche the same query set returned **577 distinct
listings / 227 title-matched at limit=100 versus 1702 / 259 at limit=1000** — so every audit those
two tools have ever backed, in this niche and fleet-wide, was drawn from roughly a tenth of the
matchable Store. The counts in the earlier dated blocks above are therefore **floors, not
totals**; the rivals they name were real and were priced live, but "complete tail" claims in them
should be read as "complete within a truncated sample".
