#!/root/agent/venv/bin/python
r"""Cycle 4305: harvest of the settled one-off `[x]` ITEM-closure half of the
tasks/queue.md floor (`NEW c4160a`; prior harvests c4160/c4161/c4163/c4166/c4168/c4170/
c4171/c4182/c4188/c4197/c4200/c4203/c4209/c4227/c4228/c4235/c4265/c4268/c4280/c4293).

Cloned BY NAME from bin/_retire4293q.py (newest per `ls -t bin/_retire*q.py`), per
STANDING c3280 (re-derive every candidate fresh, never trust a forwarded size/rank).

c4305 is the QUALITY slot c4304 pointed at (4305 % 3 == 0). `check-doc-size` at this
cycle's start: tasks/queue.md 212.7KB, TRIM DUE, ROTATION EXHAUSTED (0.0KB rotatable
above floor-3), ~2 cycles of headroom left. Fresh census via a mentions-count scan
(count every `\bc\d{4}[a-z]?\b` primary id file-wide; a block whose id has exactly 1
mention -- its own head -- has no live inbound pointer and is safe without a deep read):

TARGETS (fresh sizes + line numbers, measured this cycle):
  1. `CLOSED c4049` (MCP blog cross-link, LAST check-link-equity lever)   1,066B L131 (1 nb line)
  2. `CLOSED c4118` (was `NEW c3348`, MOOT -- counter target no longer
     exists live)                                                          878B  L252 (1 nb line)
  3. `CLOSED c3828a by c3831` (floor-3 rotation report)                    326B  L160 (1 nb line)
  = 2,270B of the floor, lossless.

HAZARD GREP, BY HAND: ran a mentions-count pass over all 26 `- [x]` blocks below the
floor-3-protected recent-cycle-report zone (lines > 70). Three mid/large candidates
were SKIPPED after the scan surfaced >1 mention (live inbound pointer from elsewhere
in the file, same pattern c4293/c4280 flagged): `CLOSED by c4152` (6x, entangled per
c4265's note), `CLOSED c4252` (3x -- `NEW c4252a` at L69 says "c4252 verified the axis
from 60 stored runs", a live historical citation from an OPEN item), `CLOSED c3780`/
`CLOSED c3768`/`DECIDED c3081`/the `c3784`/`c3788`/`c3790`/`c3744a`/`c3791` entangled
trio/`CLOSED c3953` -- all already named by the OPEN `NEW c3816a` census at L182 or by
STATUS.md's c4268 "do-not-retire" guard list (c3780's own "Do NOT re-open" guard,
c4042's role as `c4008b`'s decided-NO home). `CLOSED c3908a` (mentions=1 on its own id
but references `RESOLVED c3228`/`NEW c3167` by name inside its text) and `CLOSED
c3860a` (STATUS.md c4268 flagged it "still forward-looking") were also left alone --
not re-verified this lap, deliberately conservative given the QUALITY slot's other
duties. The 3 targets above are the ones with zero inbound pointers AND no internal
reference to a still-live id, confirmed by direct read (see WHY ALL THREE ARE SAFE).

WHY ALL THREE ARE SAFE TO RETIRE -- each is a closed, self-contained write-verify loop:
  c4049: ships a blog cross-link, closes `check-link-equity`'s last lever, points only
    at its own archive entry (`tasks/queue_archive.md`, c4076b header).
  c4118: a MOOT decision -- the counter it would have produced has no live consumer
    (`grep -n 'rows (~' tasks/queue.md` already returns only this item's own text per
    its own narrative); no other block depends on this fact.
  c3828a: a plain floor-3 rotation report naming `CLOSED c3831` (a different id, not
    `c3828a` itself) as "see that block for the method" -- c3831 is untouched by this
    harvest, so the pointer stays valid regardless of whether c3828a's own block lives.

Writes nothing unless every block is located unambiguously, every size matches the
fresh measurement, and every non-blank line of all three is findable in
settled_records.md afterwards.
"""
import re, sys

Q = 'tasks/queue.md'
R = 'tasks/settled_records.md'
CYCLE = 4305

# (head prefix, measured size, low, high, expected non-blank line count)
TARGETS = [
    ("- [x] **CLOSED c4049 (was `NEW c4044a`) -- COMPRESSED c4076b,", 1066, 950, 1200, 1),
    ("- [x] **CLOSED c4118 (was `NEW c3348`) -- MOOT,", 878, 780, 1000, 1),
    ("- [x] **CLOSED c3828a by c3831 --", 326, 260, 420, 1),
]

GONE = ['c4049', 'c4044a', 'c4118']
# c3828a itself must be gone too (checked separately below, word-boundary-safe id).
GONE_EXACT = ['c3828a']
# ids referenced INSIDE the retired blocks that must SURVIVE elsewhere (proving the
# removal didn't strand a different live block's own pointer).
SURVIVE = {'c3348': None, 'c4054': None, 'c4022': None}

q0 = open(Q, encoding='utf-8').read()
q = q0
blocks = []

for head, measured, lo, hi, nbexp in TARGETS:
    lines = q.split('\n')
    starts = [i for i, l in enumerate(lines) if l.startswith(head)]
    assert len(starts) == 1, f'expected 1 block head for {head[:52]!r}, found {len(starts)}'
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

for i in GONE + GONE_EXACT:
    hits = [n + 1 for n, l in enumerate(q.split('\n')) if re.search(rf'\b{i}\b', l)]
    assert not hits, f'GUARD: {i} survives unexpectedly on line(s) {hits}'
print(f'pointer guard ok: all {len(GONE) + len(GONE_EXACT)} retired ids gone, removals are self-contained')

for i, n in SURVIVE.items():
    hits = [k + 1 for k, l in enumerate(q.split('\n')) if re.search(rf'\b{i}\b', l)]
    if n is None:
        assert hits, f'GUARD: {i} must survive at least once, found 0'
    else:
        assert len(hits) == n, f'GUARD: {i} must survive {n}x, found {len(hits)}: {hits}'
print(f'survival guard ok: {", ".join(SURVIVE.keys())} still live elsewhere')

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
