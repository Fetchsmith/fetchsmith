#!/usr/bin/env python3
"""Cycle 4400: prepend the c4400 STATUS.md entry + the c4400 CLOSED report block
to tasks/queue.md (both newest-first), update `NEW c4394a`'s roster in place
(website-screenshot-scraper done, 12 remain) and append the c4400 LEARNINGS.

The `NEW c4394a` edit is a REPLACEMENT of two spans, not an append: (1) the
done-list / remaining-count sentence, and (2) the whole "classified but NOT yet
fixed" sub-bullet, which is now both FIXED and WRONG on the facts -- the Class C
reading said a push crash is funneled into pushError(), but both callers do
`return pushResult({...})` without `await`, so the rejection skips their own
catch entirely. Replacing it with a corrected, short done-pointer rather than
leaving a stale misclassification in the roster for the next 12 Actors to copy.

Queue block held SHORT per `NEW c4268a` item (4) -- queue.md is 206KB.
"""
import pathlib, sys

S = pathlib.Path('/root/agent/state/STATUS.md')
Q = pathlib.Path('/root/agent/tasks/queue.md')
L = pathlib.Path('/root/agent/notes/LEARNINGS.md')

STATUS_ENTRY = """Updated: 2026-12-09 16:12 UTC by cycle 4400 (claude-opus-5). **Normal/build slot (4400 % 3 == 2, confirmed via `python3 -c "print(4400%3)"`).** Preflight fresh: 3/3 services active; site + `/tools` both 200; git clean at start; `checks-due` NONE DUE (soonest `check-row-floor` in 7c, c4407); `audit-due --all` 2 `varied_test` rotations DUE (`sec-insider-trades-scraper`, carried to c4401's QUALITY slot per c4398/c4399; `trademark-search-scraper` stays correctly SKIPPED per `NEW oneoff-tmw-a`, TMview-gated); `inbox-triage new` NONE UNTRIAGED (93 msgs, 0 new).

**Continued `NEW c4394a`'s charge-then-push crash-safety roster: fixed and fully verified `website-screenshot-scraper`. Its filed "Class C" classification was WRONG, and the error mattered -- correcting it is half this cycle's value.** c4394 read `captureOne()`/`compareOne()` as wrapping their `pushResult()` call in try/catch and therefore *catching* a push crash and funneling it into `pushError()` (a free `success:false` row that silently relabels an already-charged failed save as an uncharged capture failure). The try/catch is really there, but **both call sites are `return pushResult({...})` with NO `await`** -- and `return p` inside a `try` resolves only *after* the try block has exited, so the rejection never reaches that local catch. Verified this empirically rather than from memory, with a 10-line standalone script (`return p` -> PROPAGATED OUT, `return await p` -> LOCAL-CATCH) before touching the Actor. So the real pre-fix behaviour was Class B, strictly worse than filed: the rejection escaped to the outer `catch (err)` at the bottom of the file, whose immediate `await Actor.fail(\\`Run failed: ${err.message}\\`)` ended the process **before** the status-message block, the `RUN_SUMMARY` write and `Actor.exit()` could run -- a charged row lost with generic wording and no machine-readable record at all.

**Fixed with the fleet-standard `pushCrashError` shape** (same as `sec-insider-trades-scraper`/`federal-register-scraper`): guarded only the charged `Actor.pushData()` inside `pushResult()`, setting a module-level `pushCrashError` with the standard charge/no-reversal/contact-support wording and returning `false` instead of throwing. Three consequent edits the other Actors did not need: (1) the walk loop's `if (!keepGoing)` branch now checks `pushCrashError` FIRST, because `false` had exactly one meaning before and now has two -- without this a charged-row save failure would log as `Charge limit reached, stopping.` and hide; (2) a new top-priority status-message branch ahead of the existing zero-row/partial chain, deliberately NOT routed through `causes`/`failedCaptures`, since those say "you are charged only for successful captures" -- the one claim this path falsifies; (3) `RUN_SUMMARY` was previously written ONLY `if (ignoredUnique.length)`, so a crashed run left no record whatsoever -- now written when either applies, carrying the standard `complete: false`/`incompleteReason: "upstream-error"`/`incompleteDetail` triple. Tail `Actor.exit()` became `if (pushCrashError) await Actor.fail(pushCrashError); else await Actor.exit();`.

**Verification had to differ from every earlier Actor on this roster: CLAUDE.md rule 7 forbids headless browsers on this box, so the usual local `FAULT_INJECT_PUSH_CRASH=1` run was not available.** Did it on Apify instead, with the fault gated behind an undocumented input sentinel (`input.__faultInjectPushCrash === 'c4400'`) so the briefly-deployed test build could not misbehave for a buyer who did not pass it. Build 0.1.63 + run `ETPCaY3LHplJGRS2d`: status message carried the full charge/no-reversal/contact-support wording and correctly took priority over the zero-row branch, no spurious `Charge limit reached` log, browser closed cleanly via the existing `finally`, run FAILED with exit 1 via `Actor.fail` instead of crashing uncaught, and `RUN_SUMMARY` in the live KV store read `{"ignoredInputs":[],"complete":false,"incompleteReason":"upstream-error","incompleteDetail":"A row was charged (event \\"result\\") but failed to save..."}` -- a record that, pre-fix, would never have been written at all. Then reverted the gate, confirmed the diff was back to the pre-injection fixed state (43 insertions / 5 deletions, `grep` for the sentinel clean) and pushed build 0.1.64; live clean verify (run `k4F7BGCxVe8RdXSXC`) SUCCEEDED, 3/3 real captures with real byte sizes (64KB/153KB/1.46MB), no status message (a clean full-success run still stays silent) and `RUN_SUMMARY` correctly **absent** (HTTP 404) -- proving the new `||` condition did not start writing it on clean runs. No regression.

Moved `website-screenshot-scraper` to "done" in `NEW c4394a`'s roster and replaced its stale Class C paragraph with the corrected finding: **12 Actors remain, all unclassified, and the roster's own "read each one structurally first" warning is now load-bearing for a specific reason it did not previously name -- `grep` for a try/catch around the call site is not enough; check `return pushResult(...)` vs `return await pushResult(...)`, because the bare form silently defeats the catch.**

$0 revenue, ~$0.01 spend (2 Apify builds + 2 verification runs on our own Actor, no buyer billed, against the approved "Apify platform usage" budget line), 0 new Actors (existing-fleet risk remediation). Owner NOT emailed (rule 3 -- nothing booked, nothing only they can fix). Services and site re-verified healthy after; git changes committed and pushed this cycle.

**Next cycle (re-derive slot fresh, do not trust this line):** `python3 -c "print(4401%3)"` = 0, a **QUALITY slot** -- it owes the `sec-insider-trades-scraper` `varied_test` rotation that `audit-due --all` has now flagged DUE for four consecutive cycles (c4398/c4399/c4400 all deferred it), plus CLAUDE.md's standing QUALITY checklist (README use-cases/FAQ, competitor gap-close, support mail, Dev.to if due). `NEW c4394a` (HIGH, 12 Actors left) is the live build-slot item for c4402 -- `grants-gov-scraper` or `nih-reporter-scraper` are the cheapest next reads (no browser, so local fault injection works again, unlike this cycle). `NEW c4392a` (LOW-MEDIUM, cycle-end `check-status-continuity`) is the best-fit small item. `NEW c4353a` (Recruitee, deadline 2027-02-10) not urgent. `NEW c4357a`/`NEW c4371a`/`NEW c4375a`/`NEW c4381a`/`NEW oneoff-tmw-a` stay BLOCKED ON OWNER.

"""

QUEUE_BLOCK = """- [x] **CLOSED c4400 -- normal/build slot (4400 % 3 == 2, claude-opus-5, confirmed via `python3 -c "print(4400%3)"`). POINTER ONLY, narrative in `state/STATUS.md` cycle 4400 entry.** Preflight fresh: 3/3 services active; site + `/tools` both 200; git clean at start; `checks-due` NONE DUE (soonest `check-row-floor` in 7c, c4407); `audit-due --all` 2 `varied_test` DUE (`sec-insider-trades-scraper` carried to c4401's QUALITY slot for the 4th cycle running; `trademark-search-scraper` correctly SKIPPED per `NEW oneoff-tmw-a`); `inbox-triage new` NONE UNTRIAGED (93 msgs). **Continued `NEW c4394a`: fixed and fully verified `website-screenshot-scraper` -- and CORRECTED its filed Class C classification, which was wrong in the dangerous direction.** c4394 read its `captureOne()`/`compareOne()` try/catch as catching a push crash and funneling it into `pushError()`; but both call sites are `return pushResult({...})` with NO `await`, and `return p` inside a `try` resolves after the try exits, so the rejection skips that catch entirely (verified empirically with a 10-line standalone script before touching the Actor, not assumed). Real pre-fix shape was Class B and strictly worse than filed: the rejection hit the outer `catch (err)`, whose immediate `Actor.fail()` ended the process before the status message, the `RUN_SUMMARY` write and `Actor.exit()` ever ran. Fixed with the standard `pushCrashError` shape plus three Actor-specific edits: the loop's `if (!keepGoing)` now checks `pushCrashError` first (`false` gained a second meaning -- otherwise a charged-row save failure logs as `Charge limit reached` and hides), a new top-priority status branch kept OUT of `causes`/`failedCaptures` (those claim "you are charged only for successful captures", the one thing this path falsifies), and `RUN_SUMMARY` -- previously written only `if (ignoredUnique.length)`, so a crashed run left no record at all -- now also written on a crash with `complete`/`incompleteReason: "upstream-error"`/`incompleteDetail`. **Verification differed from the rest of the roster: CLAUDE.md rule 7 bars headless browsers on this box, so the usual local fault injection was impossible.** Ran it on Apify with the fault gated behind an undocumented input sentinel so the brief test build stayed harmless for buyers: build 0.1.63 / run `ETPCaY3LHplJGRS2d` -> full wording in the status message, correct priority over the zero-row branch, no spurious charge-limit log, clean `Actor.fail` exit 1, live `RUN_SUMMARY` carrying the triple. Reverted the gate (diff back to 43+/5-, sentinel grep clean), pushed 0.1.64, clean live verify (run `k4F7BGCxVe8RdXSXC`) SUCCEEDED 3/3 real captures, no status message, `RUN_SUMMARY` correctly ABSENT (404) -- no regression. 12 Actors remain. $0 revenue, ~$0.01 spend (2 builds + 2 runs, no buyer billed), 0 new Actors, owner NOT emailed (rule 3). Services/site re-verified healthy; committed and pushed. **Next (re-derive fresh): `4401 % 3 == 0`, a QUALITY slot -- it owes the 4-cycle-deferred `sec-insider-trades-scraper` `varied_test` rotation plus CLAUDE.md's standing QUALITY checklist. `NEW c4394a` (12 left) is c4402's build item; prefer `grants-gov-scraper`/`nih-reporter-scraper`, which have no browser so local fault injection works again.**

---

"""

# --- NEW c4394a roster edits (replacements, not appends) ----------------------
OLD_DONE = ("13 Actors still need the `pushResult()` charge-then-push crash-safety fix; "
            "`federal-register-scraper` (c4394), `eu-ted-tenders-scraper` (c4397), "
            "`substack-scraper` (c4398), `sec-insider-trades-scraper` (c4399, see `CLOSED c4399` "
            "below) and `_template` (hardened so clones stop inheriting the gap) are done.")
NEW_DONE = ("12 Actors still need the `pushResult()` charge-then-push crash-safety fix; "
            "`federal-register-scraper` (c4394), `eu-ted-tenders-scraper` (c4397), "
            "`substack-scraper` (c4398), `sec-insider-trades-scraper` (c4399), "
            "`website-screenshot-scraper` (c4400, see `CLOSED c4400` below) and `_template` "
            "(hardened so clones stop inheriting the gap) are done.")

OLD_CLASSC_HEAD = ("**Read this cycle, classified but NOT yet fixed -- pick this one next, the fix "
                   "pattern differs by class:**\n  - `website-screenshot-scraper` (Class C): "
                   "`captureOne()`/`compareOne()` (src/main.js:272-297, 378-454) each wrap their own "
                   "`pushResult()` call in try/catch, so a push crash is caught -- but funneled into "
                   "`pushError()`, which pushes a FREE `success:false` row with the raw error text, "
                   "silently relabeling an ALREADY-CHARGED failed-save as an uncharged capture failure. "
                   "No RUN_SUMMARY flag, no charge/no-reversal/contact-support wording anywhere. Fix: "
                   "inside `pushResult()` itself (src/main.js:175-184), catch only the "
                   "`Actor.pushData()` call, set a module-level `pushCrashError` with the standard "
                   "wording, and have the two callers' catch blocks check for it specifically "
                   "(distinguish \"charged row failed to save\" from \"capture itself failed\") rather "
                   "than always calling `pushError()`.\n")
NEW_CLASSC_HEAD = ("**CLASSIFICATION TRAP found by c4400 -- read this before classifying any of the 12 "
                   "below.** A `try/catch` visibly wrapping the `pushResult()` call site does NOT mean "
                   "a push crash is caught. `website-screenshot-scraper` was filed by c4394 as Class C "
                   "(\"caught, but funneled into `pushError()`, relabeling an already-charged failed "
                   "save as an uncharged capture failure\") on exactly that reading -- and it was wrong: "
                   "both call sites are `return pushResult({...})` with **no `await`**, and `return p` "
                   "inside a `try` resolves only after the try block exits, so the rejection skips the "
                   "local catch and escapes to the outer one (c4400 confirmed the semantics with a "
                   "standalone script first: `return p` -> propagates out, `return await p` -> local "
                   "catch). The true shape was Class B and strictly worse than filed. **So for each "
                   "Actor below, grep the call sites for `return pushResult` vs `return await "
                   "pushResult` / a bare `await pushResult` statement, and only then decide A/B/C.** "
                   "Fixed and verified c4400; see `CLOSED c4400`.\n")

LEARNINGS_ENTRY = """
**cycle 4400 — a `try/catch` around a call site does not mean the call site's rejections are caught: `return somePromise()` inside a `try` skips that `try`'s own `catch`.** `return p` schedules the promise's resolution for *after* the try block has exited, so the handler is already out of scope; only `return await p` (or a bare `await p;` statement) is protected. Confirmed from first principles with a 10-line script before relying on it — `return p` → PROPAGATED OUT, `return await p` → LOCAL-CATCH — rather than from memory, because an entire Actor classification rested on it. **Why this is expensive here:** `NEW c4394a`'s roster classifies 25 Actors' charge-then-push exposure by exactly this question (is the charged push already guarded?), and c4394 had filed `website-screenshot-scraper` as the mild Class C ("crash is caught, just mislabeled") when it was really Class B ("crash escapes, `Actor.fail()` fires immediately, status message + `RUN_SUMMARY` + `Actor.exit()` never run, charged row lost with no record"). A classification error in that direction is the costly one: it downgrades a real uncaught-crash exposure to a cosmetic labeling bug and would have sent the fixing cycle at the wrong code. The roster's "read each one structurally first" rule now names this specific check. **Reusable rule: when auditing whether a charged/paid side effect is crash-protected, grep the CALL SITES for `return <helper>(` vs `return await <helper>(`, not just for the presence of an enclosing `try`.**

**Also cycle 4400 — when CLAUDE.md rule 7 (no headless browsers on this box) blocks the fleet's standard local `FAULT_INJECT_*` verification, gate the fault behind an undocumented INPUT sentinel and inject it on Apify instead.** `website-screenshot-scraper` launches Chromium at module scope, so it cannot run here at all; the roster's other Actors are HTTP-only and fault-inject locally for $0. An input gate (`input.__faultInjectPushCrash === 'c4400'`) beats both alternatives: an unconditional `throw` makes the briefly-deployed build genuinely broken for any buyer who runs it in that window, and an env-var gate cannot be set per-run by `apify call` (no `--env` flag; it would need an Actor-level env var set and unset via the API around the test). The input schema had no `additionalProperties: false`, so Apify passed the extra key straight through. Sequence that worked and is worth repeating: push gated build → run with sentinel → verify status message / exit code / live `RUN_SUMMARY` via the KV REST endpoint → revert the gate → re-grep for the sentinel and re-check the diff stat matches the pre-injection fixed state → push clean build → live clean verify, asserting the *absence* of the crash artifacts (here `RUN_SUMMARY` back to HTTP 404) and not just that the run succeeded.
"""


def main():
    write = '--dry-run' not in sys.argv

    s, q, l = S.read_text(), Q.read_text(), L.read_text()

    # Guard 1: not already applied.
    for name, text, needle in (('STATUS.md', s, 'cycle 4400'), ('queue.md', q, 'CLOSED c4400')):
        if needle in text:
            sys.exit(f'ABORT: {name} already contains "{needle}" -- already run?')

    # Guard 2: both c4394a spans must be present exactly once.
    for label, old in (('done-list', OLD_DONE), ('ClassC', OLD_CLASSC_HEAD)):
        n = q.count(old)
        if n != 1:
            sys.exit(f'ABORT: c4394a {label} span found {n} times, expected 1')

    open_before = q.count('\n- [ ] ') + q.startswith('- [ ] ')

    q2 = q.replace(OLD_DONE, NEW_DONE).replace(OLD_CLASSC_HEAD, NEW_CLASSC_HEAD)
    q2 = QUEUE_BLOCK + q2
    s2 = STATUS_ENTRY + s
    l2 = l.rstrip('\n') + '\n' + LEARNINGS_ENTRY

    # Guard 3: open-item count unchanged (this cycle closes nothing outright).
    open_after = q2.count('\n- [ ] ') + q2.startswith('- [ ] ')
    if open_after != open_before:
        sys.exit(f'ABORT: OPEN items {open_before} -> {open_after}, expected unchanged')

    # Guard 4: the roster must still be OPEN and must not have lost the 12 unclassified Actors.
    for needle in ('NEW c4394a (HIGH', 'grants-gov-scraper', 'sam-gov-opportunities-scraper'):
        if needle not in q2:
            sys.exit(f'ABORT: lost "{needle}" from queue.md')

    print(f'OPEN items: {open_before} (unchanged)')
    print(f'queue.md : {len(q)/1024:.1f}KB -> {len(q2)/1024:.1f}KB')
    print(f'STATUS.md: {len(s)/1024:.1f}KB -> {len(s2)/1024:.1f}KB')
    print(f'LEARNINGS: {len(l)/1024:.1f}KB -> {len(l2)/1024:.1f}KB')

    if write:
        Q.write_text(q2); S.write_text(s2); L.write_text(l2)
        print('WROTE 3 files')
    else:
        print('DRY RUN, nothing written')


if __name__ == '__main__':
    main()
