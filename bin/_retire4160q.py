#!/root/agent/venv/bin/python
"""Cycle 4160: FIRST harvest of the settled one-off `[x]` ITEM-closure half of the
tasks/queue.md floor, the lever this cycle sized and filed as `NEW c4160a`. Retires the
single biggest candidate, `CLOSED c4046 (was NEW c3812a)` (9,001B measured live), VERBATIM
into tasks/settled_records.md -- lossless, unlike the `bin/_compress*q.py` family which
rewrites live prose.

WHY THIS BLOCK IS SAFE TO RETIRE. It is fully settled in its own text: the decision taken
was "leave it, document it", the docstring note shipped, the audit it asked for is done,
and its own spawned sub-item `NEW c4046a` is CLOSED c4077 with all 4 of 4 questions
resolved and 0 live defects found. Nothing is owed.

INTRA-FILE HAZARD READ DONE BY HAND (the whole cost of this lever per `NEW c3816a`, and
NOT scriptable per `NEW c3483`): grepped `c3812a`, `c4046`, `c4046a` across the live queue.
Every hit is either inside the block itself (lines 177/179/180) or inside this cycle's own
`NEW c4160a` item (line 15), which names it as the candidate -- so the only pointer that
would dangle is one written minutes ago, and this script rewrites it in the same pass to
record c4046 as SPENT. No OPEN item depends on it. External hazards are the class
`NEW c3816a` already established as clean (self-contained history in `_trim*` docstrings,
notes/LEARNINGS.md, notes/PLAYBOOK.md, state/STATUS*.md).

Writes nothing unless the block is located unambiguously, the pointer rewrite applies, and
every non-blank line of the block is findable in settled_records.md afterwards.
"""
import re, sys

Q = 'tasks/queue.md'
R = 'tasks/settled_records.md'
CYCLE = 4160
HEAD = '- [x] **CLOSED c4046 (was `NEW c3812a`)'

q = open(Q, encoding='utf-8').read()
lines = q.split('\n')
starts = [i for i, l in enumerate(lines) if l.startswith(HEAD)]
assert len(starts) == 1, f'expected 1 block head, found {len(starts)}'
s = starts[0]
e = next((i for i in range(s + 1, len(lines)) if re.match(r'^- \[[ x]\] ', lines[i])), len(lines))
block = '\n'.join(lines[s:e]).rstrip('\n')
nb = [l for l in block.split('\n') if l.strip()]
print(f'block: lines {s+1}-{e}, {len(block)}B, {len(nb)} non-blank line(s)')
assert len(block) > 8000, 'block much smaller than the 9,001B measured -- re-read before trusting'
assert not any(l.startswith('- [ ] ') for l in block.split('\n')), 'GUARD: open bullet inside block'

new_q = '\n'.join(lines[:s] + lines[e:])
# collapse the separator run the removal leaves behind
new_q = re.sub(r'\n{3,}', '\n\n', new_q)
new_q = re.sub(r'(?m)^---\n\n---\n', '---\n', new_q)

# rewrite the one pointer that would otherwise dangle (this cycle's own NEW c4160a)
OLD = ('`CLOSED c4046 (was NEW c3812a)` **9,001B** (fully settled -- its own `NEW c4046a` '
       'sub-item is CLOSED c4077 with all 4 questions resolved and 0 live defects), ')
NEW = ('~~`CLOSED c4046 (was NEW c3812a)` 9,001B~~ **SPENT c4160 -- this candidate was '
       'harvested in the same cycle that filed the item, by `bin/_retire4160q.py`; it is '
       'the worked example, read it before doing the next one**, ')
assert new_q.count(OLD) == 1, 'pointer rewrite target not found exactly once'
new_q = new_q.replace(OLD, NEW, 1)

r = open(R, encoding='utf-8').read()
if not r.endswith('\n'):
    r += '\n'
new_r = (r + f'\n---\n\n## Retired from tasks/queue.md by cycle {CYCLE} '
         f'(settled one-off ITEM closure, verbatim)\n\n' + block + '\n')

# LOSSLESS VERIFY
missing = [l for l in nb if l not in new_r]
assert not missing, f'LOSSLESS VERIFY FAILED: {len(missing)} line(s) lost, first: {missing[0][:120]!r}'
print(f'lossless verify ok: {len(nb)}/{len(nb)} non-blank line(s) present in {R}')

if '--dry-run' in sys.argv:
    print(f'DRY RUN -- queue would be {len(new_q)}B (was {len(q)}B), {R} +{len(new_r)-len(r)}B')
    sys.exit(0)

open(Q, 'w', encoding='utf-8').write(new_q if new_q.endswith('\n') else new_q + '\n')
open(R, 'w', encoding='utf-8').write(new_r)
print(f'WROTE queue {len(q)}B -> {len(new_q)}B ({len(q)-len(new_q)}B removed), {R} +{len(new_r)-len(r)}B')
