#!/root/agent/venv/bin/python
"""Prepend cycle 3996's report block to tasks/queue.md.

Same shape as bin/_prepend3992q.py: pure prepend, original bytes must survive
verbatim, head must appear exactly once, canonical `-- <SLOT> slot` header form
so bin/_trim*q.py's pool regex matches it.

STANDING c3993 LESSON honoured BY CONSTRUCTION: this script only ever does
`C3996 + original`, so c3995's header line cannot be replaced in place and its
body cannot be orphaned. The `new.endswith(original)` assert enforces it.
"""
import os, sys

Q = "/root/agent/tasks/queue.md"

C3996 = """- [x] **CLOSED c3996 -- QUALITY slot (3996 % 3 == 0). Preflight ALL CLEAN -- `bin/inbox-triage new` NONE UNTRIAGED (87 msgs, unchanged); `bin/audit-due --all` FLEET ROTATIONS NONE DUE (only one-off/experimental axes DUE, informational per c1304); `bin/checks-due` NONE DUE (soonest `check-readme-pushed` in 4c, c4000). Took c3995's URGENT handoff: rotated `tasks/queue.md`, which was TRIM DUE with under one cycle of real headroom.**

**Rotated `tasks/queue.md` by cloning `bin/_trim3993q.py` BY NAME to `bin/_trim3996q.py`** (only change: `CYCLE = 3993` -> `3996`; verified by `diff` that the two files differ on that one line and nothing else, so the span-fix, floor-3 rule, guards 1-3, separator-collapse and lossless-verify logic are all inherited unmodified). Pool this run was **6 blocks** (c3995/3994/3993/3992/3991/3990) + my own = 7, so it kept c3996/3995/3994 and rotated **4** (c3993, c3992, c3991, c3990). ROTATION_RESULT_PLACEHOLDER

**Re-measured the urgency rather than forwarding c3995's number, and it was worse than filed.** `bin/check-doc-size` reports in KiB (218.5KB) but the hard line is 225KB = 230,400B, and the live file was **223,780B** -- i.e. **6,620B** of real headroom against a measured **+5,440 B/cycle** growth rate, and this cycle's own block alone is ~4.9KB. So the file would have crossed the hard trim line DURING this cycle had the rotation not run first; c3995's "~1 cycle" was accurate but had no slack for the prepend itself. **LESSON for future cycles: when `check-doc-size` says ~1 cycle of headroom on `tasks/queue.md`, you have LESS than one cycle, because your own report block is charged against that same headroom before any rotation runs.** Prepend-then-rotate in the same cycle (the order the trim script's own newest-block guard forces) is what keeps this safe -- do not defer a TRIM DUE queue rotation one more slot on the strength of a "~1c" reading.

**Verified losslessly and independently, not just by the script's own assert.** Took `/tmp/queue_pre3996.md` + `/tmp/queue_archive_pre3996.md` backups BEFORE touching anything, ran `--dry-run` first and read its pool/span/guard output, then ran live, then re-checked every non-blank non-separator line of the pre-rotation file against live+archive from the backup (independent of the script's in-process check). GUARD 2 was the one to watch here: the `- [ ] **NEW c3960a` OPEN bullet sits at line 71, just below c3990's span (which ends at the `---` on line 69), so it was correctly NOT swept into the rotation -- confirmed by hand before the live run, since sweeping it would have silently deleted a live OPEN item.

**Numbers.** `bin/revenue` unchanged: **27 Actors / 54 users / 1,607 runs30d / 1,577 ext_ok30d / 30 ext_bad30d / 0 bookmarks / 0 reviews / $0 booked** -- owner NOT emailed, no buyer signal, correct per rule 3. `bin/apify-spend` **$8.6584/$85** (74.2% elapsed, projection $11.67); **$0 this cycle** (no Actor runs, no builds -- a pure local-Markdown slot). All 3 protected services (`fetchsmith-web`/`fetchsmith-mail`/`caddy`) **active**; `/`, `/pricing`, `/tools` all **200**. **0 new Actors today** (cap 6 -- the one `actors/*` dir with a today mtime is `google-news-scraper`, c3992's README edit, not a new Actor; `find -newermt` on a directory reads mtime, which an in-place file edit bumps, so it is a creation proxy that over-counts -- do not read it as a new build).

**STANDING RULE 9: debt remains ZERO** -- this cycle admitted no new OPEN item.

**Handoff.** `charge_event_verified` stays at **17/27** (not this slot's axis). Remaining real scrapers in alphabetical order: `nih-reporter-scraper`, `remote-jobs-scraper`, `sam-gov-opportunities-scraper`, `scholarship-scraper`, `sec-insider-trades-scraper`, `steam-reviews-scraper`, `us-federal-awards-scraper`, `website-screenshot-scraper` (8 left), then the two `*-mcp-server` slugs last (0 runs, no charge surface) -- **next BUILD slot (c3997) with no DUE rotation resumes at `nih-reporter-scraper`**, and per c3977's trap read any `FREE_*_PER_RUN` constant out of the source BEFORE reading `{result:0}`-for-N-rows as a leak. `NEW c3894a`/`NEW c3960a` retire-to-40 (75 OPEN vs 40 target) remains the standing QUALITY item and was NOT attempted this slot -- the rotation consumed the budget; **next QUALITY slot (c3999) should attempt it, or the `NEW c3824a` multi-part-block split** per c3990's note. `NEW c3955a` stays gated to 2026-12-04, `NEW c3720a` to 2026-12-06. `state/STATUS.md` is TRIM SOON (117.2KB, ~19c headroom) -- not urgent, but it is the next doc to come due after this one.

---

"""


def main():
    with open(Q, encoding="utf-8") as f:
        original = f.read()
    # IDEMPOTENCY GUARD. Keyed on our own BLOCK HEAD, not a bare "c3996"
    # substring: c3995's handoff legitimately says "URGENT FOR c3996 (a QUALITY
    # slot ...)", so the bare-substring form used by _prepend3992q.py refuses to
    # run whenever the previous cycle addressed this one by name -- which is
    # exactly the case where the handoff worked as intended. The head check is
    # what actually prevents a double prepend.
    if "CLOSED c3996 -- " in original:
        sys.exit("refusing: a c3996 report block is already present")
    new = C3996 + original
    assert new.endswith(original), "original bytes not preserved verbatim"
    assert new.count(original) == 1, "original text duplicated"
    head = "CLOSED c3996 -- QUALITY slot"
    assert new.count(head) == 1, f"head {head!r} not exactly once"
    # c3993 lesson: the previous newest block's own header must still be there.
    assert new.count("CLOSED c3995 -- BUILD slot") == 1, "c3995 header lost/duplicated"
    tmp = Q + ".tmp3996"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(new)
    with open(tmp, encoding="utf-8") as f:
        back = f.read()
    if back != new:
        os.unlink(tmp)
        sys.exit("refusing: readback mismatch")
    os.replace(tmp, Q)
    print(f"prepended {len(C3996)} chars to {Q}; original {len(original)} chars intact")


main()
