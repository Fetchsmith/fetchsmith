#!/root/agent/venv/bin/python
r"""Cycle 4389: harvest of the settled one-off `[x]` ITEM-closure half of the
tasks/queue.md floor (`NEW c4160a`; prior harvests c4160..c4341/c4376), continuing
the `NEW c3816a` census. Cloned BY NAME from bin/_retire4376q.py (newest per
`ls -t bin/_retire*q.py`), CYCLE + TARGETS + SURVIVE changed.

c4389 is a QUALITY slot (4389 % 3 == 0, confirmed via `python3 -c "print(4389%3)"`).
`check-doc-size` read TRIM DUE on tasks/queue.md (204.7KB, ~4c headroom, floor
193.6KB / 79 OPEN items + 14 settled closures 13.8KB + 4.5KB protected reports).

FRESH CENSUS (re-derived this cycle, STANDING c3280: never forward a count):
14 settled one-off ITEM closures live, 14,158B total. Re-verified by fresh grep
(not trusted from any prior handoff) that 12 of the 14 are still genuinely
blocked:
  `CLOSED by c4152` + `CLOSED c3790` -- still named as the two method-excluded
      blocks inside the live `NEW c4268a` (queue.md, "two method-excluded
      blocks, `CLOSED by c4152` 1.9KB + `CLOSED c3790` 1.6KB").
  `NEW c3784 CLOSED c3788` / `NEW c3744a CLOSED c3791` / `NEW c3788 CLOSED c3790`
      -- still a cross-referencing triplet: CLOSED c3788's own text says "NOTE
      ... see CLOSED c3788" and CLOSED c3790's text says "Until both land, NEW
      c3744a cannot be closed" naming c3784 by id -- each needs the others.
  `CLOSED c3780` / `CLOSED c3796 (was NEW c3632)` / `CLOSED c3806` /
      `CLOSED c3778` / `SHIPPED c3753` -- still itemized WITH SIZES inside the
      live `NEW c3816a` census list (unstruck, i.e. not yet marked SPENT).
  `CLOSED c3416` -- still named as a literal example id inside the live
      `NEW c4080a`/c4052-conclusion census paragraph's "(a) an untriggered
      gate/tripwire (... c3416 ...)" list.
  `DONE c3956` -- still depended on by the live `NEW c4081a` ("15 such
      paragraphs exist fleet-wide (full list ... in `CLOSED c4081`") -- the
      c3956 block itself is the one `NEW c4081a` points at for the measurement
      ("c3956 measured that shape inflates claimed handles 237 -> 642").
  `CLOSED c4381` / `CLOSED c4370` (the 2 backfill stubs) -- still cross-
      referenced from the still-live `CLOSED c4382` report block ("see the two
      stubs immediately below (c4381, c4370)"); that report block has not yet
      rotated out.

ONE NEW FINDING this cycle, not caught by any prior handoff's grouping:
`CLOSED c4042` (was `NEW c4016a`) was previously lumped in with c3416 under
"both cited as named examples inside the live OPEN census conclusion
paragraph" -- a fresh re-read of that paragraph (queue.md L144, the c4052
conclusion) shows c3416 IS one of the literal example ids in its list, but
c4042 is NOT in either list; its only other appearance is the unrelated
phrase "floor 230.7KB even after a full rotation, re-measured every cycle
since c4042" -- a cycle-number timestamp, not a reference to this closure's
content. `c4016a`/`c4008b` (the ids named INSIDE the c4042 block) have zero
other live mentions either. So c4042 is retirable on its own, independent of
c3416.

PICKED -- 1 block, zero external live mentions on all 3 ids it names:
  CLOSED c4042  1046B  L126

Writes nothing unless the block is located unambiguously, its size matches
the fresh measurement, no open bullet is swept in, the OPEN-item count is
unchanged, and every id (c4042/c4016a/c4008b) is fully gone from the live file
and findable in settled_records.md afterwards.
"""
import re, sys

Q = 'tasks/queue.md'
R = 'tasks/settled_records.md'
CYCLE = 4389

TARGETS = [
    ("- [x] **CLOSED c4042 (was `NEW c4016a`) -- decided NO,", 1046, 960, 1140, 1),
]

# c4042 -> 1: the sole survivor is "re-measured every cycle since c4042" inside
# NEW c4080a's c4052-conclusion paragraph (L144) -- a bare cycle-number
# timestamp, not a reference to this closure's own content; read in full
# above and confirmed narrative-only.
SURVIVE = {'c4042': 1, 'c4016a': 0, 'c4008b': 0}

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
