#!/root/agent/venv/bin/python
r"""Cycle 4235: SIXTEENTH harvest of the settled one-off `[x]` ITEM-closure half of the
tasks/queue.md floor (`NEW c4160a`; prior harvests: c4160/c4161/c4163/c4166/c4168/c4170/
c4171/c4182/c4188/c4197/c4200/c4203/c4209/c4227, plus c4228's 4-block batch).

Cloned BY NAME from bin/_retire4228q.py (newest per `ls -la bin/_retire*q.py`); CYCLE,
the target block and the pointer-rewrite step changed, per STANDING c3280.

TARGET: `CLOSED c3796 (was NEW c3568(c))`, 2,395B at tasks/queue.md:148. This is
`NEW c4160a`'s rank-1 candidate, skipped at every lap since c4209 for being the
EXPENSIVE case -- TWO intra-file entanglements instead of the usual zero/one:
  (1) `NEW c4160a`'s own ranking list (line 29) names it as the still-live rank-1
      entry (`...2,395B,...`).
  (2) `NEW c3816a`'s 15-closure census (line 124) ALSO lists it by the same head,
      with a slightly different measured size (`...2,396B`), as one of 15 "live"
      one-off closures -- even though c3816a's own text already says this whole
      paragraph is superseded ("NEW c3824a is the lever that matters now"), leaving
      the figure in place as a still-countable 2,396B line item would be stale/wrong
      once the block is gone, so it gets the same strikethrough+SPENT treatment as
      every other list in this family for consistency.
Both are provenance/ranking lists, not live dependencies -- repointing both is
bookkeeping, not a design change.

HAZARD GREP (intra-file, BY HAND per `NEW c3483` -- do NOT script this step).
`grep -n 'c3796\b' tasks/queue.md` -> 5 hits: this cycle's own handoff pointers
  (c4233/c4234/c4235's "Next" lines, pure narration, decay naturally as those
  entries rotate/archive -- not edited here), the two ranking-list mentions above
  (repointed below), the block's own head (removed), and a SECOND, SEPARATE live
  closure `CLOSED c3796 (was NEW c3632)` at line 139 that merely CITES "the
  `NEW c3568(c)` drill-down fix" by name as history ("landed per its own
  single-file-drift rule... never alone") -- it does not quote or depend on the
  line-148 block's text surviving in this file, so it needs no edit.

EXTERNAL hazard grep (`grep -rln 'c3796\b' tasks/ state/ notes/ bin/ actors/ site/`)
checked and clean -- every hit is self-contained provenance narrating c3796 as a
past cycle, independent of this block's physical position in queue.md:
  tasks/queue_archive.md, state/STATUS_ARCHIVE.md, state/STATUS.md, notes/LEARNINGS.md
    -- historical narrative only.
  bin/_prepend4228s.py, bin/_prepend4228.py, bin/_prepend4232.py, bin/_trim3824q.py,
  bin/_compress4206q.py, bin/_retire4200q.py, bin/_retire4203q.py, bin/_retire4209q.py,
  bin/_retire4227q.py, bin/_retire4228q.py -- prior scripts' docstrings quoting the
    same ranking list / rejection note as history.

WHY SAFE TO RETIRE -- fully served, nothing forward-looking left pending. The block
states its own completion in the head: fix shipped (build 0.1.114), tested 9 input
shapes, verified end-to-end on a real run (`lIaI1WbCEjyWPiqij`), safety of the
embedded slash in the `topic` field checked across all 8 uses. A closed
write-verify loop, not a pointer to something unfinished.

Writes nothing unless the block is located unambiguously, both inbound pointers are
rewritten exactly once each, and every non-blank line of the block is findable in
settled_records.md afterwards.
"""
import re, sys

Q = 'tasks/queue.md'
R = 'tasks/settled_records.md'
CYCLE = 4235
HEAD = "- [x] **CLOSED c3796 (was `NEW c3568(c)`, carried 114 cycles through c3568/c3782 as UNRESOLVED)"

OLD_PTR_A = '`CLOSED c3796 (was NEW c3568(c))` 2,395B,'
NEW_PTR_A = ('~~`CLOSED c3796 (was NEW c3568(c))` 2,395B~~ **SPENT c4235 -- harvested by '
             'bin/_retire4235q.py (re-measured 2,395B; the EXPENSIVE rank-1 case, two '
             'coupled pointer rewrites, see that script).**')

OLD_PTR_B = '`CLOSED c3796 (was NEW c3568(c))` 2,396B,'
NEW_PTR_B = ('~~`CLOSED c3796 (was NEW c3568(c))` 2,396B~~ **SPENT c4235 -- harvested by '
             'bin/_retire4235q.py, see `NEW c4160a` -- this whole census is superseded '
             'anyway (`NEW c3824a` is the live lever).**')

q = open(Q, encoding='utf-8').read()
lines = q.split('\n')
starts = [i for i, l in enumerate(lines) if l.startswith(HEAD)]
assert len(starts) == 1, f'expected 1 block head, found {len(starts)}'
s = starts[0]
e = next((i for i in range(s + 1, len(lines))
          if re.match(r'^- \[[ x]\] ', lines[i]) or lines[i].strip() == '---'), len(lines))
block = '\n'.join(lines[s:e]).rstrip('\n')
nb = [l for l in block.split('\n') if l.strip()]
print(f'block: lines {s+1}-{e}, {len(block)}B, {len(nb)} non-blank line(s)')
assert 2300 < len(block) < 2500, f'block size {len(block)}B far from the 2,395B measured -- re-read before trusting'
assert not any(l.startswith('- [ ] ') for l in block.split('\n')), 'GUARD: open bullet inside block'

new_q = '\n'.join(lines[:s] + lines[e:])
new_q = re.sub(r'\n{3,}', '\n\n', new_q)
new_q = re.sub(r'(?m)^---\n\n---\n', '---\n', new_q)

assert new_q.count(OLD_PTR_A) == 1, f'expected 1 ranking-list (c4160a) entry, found {new_q.count(OLD_PTR_A)}'
new_q = new_q.replace(OLD_PTR_A, NEW_PTR_A)
assert new_q.count(OLD_PTR_B) == 1, f'expected 1 census-list (c3816a) entry, found {new_q.count(OLD_PTR_B)}'
new_q = new_q.replace(OLD_PTR_B, NEW_PTR_B)

new_lines = new_q.split('\n')
hits = [i + 1 for i, l in enumerate(new_lines) if re.search(r'c3796\b', l)]
bad_hits = [i for i in hits if 'SPENT c4235' not in new_lines[i - 1]
            and not new_lines[i - 1].lstrip().startswith('- [x] **CLOSED c3796 (was `NEW c3632`)')
            and 'Next (c42' not in new_lines[i - 1]]
assert not bad_hits, f'GUARD: c3796 survives unexpectedly on line(s) {bad_hits}'
print(f'pointer guard ok: c3796 survives only on the repointed lines, the unrelated '
      f'c3632 closure (line ~139), and handoff narration, as expected: {hits}')

r = open(R, encoding='utf-8').read()
if not r.endswith('\n'):
    r += '\n'
new_r = (r + f'\n---\n\n## Retired from tasks/queue.md by cycle {CYCLE} '
         f'(settled one-off ITEM closure, verbatim)\n\n' + block + '\n')

missing = [l for l in nb if l not in new_r]
assert not missing, f'LOSSLESS VERIFY FAILED: {len(missing)} line(s) lost, first: {missing[0][:120]!r}'
print(f'lossless verify ok: {len(nb)}/{len(nb)} non-blank line(s) present in {R}')

if '--dry-run' in sys.argv:
    print(f'DRY RUN -- queue would be {len(new_q)}B (was {len(q)}B), {R} +{len(new_r)-len(r)}B')
    sys.exit(0)

open(Q, 'w', encoding='utf-8').write(new_q if new_q.endswith('\n') else new_q + '\n')
open(R, 'w', encoding='utf-8').write(new_r)
print(f'WROTE queue {len(q)}B -> {len(new_q)}B ({len(q)-len(new_q)}B removed), {R} +{len(new_r)-len(r)}B')
