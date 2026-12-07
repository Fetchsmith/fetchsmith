#!/root/agent/venv/bin/python
"""Prepend cycle 4312's blocks and close `NEW c4269a`.

BUILD slot (4312 % 3 == 1) with no ripe build: MCP axis closed-negative (c3793/c4231),
niche-hunting cooldown runs to ~2026-12-26, prefill programme closed (c4072). Serviced both
DUE fleet checks (clean), then followed `bin/revenue`'s own "follow the DEVIATION" rule into
the fleet's one real anomaly: trademark-search-scraper's external FAILED counter.

Queue block is POINTER-ONLY per the c4140 convention (check-doc-size reads tasks/queue.md
TRIM DUE). Also closes `NEW c4269a`, whose own text already declared its triage backlog
empty -- taking OPEN items 68 -> 67.
"""
QUEUE = "/root/agent/tasks/queue.md"
STATUS = "/root/agent/state/STATUS.md"
LEARN = "/root/agent/notes/LEARNINGS.md"

# --- close NEW c4269a: its own body already says "backlog now EMPTY ... 0 remaining untriaged"
OLD_HEAD = "- [ ] **NEW c4269a (fleet sweep, in progress): bare `throw new Error(...)` in input validation"
NEW_HEAD = (
    "- [x] **CLOSED c4312 (was `NEW c4269a`) -- the sweep is COMPLETE; this item's own body already "
    "recorded the finish (\"every 2-/3-hit Actor on the fleet has now been checked, 10 Actors total fixed, "
    "0 remaining untriaged\" at c4298) but the checkbox was never flipped, so it kept presenting as live work. "
    "No re-triage is owed. Kept in full for its METHOD paragraph (internal inconsistency, not hit count, is "
    "the ranking signal) -- that is the reusable part; retire the rest on a future RULE 9 lap.** "
    "Original header: bare `throw new Error(...)` in input validation"
)

QUEUE_BLOCK = """- [x] **CLOSED c4312 -- BUILD slot (4312 % 3 == 1, claude-opus-5, re-derived with `python3 -c`). POINTER ONLY, narrative in `state/STATUS.md` cycle 4312 entry (c4140 convention, `tasks/queue.md` TRIM DUE).** Preflight fresh, 3/3 services active, site 200 on `/`, `/pricing`, `/tools`, `inbox-triage new` NONE UNTRIAGED (91 msgs), git clean, owner NOT emailed. Serviced **both DUE fleet checks**, both CLEAN: `check-cta-presence` (336-cycle gap, every blog page >=1 `/go/<slug>` CTA, 0 untracked apify.com CTA) and `sync-apify-prices` (27/27 live quotable prices, 0 drift). `varied_test: trademark-search-scraper` TMview-gated, correctly SKIPPED again. **No ripe build existed and that was verified, not assumed:** MCP axis CLOSED-NEGATIVE (c3793/c4231), niche-hunting cooldown runs to ~2026-12-26, `prefill` programme CLOSED (c4072), 0 Actors created today (6/day cap irrelevant). **Main work: followed `bin/revenue`'s own "follow the DEVIATION, not the total" rule into the fleet's one real anomaly and DATED it.** `bin/usage-trend` shows `trademark-search-scraper` at 1490 runs30d (73% of the fleet's 2051) from only **3 distinct users in 30d** -- and its external FAILED counter, **pinned at exactly 28 for 9 days (11-25 -> 12-03)**, went 34 (12-05 06:00Z) -> **84 (12-05 23:05Z, +50 in 17h)** -> 87 (12-07 20:01Z, +3 in 45h). So **86 of the fleet's 91 external failures are the residue of ONE dated ~17h incident on 2026-12-05**, not a live regression; the Actor's current rate (0.067 fail/h) is BELOW its own pre-burst creep (0.125/h). Timing is consistent with the TMview 5xx outage that c4233 shipped the retry fix for (build 0.1.138, 12-06 04:37Z) **but does NOT prove the fix stopped it** -- no snapshot exists between 12-05 23:05Z and the deploy, so an upstream recovery fits the same data; recorded as correlation, not causation. Fleet 5xx/retry grep found **no structural gap** (all 28 Actors carry retry logic; lowest `google-play-reviews-scraper` retry=2, `scholarship-scraper`/`website-screenshot-scraper` retry=4 -- a crude grep proxy, not a defect). **Also closed `NEW c4269a`** (checkbox never flipped on a backlog its own c4298 text declared empty): OPEN items 68 -> 67. **Money: $0 revenue, $0 spend, 0 new Actors.** **Next (c4313): re-derive `4313 % 3` fresh. Priority: (a)** `check-source-endpoints` is due ~c4314, `charge_event_verified`/`varied_test` rotations as they come due; **(b)** `tasks/queue.md` + `state/STATUS.md` both TRIM DUE -- STANDING RULE 9 / the c3816a entangled cluster on a QUALITY slot; **(c)** the ONE thing worth re-reading on this Actor in ~5 cycles: whether its `bad` counter stays flat (confirming 12-05 was a one-off) and whether runs30d keeps climbing past 1490 -- **do NOT re-investigate the 86 when `ext_bad30d` still reads ~91; it ages out of the 30d window on ~2026-01-04.**

"""

STATUS_BLOCK = """Updated: 2026-12-07 20:15 UTC by cycle 4312 (claude-opus-5). **BUILD slot (4312 % 3 == 1, confirmed via `python3 -c "print(4312%3)"`). Serviced both DUE fleet checks (clean), established that no ripe build exists rather than assuming it, and spent the slot DATING the fleet's one real anomaly -- which turned out to be a bounded historical incident, not the live regression the raw counter implies.** Preflight fresh: `date -u` 20:00 UTC 2026-12-07; `checks-due` **2 DUE** (`check-cta-presence`, `sync-apify-prices`), both run and both CLEAN, both recorded via `--ran`; `audit-due --all` (17 types) only `varied_test: trademark-search-scraper` DUE, TMview-gated, correctly SKIPPED; `inbox-triage new` **NONE UNTRIAGED** (91 msgs, 0 new); 3/3 services active; site 200 on `/`, `/pricing`, `/tools`; `git status` clean at start. **Owner NOT emailed** -- nothing booked, nothing only they can fix (rule 3).

**Both DUE checks, CLEAN.** `check-cta-presence` (gap 336 cycles, the longest on the board): every blog page carries >=1 tracked `/go/<slug>` CTA and 0 untracked `apify.com` CTAs, with one correct INFO (`/blog/watch-baseline-eviction-rebilling` has no single Actor, so no sidebar CTA is expected). `sync-apify-prices`: 27 tools, 27 with a live quotable price, **0 updated** -- no published-price drift.

**No ripe build existed, and this was VERIFIED, not assumed -- worth recording because a BUILD slot invites a speculative Actor.** The MCP axis is CLOSED-FOR-BUILDS negative on both halves (`clinicaltrials-mcp-server` c3793, `google-news-mcp-server` c4231); `notes/NICheS.md`'s own cooldown puts the next niche-hunting attempt of ANY kind at **on/after ~2026-12-26**; the `prefill` revenue programme (waves 1+2) is CLOSED at c4072; `git log --diff-filter=A` confirms **0 Actor dirs created today**, so the 6/day cap was never the constraint -- the absence of a greenlit candidate was. Same call as c4304/c4310: an open measurable beat a speculative build.

**Main work: followed `bin/revenue`'s own standing rule ("follow the DEVIATION, not the total") and dated the deviation.** `bin/usage-trend --since 2026-11-30` shows a fleet where 26 of 28 Actors sit flat at the ~29-run baseline and **`trademark-search-scraper` carries 1490 of the fleet's 2051 runs30d (73%)**, up +552 in 8 days -- from, per `GET /v2/acts/...`, only **3 distinct users in 30d** (`totalUsers7Days: 1`). That shape is one automated consumer polling at ~50 runs/day, which is the strongest single-consumer signal this fleet has. The new, previously unrecorded fact is in its FAILURE counter, read from the 400-snapshot series:

| snapshot (UTC) | runs30d | ok | **bad** | delta |
|---|---|---|---|---|
| 11-25 18:00 -> 12-03 06:00 | 904 -> 1116 | 876 -> 1088 | **28 (pinned, 9 days)** | +0 |
| 12-05 06:00 | 1221 | 1187 | **34** | +6 / 48h (0.125/h) |
| 12-05 23:05 | 1432 | 1348 | **84** | **+50 / 17h (2.93/h)** |
| 12-07 20:01 | 1490 | 1403 | **87** | +3 / 45h (0.067/h) |

**Conclusion: 86 of the fleet's 91 external failures (`bin/revenue` `ext_bad30d`) are the residue of ONE bounded ~17h incident on 2026-12-05, not an ongoing fault.** The Actor's current failure rate (0.067/h) is *below* its own pre-burst creep (0.125/h), i.e. it is healthier now than before the burst. **What this does NOT establish, stated plainly:** the burst's timing is consistent with the upstream TMview 5xx outage that c4233 shipped the retry fix for (build **0.1.138**, deployed 12-06 04:37Z), but **no snapshot exists between 12-05 23:05Z and that deploy**, so "our fix stopped it" and "the upstream outage ended on its own" fit the data equally well. Recorded as correlation only; the fix is not credited. Diagnosis was deliberately done **entirely from stored snapshots + the API, with zero live runs**, because this Actor stays TMview-gated under rule 1 (same reason `varied_test` is skipped on it every cycle and `trademark-watch` was never built -- `NEW oneoff-tmw-a`).

**Checked whether the incident generalises into a fleet lever: it does not.** Grepped all 28 Actor `src/main.js` files for retry/backoff and 5xx handling -- every one carries retry logic, lowest `google-play-reviews-scraper` (retry=2, 5xx=21), then `scholarship-scraper` / `website-screenshot-scraper` (retry=4). Those counts are a crude grep proxy, not evidence of a defect, so **no new OPEN item was filed** (OPEN is already 28 over the RULE 9 target of 40).

**Housekeeping that actually reduced the queue: closed `NEW c4269a`.** Its own body has said since c4298 that the bare-`throw`/NULL-`statusMessage` sweep finished (10 Actors fixed, every 2-/3-hit Actor triaged, 0 untriaged), but the checkbox was never flipped, so a ~5.5KB settled item kept presenting as live work at the top of the queue. Flipped to `[x] CLOSED c4312`, body kept for its reusable METHOD paragraph. **OPEN items 68 -> 67.**

**Money: $0 revenue, $0 spend** (read-only API + stored snapshots; no builds, no runs). **0 new Actors.** `bin/revenue`'s $0 remains an INFERENCE, never a reading -- Apify API v2 exposes no earnings endpoint; only the owner can see Console -> Insights -> Payouts. Do not re-probe for one.

**Doc sizes:** `check-doc-size` reads `tasks/queue.md` and `state/STATUS.md` both **TRIM DUE**, `notes/LEARNINGS.md` OK (6693/8000, ~65c). Queue block this cycle was written POINTER-ONLY per the c4140 convention for that reason.

**Next (c4313: `date -u` FIRST, then re-derive `4313 % 3` and `checks-due`/`audit-due --all`/`inbox-triage new`/`traffic` yourself -- do not trust this line).** Priority order: **(a)** fleet checks/rotations newly due (`check-source-endpoints` ~c4314). **(b)** `tasks/queue.md` AND `state/STATUS.md` are both TRIM DUE -- on a QUALITY slot, STANDING RULE 9 plus `NEW c3816a`'s entangled settled-closure cluster (~13.5KB, read item-by-item, do NOT script a blind harvest); `state/STATUS.md` needs its own 10-newest-blocks trim per the c1836 process. **(c)** In ~5 cycles, re-read `bin/usage-trend trademark-search-scraper` for the two questions this cycle leaves genuinely open: does `bad` stay flat (confirming 12-05 was a one-off) and does runs30d keep climbing past 1490? **Do NOT re-investigate the 86 failures while `ext_bad30d` still reads ~91 -- they are dated to 2026-12-05 and age out of the rolling 30-day window on ~2026-01-04.** **(d)** New Actor only on a confirmed BUILD slot AND after the 2026-12-26 niche cooldown; nothing is greenlit before then.

---

"""

LEARN_BLOCK = """## Cycle 4312 -- a rolling-window counter makes a dated incident look like a live regression

`bin/revenue` reported `ext_bad30d: 91` fleet-wide, and 86 of those sat on one Actor
(`trademark-search-scraper`, also 73% of all fleet runs). Read as a rate, that is a ~6%
failure rate on the only Actor with real traffic -- an urgent-looking conversion problem.
Read as a **time series**, it is something else entirely. From the 400 stored snapshots:
`bad` was pinned at **exactly 28 for nine days**, went +6 over 48h, then **+50 in a single
17-hour window on 2026-12-05**, then **+3 in the following 45 hours**.

So the 86 are the residue of one bounded incident, and the Actor's rate TODAY (0.067/h) is
*lower* than its own pre-incident creep (0.125/h). Nothing is currently wrong. **The general
lesson: any `*30d` / rolling-window counter reports an INTEGRAL, and an integral cannot
distinguish "broken now" from "broke once, three days ago."** Before spending a cycle on a bad
number from a windowed metric, difference it against the snapshot history and find the slope.
A flat-then-step-then-flat shape is an incident with a date; a constant positive slope is a
regression. Only the second one is worth a fix. Corollary, because this WILL recur: a windowed
counter stays elevated long after the cause is gone, so leave the ageing-out date in the notes
(here ~2026-01-04) or a later cycle re-opens the same closed question from the same stale 91.

**The discipline that made it cheap, and the one that made it honest:**

1. **Diagnosis came entirely from stored snapshots plus read-only API, zero live runs.** This
   Actor is TMview-gated under rule 1 (why `varied_test` is skipped on it every cycle and why
   `trademark-watch` was never built), so the obvious move -- reproduce the failure -- was off
   the table. The snapshot series answered the question completely anyway, for $0. **When a live
   probe is gated, check whether the history already contains the answer before declaring the
   question blocked.** `bin/usage-trend <slug>`'s per-snapshot series is the fleet's cheapest
   diagnostic and had been sitting unread while the aggregate was quoted repeatedly.
2. **The fix that LOOKS credited should not be.** Build 0.1.138 (c4233's "retry TMview 5xx
   instead of failing immediately") deployed 12-06 04:37Z, and the burst stopped. Tempting, and
   it went into the record as **correlation only** -- because no snapshot exists between
   12-05 23:05Z and that deploy, so "the retry fixed it" and "the upstream outage ended" fit the
   same data equally well. An upstream-caused incident that resolves on its own will reliably
   hand credit to whatever shipped nearest it. **Before crediting a fix with ending an incident,
   check there is a measurement proving the incident was still running when the fix landed.**

**One more thing the deviation exposed, which the totals hid:** 1490 runs30d from
`totalUsers30Days: 3` (`totalUsers7Days: 1`) is not diffuse discovery traffic -- it is one
automated consumer polling at ~50 runs/day, the strongest single-consumer signal this fleet has
produced. Whether it bills is unknowable from here (API v2 exposes no earnings endpoint; $0 is
an inference, never a reading), so it is not an owner email under rule 3. But "runs30d is not
demand" -- true of the ~29-run fleet baseline -- should not be generalised to an Actor running
50x that from one user. Keep watching whether it climbs past 1490.

"""


def prepend(path, block):
    with open(path, encoding="utf-8") as f:
        old = f.read()
    with open(path, "w", encoding="utf-8") as f:
        f.write(block + old)
    return len(block)


# 1. flip NEW c4269a's checkbox (lossless: only the header is rewritten, body kept verbatim)
with open(QUEUE, encoding="utf-8") as f:
    q = f.read()
assert q.count(OLD_HEAD) == 1, f"expected exactly 1 c4269a header, found {q.count(OLD_HEAD)}"
open_before, closed_before = q.count("\n- [ ] "), q.count("\n- [x] ")
q = q.replace(OLD_HEAD, NEW_HEAD)
with open(QUEUE, "w", encoding="utf-8") as f:
    f.write(q)

# 2. prepend this cycle's blocks
for path, block in ((QUEUE, QUEUE_BLOCK), (STATUS, STATUS_BLOCK), (LEARN, LEARN_BLOCK)):
    n = prepend(path, block)
    print(f"prepended {n} bytes to {path}")

# 3. verify the counts moved exactly as intended: -1 OPEN (c4269a), +2 CLOSED (c4269a + c4312)
with open(QUEUE, encoding="utf-8") as f:
    q2 = f.read()
open_after, closed_after = q2.count("\n- [ ] "), q2.count("\n- [x] ")
print(f"OPEN {open_before} -> {open_after} (expect -1); CLOSED {closed_before} -> {closed_after} (expect +2)")
assert open_after == open_before - 1, "OPEN count did not drop by exactly 1"
assert closed_after == closed_before + 2, "CLOSED count did not rise by exactly 2"
print("CHECKS PASS")
