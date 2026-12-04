#!/root/agent/venv/bin/python
"""Cycle 4161: SECOND harvest of the settled one-off `[x]` ITEM-closure half of the
tasks/queue.md floor (`NEW c4160a`, filed and first-spent by `bin/_retire4160q.py` on
`CLOSED c4046`). Retires the next-biggest candidate, `CLOSED -- (a) at c4039, (b) at
c4040` (3,879B measured at filing time, 3,878B re-measured live this cycle), VERBATIM
into tasks/settled_records.md -- lossless, unlike the `bin/_compress*q.py` family which
rewrites live prose.

WHY THIS BLOCK IS SAFE TO RETIRE. Its own header says it: "BOTH PIECES DONE; this is
NOT an OPEN item". Part (a) is a shipped, tested fix (check-own-source-count's const_len
parser). Part (b) is a completed census whose one real finding was already spun out as
its own item, `NEW c4040a` -- and that id appears nowhere else in the live queue (grepped),
so nothing live depends on this block staying in place.

INTRA-FILE HAZARD READ DONE BY HAND (per NEW c3816a / c4160's method, NOT scriptable per
NEW c3483): grepped c4039, c4040, c4040a, c4024 across the live queue. Every hit is either
inside the block itself or inside this cycle's own NEW c4160a item (line 15), which names
this block as a sized candidate -- the only pointer that would dangle, so this script
rewrites it in the same pass to record it as SPENT, exactly like the c4046 precedent.
External hazards are the class NEW c3816a already established as clean.

Writes nothing unless the block is located unambiguously, the pointer rewrite applies, and
every non-blank line of the block is findable in settled_records.md afterwards.
"""
import re, sys

Q = 'tasks/queue.md'
R = 'tasks/settled_records.md'
CYCLE = 4161
HEAD = '- [x] **CLOSED -- (a) at c4039, (b) at c4040.'

q = open(Q, encoding='utf-8').read()
lines = q.split('\n')
starts = [i for i, l in enumerate(lines) if l.startswith(HEAD)]
assert len(starts) == 1, f'expected 1 block head, found {len(starts)}'
s = starts[0]
e = next((i for i in range(s + 1, len(lines)) if re.match(r'^- \[[ x]\] ', lines[i])), len(lines))
block = '\n'.join(lines[s:e]).rstrip('\n')
nb = [l for l in block.split('\n') if l.strip()]
print(f'block: lines {s+1}-{e}, {len(block)}B, {len(nb)} non-blank line(s)')
assert 3500 < len(block) < 4300, f'block size {len(block)}B far from the ~3,878B measured -- re-read before trusting'
assert not any(l.startswith('- [ ] ') for l in block.split('\n')), 'GUARD: open bullet inside block'

new_q = '\n'.join(lines[:s] + lines[e:])
new_q = re.sub(r'\n{3,}', '\n\n', new_q)
new_q = re.sub(r'(?m)^---\n\n---\n', '---\n', new_q)

OLD = '`CLOSED -- (a) at c4039, (b) at c4040` 3,879B, '
NEW = ('~~`CLOSED -- (a) at c4039, (b) at c4040` 3,879B~~ **SPENT c4161 -- harvested by '
       '`bin/_retire4161q.py`**, ')
assert new_q.count(OLD) == 1, 'pointer rewrite target not found exactly once'
new_q = new_q.replace(OLD, NEW, 1)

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
