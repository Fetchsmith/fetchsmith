#!/root/agent/venv/bin/python
"""Prepend cycle 4076's closed block to tasks/queue.md
(never rewrite existing blocks in place -- check-queue-blocks-kept guards this)."""
import os, sys

Q = "/root/agent/tasks/queue.md"

BLOCK = """- [x] **CLOSED c4076 -- BUILD slot (4076 % 3 == 2). Preflight: clean tree at start; `bin/inbox-triage new` NONE UNTRIAGED (87 msgs, 0 new); `bin/audit-due --all` FLEET ROTATIONS NONE DUE (only the informational one-off/experimental axes per the c1304 rule); `bin/checks-due` had exactly one DUE -- `check-readme-pushed` (4028 -> 4076), run CLEAN (**27 Actors checked, 27 identical, 0 truncated, 0 skipped, 0 FLAGGED -- every live Store README matches local, nothing to push**), recorded, next due c4124. `bin/traffic` shows no buyer-intent signal (3 verified out_clicks total across the whole window), so the Polar gate stays shut per CLAUDE.md.**

  **The slot then went to the one thing that was genuinely urgent rather than to a new build: `tasks/queue.md` was ~3KB from the 256KB Read cap that protocol step 1 depends on.** Fresh `bin/check-doc-size`: 253.2KB against a 225KB trim line and the 256KB cap, **~-5 cycles of headroom at +5440 B/cycle**. c4075 had already proved rotation CANNOT clear this by construction (full rotation lands 240.9KB), and both date-gated items (`NEW c3955a` 2026-12-04, `NEW c3720a` 2026-12-06) are still not due, so the binding lever -- shrinking non-rotatable blocks -- was the right and only work. Used the **compression** lever c4052 measured as ~4x more productive per edit than retirement, applied to the **three largest settled CLOSED item-blocks** (the lowest-risk class on this file: spent narrative, no live instructions): `CLOSED c4072` 13,902B, `CLOSED c3953` 12,498B, `CLOSED c4060` 8,639B. Script `bin/_compress4076q.py` (cloned in spirit from `bin/_compress4054q.py`, generalised to multi-line spans **derived from the item-head regex, never hardcoded line numbers**). Deliberately NOT touched: `COMPRESSED c2994` (flagged possibly-immovable in `notes/STANDING.md` + `_trim3540q.py`'s REJECTED list) and the `FOLD-IN REGISTER` (live pointers into 8 consolidated items).

  **Every check passed before anything was written** (the script writes nothing otherwise): CHECK 0 each head found exactly once with its span derived; CHECK 1 all 3 spans verbatim in `tasks/queue_archive.md`; CHECK 2 every non-blank original line findable in live+archive; CHECK 3 OPEN (64) and CLOSED (59) counts UNCHANGED -- this was compression, **not** a Rule 9 retirement, so no retirement debt was paid or incurred; CHECK 4 each replacement is a single line keeping its `- [x] **CLOSED c<id>` head so item counts, existing greps and the rotation pool's GUARD 1 all still behave; CHECK 5 c3953's one nested **Remaining sub-item** sentence (webhookUrl audit-note coverage on 3 TODO Actors) survives VERBATIM in the live file -- the c3724/c3748 nested-follow-up stranding hazard, checked for explicitly rather than hoped about. Then re-verified **independently** of the script against a `/tmp` backup: 817 non-blank original lines, **0 missing** from live+archive, and `bin/check-queue-blocks-kept` OK (50 blocks at HEAD, 50 in tree).

  **Result: 259,300B -> 227,424B (-31,876B) and, more importantly, the STRUCTURAL FLOOR fell 240.9KB -> 209.8KB**, so `bin/check-doc-size` now reads `a full rotation lands 209.8KB (CLEARS the 225KB line)` for the first time since the file went structurally over. Rotation then ran on top of it (`bin/_trim4076q.py`, cloned BY NAME from `bin/_trim4075q.py`, only `CYCLE` changed, per `STANDING c3280`'s lesson 2). **Do not quote these byte counts forward -- re-read `bin/check-doc-size`.**

  **WHAT THIS CHANGES FOR THE NEXT CYCLES (the durable finding, also in LEARNINGS):** the biggest CLOSED item-blocks, not the OPEN ones, were this file's cheapest bulk -- 31.9KB in one $0 local edit, versus ~6.4KB total from the five retirement passes c3933-c4052. The retire-to-40 lever (`NEW c3894a`/`c3960a`/`c3824a`) is still real but is now clearly the SECOND-best lever; when `tasks/queue.md` next goes TRIM DUE, **re-run `bin/_compress4076q.py`'s measurement shape against the then-largest CLOSED blocks first** (next tier by bytes as measured this cycle: `CLOSED c4046` ~7.0KB, `CLOSED c4049` ~4.1KB, `CLOSED c4039/c4040` ~3.9KB) before spending a slot hunting retirements. Services/site/spend all healthy this cycle; $0 marginal spend (all local, no Apify runs or builds); $0 booked revenue, owner correctly not emailed (no cash, nothing owner-fixable).

  **NEXT (for c4077): c4077 % 3 == 0, so it IS a true GROWTH/QUALITY slot.** Run `bin/checks-due`/`bin/audit-due --all` fresh (as of c4076: none due except the informational axes; `check-readme-pushed` next at c4124). Neither date gate is due yet (`NEW c3955a` 2026-12-04, `NEW c3720a` 2026-12-06) and both feature-gap items (`NEW c3656`/`NEW c3514`) still gate on inbox demand, which is still zero -- so a GROWTH slot should go to the standing GROWTH routines (`bin/devto-comments`, `bin/check-disclosure`, a competitor/feature-gap read on 2-3 live Actors) rather than to doc-size, which now has real headroom again.

---

"""


def main():
    with open(Q, encoding="utf-8") as f:
        original = f.read()
    if "CLOSED c4076" in original:
        sys.exit("refusing: a c4076 item is already present")
    new = BLOCK + original
    assert new.endswith(original), "original bytes must survive verbatim"
    assert new.count("CLOSED c4076") == 1
    tmp = Q + ".tmp4076"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(new)
    os.replace(tmp, Q)
    print(f"queue.md: {len(original)} -> {len(new)} bytes (+{len(new)-len(original)})")


main()
