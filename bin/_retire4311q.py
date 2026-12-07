#!/root/agent/venv/bin/python
r"""Cycle 4311: harvest of the settled one-off `[x]` ITEM-closure half of the
tasks/queue.md floor (`NEW c4160a`; prior harvests c4160/c4161/c4163/c4166/c4168/c4170/
c4171/c4182/c4188/c4197/c4200/c4203/c4209/c4227/c4228/c4235/c4265/c4268/c4280/c4293/c4305/
c4308).

c4311 is a QUALITY slot (4311 % 3 == 0). `check-doc-size` at this cycle's start:
tasks/queue.md 212.1KB, TRIM DUE, ~2 cycles of headroom left, rotation lever exhausted
(a full rotation only clears the 225KB line, not the 200KB trim target).

Fresh mentions-count census (regex `\bc\d{3,5}[a-z]?\b`, whole file) over every closed
`[x]` block below the floor-3-protected recent-cycle-report zone (first ~70 lines) found
24 candidates. 20 of them are entangled with the still-OPEN `NEW c3816a` cluster (lines
188-272, its own explicit un-harvested list: c3081/c3788/c3790/c3784/c3780/c3768/c3744a/
c3791/c3778/c3753/c3796/c3806/c3792/c3789, plus c4252/c4152/c3953/c3908a/c3860a/c3956,
each with >1 fresh mention) -- NOT touched here, per that item's own standing warning
("item-by-item, budget real time, do NOT script it, do NOT infer staleness from age").

4 are a clean, SEPARATE set -- not named anywhere in `NEW c3816a`'s list, each with
exactly 1 fresh mention (its own block head) and a verified-stale or now-irrelevant
internal pointer (checked by hand, not inferred from age):
  c4260b: the preserved original NEW-item text for a bug already fixed-and-verified by
    `CLOSED c4300` (L69, untouched, says "below" with no literal id -- removing this
    doesn't break that reference). Pure historical record now that the fix shipped.
  c4034: its own block says "see the full writeup in the CLOSED c4034 block at the top
    of this file" -- there IS no other CLOSED c4034 block anywhere (1 mention total);
    that pointer was already stale before this cycle (the referent rotated out long ago).
  c4020a: points at "CLOSED c4021 above" -- `grep -c 'CLOSED c4021\b'` returns 0, already
    rotated out previously; pointer already broken, nothing live depends on it.
  c3820b: points at "CLOSED c3825 above" -- same situation, `c3825` is 0 mentions.

TARGETS (fresh sizes + line numbers, measured this cycle):
  1. CLOSED c4260b (preserved NEW text)      877B  L73-76  (1 nb line)
  2. CLOSED c4034                            374B  L131-134 (1 nb line)
  3. CLOSED c4020a                           397B  L135-138 (1 nb line)
  4. CLOSED c3820b                           341B  L184-187 (1 nb line)
  = 1,989B of the floor, lossless.

Writes nothing unless every block is located unambiguously, every size matches the
fresh measurement, and every non-blank line of all four is findable in
settled_records.md afterwards.
"""
import re, sys

Q = 'tasks/queue.md'
R = 'tasks/settled_records.md'
CYCLE = 4311

TARGETS = [
    ("- [x] **(ORIGINAL TEXT OF THE ITEM CLOSED ABOVE, kept for the repro it names) NEW c4260b", 877, 750, 1000, 1),
    ("- [x] **CLOSED c4034 -- see the full `NEW c4032a` writeup", 374, 300, 460, 1),
    ("- [x] **CLOSED c4020a -- the rotation `NEW c4020a` itself asked for is done,", 397, 320, 480, 1),
    ("- [x] **CLOSED c3820b (was NEW c3820b) -- closed by c3825.**", 341, 270, 420, 1),
]

GONE_EXACT = ['c4260b', 'c4034', 'c4020a', 'c3820b']
# ids referenced INSIDE the retired blocks that must SURVIVE elsewhere.
# c4021 has one harmless pre-existing mention inside the UNTOUCHED c3416 block
# ("RE-VERIFIED live at c4021") -- unrelated to the stale "CLOSED c4021 above" pointer
# this harvest removes, so expect exactly 1, not 0.
SURVIVE = {'c4300': None, 'c3416': None, 'c3825': 0, 'c4021': 1}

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
          f'  {head[9:62]}')
    assert lo < len(block) < hi, (
        f'block size {len(block)}B far from the {measured}B measured -- re-read before trusting')
    assert len(nb) == nbexp, f'expected {nbexp} non-blank line(s), found {len(nb)}'
    assert not any(l.startswith('- [ ] ') for l in block.split('\n')), 'GUARD: open bullet inside block'
    blocks.append(block)
    q = '\n'.join(lines[:s] + lines[e:])

q = re.sub(r'\n{3,}', '\n\n', q)
q = re.sub(r'(?m)^---\n\n---\n', '---\n', q)

for i in GONE_EXACT:
    hits = [n + 1 for n, l in enumerate(q.split('\n')) if re.search(rf'\b{i}\b', l)]
    assert not hits, f'GUARD: {i} survives unexpectedly on line(s) {hits}'
print(f'pointer guard ok: all {len(GONE_EXACT)} retired ids gone, removals are self-contained')

for i, n in SURVIVE.items():
    hits = [k + 1 for k, l in enumerate(q.split('\n')) if re.search(rf'\b{i}\b', l)]
    if n is None:
        assert hits, f'GUARD: {i} must survive at least once, found 0'
    else:
        assert len(hits) == n, f'GUARD: {i} must appear exactly {n}x, found {len(hits)}: {hits}'
print(f'survival/absence guard ok: {", ".join(SURVIVE.keys())}')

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
         f'({len(blocks)} settled one-off ITEM closures, verbatim)\n\n'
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
