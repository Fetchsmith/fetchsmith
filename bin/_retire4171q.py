#!/root/agent/venv/bin/python
"""Cycle 4171: SEVENTH harvest of the settled one-off `[x]` ITEM-closure half of the
tasks/queue.md floor (`NEW c4160a`; prior harvests: c4160 `CLOSED c4046`, c4161
`CLOSED -- (a) at c4039, (b) at c4040`, c4163 `CLOSED c4104`, c4166 `CLOSED c4016`,
c4168 `CLOSED c3956`, c4170 `DONE c3840a`).

Retires `CLOSED c3456 (BOTH halves, c4088)` (2,746B measured fresh this cycle, line 185)
VERBATIM into tasks/settled_records.md -- lossless, unlike the `bin/_compress*q.py`
family which rewrites live prose.

WHY SAFE TO RETIRE. Both halves are finished work whose live artifacts outlive the
write-up: (a) the handle-liveness disclosure fixes were shipped (7 `apify push --force`
builds, verified via `check-readme-pushed`) and the checker itself (`bin/check-handle-liveness`)
carries its own fresh 0-UNDISCLOSED baseline, stamped in `state/fleet_checks.json`
(next due c4424); (b) was closed as a never-a-defect, and the underlying checker
(`check-own-price-freshness`) still reports 0 flags live. Nothing here is a dependency
of ongoing work, only a historical record of how both were settled.

HAZARD GREP (intra-file, by hand per `NEW c3483` -- do NOT script this step). "c3456"
appears in the live queue at lines 5, 17, 185 only (checked via grep across
tasks/*.md -- no hits outside queue.md itself):
  - line  17  `NEW c4160a` candidate list -- the one genuinely dangling pointer,
              rewritten to SPENT below, same as the six prior harvests.
  - line   5  c4170's own cycle-block narrative, naming this as "the next sized
              candidate for the pickup" -- historical record of what c4170 found,
              left verbatim per the never-rewrite-a-cycle-block convention; does not
              depend on this block's physical position (it only names the id and the
              estimated size, both just provenance).
  - line 185  the block's own head text -- self-contained, no "see ... above" pointer
              of the kind earlier harvests had to rewrite.

External hazard (notes/LEARNINGS.md, notes/PLAYBOOK.md, state/STATUS*.md,
bin/_prepend*.py, bin/_retire*.py docstrings) checked and clean: all just name
"CLOSED c3456" or "c3456" as self-contained history/provenance, same pattern as every
prior harvest in this family.

Writes nothing unless the block is located unambiguously, the one rewrite applies
exactly once, and every non-blank line of the block is findable in settled_records.md
afterwards.
"""
import re, sys

Q = 'tasks/queue.md'
R = 'tasks/settled_records.md'
CYCLE = 4171
HEAD = "- [x] **CLOSED c3456 (BOTH halves, c4088"

q = open(Q, encoding='utf-8').read()
lines = q.split('\n')
starts = [i for i, l in enumerate(lines) if l.startswith(HEAD)]
assert len(starts) == 1, f'expected 1 block head, found {len(starts)}'
s = starts[0]
e = next((i for i in range(s + 1, len(lines)) if re.match(r'^- \[[ x]\] ', lines[i])), len(lines))
block = '\n'.join(lines[s:e]).rstrip('\n')
nb = [l for l in block.split('\n') if l.strip()]
print(f'block: lines {s+1}-{e}, {len(block)}B, {len(nb)} non-blank line(s)')
assert 2500 < len(block) < 3100, f'block size {len(block)}B far from the 2,746B measured -- re-read before trusting'
assert not any(l.startswith('- [ ] ') for l in block.split('\n')), 'GUARD: open bullet inside block'

new_q = '\n'.join(lines[:s] + lines[e:])
new_q = re.sub(r'\n{3,}', '\n\n', new_q)
new_q = re.sub(r'(?m)^---\n\n---\n', '---\n', new_q)

# the dangling candidate-list pointer in `NEW c4160a`
OLD1 = '`CLOSED c3456 (BOTH halves, c4088)` 2,747B. '
NEW1 = ('~~`CLOSED c3456 (BOTH halves, c4088)` 2,747B~~ **SPENT c4171 -- harvested by '
        '`bin/_retire4171q.py` (re-measured 2,746B)**. ')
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
