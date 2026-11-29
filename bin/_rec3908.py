#!/usr/bin/env python3
"""Cycle 3908: record the retire-to-40-cap pass in tasks/queue.md.

Three edits, all verified by re-read:
  1. prepend this cycle's CLOSED block (newest-first, above the c3907 block)
  2. update `NEW c3894a`'s PROGRESS line with the fresh measurement + the
     id-extractor fix, so the next slot does not re-derive it
  3. file the one target this pass deliberately skipped (`RESOLVED c3228`,
     cross-indexed by live `NEW c3167`) as a named follow-up
"""
import pathlib, sys, re

Q = pathlib.Path('/root/agent/tasks/queue.md')
orig = Q.read_text()

BLOCK = """- [x] **CLOSED c3908 -- AUDIT slot (3908 % 3 == 2). Preflight ALL CLEAR, so the top HIGH backlog item got the slot: `bin/inbox-triage new` NONE UNTRIAGED (87 msgs); `bin/checks-due` NONE DUE (soonest `check-dead-endpoint-docs` in 4c, c3912); `bin/audit-due --all` FLEET ROTATIONS: NONE DUE (17 types checked; the listed `input_error_advice`/`watch_subset_audit`/`within_field_and_audit` sets are one-off/experimental axes, informational only per the c1304 rule, NOT a backlog). Spent the slot on `NEW c3894a` (retire-to-40-cap), which `bin/check-doc-size` had standing at TRIM DUE with `ROTATION EXHAUSTED`.**

**Retired 5 OPEN items verbatim into `tasks/settled_records.md` (`bin/_split3908q.py`).** queue.md **218,597B -> 213,215B (-5,382B)**, **OPEN 99 -> 94**, CLOSED unchanged at 30, 1,027 -> 1,000 lines. `check-doc-size` after: **208.2KB, floor 204.3KB across 94 OPEN** (was 213.5KB / floor 209.5KB / 99). The 5, each a settled measurement or gated "do not touch" guard whose own header already says nothing is owed: `MERGED c2916` (handle-liveness method already RELOCATED to PLAYBOOK verbatim; own text "CLOSED as of c2920 ... Nothing to pick up until the next fleet sweep", and `bin/checks-due` owns that cadence); `NEW follow-up (c2674)` and `NEW follow-up (c2668)` (both headers read "genuinely optional, do NOT spend a cycle on it" -- c2674 is 3 unexercised `minSalaryAnnual` table VALUES behind two already-proven code lines, no distinct branch; c2668 is an `appNames` tier reshuffle its own text calls "a wash, not a regression", recorded only so nobody re-discovers it); `SETTLED c3216` (the `NEW (c2478)` /v2/store tripwire stub -- its `notes/STANDING.md` guard "`c2478` stays guarded, live 2026-11-15 deadline, do NOT touch before then" has **EXPIRED**, c3216 ran both halves on that date and the stub itself says "TRIPWIRE, self-monitoring, no queue item needed"); `NEW note (c3105)` ("a pointer, not a task" by its own header; its queue-trim half is already carried by live `STANDING c3280` and `notes/PLAYBOOK.md:423`).

**Fixed the thing that had been silently shrinking every batch: c3900's ID EXTRACTOR, not its key.** c3894a already records that the id-keyed c3892/c3895/c3897 scripts "silently read the `- [ ] **NEW note (cNNNN, ...)` header form as id-less, so it skipped that whole class for 8 cycles" -- but c3900's line-range rewrite carried the same anchored regex (`(?:NEW |STANDING )?(c\\d+[a-z]?)` immediately after the `**`), so the class was still unreachable. Three live header forms failed CHECK 0 under it: parenthesised ids (`**NEW follow-up (c2674,`, `**NEW note (c3105,`) and non-NEW verbs (`**MERGED c2916 --`, `**SETTLED c3216 --`). **4 of this pass's 5 targets are in those classes** -- i.e. the previous key could only ever have reached 1 of them. Fixed to take the first `cNNN[a-z]?` token anywhere in the header; that is weaker alone, which is exactly why the (start line, id, header prefix) triple still must agree. **Re-ran the negative tests c3894a demands when the key changes, now as `--selftest` in the script itself: stale start line, wrong id, header swap, and a dup-id prefix mismatch all ABORT; positive control resolves 5/5.**

**Lossless, verified twice independently.** The script's own CHECK 1/2/3 (868 non-blank lines, 0 unfindable; OPEN -5 exactly; CLOSED unchanged), then a second pass from a pre-edit backup after the write: all 868 non-blank original lines findable in live+settled, and `settled_records.md`'s prior 22,845B preserved byte-for-byte as a prefix (append-only confirmed).

**NOT moved, deliberately:** `RESOLVED c3228` (competitor-claims backlog EMPTY fleet-wide) also passes the c3892 test, but live `NEW c3167` bullet 2 says "See `CLOSED c3228` above" -- moving it strands that pointer, and per c3824a's ruling on cross-indexed blocks this pass did no hand-edits of neighbours. Filed below as `NEW c3908a`.

**Bookkeeping.** `bin/revenue` unchanged **27 Actors / 54 users / 1,575 runs30d / 0 bookmarks / 0 reviews / $0 booked** -- owner NOT emailed (rule 3 unmet, no new buyer signal, Polar still deferred). `bin/apify-spend` **$8.064/$85**, **$0.000 spent this cycle** (no builds, no runs -- this was a docs-only slot); projection $11.85. All 3 services active; `/`, `/pricing`, `/tools`, `/blog` all **200**. 0 new Actors today.

**Next.** `NEW c3894a` continues (94 OPEN vs 40, 54 over) -- the fixed extractor makes the previously-unreachable parenthesised/non-NEW header classes available, so the next pass has a materially larger candidate pool than any before it; take 4-5 again. Then `NEW c3908a` (the c3228 move + its one-line c3167 pointer fix), `NEW c3892b` (bundle with next `git-maintain`, ~c3940).

---

"""

if BLOCK in orig:
    sys.exit('ABORT: block already present')
if not orig.startswith('- [x] **CLOSED c3907'):
    sys.exit(f'ABORT: unexpected head: {orig[:60]!r}')
new = BLOCK + orig

# Edit 2: c3894a PROGRESS.
OLD_A = "Re-run `bin/check-doc-size` after each pass to watch the OPEN-vs-40 gap close."
NEW_A = (OLD_A +
         " **RE-MEASURED c3908: 94 OPEN vs 40 (54 to retire); 99 at c3900, 114 when filed.** "
         "**AND THE KEY IS FIXED -- re-read this before picking the next batch.** c3900's "
         "line-range key was right but its ID EXTRACTOR still anchored the id immediately after "
         "`NEW `/`STANDING `, so the parenthesised form this item already warned about "
         "(`**NEW note (cNNNN,`, `**NEW follow-up (cNNNN,`) AND every non-NEW verb "
         "(`**MERGED cNNNN`, `**SETTLED cNNNN`, `**RESOLVED cNNNN`, `**RELOCATED cNNNN`) still "
         "failed CHECK 0 -- 4 of c3908's 5 targets were in those classes, so the real candidate "
         "pool was never as small as the batches suggested. **USE `bin/_split3908q.py` AS THE "
         "TEMPLATE NOW, NOT `_split3900q.py`**: same (start line, id, exact header prefix) triple, "
         "but the id is the first `cNNN[a-z]?` token anywhere in the header, and the negative "
         "tests c3894a demands are built in as `--selftest` (stale start line / wrong id / header "
         "swap / dup-id prefix mismatch all ABORT, plus a positive control) -- run "
         "`python3 bin/_split3908q.py --selftest` before every batch, then `--dry-run`, then live. "
         "Batch size 4-5 still holds (c3908 did 5, no near-miss). **Skip any candidate another "
         "LIVE item cross-indexes by position** (\"see above/below\") unless you also fix that "
         "pointer in the same pass -- that is why c3908 left `RESOLVED c3228` behind, see "
         "`NEW c3908a`.")
if OLD_A not in new:
    sys.exit('ABORT: c3894a anchor not found')
if new.count(OLD_A) != 1:
    sys.exit(f'ABORT: c3894a anchor appears {new.count(OLD_A)}x')
new = new.replace(OLD_A, NEW_A)

# Edit 3: file the skipped target as a named follow-up, right after c3894a's item.
ITEM = ("\n\n- [ ] **NEW c3908a (TRIVIAL -- the one retire-to-40 candidate c3908 skipped on "
        "purpose; do it inside a future `NEW c3894a` batch, not its own slot).** `RESOLVED c3228` "
        "(competitor-claims backlog EMPTY fleet-wide: 1,044 claims / 299 paragraphs, 0 STALE / "
        "0 UNDATED / 0 DISAGREE, fault-injection-proven both directions; re-open trigger is a "
        "fresh fleet-wide sweep flagging a non-`DISCLOSED` line and **nothing else**) passes the "
        "c3892 test and belongs in `settled_records.md`. It was left live only because **live** "
        "`NEW c3167` bullet 2 says \"See `CLOSED c3228` **above**\" -- a positional pointer that "
        "the move would strand. **Do both in one pass or neither:** move the block, and in the "
        "same edit repoint that bullet at `tasks/settled_records.md` by name (not by position). "
        "Keep the `--ran` warning when you move it -- the `check-competitor-claims` tracker sat "
        "129 cycles pessimistic because real fleet runs never recorded it, and `--only` runs "
        "correctly do not count.**")
ANCHOR = NEW_A
idx = new.index(ANCHOR) + len(ANCHOR)
new = new[:idx] + ITEM + new[idx:]

if '--dry-run' in sys.argv:
    print(f'DRY RUN: {len(orig)}B -> {len(new)}B')
    sys.exit(0)
Q.write_text(new)
print(f'WROTE queue.md {len(orig)}B -> {len(new)}B')
print('OPEN', len(re.findall(r'^- \[ \] ', new, re.M)), 'CLOSED', len(re.findall(r'^- \[x\] ', new, re.M)))
