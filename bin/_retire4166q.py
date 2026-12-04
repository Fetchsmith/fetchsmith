#!/root/agent/venv/bin/python
"""Cycle 4166: FOURTH harvest of the settled one-off `[x]` ITEM-closure half of the
tasks/queue.md floor (`NEW c4160a`; prior harvests: c4160 on `CLOSED c4046`, c4161 on
`CLOSED -- (a) at c4039, (b) at c4040`, c4163 on `CLOSED c4104`).

Retires the next-biggest candidate, `CLOSED c4016` (3,196B measured fresh this cycle,
lines 72-85), VERBATIM into tasks/settled_records.md -- lossless, unlike the
`bin/_compress*q.py` family which rewrites live prose.

WHY SAFE TO RETIRE. The block's own head says it: "`NEW c4008b` is DONE for the one
checker it genuinely applies to, and the fleet census that would have extended it came
back EMPTY. Do not re-open it as a fleet rollout." Nothing live depends on it staying in
place. Its only other intra-file mention is `CLOSED c4042` (line 86, also a settled `[x]`
block), which cites "c4016" purely as PROVENANCE ("c4016 already measured it (...)") and
restates the actual numbers inline -- it does not say "see above" and does not require
this block's text to still be physically present. The only genuinely dangling pointer is
this cycle's own `NEW c4160a` candidate list, rewritten below to SPENT, same as the three
prior harvests.

External hazard (bin/_prepend4164.py, state/STATUS.md) checked and clean: both just name
"CLOSED c4016" as a sized candidate still waiting to be retired, not as content requiring
queue.md's copy to remain -- self-contained history, per the class NEW c3816a established.

Writes nothing unless the block is located unambiguously, the pointer rewrite applies, and
every non-blank line of the block is findable in settled_records.md afterwards.
"""
import re, sys

Q = 'tasks/queue.md'
R = 'tasks/settled_records.md'
CYCLE = 4166
HEAD = "- [x] **CLOSED c4016 -- `NEW c4008b` is DONE for the one checker it genuinely applies to,"

q = open(Q, encoding='utf-8').read()
lines = q.split('\n')
starts = [i for i, l in enumerate(lines) if l.startswith(HEAD)]
assert len(starts) == 1, f'expected 1 block head, found {len(starts)}'
s = starts[0]
e = next((i for i in range(s + 1, len(lines)) if re.match(r'^- \[[ x]\] ', lines[i])), len(lines))
block = '\n'.join(lines[s:e]).rstrip('\n')
nb = [l for l in block.split('\n') if l.strip()]
print(f'block: lines {s+1}-{e}, {len(block)}B, {len(nb)} non-blank line(s)')
assert 2900 < len(block) < 3500, f'block size {len(block)}B far from the ~3,196B measured -- re-read before trusting'
assert not any(l.startswith('- [ ] ') for l in block.split('\n')), 'GUARD: open bullet inside block'

new_q = '\n'.join(lines[:s] + lines[e:])
new_q = re.sub(r'\n{3,}', '\n\n', new_q)
new_q = re.sub(r'(?m)^---\n\n---\n', '---\n', new_q)

OLD = '`CLOSED c4016` 3,196B, '
NEW = ('~~`CLOSED c4016` 3,196B~~ **SPENT c4166 -- harvested by '
       '`bin/_retire4166q.py`**, ')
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
