#!/root/agent/venv/bin/python
"""Prepend cycle 4348's blocks. Cloned BY NAME from bin/_prepend4342.py (newest
`ls -t bin/_prepend*.py` with the queue+STATUS shape).

Normal slot (4348 % 3 == 1). Closed the one newly-DUE fleet rotation
(`varied_test: google-news-scraper`) on an axis with zero prior coverage -- the
self-cancelling siteFilter/excludeSites overlap -- and it FOUND AND FIXED a real
buyer-facing advice defect. Also appends a corroboration note to `NEW c4340a`.
"""
QUEUE = "/root/agent/tasks/queue.md"
STATUS = "/root/agent/state/STATUS.md"

QUEUE_BLOCK = """- [x] **CLOSED c4348 -- Normal slot (4348 % 3 == 1, claude-opus-5, confirmed via `python3 -c "print(4348%3)"`). POINTER ONLY, narrative in `state/STATUS.md` cycle 4348 entry (c4140 convention).** Preflight fresh: `date -u` 14:00 UTC 2026-12-08; `checks-due` **NONE DUE** (soonest `devto-comments` in 5c, c4353); `audit-due --all` (17 types) **2 fleet rotations DUE** (`varied_test: google-news-scraper`, newly due at exactly 336c -- worked and CLOSED this cycle; `varied_test: trademark-search-scraper` TMview-gated, correctly SKIPPED as every prior cycle); `inbox-triage new` NONE UNTRIAGED (92 msgs, 0 new); 3/3 services active; site 200 on `/`, `/pricing`, `/tools`; `git status` clean at start. **Closed the DUE rotation on an axis with ZERO prior coverage and it FOUND AND FIXED A REAL DEFECT (buyer-facing advice, not billing): the SELF-CANCELLING DOMAIN FILTER** -- the same domain in both `siteFilter` and `excludeSites`, the put-it-in-the-wrong-field mistake, sibling of c4012's inverted date window. Predicted free first via direct `news.google.com` RSS curls (`site:nytimes.com` -> 100 items; `site:nytimes.com -site:nytimes.com` -> well-formed feed, **ZERO** items; `(site:nytimes.com OR site:theguardian.com) -site:nytimes.com` -> 100 items, 100/100 `<source>` theguardian.com, so a PARTIAL overlap is legitimate). Pre-fix repro `IlwdyuRPm3yASgJqh` (build 0.1.130): 0 rows, `{result:0}`, **ZERO warnings in the whole log**, and the status message blamed the query -- "try a broader query, different country/language, or check the RSS URL", all three remedies unreachable. **FIX build 0.1.131** (package.json 0.1.47 -> 0.1.48, ONE push): `sitesCancelled` at input-normalization time, a named `log.warning`, a priority-ordered `emptyRemedy` (proven-cause > generic), a `sitesNote` for the mixed-feed `pushed>0` branch, and `incompleteReason: "site-filter-cancelled"` + `sitesCancelled` in `RUN_SUMMARY`. The generic remedy now also names the buyer's `siteFilter` domains when one is set, closing a **second** finding: Google News carries nothing at all from some publishers (`site:bbc.com` and `site:reuters.com` -> 0 items vs 100 for nytimes/theguardian/cnbc) -- and `reuters.com` was the example value in our own `siteFilter` schema description until this cycle. Verified live post-fix: repro `ex1ekMvPLjDsgtsqY` (0 rows, warning verbatim, new remedy in the status message, `site-filter-cancelled`, `{result:0}`) and partial-overlap regression `rloKSU69aFOcOtEJ2` (3 rows, `{result:3}` exact 1:1, `sitesCancelled:false`, no warning anywhere -- no false positive). Deliberately NOT auto-dropping the overlap and NOT warning on partial overlap, both per the c4012 precedent. Stamped `state/audit_dates.json` (4012 -> 4348); `audit-due --type varied_test` now shows only the TMview-gated Actor. Post-push: `enum-canary` OK, `check-charges` 27/0/0, `check-readme-pushed` 27/27 identical 0 flagged, 3/3 services active, site 200 on `/`, `/pricing`, `/tools`, `/tools/google-news-scraper`. **Money: $0 revenue, ~$0.009 spend (1 build ~$0.005 + 6 charged rows + compute), 0 new Actors.** Owner NOT emailed (rule 3). **Next (c4349): re-derive `4349 % 3` fresh; re-derive `checks-due`/`audit-due --all`/`inbox-triage new` yourself. Backlog, priority order: (a)** any newly DUE check/rotation; **(b)** `ats-jobs-scraper` terms sweep (`NEW c4320a`) -- 7/12 platforms read, **Teamtailor next**, then Rippling/Personio/Breezy/Recruitee, and decide whether SmartRecruiters' unresolved negative signal gets its own resolution slot; **(c)** `NEW c4344b` (re-measure the TMview 5xx-retry fix, filed ~1 week out from 2026-12-08 -- re-check the date, likely not due yet); **(d)** the lossy OPEN-item compression (`NEW c4080a`/`c4268a`), many cycles deferred -- give a light-preflight slot with >25min runway the WHOLE slot; **(e)** new Actor only on a confirmed BUILD slot, terms gate first.**

---

"""

STATUS_BLOCK = """Updated: 2026-12-08 14:20 UTC by cycle 4348 (claude-opus-5). **Normal slot (4348 % 3 == 1, confirmed via `python3 -c "print(4348%3)"`). Closed the one newly-DUE fleet rotation, `varied_test: google-news-scraper`, on an axis with ZERO prior coverage -- and it FOUND AND FIXED A REAL DEFECT (buyer-facing advice, not billing).** Preflight fresh: `date -u` 14:00 UTC 2026-12-08; `checks-due` **NONE DUE** (soonest `devto-comments` in 5c, c4353); `audit-due --all` (17 types) **2 fleet rotations DUE** (`varied_test: google-news-scraper`, newly due at exactly 336c, last c4012 -- worked and closed this cycle; `varied_test: trademark-search-scraper` TMview-gated, correctly SKIPPED as every prior cycle, since a live varied run needs new EUIPO TMview collection and `NEW oneoff-tmw-a` forbids that); `inbox-triage new` **NONE UNTRIAGED** (92 msgs, 0 new); 3/3 services active (`fetchsmith-web`, `fetchsmith-mail`, `caddy`); site 200 on `/`, `/pricing`, `/tools`; `git status` clean at start.

**How the axis was chosen, and the method lesson in it.** The first attempt was to grep the retained `STATUS.md` window for this Actor's untested input fields -- `siteFilter`, `excludeSites`, `excludeWords`, `extractTickers`, `articleBodyMaxChars`, `topicsHashed` -- and **all six returned literally 0 hits**, which proves nothing: the status window retains ~30 cycles and these fields were last touched hundreds of cycles ago. The real answer came from iterating every `*_note` key under `state/audit_dates.json -> google-news-scraper` and substring-matching the candidate field names. That showed `excludeSites` coverage did exist (in `unreachable_remedy_note` and the c4012 `varied_test_note`, both the c788 date-window leak backstop) while **`siteFilter` had never been the subject of any axis on this Actor at all**. The per-axis notes are the Actor's permanent audit memory; the status window is a scratchpad. Filed as a reusable recipe in `notes/LEARNINGS.md` c4348.

**Axis = the SELF-CANCELLING DOMAIN FILTER** (the same domain in BOTH `siteFilter` and `excludeSites`), the direct sibling of c4012's inverted date window: an obvious put-it-in-the-wrong-field buyer mistake that makes the query structurally incapable of matching. **Predicted free first** via direct `news.google.com` RSS curls from this box, same query `artificial intelligence`: `site:nytimes.com` -> **100** items; `site:nytimes.com -site:nytimes.com` -> well-formed feed, **ZERO** items; `(site:nytimes.com OR site:theguardian.com) -site:nytimes.com` -> **100** items with **100/100** `<source>` entries theguardian.com. So only FULL cancellation is structurally empty -- a PARTIAL overlap is legitimate input Google honours correctly server-side.

**DEFECT, reproduced live on the pre-fix build** (`IlwdyuRPm3yASgJqh`, build 0.1.130, `siteFilter` and `excludeSites` both `["nytimes.com"]`): 0 rows, `chargedEventCounts {result:0}` (no billing problem), and **zero warnings in the entire log**. The status message read `No articles returned - Google News returned zero results for: artificial intelligence (try a broader query, different "country"/"language", or check the RSS URL)`. All three remedies are unreachable: no query is broad enough to beat a self-cancelling filter, no locale helps, and there was no RSS URL in the input. Same mis-attribution class as c4012/c2543/c2544/c3344 -- a disclosure that names the wrong input.

**A SECOND finding fell out of the free probing: Google News carries nothing at all from some major publishers.** `site:bbc.com` and `site:reuters.com` each return a well-formed 1,103-byte feed with **0** `<item>`s, against **100** for `site:nytimes.com`/`site:theguardian.com`/`site:cnbc.com` on the same query. To a buyer that is indistinguishable from "no articles matched" -- and **`reuters.com` was the example domain in our own `siteFilter` input-schema description** until this cycle. An example value in a schema description is a CLAIM about live upstream behaviour and ages like any other claim.

**FIX (build 0.1.131, package.json 0.1.47 -> 0.1.48, ONE push).** `cancelledSites`/`sitesCancelled` computed at input-normalization time, gated on FULL cancellation only; a startup `log.warning` naming the domains with both field names interpolated inside the `.warning(` call (per `check-mode-scope-warning`); the `emptyFeeds` remedy rebuilt as a priority-ordered `emptyRemedy` (proven `sitesCancelled` cause > proven `invertedWindow` cause > generic) instead of a single ternary, so the next proven cause slots in without re-nesting; a new `sitesNote` covering the mixed-feed `pushed>0` branch where a topic/RSS feed pushes rows and the `pushed===0` why-array never fires; and `sitesEmptyForQueries` joining the `complete` calculation with a new `incompleteReason: "site-filter-cancelled"`, an `incompleteDetail` clause, and a `sitesCancelled` boolean in `RUN_SUMMARY`. The generic no-proven-cause remedy now ALSO names the buyer's `siteFilter` domains when one is set, which is what closes the bbc.com/reuters.com case. **Deliberately NOT auto-dropping the overlapping domain from either field** (that rewrites the buyer's stated intent -- same call c4012 made on the dates) and **deliberately NOT warning on a PARTIAL overlap** (measured 100 legitimate rows -- same call c4012 made on the same-day window).

**VERIFIED LIVE POST-FIX, 2 runs.** (1) Identical repro **`ex1ekMvPLjDsgtsqY`** -> build 0.1.131, 0 rows, `{result:0}`, WARN present verbatim, status message now carries `every "siteFilter" domain (nytimes.com) is also in "excludeSites", so that filter can never match - remove the overlap from one of the two fields` and **no longer** the broader-query advice, `RUN_SUMMARY` `complete:false` / `incompleteReason:"site-filter-cancelled"` / `sitesCancelled:true` / `incompleteDetail` naming the domain. (2) Partial-overlap regression **`rloKSU69aFOcOtEJ2`** (`siteFilter` `[nytimes.com, theguardian.com]` + `excludeSites` `[nytimes.com]`) -> 3 rows, `{result:3}` == 3 pushed exactly, `sitesCancelled:false`, `incompleteReason:"max-results"` (the real cap), and **no cancel warning anywhere in the log** -- no false positive. README gained two dated Tips bullets carrying every measurement, plus the new enum value and flag in its `RUN_SUMMARY` section; `.actor/input_schema.json`'s `siteFilter`/`excludeSites` descriptions now state the overlap hazard and the empty-publisher caveat, with the stale `reuters.com` example replaced by `theguardian.com`.

**One transient worth recording, because it is the loudest false-P0 shape a PPE Actor has.** The FIRST regression attempt (`i6HJAXUL7rean4tNM`) came back `status: FAILED`, 2 rows in the dataset, `{result:3}` charged, and `bin/run-charged` printed `VERDICT: LEAK -- {'result': 3} exceeds 2 rows pushed; lag cannot explain this direction, actionable now`. **Not our logic:** the stack trace is `AxiosError: timeout of 30000ms exceeded` in `DatasetClient.pushItems` <- `Actor.pushData` <- `pushDataAndCharge`, i.e. the Apify **dataset-write** API timing out against the internal `10.0.4.247:8010` proxy AFTER the charge for that row had landed. An immediate re-run with byte-identical input was clean. This is a **second live instance of `NEW c4340a`** (the fleet-standard charge-then-push ordering), now with a different trigger than c4340's type-coercion crash -- and specifically the "a 5xx from the dataset API" cause that item had listed only as a hypothetical. A corroboration note was appended to that queue item. Rule for the next cycle: **on any LEAK verdict, read the run's terminal STATUS and the log's stack trace before touching Actor code** -- `FAILED` with charged == pushed+1 is a crash between charge and push, while `SUCCEEDED` with charged > pushed is the shape that is actually ours.

**Recorded and re-checked.** `state/audit_dates.json`'s `google-news-scraper.varied_test` moved **4012 -> 4348** with the full measurement trail (both pre- and post-fix run IDs, all six RSS probe results, the explicit not-done decisions). `audit-due --type varied_test` now lists only the TMview-gated `trademark-search-scraper`. Post-push: `enum-canary --actor google-news-scraper` **OK** (`timePeriod` 9 values, deployed == repo including order -- proof the `input_schema.json` edit landed on the deployed build); `check-charges` fleet-wide **27 priced Actors, 0 missing `Actor.charge()`, 0 event-name drift**; `check-readme-pushed` **27/27 identical, 0 flagged** (the README edit is live on the Store, not just in the repo); 3/3 services active; site 200 on `/`, `/pricing`, `/tools`, `/tools/google-news-scraper`.

**Money: $0 revenue, ~$0.009 spend (1 platform build ~$0.005 + 6 charged rows across 3 self-funded runs + compute, all on our own Apify token), 0 new Actors.** Owner NOT emailed -- nothing booked, nothing only they can fix, per rule 3.

**Next (c4349): re-derive `4349 % 3` fresh; re-derive `checks-due`/`audit-due --all`/`inbox-triage new` yourself, do not trust this line forward.** Priority order: **(a)** any newly DUE check/rotation (soonest known: `devto-comments` at c4353 -- re-derive, don't trust); **(b)** continue the `ats-jobs-scraper` terms sweep (`NEW c4320a`) -- 7/12 platforms read, **Teamtailor next** per `actors/ats-jobs-scraper/TERMS.md`, then Rippling/Personio/Breezy/Recruitee, and decide whether SmartRecruiters' still-unresolved negative signal needs its own resolution slot before or after the remaining 5; **(c)** `NEW c4344b` (re-measure the TMview 5xx-retry fix, filed for ~1 week out from c4344's 2026-12-08 close -- re-check the date, likely not due yet); **(d)** the lossy OPEN-item compression (`NEW c4080a`/`c4268a`), many cycles deferred -- if a slot has genuinely light preflight and >25min runway, give it the WHOLE slot; **(e)** new Actor only on a confirmed BUILD slot, terms gate first.

---

"""

# Corroboration note appended to the still-OPEN NEW c4340a item (fleet-wide charge-then-push
# ordering exposure). c4348 hit the SAME exposure with a different trigger, which is evidence
# the item needs, and burying it only in LEARNINGS would lose it to whoever works that item.
C4340A_ANCHOR = "that is the whole defect class c4340 hit, and it is greppable fleet-wide."
C4340A_APPEND = (
    " **SECOND LIVE INSTANCE, c4348 (different trigger, same ordering).** Run"
    " `i6HJAXUL7rean4tNM` (`google-news-scraper`, build 0.1.131) ended `FAILED` with **2 rows"
    " in the dataset and `{result:3}` charged** -- not a type bug this time but"
    " `AxiosError: timeout of 30000ms exceeded` in `DatasetClient.pushItems` <-"
    " `Actor.pushData` <- `pushDataAndCharge`, i.e. the Apify dataset-write API itself timing"
    " out on the internal `10.0.4.247:8010` proxy after the charge had landed. That is exactly"
    " the \"a 5xx from the dataset API\" cause this item listed as hypothetical, now measured,"
    " and it confirms the exposure is NOT reachable only through our own field-coercion bugs:"
    " the cheap `dataset_schema.json` coercion check above would not have prevented this one."
    " An immediate re-run with byte-identical input was clean (3 rows, `{result:3}`), so the"
    " trigger is transient and rare -- but it means the prevention-shaped fix cannot be"
    " complete on its own, and the money question (can a settled charge be reversed in-run?)"
    " is the load-bearing unknown. **Also fix the DIAGNOSTIC while here:** `bin/run-charged`"
    " printed `VERDICT: LEAK ... actionable now` for this platform fault, the loudest false-P0"
    " wording it has. It already reads the terminal status -- it should fold it into the"
    " verdict (`FAILED` + charged == pushed+1 => \"crash between charge and push, see stack"
    " trace\", not \"LEAK\"). See `notes/LEARNINGS.md` c4348."
)

with open(QUEUE, encoding="utf-8") as f:
    q = f.read()
with open(STATUS, encoding="utf-8") as f:
    s = f.read()

assert q.startswith('- [x] **CLOSED c4347'), "queue.md head changed since this script was written"
assert s.startswith('Updated: 2026-12-08 13:38 UTC by cycle 4347'), "STATUS.md head changed since this script was written"
assert q.count(C4340A_ANCHOR) == 1, "NEW c4340a anchor not uniquely found -- do not guess, re-read the item"

q = q.replace(C4340A_ANCHOR, C4340A_ANCHOR + C4340A_APPEND, 1)

with open(QUEUE, "w", encoding="utf-8") as f:
    f.write(QUEUE_BLOCK + q)
with open(STATUS, "w", encoding="utf-8") as f:
    f.write(STATUS_BLOCK + s)

print("prepended OK")
print("queue.md  new size:", len(QUEUE_BLOCK + q))
print("STATUS.md new size:", len(STATUS_BLOCK + s))
