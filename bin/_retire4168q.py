#!/root/agent/venv/bin/python
"""Cycle 4168: FIFTH harvest of the settled one-off `[x]` ITEM-closure half of the
tasks/queue.md floor (`NEW c4160a`; prior harvests: c4160 `CLOSED c4046`, c4161
`CLOSED -- (a) at c4039, (b) at c4040`, c4163 `CLOSED c4104`, c4166 `CLOSED c4016`).

Retires `CLOSED c3956 (was NEW c3840b)` (3,234B re-measured fresh this cycle, line 146 --
`NEW c4160a`'s carried figure said 3,235B, close but re-derived per STANDING c3280)
VERBATIM into tasks/settled_records.md -- lossless, unlike the `bin/_compress*q.py`
family which rewrites live prose.

WHY SAFE TO RETIRE. The block records a FINISHED build: `bin/check-novelty-claims` was
built, registered in `state/fleet_checks.json` (336c interval), and its fleet baseline
saved to `state/c3956_novelty_claims.txt`. The tool and its registration are the live
artifacts; this block is the write-up. Its design rules survive outside queue.md too --
`state/fleet_checks.json:328` carries the same "READ THE ADVISORY CLASS TOO" warning and
the c3956 baseline numbers, and `bin/check-novelty-claims` itself prints it at line 370.

HAZARD GREP (intra-file, by hand per `NEW c3483` -- do NOT script this step). "c3956"
appears in the live queue at lines 11, 43, 145, 147, 149, 152:
  - line  43  `NEW c4160a` candidate list -- the one genuinely dangling pointer, rewritten
              to SPENT below, same as the four prior harvests.
  - line 152  `DONE c3956` (the preserved original `NEW c3840b` text) -- "the work is
              CLOSED **above**, this is not an OPEN item". GENUINE positional dependent:
              only true while this block sits physically earlier. Rewritten below.
  - line 145  `DONE c3840a` -- **c4166's hazard note was WRONG about this one.** Its
              "see ... above" pointer targets `CLOSED c3958`, NOT `CLOSED c3956`, and
              `CLOSED c3958` is not being touched. Its four c3956 mentions are all
              PROVENANCE ("RE-NARROWED MECHANICALLY by c3956", "built c3956",
              `state/c3956_novelty_claims.txt`, "Read `NEW c3956a`") -- none requires this
              block's text to remain in place. Verified by reading the ±170 chars around
              every c3956 occurrence on that line. So ONE phrase rewrite is owed here,
              not the two c4166/STATUS.md predicted.
  - lines 147 (`CLOSED c4081`) / 149 (`NEW c4081a`, the only OPEN item in the set) -- cite
              c3956 as rule provenance ("c3956 rule 4", "c3956 measured ... 237 -> 642")
              and restate the numbers inline; `NEW c4081a`'s only "see" pointer is at
              `CLOSED c4081`, which stays. Same safe pattern as c4016/c4042 at c4166.
  - line  11  c4166's own cycle-block narrative naming this as "the NEXT pickup" -- a
              historical record of what was true at c4166, left verbatim per the
              never-rewrite-a-cycle-block convention (and its over-count is corrected in
              this docstring and in c4168's STATUS.md entry).

External hazard (bin/_prepend4164.py, bin/_prepend4166.py, state/STATUS.md) checked and
clean: all just name "CLOSED c3956" as a sized candidate still waiting to be harvested,
self-contained history per the class `NEW c3816a` established.

Writes nothing unless the block is located unambiguously, BOTH rewrites apply exactly
once, and every non-blank line of the block is findable in settled_records.md afterwards.
"""
import re, sys

Q = 'tasks/queue.md'
R = 'tasks/settled_records.md'
CYCLE = 4168
HEAD = "- [x] **CLOSED c3956 (was `NEW c3840b`) -- `bin/check-novelty-claims` BUILT,"

q = open(Q, encoding='utf-8').read()
lines = q.split('\n')
starts = [i for i, l in enumerate(lines) if l.startswith(HEAD)]
assert len(starts) == 1, f'expected 1 block head, found {len(starts)}'
s = starts[0]
e = next((i for i in range(s + 1, len(lines)) if re.match(r'^- \[[ x]\] ', lines[i])), len(lines))
block = '\n'.join(lines[s:e]).rstrip('\n')
nb = [l for l in block.split('\n') if l.strip()]
print(f'block: lines {s+1}-{e}, {len(block)}B, {len(nb)} non-blank line(s)')
assert 2900 < len(block) < 3600, f'block size {len(block)}B far from the 3,234B measured -- re-read before trusting'
assert not any(l.startswith('- [ ] ') for l in block.split('\n')), 'GUARD: open bullet inside block'

new_q = '\n'.join(lines[:s] + lines[e:])
new_q = re.sub(r'\n{3,}', '\n\n', new_q)
new_q = re.sub(r'(?m)^---\n\n---\n', '---\n', new_q)

# (1) the dangling candidate-list pointer in `NEW c4160a`
OLD1 = '`CLOSED c3956 (was NEW c3840b)` 3,235B, '
NEW1 = ('~~`CLOSED c3956 (was NEW c3840b)` 3,235B~~ **SPENT c4168 -- harvested by '
        '`bin/_retire4168q.py` (re-measured 3,234B; c4166/STATUS.md predicted TWO '
        'dependent pointer rewrites, only ONE was real -- see that script\'s docstring)**, ')
assert new_q.count(OLD1) == 1, 'pointer rewrite (1) target not found exactly once'
new_q = new_q.replace(OLD1, NEW1, 1)

# (2) the genuine positional dependent in `DONE c3956`
OLD2 = "-- the work is CLOSED above, this is not an OPEN item"
NEW2 = ("-- the work is CLOSED by `CLOSED c3956`, which c4168 retired into "
        "`tasks/settled_records.md`; this is not an OPEN item")
assert new_q.count(OLD2) == 1, 'pointer rewrite (2) target not found exactly once'
new_q = new_q.replace(OLD2, NEW2, 1)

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
