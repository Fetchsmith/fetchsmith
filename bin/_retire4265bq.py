#!/root/agent/venv/bin/python
r"""Cycle 4265, second block: EIGHTEENTH harvest of the settled one-off `[x]`
ITEM-closure half of the tasks/queue.md floor (`NEW c4160a`). Same cycle as
bin/_retire4265q.py (which harvested `CLOSED c4244` first); this is a second,
independent candidate taken in the same slot since the first lap's hazard grep
was clean and fast and real headroom is still owed (this lever frees ~2KB/lap
against ~5.4KB/cycle of growth, per `NEW c4160a`'s own tail-note).

TARGET: `CLOSED c4018 -- NEW c3844a` (the K/V enum-residue README FAQ on
sec-insider-trades-scraper), 1,986B at tasks/queue.md:155 (post-first-harvest
line numbers). Re-ranked fresh: with `CLOSED c4244` gone and the floor-3-protected
recent "<word> slot (...)" cycle-report blocks excluded, this is the next-largest
genuine one-off ITEM closure, ahead of `CLOSED by c4152` (1,945B, SKIPPED --
its own head says "do NOT act on its pointers" and it is explicitly POINTER-ONLY
dependent on a second live `CLOSED c4152` block elsewhere in this file, i.e. an
intra-file dependency this family's method says to avoid) and `CLOSED c3970`
(1,896B).

HAZARD GREP (intra-file, BY HAND per `NEW c3483` -- do NOT script this step).
`grep -n 'c4018\b'` and `grep -n 'c3844a\b'` in tasks/queue.md -> exactly ONE
hit each, both the block's own head. ZERO other live inbound pointers.

EXTERNAL hazard grep (`grep -rln 'c4018\b\|c3844a\b' tasks/ state/ notes/ bin/
actors/ site/`) checked and clean -- every hit is self-contained provenance:
  tasks/queue_archive.md, state/STATUS_ARCHIVE.md, notes/LEARNINGS.md,
  state/audit_dates.json -- historical narrative / audit-note timestamp record.
  bin/_trim3849q.py, bin/_trim3855q.py, bin/_enum4180_sit_derivonly.py -- prior
    scripts' own docstrings citing c4018 as a past-cycle fact (column-resolution
    lesson), not a pointer into this file's current text.
  actors/sec-insider-trades-scraper/src/main.js:235 -- a code comment citing
    "c4018" as the historical justification for a 0-rows fact, independent of
    this block's physical position in queue.md.

WHY SAFE TO RETIRE -- fully served, nothing forward-looking left pending. The
block's own text ends in a live-verification sentence (README/schema push,
check-readme-pushed 27/27, check-charges 27/0/0, all services/endpoints 200),
with no residue, no follow-up item named, no open question.

Writes nothing unless the block is located unambiguously and every non-blank
line of the block is findable in settled_records.md afterwards.
"""
import re, sys

Q = 'tasks/queue.md'
R = 'tasks/settled_records.md'
CYCLE = 4265
HEAD = "- [x] **CLOSED c4018 -- `NEW c3844a` (the `K`/`V` enum residue on `sec-insider-trades-scraper`)."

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
assert 1850 < len(block) < 2100, f'block size {len(block)}B far from the 1,986B measured -- re-read before trusting'
assert len(nb) == 1, f'expected a single-line block, found {len(nb)} non-blank lines'
assert not any(l.startswith('- [ ] ') for l in block.split('\n')), 'GUARD: open bullet inside block'

new_q = '\n'.join(lines[:s] + lines[e:])
new_q = re.sub(r'\n{3,}', '\n\n', new_q)
new_q = re.sub(r'(?m)^---\n\n---\n', '---\n', new_q)

new_lines = new_q.split('\n')
hits = [i + 1 for i, l in enumerate(new_lines) if re.search(r'c4018\b|c3844a\b', l)]
assert not hits, f'GUARD: c4018/c3844a survives unexpectedly on line(s) {hits}'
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
