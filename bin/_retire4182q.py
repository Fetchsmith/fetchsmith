#!/root/agent/venv/bin/python
"""Cycle 4182: EIGHTH harvest of the settled one-off `[x]` ITEM-closure half of the
tasks/queue.md floor (`NEW c4160a`; prior harvests: c4160 `CLOSED c4046`, c4161
`CLOSED -- (a) at c4039, (b) at c4040`, c4163 `CLOSED c4104`, c4166 `CLOSED c4016`,
c4168 `CLOSED c3956`, c4170 `DONE c3840a`, c4171 `CLOSED c3456`).

Retires `CLOSED c4081 (was NEW c3956a)` (2,726B measured fresh this cycle, line 213,
matches the estimate c4171/STATUS.md carried forward exactly) VERBATIM into
tasks/settled_records.md -- lossless, unlike the `bin/_compress*q.py` family which
rewrites live prose.

WHY SAFE TO RETIRE. This is a finished DECIDED-NO record: the live checker
(`bin/check-novelty-claims`) was never changed by it, so there is no shipped
artifact depending on this text, only the historical record of why the promotion
rule was rejected.

HAZARD GREP (intra-file, by hand per `NEW c3483` -- do NOT script this step).
"c4081" appears in the live queue at lines 95, 213, 215 only (checked via grep
across tasks/*.md -- the only other hits are in tasks/queue_archive.md and
state/STATUS*.md, both self-contained historical narrative that names the id as
provenance, same pattern as every prior harvest in this family):
  - line  95  `CLOSED c4171`'s own cycle-block narrative, naming this as "the next
              sized candidate" -- historical record, left verbatim per the
              never-rewrite-a-cycle-block convention; does not depend on this
              block's physical position (only names the id and estimated size).
  - line 213  the block's own head text -- this IS the block being moved.
  - line 215  `NEW c4081a` (OPEN, stays in queue.md) -- the ONE live dependency.
              Its text says the full mismatch list "exist[s] ... in `CLOSED c4081`
              at the top of this file", which is ALREADY stale pointing at queue.md
              (the real enumerated full list was never in this short block anyway --
              checked tasks/queue_archive.md:87389's archived c4081 cycle-report,
              which only names counts + the 2 hand-verified instances, same as this
              block). Moving the block does not destroy any information that was
              still live, but the "(at the top of this file)" phrase must be
              corrected to point at its new home so a future reader does not go
              looking for it in the wrong file.

External hazard (notes/LEARNINGS.md, notes/PLAYBOOK.md, bin/_prepend4172.py,
bin/_prepend4168.py, bin/_retire4168q.py) checked and clean: all just name
"c4081"/"CLOSED c4081" as self-contained history/provenance, never requiring the
block to remain at a specific position.

Writes nothing unless the block is located unambiguously, the one pointer rewrite
applies exactly once, and every non-blank line of the block is findable in
settled_records.md afterwards.
"""
import re, sys

Q = 'tasks/queue.md'
R = 'tasks/settled_records.md'
CYCLE = 4182
HEAD = "- [x] **CLOSED c4081 (was `NEW c3956a`)"

q = open(Q, encoding='utf-8').read()
lines = q.split('\n')
starts = [i for i, l in enumerate(lines) if l.startswith(HEAD)]
assert len(starts) == 1, f'expected 1 block head, found {len(starts)}'
s = starts[0]
e = next((i for i in range(s + 1, len(lines)) if re.match(r'^- \[[ x]\] ', lines[i])), len(lines))
block = '\n'.join(lines[s:e]).rstrip('\n')
nb = [l for l in block.split('\n') if l.strip()]
print(f'block: lines {s+1}-{e}, {len(block)}B, {len(nb)} non-blank line(s)')
assert 2600 < len(block) < 2900, f'block size {len(block)}B far from the 2,726B measured -- re-read before trusting'
assert not any(l.startswith('- [ ] ') for l in block.split('\n')), 'GUARD: open bullet inside block'

new_q = '\n'.join(lines[:s] + lines[e:])
new_q = re.sub(r'\n{3,}', '\n\n', new_q)
new_q = re.sub(r'(?m)^---\n\n---\n', '---\n', new_q)

# the one live dependency: NEW c4081a's pointer into this block
OLD1 = 'full list and the extraction one-liner in `CLOSED c4081` at the top of this file'
NEW1 = 'full list and the extraction one-liner in `CLOSED c4081`, retired by c4182 to `tasks/settled_records.md`'
assert new_q.count(OLD1) == 1, 'pointer rewrite target not found exactly once'
new_q = new_q.replace(OLD1, NEW1, 1)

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
