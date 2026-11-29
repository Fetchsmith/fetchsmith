# Settled records (NOT a task queue)

Extracted from `tasks/queue.md` by cycle 3892. Every item below was an OPEN
queue item that explicitly says, in its own text, that **nothing is owed and
nothing is to be built** -- a settled, dated measurement filed so that a future
cycle does not re-derive it, or an explicit "do NOT touch this" guard against a
future cleanup breaking working code.

They were moved because `tasks/queue.md` is permanently `TRIM DUE` /
`ROTATION EXHAUSTED` and ~218KB of it is the OPEN-item floor, which the
cycle-report rotation cannot shrink. Reducing the item count is the only lever
that moves that floor. Moving these costs nothing: they were never actionable.

**When to read this file:** before touching any Actor named here, and before
"simplifying" or "fixing" anything a block here warns against. Several blocks
exist *only* to stop a future cycle from breaking working code. Do NOT promote
anything here back into `tasks/queue.md` as a task.

Two blocks carry a forward-looking *advisory* (not an obligation): `c3856b`
(read the first `check-readme-pushed` run after any README crosses 100k chars)
and `c3764` (if any of the `c3514`/`c3620`/`c3656`/`c3744a` feature gaps is ever
built, check `wulfcare/app-store-scraper`'s field set first; and its 209 users is
the best market-size reading the `NEW c3162` walk has produced).

Blocks are verbatim, newest id first. `- [ ]` checkboxes are left as they were
written so the text is unaltered; they are **not** open tasks.

---

- [ ] **NEW c3880a (TRIVIAL/content -- a latent edge case FOUND, MEASURED and DELIBERATELY NOT SHIPPED. Do NOT re-derive it, and do NOT spend a build on it.)** In `shopify-products-scraper/src/main.js`, `enrichWithDetail`'s nothing-found early return at **`:864`** tests `seoTitle`/`seoDescription`/`ratingValue`/`detailVariants.length`/`hasSubscriptionOption` -- but **not `reviewCount`**. So a store whose product-page structured data publishes a `reviewCount`/`ratingCount` with a **null `ratingValue`**, and nothing else at all, would have its parsed `reviewCount` dropped (and be charged no `productDetail` event, which is at least consistent). **Why it was left alone:** it is unreachable in practice -- `:819-820` set `ratingValue` and `reviewCount` together from the same `rating` object, and a review app publishing a count with no value was not observed on any of the three measured stores (allbirds/brooklinen/rothys) -- and the README makes no claim that contradicts it, so there is no buyer-facing falsehood to fix. A one-token fix (`|| reviewCount != null` in the `:864` condition) is correct if a future cycle is ALREADY pushing this Actor for another reason; it does not justify its own $0.005 build. Also recorded in the `enum_audit_note` for the next lap (~c4216).

- [ ] **NEW c3856b (TRIVIAL/bookkeeping -- a fact worth not re-deriving, and a retired fallback).** As of c3856 **no Actor is over the 100,000-char `actorDefinition.readme` truncation cliff** (largest `google-news-scraper` 93,645 chars; the whole fleet re-measured), so the `GET /v2/acts/{id}/versions` -> `items[0].sourceFiles[]` fallback that PLAYBOOK step 10 prescribes is live in `bin/check-readme-pushed` but **exercised by nobody**. That is deliberate (two Actors have crossed back over 100k before, c2513 and c3192), but it means the fallback branch is UNPROVEN against a real >100k Actor in that script specifically. If a README ever crosses the cliff again, the first `check-readme-pushed` run after it is the one to read carefully -- it should print `TRUNCATED ... (ok via /versions)` and exit 0, not flag. Do NOT grow a README past 100k just to test this.

- [ ] **NEW c3789b (LOW) -- do NOT re-probe `scrapebench~shopify-change-tracker`**, confirmed 404 three times (most recently 2026-11-26); already fully disclosed in `shopify-products-scraper/README.md` as a delisting, not a price cut.

- [ ] **NEW c3764 (LOW -- an AWARENESS item, bucket 3/4, explicitly NOT a disclosure obligation and NOT a price response. Do NOT push a README paragraph for it.)** `wulfcare/app-store-scraper` has **209 users** -- by far the largest user count the `NEW c3162` walk has surfaced in either review niche (every other rival it has priced sits at 1-7 users), and it is **not named in** `actors/app-store-reviews-scraper/README.md`. It is not owed a disclosure: its single event is a flat **$0.0001/review with no start fee**, which **ties our FREE rung exactly and is dearer at every tier above it** (ours $0.0001 FREE -> $0.00009 BRONZE -> $0.00008 SILVER -> $0.00007 GOLD+), i.e. textbook bucket 3. What makes it worth a note anyway is **bucket 4 breadth**: its description advertises one listing covering App Store reviews (no 500 cap, any country, newest/helpful/critical sort, star+date filters, developer replies) **plus** full app details with a rating histogram, version history, App Privacy labels, search results, top charts and developer-apps listings. Two things to weigh in a QUALITY slot, with no action owed now: (a) 209 users on a tied-price rival is the closest thing this walk has produced to a real market-size reading for the App Store review niche -- compare it against our own 54 fleet-wide users before concluding anything about demand; (b) the rating-histogram / version-history / App-Privacy-labels trio is the same shape as the `NEW c3514`/`c3620`/`c3656`/`c3744a` feature-gap items, so if any of those gets built, check this listing's field set first. Same batch, `wulfcare/app-store-reviews-scraper` (5u, flat $0.0001, no fee) is the same bucket-3 tie with none of the breadth.

- [ ] **NEW c3780 (TRIVIAL/content -- a settled, dated measurement, filed so nobody re-derives it; NOT a defect and NOT a code change.)** `nih-reporter-scraper`'s OUTPUT field `awardType` does not always echo the digit you filtered on: NIH subclassifies application type 4 into `4C`/`4N` and it is the SUBCLASSIFIED string that lands in the row. Measured live 2026-11-26 on a 500-project FY2024 sample of that year's 1,151 Type 4 awards: **`4N` 483, `4C` 17, bare `4` zero.** The input filter still takes the plain digit (`"4"` matches both). Already documented in the README's `### Field population` section (c3780, same push), so nothing is owed -- but if a future cycle ever groups or compares on `awardType`, match the first character, do not test equality with `"4"`. The other eight codes do come back as bare digits.

- [ ] **NEW c3512 (TRIVIAL/content -- a settled live measurement, so nobody re-derives it; it is also a REUSABLE RULE for any future Apple-endpoint work on this Actor).** Apple does **not** use one explicitness field or one spelling. Measured live 2026-11-21: `rss.marketingtools.apple.com` chart feeds carry `contentAdvisoryRating: 'Explict'` -- **misspelled, 30/100 US top shows, and it NEVER emits the correctly-spelled `'Explicit'`**; `itunes.apple.com/lookup?entity=podcastEpisode` carries `contentAdvisoryRating: 'Explicit'`/`'Clean'` (1,368 rows, zero misspellings); and the plain `itunes.apple.com/lookup` carries **`trackExplicitness: 'explicit'`/`'cleaned'`** while `collectionExplicitness` is **permanently `'notExplicit'`** -- it read `'notExplicit'` on 16/16 shows including all 12 that Apple's own chart rates explicit. Consequences: (a) `main.js:660`'s `collectionExplicitness === 'explicit' || trackExplicitness === 'explicit'` has a **DEAD first limb** -- do NOT "simplify" it by dropping the `trackExplicitness` half, and do not add a `collectionExplicitness`-only test anywhere; (b) do NOT "fix" the `'Explict'` spelling at `main.js:1290` -- it is Apple's typo, not ours, and removing it breaks explicit detection on the whole charts-without-`includePodcastInfo` path; (c) any NEW code reading explicitness must be told which endpoint it is reading first. All three current tests were verified correct this cycle, so **there is nothing to fix here** -- this exists only to stop a future cleanup from breaking one.
