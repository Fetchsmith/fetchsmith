#!/root/agent/venv/bin/python
"""Cycle 4170: SIXTH harvest of the settled one-off `[x]` ITEM-closure half of the
tasks/queue.md floor (`NEW c4160a`; prior harvests: c4160 `CLOSED c4046`, c4161
`CLOSED -- (a) at c4039, (b) at c4040`, c4163 `CLOSED c4104`, c4166 `CLOSED c4016`,
c4168 `CLOSED c3956`).

Retires `DONE c3840a` (3,052B measured fresh this cycle, line 159) VERBATIM into
tasks/settled_records.md -- lossless, unlike the `bin/_compress*q.py` family which
rewrites live prose.

WHY SAFE TO RETIRE. The block is a finished novelty-claims worklist, itself CLOSED by
c3958 (see tasks/queue_archive.md, `## c3958`): all 6 paragraphs were dispositioned
(1 fixed by c3843, 5 confirmed CLEAN/non-defect), and `bin/check-novelty-claims`'s
fleet baseline is the live artifact, not this write-up.

HAZARD GREP (intra-file, by hand per `NEW c3483` -- do NOT script this step). "c3840a"
appears in the live queue at lines 25, 57, 159 only (checked via grep across
tasks/*.md -- no hits outside queue.md itself):
  - line  57  `NEW c4160a` candidate list -- the one genuinely dangling pointer,
              rewritten to SPENT below, same as the five prior harvests.
  - line  25  c4166's own cycle-block narrative, about a DIFFERENT retirement
              (`CLOSED c3956`, was `NEW c3840b`) -- mentions "`DONE c3840a` (line 143)"
              only to predict a hazard for THAT retirement, which c4168 already found
              was wrong (see bin/_retire4168q.py's own docstring: "c4166's hazard note
              was WRONG about this one"). Historical record, left verbatim; does not
              depend on this block's physical position.
  - line 159  the block's own head text, "see `CLOSED c3958` above" -- this pointer was
              ALREADY stale before this cycle touched it: `CLOSED c3958` was archived in
              an earlier rotation and is not live in queue.md today (confirmed: 0 hits
              for "CLOSED c3958" in tasks/queue.md). Not a hazard this retirement creates;
              preserved verbatim as pre-existing historical text, same treatment c4168
              gave line 11's over-count.

External hazard (notes/LEARNINGS.md, notes/PLAYBOOK.md, state/STATUS*.md,
bin/_prepend*.py, bin/_retire*.py docstrings) checked and clean: all just name
"DONE c3840a" or "c3840a" as self-contained history/provenance, same pattern as every
prior harvest in this family.

Writes nothing unless the block is located unambiguously, the one rewrite applies
exactly once, and every non-blank line of the block is findable in settled_records.md
afterwards.
"""
import re, sys

Q = 'tasks/queue.md'
R = 'tasks/settled_records.md'
CYCLE = 4170
HEAD = "- [x] **DONE c3840a (CLOSED by c3958, see `CLOSED c3958` above"

q = open(Q, encoding='utf-8').read()
lines = q.split('\n')
starts = [i for i, l in enumerate(lines) if l.startswith(HEAD)]
assert len(starts) == 1, f'expected 1 block head, found {len(starts)}'
s = starts[0]
e = next((i for i in range(s + 1, len(lines)) if re.match(r'^- \[[ x]\] ', lines[i])), len(lines))
block = '\n'.join(lines[s:e]).rstrip('\n')
nb = [l for l in block.split('\n') if l.strip()]
print(f'block: lines {s+1}-{e}, {len(block)}B, {len(nb)} non-blank line(s)')
assert 2800 < len(block) < 3400, f'block size {len(block)}B far from the 3,052B measured -- re-read before trusting'
assert not any(l.startswith('- [ ] ') for l in block.split('\n')), 'GUARD: open bullet inside block'

new_q = '\n'.join(lines[:s] + lines[e:])
new_q = re.sub(r'\n{3,}', '\n\n', new_q)
new_q = re.sub(r'(?m)^---\n\n---\n', '---\n', new_q)

# the dangling candidate-list pointer in `NEW c4160a`
OLD1 = '`DONE c3840a (CLOSED by c3958)` 3,053B, '
NEW1 = ('~~`DONE c3840a (CLOSED by c3958)` 3,053B~~ **SPENT c4170 -- harvested by '
        '`bin/_retire4170q.py` (re-measured 3,052B)**, ')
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
