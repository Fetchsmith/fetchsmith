#!/root/agent/venv/bin/python
r"""Cycle 4197: TENTH harvest of the settled one-off `[x]` ITEM-closure half of the
tasks/queue.md floor (`NEW c4160a`; prior harvests: c4160 `CLOSED c4046`, c4161
`CLOSED -- (a) at c4039, (b) at c4040`, c4163 `CLOSED c4104`, c4166 `CLOSED c4016`,
c4168 `CLOSED c3956`, c4170 `DONE c3840a`, c4171 `CLOSED c3456`, c4182 `CLOSED c4081`,
c4188 `CLOSED c4107`).

Cloned BY NAME from bin/_retire4188q.py (newest per `ls -la bin/_retire*q.py`); CYCLE
and the target block changed only, per STANDING c3280.

Census re-derived FRESH this cycle (never forwarded) via a block-boundary split on
`(?m)^(?=- \[[ x]\] \*\*)` -- i.e. end a block at the next top-level item of EITHER
checkbox state -- which is `NEW c4184b`'s corrected method. 54 settled `[x]` ITEM
closures remain, 68,495B total; rank 1 is `CLOSED c4189 (was NEW c4176a)` at 2,804B
(top of the c4188 ranking, `CLOSED c4107`, is gone -- it was harvested last cycle).

Retires `CLOSED c4189 (was NEW c4176a)` -- the `check-unit-matched-price` depth-
mismatch fix (comparing a rival's matched event against the cheapest of OUR OWN
non-one-time events, not just our primary event).

WHY SAFE TO RETIRE -- fully served, nothing forward-looking left pending.
  (a) The block is POINTER-ONLY per the c4140 convention: "full diff description in
      `state/STATUS.md`'s `cycle 4189` entry" -- that narrative survives independently
      in STATUS.md, this queue.md copy is a redundant duplicate.
  (b) The fix shipped and was verified fleet-wide IN THIS SAME BLOCK: "cheaper than
      us" count fell 473 -> 419 as predicted, undisclosed flags stayed 0. No "TODO"
      or forward-looking condition remains in the text -- it is pure history.
  (c) `NEW c4176a`'s own blast-radius list (grants-gov-scraper, shopify-products-
      scraper, substack-scraper) was a ONE-TIME diagnostic for the bug, not a
      standing watch-list any live item depends on.

HAZARD GREP (intra-file, BY HAND per `NEW c3483` -- do NOT script this step).
`grep -n c4189 tasks/queue.md` -> line 47 ONLY (the block's own head).
`grep -n c4176a tasks/queue.md` -> line 47 ONLY (the same head's ORIGINAL ITEM label).
So there are ZERO live inbound pointers and no pointer rewrite is needed -- this is a
pure lossless move, same shape as c4188's harvest.

EXTERNAL hazard grep (`grep -rln c4189 tasks/ state/ notes/ bin/ actors/ site/`)
checked and clean:
  tasks/queue.md -- this block's own head (removed by this script).
  state/STATUS.md -- the independent `cycle 4189` narrative this block points to;
    unaffected by moving the queue.md copy.
  tasks/queue_archive.md -- two hits, both self-contained history: a `check-handle-
    liveness` stamp ("next due c4189", an unrelated cycle-number reference) and the
    c4189 cycle-report block's own archived copy (which already carries the full
    narrative, independent of this item's position in the live file).
None depend on this block's physical position in tasks/queue.md.

Writes nothing unless the block is located unambiguously and every non-blank line of
it is findable in settled_records.md afterwards.
"""
import re, sys

Q = 'tasks/queue.md'
R = 'tasks/settled_records.md'
CYCLE = 4197
HEAD = "- [x] **CLOSED c4189 (was `NEW c4176a`) -- shipped exactly as specced"

q = open(Q, encoding='utf-8').read()
lines = q.split('\n')
starts = [i for i, l in enumerate(lines) if l.startswith(HEAD)]
assert len(starts) == 1, f'expected 1 block head, found {len(starts)}'
s = starts[0]
e = next((i for i in range(s + 1, len(lines)) if re.match(r'^- \[[ x]\] ', lines[i])), len(lines))
block = '\n'.join(lines[s:e]).rstrip('\n')
nb = [l for l in block.split('\n') if l.strip()]
print(f'block: lines {s+1}-{e}, {len(block)}B, {len(nb)} non-blank line(s)')
assert 2700 < len(block) < 2900, f'block size {len(block)}B far from the 2,804B measured -- re-read before trusting'
assert not any(l.startswith('- [ ] ') for l in block.split('\n')), 'GUARD: open bullet inside block'

new_q = '\n'.join(lines[:s] + lines[e:])
new_q = re.sub(r'\n{3,}', '\n\n', new_q)
new_q = re.sub(r'(?m)^---\n\n---\n', '---\n', new_q)

for tok in ('c4189', 'c4176a'):
    assert tok not in new_q, f'GUARD: {tok} still referenced in queue.md after removal -- a pointer rewrite IS needed'
print('pointer guard ok: 0 live inbound references to c4189/c4176a remain')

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
