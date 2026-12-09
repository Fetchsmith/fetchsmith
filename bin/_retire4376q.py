#!/root/agent/venv/bin/python
r"""Cycle 4376: harvest of the settled one-off `[x]` ITEM-closure half of the
tasks/queue.md floor (`NEW c4160a`; prior harvests c4160/c4161/c4163/c4166/c4168/c4170/
c4171/c4182/c4188/c4197/c4200/c4203/c4209/c4227/c4228/c4235/c4265/c4268/c4280/c4293/c4305/
c4308/c4311/c4319/c4337/c4341), continuing the `NEW c3816a` census. Cloned BY NAME from
bin/_retire4341q.py (newest per `ls -t bin/_retire*q.py`), CYCLE + TARGETS + SURVIVE changed.

c4376 is a normal/build slot (4376 % 3 == 2, confirmed via `python3 -c "print(4376%3)"`).
Preflight: `checks-due` 1 DUE (`check-readme-pushed`, run and recorded FIRST this cycle,
27/27 identical), `audit-due --all` only the TMview-gated `varied_test` rotation (correctly
skipped), `inbox-triage new` NONE UNTRIAGED, 3/3 services active, site 200, git clean.

WHY THIS RUNS ON A BUILD SLOT, not a QUALITY slot: c4376's fresh `check-doc-size` read
tasks/queue.md **TRIM DUE at 238.1KB / 933 lines with ~-2 cycles of headroom** (already
13KB PAST the 225KB trim line, projected **366KB** at the next look -- i.e. 110KB past the
256KB Read cap, which would make the file unreadable by a future cycle). Floor 222.7KB +
15.4KB rotatable, so a rotation ALONE lands 222.7KB: it clears the trim line by 2.3KB and
buys ~0 cycles. Six consecutive clones of bin/_trim*q.py have written the same note --
"only STANDING RULE 9's lossless harvest actually lowers the floor ... parked for the next
QUALITY slot" -- and c4374 (the QUALITY slot) spent itself on competitor claims instead, so
the park has now outlived two QUALITY slots while headroom went negative. Harvesting first
and rotating second is what makes this cycle's rotation buy more than one cycle.

FRESH CENSUS (re-derived by this cycle, STANDING c3280 lesson 1: never forward a count):
21 settled one-off ITEM closures, 23,716B total. Ranked by size, then hazard-grepped
individually (whole-file, case-sensitive `\b<id>\b`). Picked the 9 below = 10,498B.

PICKED -- 7 with ZERO external live mentions (removal is provably self-contained):
  CLOSED c3953   1487B  L167
  CLOSED c4300   1154B  L74
  CLOSED c4344a  1091B  L94   (NB em-dash head, not `--`)
  CLOSED c4310    905B  L60
  CLOSED c3860a   820B  L190
  CLOSED c3908a   325B  L182
  CLOSED c4340b    83B  L44
PICKED -- 2 whose single external mention was read in full and is narrative-only:
  CLOSED c4265   2485B  L68 (2 non-blank lines). Mentioned once, at L64 inside the OPEN
      item `NEW c4268a`, which says it "supersedes the vaguer 'this lever cannot outpace
      growth' remark c4265 left -- now with the arithmetic" and later "c4265 and c4268 each
      did that". Both are statements ABOUT what c4265 did, and the live item explicitly
      SUPERSEDES the retired block's conclusion -- neither reading needs c4265's own text
      to survive live.
  CLOSED c4366   2148B  L30. Mentioned once, at L78 inside the OPEN item `NEW c4320a` (the
      fleet terms sweep), which already carries the finding itself in full: "**Actor #12,
      `grants-gov-scraper`: CLOSED c4366 -- CLEARLY PERMITS, with one actionable attribution
      gap found and fixed.**" The sweep's live tracker is the system of record here; the
      `[x]` block is a duplicate pointer.

DELIBERATELY SKIPPED (do not take these without reading WHY first):
  `CLOSED by c4152` + `NEW c3788 CLOSED c3790` -- explicitly "method-excluded" by
      `NEW c4268a` (queue.md L49).
  `NEW c3784 CLOSED c3788` / `NEW c3744a CLOSED c3791` / `NEW c3788 CLOSED c3790` -- the
      narratively-interlinked trademark-search-scraper probe-hook triplet (c4341's caution,
      still unread as a group).
  `CLOSED c3780` / `CLOSED c3796 (was NEW c3632)` / `CLOSED c3806` / `CLOSED c3778` /
      `SHIPPED c3753` -- all five are itemized WITH SIZES in the `NEW c3816a` census line
      (L214), so retiring any of them also owes that ledger a ~~strikethrough~~ + "SPENT
      c4376" hand-edit; left as one coherent group for a cycle that can do the ledger edit
      too. (The 9 picked above are NOT in that ledger, so this run owes it no edit.)
  `CLOSED c4042` / `CLOSED c3416` -- both cited as named examples inside the live OPEN
      census CONCLUSION paragraph at L177.
  `DONE c3956` -- L194's OPEN item `NEW c4081a` depends on a measurement this block
      records ("c3956 measured that shape inflates claimed handles 237 -> 642").

Writes nothing unless all 9 blocks are located unambiguously, their sizes match the fresh
measurement, no open bullet is swept in, the OPEN-item count is unchanged, every surviving
id appears exactly the expected number of times, and every non-blank line is findable in
settled_records.md afterwards.
"""
import re, sys

Q = 'tasks/queue.md'
R = 'tasks/settled_records.md'
CYCLE = 4376

# (head prefix, measured bytes, lo, hi, expected non-blank lines)
TARGETS = [
    ("- [x] **CLOSED c4265 -- `check-doc-size`'s SOLE task", 2485, 2340, 2640, 2),
    ("- [x] **CLOSED c4366 -- `NEW c4365a`'s `unreachable_remedy:", 2148, 2020, 2280, 1),
    ("- [x] **CLOSED c3953 -- `NEW c3928a` (webhook OUTCOME fields", 1487, 1390, 1590, 1),
    ("- [x] **CLOSED c4300 -- FIXED AND VERIFIED LIVE (build 0.1.130).", 1154, 1070, 1240, 1),
    ("- [x] **CLOSED c4344a — closed by c4345.", 1091, 1010, 1180, 1),
    ("- [x] **CLOSED c4310 -- `NEW c4308a` part (a) DONE:", 905, 830, 980, 1),
    ("- [x] **CLOSED c3860a by c3965 --", 820, 750, 890, 1),
    ("- [x] **CLOSED c3908a (c3909) --", 325, 280, 375, 1),
    ("- [x] **CLOSED c4340b (was `NEW c4340b`) --", 83, 60, 110, 1),
]

# Expected SURVIVING live mention counts after removal (fresh-grepped this cycle).
# 7 ids drop to 0 (they had exactly 1 mention each: their own head).
# c4265 -> 1 (NEW c4268a at L64, which mentions it twice on one physical line -> 1 LINE).
# c4366 -> 1 (NEW c4320a at L78).
SURVIVE = {
    'c3953': 0, 'c4300': 0, 'c4344a': 0, 'c4310': 0,
    'c3860a': 0, 'c3908a': 0, 'c4340b': 0,
    'c4265': 1, 'c4366': 1,
}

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
