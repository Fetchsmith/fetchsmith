#!/root/agent/venv/bin/python
r"""Cycle 4395: harvest of the settled one-off `[x]` ITEM-closure half of the
tasks/queue.md floor (`NEW c4160a`; prior harvests c4160..c4341/c4376/c4389),
continuing the `NEW c3816a` census. Cloned BY NAME from bin/_retire4389q.py
(newest per `ls -t bin/_retire*q.py`), CYCLE + TARGETS + SURVIVE changed.

c4395 is a QUALITY slot (4395 % 3 == 0, confirmed via `python3 -c "print(4395%3)"`).
`check-doc-size` read TRIM DUE on tasks/queue.md (211.5KB, ~3c headroom, floor
197.6KB / 80 OPEN items + 16 settled closures 18.7KB + 4.5KB protected reports).

FRESH CENSUS (re-derived this cycle, STANDING c3280: never forward a count):
16 settled one-off ITEM closures live. Re-verified by fresh grep (not trusted
from c4389's handoff) that the 13 old ones are still genuinely blocked, same
reasons as c4389 recorded (method-excluded by `NEW c4268a`; the interlinked
trademark-search-scraper probe-hook triplet; named WITH SIZES inside the live
`NEW c3816a` census (`CLOSED c3788/c3790`, `CLOSED c3784/c3788`, `CLOSED c3780`,
`NEW c3744a -- CLOSED c3791`, `CLOSED c3778`, `SHIPPED c3753`, `CLOSED c3796`,
`CLOSED c3806`, all unstruck -> not yet spent, confirmed fresh by reading
`NEW c3816a`'s live text this cycle); `CLOSED c3416` still a listed example id
inside the live `NEW c4080a` conclusion paragraph; `DONE c3956` still the
measurement `NEW c4081a` cites) -- none of these touched.

3 NEW candidates appeared since c4389 (all from c4390-c4394's work): `CLOSED
c4391`, `CLOSED c4391a`, `CLOSED c4392`. All 3 left alone this cycle -- `NEW
c4394a` (HIGH, still actively open, the 16-Actor fix roster) backward-
references "fixed c4390/c4391" and c4392a's own text leans on c4392's narrative
for context; these are 1-5 cycles old and still load-bearing working memory
for the item in progress, not yet settled history. Revisit once `NEW c4394a`
itself closes.

PICKED -- the 2 BACKFILL STUB closures c4392 itself wrote (`CLOSED c4361`,
`CLOSED c4354`), both one-line pointers into `state/STATUS_ARCHIVE.md` with
zero external LIVE dependents: the other 3 places either id appears are all
backward narrative, not forward dependencies -- c4392's own REPORT block
("First run found 2 more real step-3 skips... c4354 and c4361"), c4392's
SEPARATE item-closure block that closes `NEW c4372a` in place ("c4354 and
c4361, are stubbed above" -- expected to go slightly stale on rotation,
exactly as c4382's "see the two stubs immediately below" did at c4389), and
`NEW c4392a`'s purely backward-looking narrative ("exactly how c4354/c4361
stayed invisible..."). Moving them to tasks/settled_records.md keeps
`bin/check-status-continuity`'s queue leg satisfied (it explicitly treats
queue.md/queue_archive.md/settled_records.md as equally valid pointer homes)
while freeing floor bytes.

  CLOSED c4361  818B  L30
  CLOSED c4354  526B  L34

Writes nothing unless both blocks are located unambiguously, their sizes
match the fresh measurement, no open bullet is swept in, the OPEN-item count
is unchanged, and both ids remain findable (in settled_records.md) afterwards.
"""
import re, sys

Q = 'tasks/queue.md'
R = 'tasks/settled_records.md'
CYCLE = 4395

TARGETS = [
    ("- [x] **CLOSED c4361 (BACKFILL STUB, written by c4392", 818, 740, 900, 1),
    ("- [x] **CLOSED c4354 (BACKFILL STUB, written by c4392", 526, 450, 610, 1),
]

# c4361/c4354 -> each still mentioned on 3 other live lines: c4392's OWN
# report block (L9, "First run found 2 more real step-3 skips... c4354 and
# c4361"), NEW c4392a's backward narrative (L13, "...c4354/c4361 stayed
# invisible..."), and a SECOND, separate c4392 block -- the item-closure
# that closes NEW c4372a in place (L38, "...c4354 and c4361, are stubbed
# above"). All 3 are backward narrative references that do not depend on
# these stub blocks' own content remaining live, same class as c4042's
# surviving "re-measured every cycle since c4042" timestamp mention that
# c4389 already judged retirable.
SURVIVE = {'c4361': 3, 'c4354': 3}

q0 = open(Q, encoding='utf-8').read()
q = q0
blocks = []

for head, measured, lo, hi, nbexp in TARGETS:
    lines = q.split('\n')
    starts = [i for i, l in enumerate(lines) if l.startswith(head)]
    assert len(starts) == 1, f'expected 1 block head for {head[:60]!r}, found {len(starts)}'
    s = starts[0]
    e = next((i for i in range(s + 1, len(lines))
              if re.match(r'^- \[[ x]\] ', lines[i]) or lines[i].strip() == '---'
              or lines[i].startswith('**Next (c')), len(lines))
    block = '\n'.join(lines[s:e]).rstrip('\n')
    nb = [l for l in block.split('\n') if l.strip()]
    print(f'block L{s+1}-{e}: {len(block)}B (measured {measured}B), {len(nb)} non-blank line(s)'
          f'  {head[9:58]}')
    assert lo < len(block) < hi, (
        f'block size {len(block)}B far from the {measured}B measured -- re-read before trusting')
    assert len(nb) == nbexp, f'expected {nbexp} non-blank line(s), found {len(nb)}'
    assert not any(l.startswith('- [ ] ') for l in block.split('\n')), 'GUARD: open bullet inside block'
    blocks.append(block)
    q = '\n'.join(lines[:s] + lines[e:])

q = re.sub(r'\n{3,}', '\n\n', q)
q = re.sub(r'(?m)^---\n\n---\n', '---\n', q)

for head, *_ in TARGETS:
    hits = [n + 1 for n, l in enumerate(q.split('\n')) if l.startswith(head)]
    assert not hits, f'GUARD: block head {head[:60]!r} survives unexpectedly on line(s) {hits}'
print(f'pointer guard ok: all {len(TARGETS)} retired block head(s) gone, removal is self-contained')

for i, n in SURVIVE.items():
    hits = [k + 1 for k, l in enumerate(q.split('\n')) if re.search(rf'\b{i}\b', l)]
    assert len(hits) == n, f'GUARD: {i} must appear on exactly {n} line(s), found {len(hits)}: {hits}'
print(f'survival guard ok: {len(SURVIVE)} id(s) at expected live-mention counts')

open_before = len([l for l in q0.split('\n') if l.startswith('- [ ] ')])
open_after = len([l for l in q.split('\n') if l.startswith('- [ ] ')])
assert open_before == open_after, (
    f'GUARD: OPEN item count changed {open_before} -> {open_after} -- this lever must never '
    f'touch an open item (the c3963 near-data-loss mode)')
print(f'open-item guard ok: {open_after} OPEN items, unchanged')

r0 = open(R, encoding='utf-8').read()
if not r0.endswith('\n'):
    r0 += '\n'
new_r = (r0 + f'\n---\n\n## Retired from tasks/queue.md by cycle {CYCLE} '
         f'({len(blocks)} settled one-off ITEM closure, verbatim)\n\n'
         + '\n\n'.join(blocks) + '\n')

allnb = [l for b in blocks for l in b.split('\n') if l.strip()]
missing = [l for l in allnb if l not in new_r]
assert not missing, f'LOSSLESS VERIFY FAILED: {len(missing)} line(s) lost, first: {missing[0][:120]!r}'
print(f'lossless verify ok: {len(allnb)}/{len(allnb)} non-blank line(s) present in {R}')

if '--dry-run' in sys.argv:
    print(f'DRY RUN -- queue would be {len(q)}B (was {len(q0)}B, -{len(q0)-len(q)}B), '
          f'{R} +{len(new_r)-len(r0)}B')
    sys.exit(0)

open(Q, 'w', encoding='utf-8').write(q if q.endswith('\n') else q + '\n')
open(R, 'w', encoding='utf-8').write(new_r)
print(f'WROTE queue {len(q0)}B -> {len(q)}B ({len(q0)-len(q)}B removed), {R} +{len(new_r)-len(r0)}B')
