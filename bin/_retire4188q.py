#!/root/agent/venv/bin/python
r"""Cycle 4188: NINTH harvest of the settled one-off `[x]` ITEM-closure half of the
tasks/queue.md floor (`NEW c4160a`; prior harvests: c4160 `CLOSED c4046`, c4161
`CLOSED -- (a) at c4039, (b) at c4040`, c4163 `CLOSED c4104`, c4166 `CLOSED c4016`,
c4168 `CLOSED c3956`, c4170 `DONE c3840a`, c4171 `CLOSED c3456`, c4182 `CLOSED c4081`).

Cloned BY NAME from bin/_retire4182q.py (newest per `ls -la bin/_retire*q.py`);
CYCLE and the target block changed only, per STANDING c3280.

Retires `CLOSED c4107 (was NEW c4104a)` -- the LARGEST genuine candidate in the live
file at 2,672B, measured fresh this cycle with `NEW c4184b`'s CORRECTED sizing method
(split on `(?m)^(?=- \[[ x]\] \*\*)`, i.e. end a block at the next top-level item of
EITHER checkbox state, then filter to `[x]` heads -- the old `^(?=- \[x\] \*\*)` split
swallowed every OPEN item in between and inflated sizes ~45x). Census re-derived from
scratch: 54 one-off `[x]` ITEM closures totalling 68,450B; this is rank 1.

WHY SAFE TO RETIRE -- this block is a POINTER STUB whose pointer is already dead AND
whose one live-looking claim is now FALSE.
  (a) Its head says "see `CLOSED c4107` at the top of this file for the full writeup".
      That cycle-report block was rotated out of queue.md long ago (it now lives in
      tasks/queue_archive.md), so the pointer has been dangling for many cycles --
      moving the stub cannot break a pointer that already resolves nowhere live.
  (b) The one piece of forward-looking information it carried -- "the title-edit
      constraint (get a `store-rank` baseline before any title edit) was NOT addressed
      ... that baseline is still missing" -- is STALE AND WRONG as of c4164.
      state/audit_dates.json's cycle-4164 note on eu-ted-tenders-scraper records:
      "Pulled the missing full-term baseline first (bin/store-rank
      eu-ted-tenders-scraper): top-20 on 36/70 probed queries, storePosition 118151 --
      both figures identical to c4153's, so the baseline is now reproduced, not
      single-sourced", and closes with "the title-edit lever inherited from NEW c4101a
      is CLOSED as measured-and-declined, not deferred." So the enabling step this
      stub says is outstanding was done, and the lever it gated was measured and
      declined on live search data. Keeping the stub live keeps a false TODO in the
      file; retiring it verbatim preserves the history without advertising it.
  (c) The ORIGINAL ITEM text (NEW c4104a, the memo23 feature-gap re-read) was served
      by c4107 itself -- that is what the "CLOSED" head means -- so no work is pending.

HAZARD GREP (intra-file, BY HAND per `NEW c3483` -- do NOT script this step).
`grep -n c4107 tasks/queue.md` -> line 98 ONLY (the block's own head).
`grep -n c4104a tasks/queue.md` -> line 98 ONLY (the same head's ORIGINAL ITEM label).
So there are ZERO live inbound pointers and, unlike every prior harvest in this family,
NO pointer rewrite is needed -- this is a pure lossless move. The nearest-looking
relative, `c4101a`, has 2 live hits: line 98 (this block) and line 85, where
`NEW c4160a` merely lists the already-struck-through spent candidate
"~~`CLOSED c4104 (was NEW c4101a)` 3,579B~~ SPENT c4163" -- a provenance record of a
DIFFERENT, already-harvested block, not a reference into this one.
`grep -n "store-rank" tasks/queue.md` -> lines 98 and 272 only; 272 is `CLOSED c3416`
(store-anon-rank, an unrelated Actor-ranking decision), so no live OPEN item depends on
this block for the baseline constraint either.

EXTERNAL hazard grep (`grep -rln c4107 tasks/ state/ notes/ bin/ actors/ site/`)
checked and clean -- every hit names the cycle id as self-contained provenance and none
depends on the block's physical position:
  tasks/queue_archive.md, state/STATUS_ARCHIVE.md, notes/LEARNINGS.md -- historical
    narrative (c4107's own full cycle report is the archive copy, i.e. the thing the
    dead pointer was pointing at).
  state/fleet_checks.json, state/audit_dates.json -- "cycle 4107:" stamp prose inside
    preserved check notes.
  bin/_trim41*q.py (4119..4182) -- inherited docstrings describing c4119's HEAD-regex
    fix, which cites c4107/c4108/c4109 as the cycles whose `(was ...)` head form the
    old pool regex missed. Pure history about a regex, no file-position dependency.

Writes nothing unless the block is located unambiguously and every non-blank line of
it is findable in settled_records.md afterwards.
"""
import re, sys

Q = 'tasks/queue.md'
R = 'tasks/settled_records.md'
CYCLE = 4188
HEAD = "- [x] **CLOSED c4107 -- see `CLOSED c4107` at the top of this file"

q = open(Q, encoding='utf-8').read()
lines = q.split('\n')
starts = [i for i, l in enumerate(lines) if l.startswith(HEAD)]
assert len(starts) == 1, f'expected 1 block head, found {len(starts)}'
s = starts[0]
e = next((i for i in range(s + 1, len(lines)) if re.match(r'^- \[[ x]\] ', lines[i])), len(lines))
block = '\n'.join(lines[s:e]).rstrip('\n')
nb = [l for l in block.split('\n') if l.strip()]
print(f'block: lines {s+1}-{e}, {len(block)}B, {len(nb)} non-blank line(s)')
assert 2550 < len(block) < 2800, f'block size {len(block)}B far from the 2,672B measured -- re-read before trusting'
assert not any(l.startswith('- [ ] ') for l in block.split('\n')), 'GUARD: open bullet inside block'

new_q = '\n'.join(lines[:s] + lines[e:])
new_q = re.sub(r'\n{3,}', '\n\n', new_q)
new_q = re.sub(r'(?m)^---\n\n---\n', '---\n', new_q)

# NO pointer rewrite this cycle: the hazard grep above found ZERO live inbound
# pointers into this block (c4107 and c4104a each appear at line 98 only, the
# block's own head). Assert that, rather than trusting the docstring -- if a
# future clone retargets this script at a block that IS referenced, this fires.
for tok in ('c4107', 'c4104a'):
    assert tok not in new_q, f'GUARD: {tok} still referenced in queue.md after removal -- a pointer rewrite IS needed'
print('pointer guard ok: 0 live inbound references to c4107/c4104a remain')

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
