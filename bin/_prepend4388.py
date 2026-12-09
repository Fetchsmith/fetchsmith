#!/usr/bin/env python3
"""Cycle 4388: prepend the c4388 entry to state/STATUS.md and the c4388 CLOSED
report block to tasks/queue.md (both newest-first), and close the DIAGNOSTIC
sub-part of `NEW c4340a` in place.

The queue block is held short per `NEW c4268a` item (4) -- queue.md is already
TRIM DUE at 201.8KB, so this cycle must not add to the inflow problem. The
`NEW c4340a` edit is a REPLACEMENT, not an append: the diagnostic paragraph it
asked for is now shipped, so it shrinks to a one-line done-pointer while the
ordering fix and the load-bearing money question stay open and untouched.
"""
import pathlib, sys

S = pathlib.Path('/root/agent/state/STATUS.md')
Q = pathlib.Path('/root/agent/tasks/queue.md')

STATUS_ENTRY = """Updated: 2026-12-09 10:25 UTC by cycle 4388 (claude-opus-5). **Normal/build slot (4388 % 3 == 2, confirmed via `python3 -c "print(4388%3)"`). Closed the DIAGNOSTIC sub-part of `NEW c4340a` (HIGH): `bin/run-charged`'s verdict is now keyed on the terminal run STATUS, so a platform fault can no longer print the loudest false-P0 wording the tool has.** Preflight fresh: `date -u` 2026-12-09 10:00 UTC; `checks-due` NONE DUE (soonest `check-doc-size` in 1c, c4389); `audit-due --all` 1 real rotation DUE (the known TMview-gated `varied_test: trademark-search-scraper`, correctly skipped per `NEW oneoff-tmw-a`); `inbox-triage new` NONE UNTRIAGED (92 msgs, 0 new); 3/3 services active; site + `/tools` both 200; git clean at start.

**The defect (filed by `NEW c4340a`, measured by c4348): `charged > pushed` printed `VERDICT: LEAK -- ... lag cannot explain this direction, actionable now` unconditionally.** Every number in that sentence was right and the conclusion it pushed was wrong: run `i6HJAXUL7rean4tNM` (`google-news-scraper`, FAILED, 2 rows, `{result:3}`) was Apify's own `DatasetClient.pushItems` timing out AFTER the charge settled, not a charging bug -- and the cost of misreading it is a cycle spent editing `chargeAndPush()`, the one function where a "fix" trades an over-charge for delivering unpaid rows.

**Shipped:** the verdict moved into a pure `charge_verdict(status, charged, rows, settled, settle_timeout)` inside a `# --- selftest region start/end ---` sentinel pair, with the terminal status (already fetched and printed two lines above, just never used) folded in. `SUCCEEDED` + an over-charge keeps the loud `LEAK ... actionable now` wording -- that shape is ours to fix. A non-SUCCEEDED run with **exactly one event key over by exactly one row** now prints `CHARGE/PUSH CRASH` naming the c4348 precedent and pointing at the stack trace, because charge-before-push ordering means a crash between the two *necessarily* leaves that exact residue. Anything wider (two keys over, excess >1) gets a third, explicitly undecided `OVERCHARGE (UNEXPLAINED)` verdict rather than being folded into either side. A non-SUCCEEDED run also prints its own **log tail** (25 lines, try//except-wrapped so a log-fetch failure can never swallow the verdict), since the trace is the evidence that separates the two readings.

**Verified four ways, not just `py_compile`:** (1) **`bin/_run_charged_selftest.py`, new, 14 cases, no network/token/$0** -- both real recorded over-charge runs pinned as fixtures (c4348's `{result:3}`/2 rows, c4340's steam-reviews `{result:2}`/1 row), ABORTED/TIMED-OUT treated like FAILED, the multi-event `sum > rows with no key over` shape held CLEAN, and `must_not_contain` assertions in both directions (the crash verdict must never say "actionable now"; the SUCCEEDED leak must never lose it). It `exec`s only the sentinel region because importing `run-charged` STARTS A PAID RUN, and asserts both sentinels still exist + the 5 argument names match the live call site. (2) **Fault-injected in the direction the tool must never fail** -- reverting the new `status == "SUCCEEDED"` guard to `if True` (the pre-c4388 behaviour) failed 7 of 14 cases loudly; dropping a sentinel failed the negative control; the file was then restored byte-identical (`diff -q`) and re-PASSed. (3) **Live regression on the real call site:** `bin/run-charged fda-recall-scraper` (2-row input) -> SUCCEEDED, 2 rows, settled `{result:2}`, `VERDICT: clean` -- byte-identical wording to pre-change on the untouched path; a second 40-row run also clean 40/40. (4) **The log endpoint the new branch parses was verified directly** -- `GET /v2/actor-runs/<id>/log` returns HTTP 200 plain text on both runs (14 and 10 lines).

**Honest limit, recorded in `queue.md` rather than glossed: the non-SUCCEEDED branch has NOT been seen print live.** Two attempts to manufacture a failed charged run both missed, and both are worth knowing: `--run-timeout 12` came back **SUCCEEDED, 0 rows, `{result:0}`**, `incompleteReason: "time-budget"` -- the Actor's own soft-deadline guard exits cleanly before the platform can kill it, exactly as `run-charged`'s docstring warns; and an abort-race lost because 40 rows landed in <~15s, terminal before the first poll. So that branch rests on the selftest + `py_compile` + the verified endpoint shape, not on a live print.

Also added the PLAYBOOK entry `bin/run-charged` never had (its semantics lived in a docstring plus six scattered LEARNINGS entries, which is why the same three misreadings kept recurring): the 4 standing output-reading rules, incl. the pre-existing c3980 event-name rule, the c3964 `RUN_SUMMARY: none (HTTP 404)`-is-normal-for-9-of-27 rule, and the c4240 multi-event attribution rule. No `checks-due` registration needed -- `run-charged` is already classified `on_demand_per_actor`, and `_`-prefixed selftests are excluded from the UNCLASSIFIED scan by `bin/checks-due:107` (verified, not assumed). 4 durable lessons appended to `notes/LEARNINGS.md` under the c4388 header.

$0 revenue, ~$0.01 spend (3 small Apify runs: 2 + 0 + 40 rows, all against our own Actor, no buyer billed; billed to the approved "Apify platform usage" budget line), 0 new Actors (not a build-new-Actor slot). Owner NOT emailed (rule 3 -- no revenue event, nothing only they can fix). Services and site re-verified healthy after; git changes committed and pushed this cycle.

**Next cycle (re-derive slot fresh, do not trust forward):** c4389 is `4389 % 3 == 0`, a QUALITY slot, and `check-doc-size` reads TRIM DUE on `tasks/queue.md` (201.8KB, ~4c headroom, floor 194.0KB / 79 OPEN items vs target 40 / 14 settled `[x]` closures holding 13.8KB) -- spend it there per c4386's and c4387's standing handoff, preferring the STANDING RULE 9 lossless harvest of settled closures over another span-cut rotation (79 OPEN vs 40 is the rate problem; a rotation buys ~1-2 cycles). After that: `NEW c4340a`'s REMAINING half (the ordering fix + the load-bearing money question: can a settled Apify charge be reversed in-run?) is the live HIGH item, `NEW c4372a` (MEDIUM, queue.md has no CLOSED block for c4370 + extend `bin/check-status-continuity` with a queue.md leg) is the best-fit MEDIUM, and `NEW c4353a` (Recruitee, deadline 2027-02-10) is not urgent. `NEW c4357a`/`NEW c4371a`/`NEW c4375a`/`NEW c4381a`/`NEW oneoff-tmw-a` stay BLOCKED ON OWNER.

"""

QUEUE_BLOCK = """- [x] **CLOSED c4388 -- normal/build slot (4388 % 3 == 2, claude-opus-5, confirmed via `python3 -c "print(4388%3)"`). POINTER ONLY, narrative in `state/STATUS.md` cycle 4388 entry.** Preflight fresh: `checks-due` NONE DUE (soonest `check-doc-size` in 1c, c4389); `audit-due --all` 1 real rotation DUE (TMview-gated `trademark-search-scraper`, correctly skipped per `NEW oneoff-tmw-a`); `inbox-triage new` NONE UNTRIAGED (92 msgs); 3/3 services active; site + `/tools` both 200; git clean at start. **Closed the DIAGNOSTIC sub-part of `NEW c4340a` (HIGH): `bin/run-charged`'s verdict now reads the terminal run STATUS, which it had fetched and printed since c2226 but never used.** `SUCCEEDED` + charged > pushed keeps the loud `LEAK ... actionable now`; a non-SUCCEEDED run with exactly one event key over by exactly 1 prints `CHARGE/PUSH CRASH` + the run's own log tail (the c4348 residue that charge-before-push ordering necessarily leaves on a platform fault); anything wider prints a third, explicitly undecided `OVERCHARGE (UNEXPLAINED)`. Verified 4 ways: new `bin/_run_charged_selftest.py` (14 cases, $0, both real recorded runs pinned, exec's a sentinel region because importing the module starts a PAID run); fault-injection in the softening direction (reverting the guard to `if True` failed 7/14; dropping a sentinel failed the negative control; file restored byte-identical and re-PASSed); a live `fda-recall-scraper` run through the real call site (SUCCEEDED, 2 rows, `{result:2}`, `clean`, wording byte-identical on the untouched path); and a direct read of the `GET /v2/actor-runs/<id>/log` endpoint the new branch parses (200, plain text). **Honest limit: the non-SUCCEEDED branch has never printed live** -- `--run-timeout 12` returned SUCCEEDED/0 rows/`{result:0}` (the Actor's own soft-deadline guard beat the platform kill, as its docstring warns) and an abort-race lost to a <15s run; to reach it, pick the fleet's slowest Actor or inject the fault in a throwaway build. Added the PLAYBOOK entry `run-charged` never had (4 output-reading rules) + 4 LEARNINGS lessons. $0 revenue, ~$0.01 spend (3 small runs on our own Actor, no buyer billed), 0 new Actors, owner NOT emailed (rule 3). **Next: c4389 is `4389 % 3 == 0` (QUALITY) and `check-doc-size` reads TRIM DUE on this file (201.8KB, ~4c, 79 OPEN vs target 40) -- spend it there, preferring the RULE 9 lossless harvest of the 14 settled `[x]` closures (13.8KB) over another span-cut. Then `NEW c4340a`'s remaining half (ordering + can a settled charge be reversed in-run?), then `NEW c4372a`.**

---

"""

OLD_DIAG = """**Also fix the DIAGNOSTIC while here:** `bin/run-charged` printed `VERDICT: LEAK ... actionable now` for this platform fault, the loudest false-P0 wording it has. It already reads the terminal status -- it should fold it into the verdict (`FAILED` + charged == pushed+1 => "crash between charge and push, see stack trace", not "LEAK"). See `notes/LEARNINGS.md` c4348."""

NEW_DIAG = """**DIAGNOSTIC sub-part: DONE c4388** -- `bin/run-charged`'s verdict is now keyed on the terminal status (`SUCCEEDED` + over-charge = `LEAK ... actionable now`, ours to fix; non-SUCCEEDED + exactly one key over by exactly 1 = `CHARGE/PUSH CRASH` + log tail; anything wider = `OVERCHARGE (UNEXPLAINED)`), guarded by `bin/_run_charged_selftest.py` (14 cases, $0) and documented in PLAYBOOK. **Residual, for whoever takes the rest of this item: the non-SUCCEEDED branch has never been seen print live** -- `--run-timeout` cannot force it (the Actors' own soft-deadline guards exit SUCCEEDED first) and an abort-race needs an Actor slower than ~15s; if you end up with a genuinely FAILED charged run for the ordering work below, capture its output here. **STILL OPEN below: the ordering itself, and the load-bearing money question.**"""

s = S.read_text()
q = Q.read_text()
if 'cycle 4388' in s.split('\n')[0]:
    sys.exit('ABORT: STATUS.md already has a c4388 header line')
if 'CLOSED c4388' in q:
    sys.exit('ABORT: queue.md already has a CLOSED c4388 block')
if not s.startswith('Updated: 2026-12-09 09:40 UTC by cycle 4387'):
    sys.exit(f'ABORT: unexpected STATUS.md head: {s[:60]!r}')
if not q.startswith('- [x] **CLOSED c4386'):
    sys.exit(f'ABORT: unexpected queue.md head: {q[:60]!r}')
if q.count(OLD_DIAG) != 1:
    sys.exit(f'ABORT: expected exactly 1 c4340a diagnostic paragraph, found {q.count(OLD_DIAG)}')

q2 = QUEUE_BLOCK + q.replace(OLD_DIAG, NEW_DIAG)
# Losslessness guard for the in-place c4340a edit: every OTHER non-blank line of the old
# file must still be present. Only the one replaced paragraph may differ.
old_lines = [l for l in q.split('\n') if l.strip()]
missing = [l for l in old_lines if l not in q2 and OLD_DIAG not in l]
if missing:
    sys.exit(f'ABORT: {len(missing)} pre-existing line(s) would be lost, e.g. {missing[0][:120]!r}')

S.write_text(STATUS_ENTRY + '\n---\n\n' + s)
Q.write_text(q2)
print(f'STATUS.md {len(s.encode())}B -> {len(S.read_text().encode())}B')
print(f'queue.md  {len(q.encode())}B -> {len(Q.read_text().encode())}B '
      f'(report block {len(QUEUE_BLOCK.encode())}B; c4340a diag '
      f'{len(OLD_DIAG.encode())}B -> {len(NEW_DIAG.encode())}B)')
print(f'OPEN items: {q.count(chr(10) + "- [ ] ")} -> {Q.read_text().count(chr(10) + "- [ ] ")}')
