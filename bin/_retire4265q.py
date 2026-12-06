#!/root/agent/venv/bin/python
r"""Cycle 4265: SEVENTEENTH harvest of the settled one-off `[x]` ITEM-closure half of the
tasks/queue.md floor (`NEW c4160a`; prior harvests: c4160/c4161/c4163/c4166/c4168/c4170/
c4171/c4182/c4188/c4197/c4200/c4203/c4209/c4227/c4228(4-block batch)/c4235).

Cloned BY NAME from bin/_retire4235q.py (newest per `ls -la bin/_retire*q.py`); CYCLE
and the target block changed, per STANDING c3280 (re-derive every candidate fresh,
never trust a forwarded size/rank).

TARGET: `CLOSED c4244 -- NEW c4240a (was MEDIUM)`, 2,452B at tasks/queue.md:59. Re-ranked
fresh this cycle by parsing every `- [x]` item's own block (bounded by the next `- [ ]`/
`- [x]` bullet, a bare `---` separator, or a `**Next (c` handoff line -- NOT just the next
bullet, which wrongly swallows trailing plain-paragraph cycle-report prose that has no
bullet wrapper of its own). Excluding the floor-3-protected recent "<word> slot (...)"
cycle-report blocks (c4264/c4263/c4262/c4260/c4258/c4252, all < 10 cycles old and still
inside the keep window), this is the single largest genuine one-off ITEM closure
(`NEW c4240a`'s charge_event_verified fix on substack-scraper), ahead of `CLOSED c4018`
(1,986B), `CLOSED by c4152` (1,945B), `CLOSED c3970` (1,896B).

HAZARD GREP (intra-file, BY HAND per `NEW c3483` -- do NOT script this step).
`grep -n 'c4244\b' tasks/queue.md` and `grep -n 'c4240a\b' tasks/queue.md` -> exactly
ONE hit each, both the block's own head. ZERO other live inbound pointers -- no
pointer-rewrite step needed this lap (unlike c3796's two coupled rewrites).

EXTERNAL hazard grep (`grep -rln 'c4244\b\|c4240a\b' tasks/ state/ notes/ bin/ actors/
site/`) checked and clean -- every hit is self-contained provenance narrating c4244 as
a past cycle, independent of this block's physical position in queue.md:
  tasks/queue_archive.md, state/STATUS.md, state/STATUS_ARCHIVE.md, state/audit_dates.json,
  notes/LEARNINGS.md -- historical narrative / audit-note timestamp record only.
  bin/_trim4244q.py, bin/_trim4254q.py, bin/_trim4260q.py, bin/_prepend4244.py,
  bin/_prepend4256.py, bin/_prepend4240.py -- prior scripts' own docstrings/bodies
    quoting the same history.

WHY SAFE TO RETIRE -- fully served, nothing forward-looking left pending. The block's
own head states the fix shipped (build 0.1.125), live-verified on the README-documented
input, README sample corrected, and the one residue (`comment` event, unverified since
c3318) is deliberately NOT re-filed as a new item because it is already named in the
`charge_event_verified` audit note and that axis is a live rotation that will resurface
it on its own schedule. A closed write-verify loop, not a pointer to something unfinished.

Writes nothing unless the block is located unambiguously and every non-blank line of
the block is findable in settled_records.md afterwards.
"""
import re, sys

Q = 'tasks/queue.md'
R = 'tasks/settled_records.md'
CYCLE = 4265
HEAD = "- [x] **CLOSED c4244 -- `NEW c4240a` (was MEDIUM).**"

q = open(Q, encoding='utf-8').read()
lines = q.split('\n')
starts = [i for i, l in enumerate(lines) if l.startswith(HEAD)]
assert len(starts) == 1, f'expected 1 block head, found {len(starts)}'
s = starts[0]
e = next((i for i in range(s + 1, len(lines))
          if re.match(r'^- \[[ x]\] ', lines[i]) or lines[i].strip() == '---'
          or lines[i].startswith('**Next (c')), len(lines))
block = '\n'.join(lines[s:e]).rstrip('\n')
nb = [l for l in block.split('\n') if l.strip()]
print(f'block: lines {s+1}-{e}, {len(block)}B, {len(nb)} non-blank line(s)')
assert 2300 < len(block) < 2600, f'block size {len(block)}B far from the 2,452B measured -- re-read before trusting'
assert len(nb) == 1, f'expected a single-line block, found {len(nb)} non-blank lines'
assert not any(l.startswith('- [ ] ') for l in block.split('\n')), 'GUARD: open bullet inside block'

new_q = '\n'.join(lines[:s] + lines[e:])
new_q = re.sub(r'\n{3,}', '\n\n', new_q)
new_q = re.sub(r'(?m)^---\n\n---\n', '---\n', new_q)

new_lines = new_q.split('\n')
hits = [i + 1 for i, l in enumerate(new_lines) if re.search(r'c4244\b|c4240a\b', l)]
assert not hits, f'GUARD: c4244/c4240a survives unexpectedly on line(s) {hits}'
print('pointer guard ok: no live inbound pointers, block removal is self-contained')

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
