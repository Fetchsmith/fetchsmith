#!/root/agent/venv/bin/python
r"""Cycle 4293: harvest of the settled one-off `[x]` ITEM-closure half of the
tasks/queue.md floor (`NEW c4160a`; prior harvests c4160/c4161/c4163/c4166/c4168/c4170/
c4171/c4182/c4188/c4197/c4200/c4203/c4209/c4227/c4228/c4235/c4265/c4268/c4280).

Cloned BY NAME from bin/_retire4280q.py (newest per `ls -t bin/_retire*q.py`), per
STANDING c3280 (re-derive every candidate fresh, never trust a forwarded size/rank).
Fresh census this cycle via bin/_rank4293q.py: 37 `[x]` blocks / 43,981B, of which the
top ~9 by size are floor-3-protected cycle-report blocks (c4292/c4291/c4290/c4289/c4288/
c4287/c4283/c4265/c4252) inside the newest-10-cycle keep window for the OTHER (span-cut)
rotation lever and out of scope here.

WHY A SMALL 3-BLOCK BATCH, NOT A BIG ONE. c4293 is a QUALITY slot (4293 % 3 == 0) with
~6 cycles of headroom per a fresh `check-doc-size` (190.8KB, trim line 225KB) -- no hard
deadline this lap, so time went to doing the hazard-grep read properly on a handful of
genuinely self-contained blocks rather than rushing a bigger batch.

TARGETS (fresh sizes + line numbers, measured this cycle):
  1. `CLOSED c4072` (prefill programme wave-2 closure)      1,187B  L99   (1 nb line)
  2. `CLOSED c4060` (prefill wave-1, superseded BY #1)         486B  L101  (1 nb line)
  3. `SHIPPED c3750: NEW c3721a` (uk-find-a-tender fee note)   940B  L183  (1 nb line)
  = 2,613B of the floor, lossless.

HAZARD GREP, BY HAND per `NEW c3483` (do NOT script this step):
  c4072          -> 1 hit, its own head (L99).
  c4060          -> 1 hit, its own head (L101); its text points AT `CLOSED c4072 above`,
                    which is why #1 and #2 are retired TOGETHER -- retiring c4072 alone
                    would leave c4060's pointer dangling, same pairing logic as the
                    c4030/c4030a/c4033 precedent in c4280.
  c3750, c3721a  -> 2 hits each: own head (L183) + the `NEW c3816a` open census at L166.
  c4266a         -> 1 hit, `CLOSED c4283` (L35) -- confirms the webhook-outcome sweep that
                    had kept `CLOSED c3953` (1,487B, L124, the other c4076-compression
                    sibling of c4072/c4060) SURVIVE-listed in c4280 is now itself CLOSED,
                    not merely carried forward -- but c3953's own text still names a
                    genuinely-unverified "Remaining sub-item" (varied_test audit-note
                    coverage on 3 TODO Actors), so it is DELIBERATELY NOT a target this
                    lap: closing c4266a retired the live-programme reason to skip it, but
                    did not itself verify that sub-item, and this harvest does not do
                    product verification work. Left for a future lap to check first.

DELIBERATELY DROPPED AFTER A FAILED FIRST PASS: `NEW c3744a -- CLOSED c3791` (TMview
date/reg filters, 1,041B, L175) looked clean on the 2-hit `\bc3744a\b`/`\bc3791\b`
pattern (own head + L166 census) but the FIRST dry run's own GONE guard caught 2 more
real hits: L176 (`NEW c3784 CLOSED c3788`) says "the `_probeGet` extension named in `NEW
c3744a` above", and L178 (`NEW c3788 CLOSED c3790`) says "`NEW c3744a` cannot be closed
either way" -- both are OTHER already-CLOSED "kept for the original scope/method note
only" blocks whose frozen prose leans on c3744a's block physically sitting above them.
Harmless either way (those two blocks' own headers already flag their text as a frozen
historical snapshot, not a live instruction) but entangled enough that untangling it
properly was left for a lap with time to read all three blocks in full, per `NEW
c3483`'s standing warning against inferring safety from a shallow hit count.

EXTERNAL hazard grep (`grep -rln '\bID\b' notes/ state/ bin/ actors/ site/`), read in full:
  c4072/c4060: `bin/_compress4076q(b).py`, `bin/_prepend4076q/s.py`, `state/STATUS_ARCHIVE.md`
    -- all narrate the c4076 compression as past history citing these ids as data, not a
    live pointer into this file.
  c3750/c3721a: `notes/PLAYBOOK.md:429` (the c3748 nested-sub-bullet lesson, a historical
    citation that reads fine regardless of where the queue block lives), `notes/LEARNINGS.md`,
    `bin/_trim3824q.py`/`_trim3752q.py`/`_trim3756q.py`/`_retire4268q.py`/`_compress4206q.py`
    docstrings -- all historical narrative, no functional dependency.

WHY ALL THREE ARE SAFE TO RETIRE -- each is a closed write-verify loop, read in full:
  c4072: "THE WHOLE prefill PROGRAMME (waves 1+2) IS CLOSED -- zero actionable prefill
    gaps remain on any live Actor", own follow-up measurement already taken at c4074.
  c4060: wave 1 of the same programme, explicitly superseded by c4072's own text.
  c3750/c3721a: README clause appended, build 0.1.117 shipped, byte-identical live-source
    verified, `check-pricing`/`check-disclosure` both clean after the push.

The `NEW c3816a` open census (L166) is STRUCK THROUGH for the one newly-spent entry it
still carries, same pattern c4280 used for `c3781` and c4235 used for `c3796` -- so the
census stays honest about what it still has to read, rather than advertising an already-
harvested block as a live candidate.

Writes nothing unless every block is located unambiguously, every size matches the fresh
measurement, the c4072/c4060 pairing holds, the one census strike applies exactly once,
and every non-blank line of all three is findable in settled_records.md afterwards.
"""
import re, sys

Q = 'tasks/queue.md'
R = 'tasks/settled_records.md'
CYCLE = 4293

# (head prefix, measured size, low, high, expected non-blank line count)
TARGETS = [
    ("- [x] **CLOSED c4072 (was `NEW c4060a`) -- COMPRESSED c4076,", 1187, 1100, 1300, 1),
    ("- [x] **CLOSED c4060 (was `NEW c4056a`) -- COMPRESSED c4076,", 486, 420, 560, 1),
    ("- [x] **SHIPPED c3750: `NEW c3721a`**", 940, 850, 1040, 1),
]

# `NEW c3744a -- CLOSED c3791` (1,041B, L175) was DROPPED from this lap's targets after
# the hazard grep found 2 EXTRA intra-file hits beyond its own head and the L166 census
# (lines 176 and 178: `NEW c3784 CLOSED c3788` and `NEW c3788 CLOSED c3790`, two other
# "kept for the original scope/method note only" historical blocks that say "the
# `_probeGet` extension named in `NEW c3744a` above" and "`NEW c3744a` cannot be closed
# either way" -- stale-even-today forward-refs frozen at the time THEY were written, not
# live pointers, but entangled enough that retiring c3744a's own block was left for a lap
# with more time to read all three in full rather than rushed through on this one).

STRIKES = [
    ("`SHIPPED c3750` 941B,",
     "~~`SHIPPED c3750` 941B~~ **SPENT c4293 -- harvested by bin/_retire4293q.py**,"),
]

# ids that must be GONE from queue.md after the removal. c3721a appears ONLY inside its
# own block's head ("SHIPPED c3750: `NEW c3721a`") -- the L166 census names "SHIPPED
# c3750" without repeating "c3721a" beside it, so unlike c3750 itself, c3721a has no
# separate census mention to preserve.
GONE = ['c4072', 'c4060', 'c4056a', 'c4060a', 'c3721a']
# ids/blocks that must SURVIVE -- proving the pairing and the census stayed intact.
# c3750 survives exactly once: the struck-through census mention at L166 (its own block
# head is gone, but the strike text itself still names the id, same as the c3781
# precedent in c4280 -- a strike marks spent, it does not erase the id).
SURVIVE = {'c3816a': None, 'c4160a': None, 'c3953': 1, 'c4266a': 1,
           'c3750': 1, 'c3744a': 4, 'c3791': 2}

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

for old, new in STRIKES:
    assert q.count(old) == 1, f'GUARD: census strike target {old[:40]!r} found {q.count(old)}x, want 1'
    q = q.replace(old, new)
print('census strikes ok: c3750 marked SPENT in NEW c3816a\'s candidate list')

q = re.sub(r'\n{3,}', '\n\n', q)
q = re.sub(r'(?m)^---\n\n---\n', '---\n', q)

for i in GONE:
    hits = [n + 1 for n, l in enumerate(q.split('\n')) if re.search(rf'\b{i}\b', l)]
    assert not hits, f'GUARD: {i} survives unexpectedly on line(s) {hits}'
print(f'pointer guard ok: all {len(GONE)} retired ids gone, removals are self-contained')

for i, n in SURVIVE.items():
    hits = [k + 1 for k, l in enumerate(q.split('\n')) if re.search(rf'\b{i}\b', l)]
    if n is None:
        assert hits, f'GUARD: {i} must survive at least once, found 0'
    else:
        assert len(hits) == n, f'GUARD: {i} must survive {n}x (its live home), found {len(hits)}: {hits}'
print(f'survival guard ok: {", ".join(f"{i} x{n or chr(49)+chr(43)}" for i, n in SURVIVE.items())} still live')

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
