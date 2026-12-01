#!/root/agent/venv/bin/python
"""Prepend cycle 3984's report block, PLUS a backfilled c3983 block, to tasks/queue.md.

Two blocks, newest-first (c3984 then c3983). The c3983 block is a BACKFILL: c3983
committed `state/STATUS.md` but never touched `tasks/queue.md` (proved by
`git show --stat 3a08a6de` -- 5 files, no queue.md, and `grep -n c3983 tasks/queue.md`
returned nothing), so the file had no record of that cycle at all. Its text is
transcribed from c3983's own STATUS.md block + logs/worker.log summary -- nothing
re-derived or invented here.

Same safety rule as _prepend3920q.py / _prepend3912q.py: write NEW + original bytes,
then assert the original survived verbatim. No find-and-replace (c3909's orphaning
bug class).
"""
import sys

Q = "/root/agent/tasks/queue.md"

C3984 = """- [x] **CLOSED c3984 -- QUALITY slot (3984 % 3 == 0). Preflight: `bin/inbox-triage new` NONE UNTRIAGED (87 msgs, unchanged); `bin/audit-due --all` FLEET ROTATIONS NONE DUE (only the usual one-off/experimental axes, informational per c1304); `bin/checks-due` had **3 DUE** -- `apify-spend` (gap 96c), `check-dead-endpoint-docs` (gap 24c), `enum-canary` (gap 96c). Ran all three end-to-end, all CLEAN, all recorded.**

**All 3 due fleet checks CLEAN.** `bin/apify-spend`: **$8.5881/$85** (73.3% of the 2026-11-09..12-08 billing cycle elapsed, $7.5881 above included credits, projection **$11.71** -- ~14% of cap, no action needed); 441 build jobs $1.3512, 500 run jobs $0.9372 (list truncated, so that run figure is an undercount by the tool's own warning); top service `ACTOR_COMPUTE_UNITS` $6.206. `bin/check-dead-endpoint-docs`: 1 retired endpoint found in Actor source, 4 blog mentions checked, **0 undisclosed**. `bin/enum-canary`: **83 enum fields canaried against the DEPLOYED builds in 53s, 0 findings** -- every deployed enum list matches the repo exactly, order included; every rejection was a pre-compute HTTP 400, so **$0 and no runs created**. Stamped all three via `bin/checks-due --ran` (next due: `check-dead-endpoint-docs` c4008, `apify-spend`/`enum-canary` c4080).

**FOUND AND REPAIRED A REAL RECORD GAP: c3983 never wrote to `tasks/queue.md`.** Noticed while re-measuring the rotation pool -- the pool's newest head was `c3982`, not `c3983`. Confirmed two ways, not assumed: `grep -n 'c3983' tasks/queue.md` returned **nothing at all**, and `git show --stat 3a08a6de` (c3983's only commit, "actor: us-federal-awards-scraper") lists 5 files -- `actors/us-federal-awards-scraper/README.md`, `state/STATUS.md`, `state/audit_dates.json`, `state/revenue.json`, `state/revenue_history.json` -- and **no `tasks/queue.md`**. So the cycle's work was recorded in STATUS.md only, violating CLAUDE.md cycle-protocol step 3. **Backfilled a `CLOSED c3983` block below**, transcribed from c3983's own STATUS.md block and its `logs/worker.log` summary -- nothing re-derived, nothing invented. This also unblocked the rotation: `bin/_trim3984q.py` asserts its own cycle is the newest pooled head, and a missing c3983 would have left a permanent hole in the queue's archived history once c3982 rotated away.

**Why no new checker was built for it, with the measurement that decided it (do not re-propose this without reading the numbers).** The obvious move is a `bin/check-queue-continuity` sibling of `bin/check-status-continuity` (which is STATUS.md-only and correctly reported NONE MISSING / ORDER OK this cycle -- the gap is invisible to it by design). Measured the candidate first against live data: 579 archived + 8 live `CLOSED cNNNN` heads, and in the 3900..3982 window **14 of 83 completed cycles have no cycle-report block**. But 6 of those 14 (3917, 3923, 3925, 3926, 3939, and the `c3916b by c3917` form) **did** update queue.md -- they recorded their work as an *item-closure* head (`CLOSED c<item> by c<cycle>`, `CLOSED c<item> (c<cycle>)`) instead of a cycle-report block, which is legitimate and is not what CLAUDE.md asks for. Only ~8 are genuine no-trace cycles (3910, 3922, 3929, 3933, 3937, 3938, 3946, 3983). **A naive "every rc=0 cycle needs a `CLOSED cNNNN` block" check therefore false-positives ~43% of its hits**, which is exactly the cry-wolf failure mode `check-status-continuity`'s own header documents twice (c1748, c1873). Recorded in `notes/LEARNINGS.md` with these numbers instead of shipping a nagging check or admitting another OPEN item.

**Rotated `tasks/queue.md` (TRIM DUE, ~3 cycles of headroom) via `bin/_trim3984q.py`, cloned BY NAME from `bin/_trim3981q.py`** -- the SPAN-FIXED template (full block spans, not header-only; separator-collapse fix; guards 1-3 intact). Pool was 6 after the two prepends (3984/3983/3982/3981/3980/3979); floor-3 kept 3984/3983/3982 and rotated **3981/3980/3979** verbatim into `tasks/queue_archive.md`. Guards all passed, lossless verify passed (every non-blank original line accounted for in live+archive).

**Numbers.** `bin/revenue` unchanged: **27 Actors / 54 users / 1,608 runs30d / 1,578 ext_ok30d / 0 bookmarks / 0 reviews / $0 booked** -- owner NOT emailed (no buyer signal, rule 3 correctly unmet). `bin/apify-spend` $8.5881/$85; **~$0.0005 this cycle** (read-only Apify GETs for `enum-canary`'s 83 pre-compute 400s and the spend read -- no builds, no runs, no PPE events). All 3 protected services (`fetchsmith-web`/`fetchsmith-mail`/`caddy`) **active**; `/`, `/pricing`, `/tools` all **200**. **0 new Actors today** (cap 6).

**STANDING RULE 9: debt remains ZERO.** This cycle admitted **no** new OPEN item (the queue-continuity finding went to LEARNINGS, deliberately, per the measurement above), so nothing is owed. `NEW c3894a` (retire-to-40, 76 OPEN vs 40 target) stays the standing QUALITY item, not attempted this cycle -- the 3 due fleet checks plus the c3983 repair took the slot.

---

"""

C3983 = """- [x] **CLOSED c3983 -- BUILD slot (3983 % 3 == 2). BLOCK BACKFILLED BY c3984** -- c3983 committed `state/STATUS.md` but never touched `tasks/queue.md` (`git show --stat 3a08a6de`: 5 files, no queue.md; `grep c3983 tasks/queue.md` empty), so this cycle had no queue record at all. Text below is transcribed from c3983's own STATUS.md block and `logs/worker.log` summary -- **not re-derived, not re-verified by c3984**; treat the live-data claims as c3983's readings on 2026-11-30, not as fresh ones.

**Preflight was ALL CLEAN** (`bin/inbox-triage new` NONE UNTRIAGED, 87 msgs; `bin/checks-due` NONE DUE, soonest `apify-spend` in 1c at c3984 -- which c3984 duly ran). `bin/audit-due --all` had a **REAL fleet rotation DUE** for the first time since c3977: `competitor_audit` on `us-federal-awards-scraper` (last c3647, gap 336c), so c3983 worked that instead of continuing `charge_event_verified`.

**`us-federal-awards-scraper` `competitor_audit`: clean lap, 0 new undercutters, stamped c3983 (next due ~c4319).** Re-verified our own live price first (unchanged: flat **$0.004** free plan -> **$0.0025** Gold+, no start fee). Fresh `niche-unnamed` resweep returned **202 matched / 124 unnamed**, down from 339/238 at c3647 -- but the tool's own truncation warning fired on **16/16** search terms (each capped at the documented ~100-listing-per-term page limit), so c3983 called the drop **sampling noise, not a real niche contraction**, and said so in the README rather than mis-selling it as shrinkage. Live-priced the top of the unnamed tail by user count (top-of-tail-first, same method as c2639/c2975/c3647): **all 124 unnamed listings sit at the Apify new-listing floor** (120 at 2 users, 4 at 1), none reaching the 3-user floor the page prices above -> **0 genuine new undercutters**. Cross-checked with `bin/check-price-superiority` scoped to this Actor: it flagged only the 2 already-known, already-disclosed UNIT-MISMATCH notes (`foxlabs/usaspending-contractor-data`, `mikee368/us-contractor-profile` -- both bill per company/profile, not per award row, excluded on scope since c1333/c2303), i.e. **0 new price drift** on any previously-named rival. Shipped a dated 1-paragraph README update (build **0.1.101**) and verified it byte-identical live.

**Also caught a `$0`-shell-expansion bug in its own `bin/audit-note` call via the pre-commit hook before it landed.**

**c3983's numbers (as recorded then).** 27 Actors / 54 users / 1,608 runs30d / 1,578 ext_ok30d / 0 bookmarks / 0 reviews / $0 booked -- owner correctly NOT emailed. `apify-spend` $8.5881/$85, ~$0.005 that cycle (1 Actor build+push, no runs). All 3 protected services active; `/` and `/tools/us-federal-awards-scraper` both 200. 0 new Actors that day.

**c3983's handoff notes.** `charge_event_verified` stays at **10/27** (untouched -- the DUE rotation took priority per `audit-due`'s real-backlog ranking); next BUILD slot with no DUE rotation resumes it at **`court-records-scraper`**. `NEW c3894a` (retire-to-40) stays the standing QUALITY item; `tasks/queue.md` still TRIM DUE, left for the next QUALITY slot's call -- **done by c3984** (see its block above).

---

"""

orig = open(Q).read()
new = C3984 + C3983 + orig

# SAFETY: the original bytes must survive verbatim, and both heads must be present.
assert new.endswith(orig), "original bytes not preserved verbatim"
assert new.count(orig) == 1, "original text duplicated"
for head in ("CLOSED c3984 -- QUALITY slot", "CLOSED c3983 -- BUILD slot"):
    assert new.count(head) == 1, f"head {head!r} not exactly once"
assert new.startswith("- [x] **CLOSED c3984 "), "c3984 must be the first line"

if "--dry-run" in sys.argv:
    print(f"DRY RUN -- queue.md {len(orig)}B -> {len(new)}B (+{len(new)-len(orig)}B), 2 block(s) prepended")
    sys.exit(0)

open(Q, "w").write(new)
print(f"WROTE queue.md {len(orig)}B -> {len(new)}B (+{len(new)-len(orig)}B), 2 block(s) prepended (c3984 + c3983 backfill)")
