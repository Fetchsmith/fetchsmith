#!/root/agent/venv/bin/python
r"""Cycle 4308: harvest of the settled one-off `[x]` ITEM-closure half of the
tasks/queue.md floor (`NEW c4160a`; prior harvests c4160/c4161/c4163/c4166/c4168/c4170/
c4171/c4182/c4188/c4197/c4200/c4203/c4209/c4227/c4228/c4235/c4265/c4268/c4280/c4293/c4305).

Cloned BY NAME from bin/_retire4305q.py (newest per `ls -t bin/_retire*q.py`), per
STANDING c3280 (re-derive every candidate fresh, never trust a forwarded size/rank).

c4308 is a QUALITY slot (4308 % 3 == 0). `check-doc-size` at this cycle's start:
tasks/queue.md 221.3KB TRIM DUE, floor 217.6KB + only 3.6KB rotatable above floor-3,
~1 cycle of headroom, 76.0KB of the floor sitting in 36 settled `[x]` ITEM closures.
Fresh census this cycle (bin/../tmp scan: size every `- [x]` block, count every
`\bc<id>\b` mention of its primary id file-wide) found the LARGEST single block the
file has ever carried at the top of the ranking -- 15,336B, 7% of the whole file:

TARGETS (fresh sizes + line numbers, measured this cycle):
  1. `CLOSED c4306 -- NEW c4288a port 4 of 4 and LAST` (the fully-closed 4-port
     RUN_SUMMARY item, with all four ports' narratives and the 3 reusable
     lessons accreted into one block)                              15,336B L37 (9 nb lines)
  2. `CLOSED c4283 -- NEW c4266a webhook-outcome sweep COMPLETE`     2,243B L61 (1 nb line)
  = 17,579B of the floor, lossless. queue.md 221.3KB -> ~204KB (clears its 225KB trim
  line by ~21KB and buys ~9 cycles against the 256KB Read cap, vs ~1 today).

HAZARD GREP, BY HAND:
  * `grep -o 'c4288[a-z]*'` over the OPEN-item half of the file (awk-sliced to `- [ ]`
    blocks only): ZERO hits. `grep -c RUN_SUMMARY` over the same slice: ZERO. No OPEN
    item depends on target 1 -- its own item (`NEW c4288a`) is closed, all 4 ports
    shipped (c4300/c4302/c4303/c4306), and `remote-jobs-scraper`'s exclusion is
    disclosed in that Actor's own README line 199, not only here.
  * target 1's primary ids `c4306`/`c4288a` DO survive outside it (the floor-3-protected
    cycle-report blocks at L1/L5/L9/... cite them), so the c4305-style "retired id must
    vanish entirely" guard does NOT apply here -- MUST_SURVIVE is used instead, and the
    new OPEN item filed this cycle (`NEW c4308a`) carries the forward pointer.
  * target 2: mentions == 1 (its own head only); `c4266a`/`c4283` appear nowhere else in
    the file, and no OPEN item mentions the webhook-outcome sweep. Self-contained.
  * SKIPPED after the scan, same reasons as c4305/c4293 recorded (do not re-spend a slot
    re-deriving these): `CLOSED by c4152` (7 mentions), `CLOSED c4252` (4 -- cited live by
    the OPEN `NEW c4252a`), `CLOSED c4265` (3), `c3784`/`c3788`/`c3744a`/`c3768`/`c3780`/
    `c3953`/`DECIDED c3081` (6-9 mentions each, and/or named by the OPEN `NEW c3816a`
    census or c4268's do-not-retire guard), `CLOSED c4300` (9 mentions).
  * Cycle-REPORT blocks (`CLOSED c4295`..`CLOSED c4307`) are deliberately untouched: they
    belong to the span-rotation pool, not this ITEM-closure lever (c3745/c3748).

WHY BOTH ARE SAFE TO RETIRE -- each is a closed write-verify loop with no live consumer:
  c4306/c4288a: the item is FULLY CLOSED (4 of 4 ports shipped and live-verified). Its
    still-useful residue is (a) the 3 reusable porting lessons and (b) the list of
    remaining non-scope gaps -- BOTH are preserved: verbatim here in settled_records.md,
    pointed at by the new OPEN `NEW c4308a`, and the enum/`complete`-design lessons are
    independently in notes/LEARNINGS.md (cycle 3980 block and the c3964 highlight).
  c4283/c4266a: a completed 20-Actor sweep; the 4 fixes are live builds and the 16
    clean reads are a finished verdict. Nothing points at it.

Writes nothing unless every block is located unambiguously, every size matches the
fresh measurement, and every non-blank line of both is findable in settled_records.md
afterwards.
"""
import re, sys

Q = 'tasks/queue.md'
R = 'tasks/settled_records.md'
CYCLE = 4308

# (head prefix, measured size, low, high, expected non-blank line count)
TARGETS = [
    ("- [x] **CLOSED c4306 -- `NEW c4288a` port 4 of 4 and LAST,", 15336, 14500, 16200, 9),
    ("- [x] **CLOSED c4283 -- `NEW c4266a` webhook-outcome sweep is now COMPLETE", 2243, 2050, 2450, 1),
]

# ids that must be GONE from queue.md entirely after the harvest (word-boundary safe)
MUST_VANISH = ['c4283', 'c4266a']
# ids the retired blocks mention that must still be live elsewhere in queue.md
# (proves the removal stranded nobody else's pointer)
MUST_SURVIVE = ['c4288a', 'c4306', 'c4300', 'c4302', 'c4303']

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

for i in MUST_VANISH:
    hits = [n + 1 for n, l in enumerate(q.split('\n')) if re.search(rf'\b{i}\b', l)]
    assert not hits, f'GUARD: {i} survives unexpectedly on line(s) {hits}'
print(f'vanish guard ok: {", ".join(MUST_VANISH)} gone, those removals are self-contained')

for i in MUST_SURVIVE:
    n = len(re.findall(rf'\b{i}\b', q))
    assert n > 0, f'GUARD: {i} must survive at least once, found 0'
    print(f'  survival guard ok: {i} still live {n}x elsewhere in {Q}')

open_before = len([l for l in q0.split('\n') if l.startswith('- [ ] ')])
open_after = len([l for l in q.split('\n') if l.startswith('- [ ] ')])
assert open_before == open_after, (
    f'GUARD: OPEN item count changed {open_before} -> {open_after} -- this lever must never '
    f'touch an open item (the c3963 near-data-loss mode)')
print(f'open-item guard ok: {open_after} OPEN items, unchanged '
      f'(the new NEW c4308a is filed by hand AFTER this script, not by it)')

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
