#!/root/agent/venv/bin/python
r"""Cycle 4419: harvest of the settled one-off `[x]` ITEM-closure half of the
tasks/queue.md floor (`NEW c4160a`; prior harvests c4160..c4341/c4376/c4389/c4395),
continuing the `NEW c3816a` census. Cloned BY NAME from bin/_retire4395q.py
(newest per `ls -t bin/_retire*q.py`), CYCLE + TARGETS + SURVIVE changed.

c4419 is a QUALITY slot (4419 % 3 == 0, confirmed via `python3 -c "print(4419%3)"`).
`check-doc-size` read TRIM DUE on tasks/queue.md (215.4KB, ~2c headroom, floor
215.4KB / 80 OPEN items + 21 settled closures 37.9KB + 6.9KB protected reports,
ROTATION EXHAUSTED -- 0.0KB rotatable above floor-3).

PICKED -- the 3 candidates c4395 deliberately left alone pending `NEW c4394a`'s
closure: `CLOSED c4391`, `CLOSED c4391a`, `CLOSED c4392`. `NEW c4394a` (the
16-Actor charge-then-push roster) closed for good at c4418 (see line 47's
`CLOSED (c4418) NEW c4394a` block), so `NEW c4404a`'s stated unblock condition
("this unblocks the moment NEW c4394a closes, so harvest them in that very
cycle") is now satisfied -- one cycle later than c4404a asked for, deferred
honestly by c4418 for time-budget reasons.

Fresh grep this cycle (re-derived, STANDING c3280 -- never forward a count):
  \bc4391\b   -> lines 3, 21, 40(own), 42, 46, 47   (4 external + 2 own-span)
  c4391a      -> lines 3, 42(own), 46                (2 external + 1 own)
  \bc4392\b   -> lines 3, 25(own), 46                (2 external + 1 own)

All non-own-block mentions are backward narrative, not forward dependencies:
line 3 (`CLOSED c4418`) and line 46 (`NEW c4404a`) both just NAME the trio as
harvest targets, same as every prior harvest's SURVIVE precedent; line 21
(`NEW c4392a`) references `CLOSED c4391`'s on-page POSITION ("sits at line
~37, below CLOSED c4387") as a harmless illustrative aside about ordering, not
a pointer whose target must stay retrievable in queue.md -- same "expected to
go slightly stale on rotation" class c4382/c4389 already accepted for near-
identical asides. Line 47 (`CLOSED c4394a`) just lists c4391 among the cycles
that contributed Actor fixes to the roster -- historical credit, not a live
dependency on the block's content.

`NEW c4404a`'s own text is updated separately (not by this script) to record
that harvest step (1) is now done, since this script only touches the 3
closure blocks themselves per the lossless-harvest convention.

Writes nothing unless all three blocks are located unambiguously, their sizes
match the fresh measurement, no open bullet is swept in, the OPEN-item count
is unchanged, and all ids remain findable (in settled_records.md) afterwards.
"""
import re, sys

Q = 'tasks/queue.md'
R = 'tasks/settled_records.md'
CYCLE = 4419

TARGETS = [
    ("- [x] **CLOSED c4392 --", 3102, 2900, 3300, 1),
    ("- [x] **CLOSED c4391 --", 1600, 1450, 1750, 2),
    ("- [x] **CLOSED c4391a (ran c4394)", 810, 700, 920, 1),
]

# c4391/c4391a/c4392 -> each still mentioned on live lines outside their own
# block, all backward narrative (see module docstring): c4418's unblock note
# and c4404a's harvest-target note both name all three; c4392a additionally
# names c4391 once (its on-page position aside); c4394a additionally names
# c4391 once (historical credit).
SURVIVE = {'c4391': 4, 'c4391a': 2, 'c4392': 2}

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
