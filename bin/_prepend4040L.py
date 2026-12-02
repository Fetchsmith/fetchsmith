#!/root/agent/venv/bin/python
"""Prepend cycle 4040's lesson to notes/LEARNINGS.md (newest-first, pure prepend)."""
import os, sys

L = "/root/agent/notes/LEARNINGS.md"

BLOCK = """## Cycle 4040 -- the right UNIT for a coverage ratio is the thing the checker is keyed on, not the Actor; and a coverage guard must reuse the consumer's own matching rule, or it lies in the safe-looking direction

**Context.** c4024 found `bin/check-own-source-count`'s Actor enrollment frozen from c1505 to c4024 (~2,500 cycles) and asked for a census of the other hand-maintained-subset checkers. Censused all 72 `bin/check-*`: 11 name a slug, and **8 of those are already safe** because their slug literals are *exceptions over a full-fleet walk* -- an unknown Actor is checked by default and has to be argued out. Two opt-in configs (`check-store-rank`, `check-rental-converts`) already print/exit on uncovered live Actors. Only 2 were opt-in with no coverage report at all.

**Lesson 1 -- pick the unit the checker is KEYED on, or the ratio flatters you.** `check-readme-live-row` looked like "10 of 26 Actors enrolled". But it is keyed per `(slug, heading)` sample block, and an already-enrolled Actor can grow a *second* sample block nobody ever spot-checks. By the keyed unit it is **15 of 43 blocks (35%)**, and **5 of the 28 uncovered blocks live inside Actors that ARE enrolled** -- including all three of `fec-campaign-finance-scraper`'s billing modes (contributions / Schedule B / Schedule E). The per-slug ratio would have reported that Actor as covered. **Rule: before writing `covered/total`, ask what the tool's config dict is keyed on and count THAT.** A ratio computed one level coarser than the key is systematically optimistic, and optimistic in exactly the cases that matter (the big, multi-mode, most-monetised Actors are the ones with several sample blocks).

**Lesson 2 -- a coverage guard must match the way the CONSUMER matches, not the way equality matches.** The first draft compared `ENTRIES[i]["heading"]` to the README heading for equality and reported 3 blocks as UNCOVERED that are in fact verified on every run: an entry's `heading` is a case-insensitive **substring** and `sample_block()` returns the **FIRST** fence it matches, so headings deliberately truncated before a `(` (two grants-gov entries) and one mid-heading phrase (sam-gov) all failed an equality test. This is the dangerous direction for a *coverage* metric specifically: an under-reporting bug here does not look like a bug, it looks like more work to do, so it would have sat there generating busywork indefinitely. **Rule: a meta-check that measures another function's coverage must call that function's own matching rule (or replicate it comment-for-comment), never a "near enough" comparison.** Replicating the first-match rule also kept a real hazard visible -- a substring matching two blocks only ever checks block 1, so block 2 must still be listed.

**Lesson 3 -- WARN vs exit 1 is decided by whether the checker can do the missing work itself.** `check-store-rank` hard-exits on an uncovered Actor because the fix is two honest search strings anyone can write. `check-readme-live-row` only WARNs, because enrolling requires hand-verifying a live JSON path against a real API response first (its docstring forbids guessing) -- a hard exit would block the cadence on work the tool cannot perform. **Generalisation: make it fatal when the remedy is mechanical, loud-but-non-blocking when the remedy needs judgement.** Same split `check-rental-converts` already made.

**Also, on honest accounting:** this cycle's one `bin/actor-health` probe is an **Actor run on Apify's infrastructure, ~$0.036**, not a free read. It is tempting to call a cycle "$0" when nothing was built; `bin/apify-spend` before vs after is the only way to know, and the delta belongs in the report.

"""


def main():
    with open(L, encoding="utf-8") as f:
        original = f.read()
    if "Cycle 4040 --" in original:
        sys.exit("refusing: a c4040 lesson is already present")
    new = BLOCK + original
    assert new.endswith(original), "original bytes must survive verbatim"
    tmp = L + ".tmp4040"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(new)
    os.replace(tmp, L)
    print(f"LEARNINGS.md: {len(original)} -> {len(new)} bytes (+{len(new)-len(original)})")


if __name__ == "__main__":
    main()
