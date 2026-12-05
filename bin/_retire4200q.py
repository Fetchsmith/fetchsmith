#!/root/agent/venv/bin/python
r"""Cycle 4200: ELEVENTH harvest of the settled one-off `[x]` ITEM-closure half of the
tasks/queue.md floor (`NEW c4160a`; prior harvests: c4160 `CLOSED c4046`, c4161
`CLOSED -- (a) at c4039, (b) at c4040`, c4163 `CLOSED c4104`, c4166 `CLOSED c4016`,
c4168 `CLOSED c3956`, c4170 `DONE c3840a`, c4171 `CLOSED c3456`, c4182 `CLOSED c4081`,
c4188 `CLOSED c4107`, c4197 `CLOSED c4189`).

Cloned BY NAME from bin/_retire4197q.py (newest per `ls -la bin/_retire*q.py`); CYCLE,
the target block and the pointer-rewrite step changed, per STANDING c3280.

Census re-derived FRESH this cycle (never forwarded) via the `NEW c4184b` corrected
block-boundary split on `(?m)^(?=- \[[ x]\] \*\*)` -- end a block at the next top-level
item of EITHER checkbox state. 62 `[x]` blocks / 89,699B total, of which the
slot-report blocks (`CLOSED c4196` 5,351B, `c4195` 4,610B, `c4197` 2,891B, `c4193`,
`c4062`, `c4056`, ...) are the ROTATABLE pool and are excluded from this lever by rule
(c3745/c3748). Among genuine one-off ITEM closures the fresh ranking is:
  1. `CLOSED c3796 (was NEW c3568(c))`  2,393B
  2. `CLOSED by c4177`                  2,317B   <- TAKEN
  3. `CLOSED by c4181`                  2,223B
  4. `CLOSED c3961 (was NEW c3847a)`    2,167B
  5. `CLOSED c4091 (was NEW c4088a)`    2,094B
This reproduces c4188's ranking within 2B per entry (its 2,395/2,319/2,225/2,169/2,096),
i.e. the method is stable and nothing in the tail has decayed.

WHY RANK 2 AND NOT RANK 1 -- `NEW c4160a`'s own stated preference: "prefer candidates
whose head is `CLOSED by cNNNN` ... with ZERO live inbound greps -- c4188 showed that
case costs a fraction of the time, since the pointer-rewrite step is what makes a lap
expensive." Rank 1 (`CLOSED c3796 (was NEW c3568(c))`) has TWO genuine intra-file
entanglements: line 193, where `NEW c3816a`'s reusable 12-key hazard-grep groundwork
names `CLOSED c3796` as a member of its contiguous cluster, and line 211, a SECOND
live `CLOSED c3796 (was NEW c3632)` block whose text cites "the `NEW c3568(c)`
drill-down fix" -- so retiring rank 1 costs two coupled repointing Edits for 76B more
than rank 2. Rank 3 (`CLOSED by c4181`) was CHECKED AND REJECTED, do not re-pick it:
its text carries a still-future date gate ("real `startedAt` is 2026-12-05T23:30:00Z
... rise has [not yet taken effect]") that fires LATER TODAY, so it is live state, not
history.

Retires `CLOSED by c4177` -- the `court-records-scraper` `courts` vocabulary rebuild
(stale baked `in_use=true` count 472 vs live 481), with `NEW c4167a` kept verbatim
below it per this file's never-delete convention.

WHY SAFE TO RETIRE -- fully served, nothing forward-looking left pending.
  (a) The block is POINTER-ONLY per the c4140 convention ("full narrative in
      `state/STATUS.md`'s `cycle 4177` entry"), and that pointer is ALREADY DANGLING:
      `grep -c "cycle 4177" state/STATUS.md` -> 0, `state/STATUS_ARCHIVE.md` -> 1. The
      narrative survives independently in the archive, so moving this redundant copy
      cannot break a pointer that no longer resolves into the live file anyway -- the
      same situation that made c4188's harvest safe.
  (b) The work shipped and was verified IN THIS SAME BLOCK: total stayed exactly 3363,
      every jurisdiction code byte-identical, `bin/vocab-screen court-records-scraper`
      `=> CLEAN`, build 0.1.103 pushed, `check-readme-pushed`/`check-pricing`/
      `check-disclosure` all clean. Independently re-confirmed outside queue.md:
      state/audit_dates.json records "re-ran immediately after c4177's live in_use=true
      rebuild (481 courts, harvested 2026-12-05): live total 3363 == baked 3363, live
      in_use=true 481 == b[aked]".
  (c) The ORIGINAL ITEM (`NEW c4167a`) is the thing c4177 served, so no task is pending;
      its only forward-looking sentence ("re-run `bin/vocab-screen` afterward to confirm
      `=> CLEAN`") is explicitly reported DONE in the closure head.

HAZARD GREP (intra-file, BY HAND per `NEW c3483` -- do NOT script this step).
`grep -n c4177 tasks/queue.md`  -> line 71 (the block's own head) + line 75, which is
  `NEW c4160a`'s candidate RANKING entry "`CLOSED by c4177` 2,319B" -- a provenance
  list, not a dependency. This script rewrites that entry to struck-through SPENT, the
  same bookkeeping every prior harvest in this family applied to its own candidate.
`grep -n c4167a tasks/queue.md` -> line 71 ONLY (the same head's ORIGINAL ITEM label).
`grep -n "court-jurisdictions\|in_use" tasks/queue.md` -> line 71 only, so no live OPEN
  item depends on this block for the courts-vocabulary constraint either.
So there is ONE inbound reference, it is the ranking list, and it is repointed here.

EXTERNAL hazard grep (`grep -rln c4177 tasks/ state/ notes/ bin/ actors/ site/`, and
the same for `c4167a`) checked and clean -- every hit names the ids as self-contained
provenance and none depends on this block's physical position:
  tasks/queue_archive.md, state/STATUS_ARCHIVE.md -- historical narrative (the archive
    copy of c4177's own cycle report is the thing the dangling pointer pointed at).
  state/audit_dates.json -- the quoted `vocab_audit` stamp prose above.
  state/fleet_checks.json -- a `vocab-screen` check note recording why the rebuild was
    filed as `NEW c4167a` rather than done inline (13s/req pace).
  bin/_harvest4177_inusetrue.py, bin/_rebuild4177_jurisdictions.py,
    bin/_prepend4168.py, bin/_prepend4172.py, bin/_prepend4176.py -- docstring
    provenance in one-off scripts.
  actors/court-records-scraper/src/court-jurisdictions.json -- the data file's own
    `_source` string ("per NEW c4167a/cycle 4177"), a shipped provenance credit.

Writes nothing unless the block is located unambiguously, the single inbound pointer is
rewritten exactly once, and every non-blank line of the block is findable in
settled_records.md afterwards.
"""
import re, sys

Q = 'tasks/queue.md'
R = 'tasks/settled_records.md'
CYCLE = 4200
HEAD = "- [x] **CLOSED by c4177 -- served end-to-end: fresh live `in_use=true` pull"

OLD_PTR = '`CLOSED by c4177` 2,319B, '
NEW_PTR = '~~`CLOSED by c4177` 2,319B~~ **SPENT c4200 -- harvested by `bin/_retire4200q.py` (re-measured 2,317B; taken over rank 1 for ZERO pointer-rewrite cost, see that script\'s docstring)**, '

q = open(Q, encoding='utf-8').read()
lines = q.split('\n')
starts = [i for i, l in enumerate(lines) if l.startswith(HEAD)]
assert len(starts) == 1, f'expected 1 block head, found {len(starts)}'
s = starts[0]
e = next((i for i in range(s + 1, len(lines)) if re.match(r'^- \[[ x]\] ', lines[i])), len(lines))
block = '\n'.join(lines[s:e]).rstrip('\n')
nb = [l for l in block.split('\n') if l.strip()]
print(f'block: lines {s+1}-{e}, {len(block)}B, {len(nb)} non-blank line(s)')
assert 2200 < len(block) < 2450, f'block size {len(block)}B far from the 2,317B measured -- re-read before trusting'
assert not any(l.startswith('- [ ] ') for l in block.split('\n')), 'GUARD: open bullet inside block'

new_q = '\n'.join(lines[:s] + lines[e:])
new_q = re.sub(r'\n{3,}', '\n\n', new_q)
new_q = re.sub(r'(?m)^---\n\n---\n', '---\n', new_q)

# Single inbound pointer: NEW c4160a's candidate ranking entry. Rewrite it to
# struck-through SPENT (same bookkeeping as every prior harvest in this family).
assert new_q.count(OLD_PTR) == 1, f'expected 1 ranking entry to repoint, found {new_q.count(OLD_PTR)}'
new_q = new_q.replace(OLD_PTR, NEW_PTR)

# After the rewrite, c4177 must survive ONLY inside that provenance line, and c4167a
# must be gone entirely. If a future clone retargets a block with real dependents,
# these fire.
assert 'c4167a' not in new_q, 'GUARD: c4167a still referenced after removal -- a pointer rewrite IS needed'
hits = [i + 1 for i, l in enumerate(new_q.split('\n')) if 'c4177' in l]
assert len(hits) == 1 and NEW_PTR.strip()[:20] in new_q.split('\n')[hits[0] - 1], \
    f'GUARD: c4177 survives on unexpected line(s) {hits} -- expected only the repointed ranking line'
print(f'pointer guard ok: c4167a gone, c4177 only on the repointed ranking line {hits[0]}')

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
