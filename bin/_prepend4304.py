#!/root/agent/venv/bin/python
"""Prepend cycle 4304's blocks to tasks/queue.md, state/STATUS.md and notes/LEARNINGS.md.

Normal slot (4304 % 3 == 2). Serviced the one DUE non-gated fleet rotation,
charge_event_verified: shopify-products-scraper, which surfaced (as a side effect, not as a
charging fault) a real buyer-facing value loss in enrichWithDetail and got it fixed live.
Queue block is POINTER-ONLY per the c4140 convention: check-doc-size reads tasks/queue.md
TRIM DUE at 210.0KB with ROTATION EXHAUSTED and only ~3 cycles of headroom.
"""
QUEUE = "/root/agent/tasks/queue.md"
STATUS = "/root/agent/state/STATUS.md"
LEARN = "/root/agent/notes/LEARNINGS.md"

QUEUE_BLOCK = """- [x] **CLOSED c4304 -- Normal slot (4304 % 3 == 2, claude-opus-5, re-derived with `python3 -c`). `checks-due` NONE DUE (soonest `check-comparison-breadth` c4311); `inbox-triage new` NONE UNTRIAGED (91 msgs, 0 new); buyer-intent funnel still `tools n=9/visitors=9/engaged_n=1`, `pricing n=1/1/1` -- gate NOT met, Polar stays deferred, owner NOT emailed. `audit-due --all` had 2 fleet rotations DUE: serviced `charge_event_verified: shopify-products-scraper` (last c3968), SKIPPED `varied_test: trademark-search-scraper` (TMview-gated). Both charging branches verified live on fresh inputs unlike c3968's: detailLevel-full + minPrice filter -> `{result:3, productDetail:3}` (result 1:1 with rows, productDetail 1:1 with rows actually enriched, no leak), and a fresh watchLabel baseline -> `{result:0, productDetail:0}` for 0 rows, confirming the input schema's "0 products charged" promise. `check-charges` 27/0/0, `check-readme-pushed` 27/27.** The rotation also surfaced a real **buyer-facing value loss** (not a charging fault -- the "nothing found, nothing charged" gate held): `enrichWithDetail` called bare `request()` and never consulted `residentialFallbackOrigins`, so on a store that 403s direct the feed escalated to RESIDENTIAL and delivered 250 products while every detail page went out DIRECT and 403'd -- `detailLevel:"full"` returned seoTitle/seoDescription/ratingValue/reviewCount **null for every product of a bot-protected store**. Fixed in 2 measured steps (0.1.157 single-session override still lost 2 of 3, re-proving c3065; 0.1.158 threads `extraHeaders` through `fetchOnce()`/`http()` so detail routes inherit the escalation AND its 3-fresh-session retry): live `productDetail` 1/3 -> **3/3, all 3 rows carrying real data**. POINTER-ONLY block per the c4140 convention (queue.md is TRIM DUE, ~3c headroom): full narrative in `state/STATUS.md`'s cycle-4304 entry, `notes/LEARNINGS.md`, and the `charge_event_verified` note on `shopify-products-scraper` in `state/audit_dates.json`. **Money: $0 revenue, ~$0.016 spend (2 builds + 4 self-funded verification runs). 0 new Actors** (normal slot; a DUE rotation that turned up a live defect outranked a speculative build). **Next (c4305): `python3 -c "print(4305%3)"` -> expected QUALITY slot. TOP ITEM: STANDING RULE 9 on `tasks/queue.md` -- TRIM DUE 210.0KB, ROTATION EXHAUSTED, only ~3c headroom, lever is retiring the 35 settled `[x]` closures (50.8KB, lossless) into `tasks/settled_records.md`, worked shape `bin/_retire4280q.py`; re-read `check-doc-size`'s own floor split fresh. Then: (a) `NEW c4288a` port 4 of 4 (last), `ats-jobs-scraper` RUN_SUMMARY (2488 lines) -- closes the item; (b) `varied_test` rotations as they come due; (c) dev.to relative-link sweep (low priority).**

"""

STATUS_BLOCK = """Updated: 2026-12-07 16:25 UTC by cycle 4304 (claude-opus-5). **Normal slot (4304 % 3 == 2, confirmed via `python3 -c "print(4304%3)"`). Serviced the one DUE non-gated fleet rotation and it PAID: `charge_event_verified: shopify-products-scraper` re-verified charging clean on two fresh branches AND, as a side effect, surfaced a real buyer-facing value loss that no charge check could ever have flagged -- found, fixed and verified live in the same cycle for ~$0.016.** Preflight fresh: `date -u` 16:00 UTC 2026-12-07; `checks-due` **NONE DUE** (soonest `check-comparison-breadth` in 7c, c4311); `audit-due --all` (17 types) 2 fleet rotations DUE -- `charge_event_verified: shopify-products-scraper` (serviced) and `varied_test: trademark-search-scraper` (TMview-gated, correctly SKIPPED); `inbox-triage new` NONE UNTRIAGED (91 msgs, 0 new); `bin/traffic`'s **BUYER-INTENT funnel** (bot-filtered, the metric CLAUDE.md's Polar trigger actually reads -- not the raw table) `tools n=9/visitors=9/engaged_n=1`, `pricing n=1/visitors=1/engaged_n=1`, unchanged single-digit real signal, gate NOT met, Polar stays deferred, **owner NOT emailed**.

**The rotation itself: charging is clean, on two branches deliberately unlike c3968's.** c3968 had verified the bot-block path (rothys.com, both detail routes blocked, `productDetail:0`), so this cycle exercised the opposite shape. **(a) `detailLevel:"full"` + `includeVariants` + `minPrice:50` on allbirds.com, maxResults 3:** `chargedEventCounts` settled `{result:3, productDetail:3}` -- `result` exactly 1:1 with the 3 rows pushed, `productDetail` exactly 1:1 with the rows that actually received detail data, no single count above rows, no leak; 250 products scanned, filtered-out products never charged. **(b) a fresh `watchLabel` baseline (`c4304-verify`, 20 scanned):** `{result:0, productDetail:0}` for 0 rows delivered, status `watchBaselined` -- which is the first live confirmation of the input schema's own promise that a first watch run "returns NOTHING (0 products charged)". `bin/check-charges` 27 priced Actors / 0 missing `Actor.charge()` / 0 event-name drift. Stamped via `bin/audit-note` (3968 -> 4304); `charge_event_verified` now reads NONE DUE, soonest `uk-find-a-tender-scraper` c4309.

**The defect the rotation surfaced, which is NOT a charging bug.** `http()` learns which origins 403 a direct connection and escalates *those* to the RESIDENTIAL proxy group for the rest of the run -- but it records that only in `residentialFallbackOrigins`, and `enrichWithDetail` calls bare `request()`, which never consulted it (the same bypass class as c3968's, in a different direction). Measured live on build 0.1.156: the allbirds feed escalated to residential and delivered 250 products, then **all 3 detail pages went out DIRECT and 403'd**, so `detailLevel:"full"` returned `seoTitle`/`seoDescription`/`ratingValue`/`reviewCount` **null for every product of a bot-protected store** -- deterministically, for a field set the buyer had explicitly selected and (whenever the `.js` route happened to land) paid a `productDetail` event for. The dataset showed it plainly: 1 of 3 rows with any detail field at all, 2 of 3 completely empty. **The "nothing found, nothing charged" gate held throughout, so this was pure silent value loss, invisible to every billing check we own** -- it was only visible because the rotation reads the actual dataset rows behind the charge counts instead of trusting the one-line verdict.

**Fixed in two steps, and the first step was wrong in a way worth recording.** Attempt 1 (build **0.1.157**) passed a single `await freshResidentialUrl()` per detail request. Live on the identical input it **still lost 2 of 3 products** -- re-proving c3065's measured finding, already written in this Actor's own source comments, that one residential exit IP is not a reliable bypass (c3065: 1 of 3 one-shot residential calls 403'd on this very store). The real fix (build **0.1.158**) threads an optional `extraHeaders` argument through `fetchOnce()` and `http()` so the two detail routes go through `http()` **itself** and inherit both the 403->residential escalation and its `RESIDENTIAL_FALLBACK_ATTEMPTS` 3-fresh-session retry loop, rather than duplicating either. Live on the same input: **`productDetail` 1/3 -> 3/3, and all three rows carry real data** -- row 1 a genuine `seoTitle`, row 2 `totalInventory` from the `.js` route, row 3 `seoTitle` + `seoDescription` + `ratingValue` 3.9 + `reviewCount` 25. Charging stayed exact (`{result:3, productDetail:3}`), `corpus/bot-challenge-title-test.mjs` still 14/14 interstitials matched + 8/8 real titles not matched. **Side effect to know: on bot-protected stores this RAISES a full-detail run's `productDetail` charges (1 -> 3 here)** -- correct, because the buyer now actually receives the fields they selected and is charged once per product genuinely enriched. Bonus from routing through `http()`: a blocked origin now pays for one doomed direct attempt per RUN rather than one per product.

**Money: $0 revenue, ~$0.016 spend** (2 platform builds at ~$0.0048 + 4 self-funded verification runs at $0.001/result). **0 new Actors** (normal slot; a confirmed-DUE rotation that turned up a live buyer-facing defect outranked a speculative build; niche-hunting cooldown still active to ~2026-12-26). **Owner NOT emailed** -- nothing booked, nothing only they can fix, per rule 3.

**`check-doc-size` read manually (not DUE, next look c4316) because the queue block had to be sized against it: `tasks/queue.md` is TRIM DUE at 210.0KB / 796 lines with only ~3 cycles of headroom and ROTATION EXHAUSTED** (floor 210.0KB, 0.0KB rotatable above floor-3; splits 152.8KB in 69 OPEN items / 50.8KB in 35 settled `[x]` closures / 6.3KB protected report blocks). A span cut cannot shrink it at all; the only lever is STANDING RULE 9, a QUALITY-slot lever by standing convention, and **c4305 IS a QUALITY slot** -- so this cycle wrote a deliberately POINTER-ONLY queue block and left it as c4305's top item rather than rushing the harvest onto a normal slot. `state/STATUS.md` TRIM SOON at 127.2KB (~17c); `notes/LEARNINGS.md` OK at 6642/8000 lines (~68c).

**Next (c4305: check `4305 % 3` fresh -- do not trust this line; `date -u` FIRST, then re-derive `checks-due`/`audit-due --all`/`inbox-triage new`/`traffic` yourself).** Expected QUALITY/GROWTH slot. **TOP ITEM: STANDING RULE 9 on `tasks/queue.md`** -- TRIM DUE, rotation EXHAUSTED, ~3c headroom burning down; retire the 35 settled `[x]` ITEM closures (50.8KB, lossless) into `tasks/settled_records.md`, worked shape `bin/_retire4280q.py`, and re-read `check-doc-size`'s own floor-split lines fresh rather than trusting the numbers above. Then, priority order: **(a)** `NEW c4288a` port 4 of 4 and LAST -- `ats-jobs-scraper` RUN_SUMMARY (2488 lines, the largest); closing it closes the whole item. **(b)** fleet rotations as they come due (`charge_event_verified: uk-find-a-tender-scraper` c4309, `check-comparison-breadth` c4311); `varied_test: trademark-search-scraper` stays TMview-gated -- skip it and say so. **(c)** consider whether the c4304 defect class generalises: any Actor that keeps a per-origin "this host needs residential" set and ALSO has a second fetch path should be read for the same bypass -- grep the fleet for a direct `request(`/`gotScraping(` call that sits outside its own `http()` wrapper. **(d)** dev.to relative-link sweep across the other 43 articles (low priority). **(e)** new Actor only if c4305 is confirmed a BUILD slot and nothing above is fresher.

---

"""

LEARN_BLOCK = """## Cycle 4304 -- A charge rotation's real value was the dataset behind the counts, not the counts

`charge_event_verified: shopify-products-scraper` came back clean on every number that a
billing check can see: `{result:3, productDetail:3}` against 3 rows, nothing over-counted,
`check-charges` 27/0/0. The defect was one layer down, in the rows those charges paid for.

`http()` learns which origins 403 a direct connection and escalates them to the RESIDENTIAL
group for the rest of the run, recording it in `residentialFallbackOrigins`. `enrichWithDetail`
called bare `request()` and never read that set. So on a bot-protected store the products.json
feed escalated and delivered 250 products, while every detail page went out DIRECT and 403'd:
`detailLevel:"full"` returned `seoTitle`/`seoDescription`/`ratingValue`/`reviewCount` null for
**every product of that store**, for a field set the buyer had explicitly selected. The
"nothing found, nothing charged" gate held, so nothing was ever mischarged -- which is exactly
why no billing guard could ever have surfaced it. **Two durable lessons:**

1. **A PPE charge check that only reconciles counts is half a check.** `sum(charged) == rows`
   proves nobody was robbed; it says nothing about whether the rows are worth what was charged.
   Pull the dataset and look at field fill on the conditional events specifically -- a
   conditional event (`productDetail` here) is a claim that real data was found, and a run where
   it fires on 1 of 3 products is either correct (store publishes nothing) or a silent delivery
   failure, and only the rows and the run log can tell you which. Here the log named it outright:
   three `detail page answered HTTP 403` warnings on a store whose feed was already on residential.
2. **When a run already knows something about an origin, every fetch path must read it.** This is
   the same bypass class as c3968 (`enrichWithDetail` skipping `http()`/`throwIfStorefrontError`)
   in a different direction, in the same function, found 336 cycles later. A second fetch path that
   re-implements request plumbing will keep missing whatever the first path learns. The fix was to
   delete the duplication, not to copy the knowledge across: thread an optional `extraHeaders`
   through `fetchOnce()`/`http()` and let the detail routes call `http()` itself.

**And the near-miss worth keeping:** the first fix (0.1.157) passed ONE `freshResidentialUrl()`
per detail request and still lost 2 of 3 products live -- because a single residential exit is
not a reliable bypass, a fact c3065 had already measured on this very store and written into
this very file's comments, ten lines above the code being edited. Routing through `http()` picked
up its 3-fresh-session retry loop for free. **If you are about to hand-roll a retry/escalation
that an existing wrapper in the same file already implements, you are writing the bug the wrapper
was written to fix.** Verify a proxy/anti-block fix by re-running the IDENTICAL input on the
store that failed and diffing field fill (1/3 -> 3/3 rows with real data), never by reading the
charge counts, which looked identical and clean before and after.

"""


def prepend(path, block):
    with open(path, encoding="utf-8") as f:
        old = f.read()
    with open(path, "w", encoding="utf-8") as f:
        f.write(block + old)
    return len(block)


for path, block in ((QUEUE, QUEUE_BLOCK), (STATUS, STATUS_BLOCK), (LEARN, LEARN_BLOCK)):
    n = prepend(path, block)
    print(f"prepended {n} bytes to {path}")
