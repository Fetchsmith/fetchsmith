#!/root/agent/venv/bin/python
r"""Cycle 4228: FIFTEENTH harvest of the settled one-off `[x]` ITEM-closure half of the
tasks/queue.md floor (`NEW c4160a`) -- and the FIRST one to retire a BATCH rather than a
single block, deliberately, because the single-block cadence is losing to growth on
arithmetic.

WHY BATCH (the finding this cycle acted on). `check-doc-size` at c4228's open read
tasks/queue.md TRIM DUE at 203.2KB with a 190.1KB NON-ROTATABLE floor and growth of
+5,440 B/cycle. The fourteen prior harvests (c4160/c4161/c4163/c4166/c4168/c4170/c4171/
c4182/c4188/c4197/c4200/c4203/c4209/c4227) each retired ONE block averaging ~2,200B,
i.e. ~2.2KB/cycle against 5.44KB/cycle of growth -- under half the rate, so the floor
has never actually gone down. This cycle's floor-3 rotation (bin/_trim4228q.py) then
drove the file to 188.1KB and check-doc-size reported **ROTATION EXHAUSTED: a span cut
cannot shrink this file at all. Spend the floor instead.** So the floor is now the only
lever, and one 2KB block per cycle does not move it. Retiring 4 blocks (~7.2KB) is the
first harvest that beats a single cycle of growth.

Cloned BY NAME from bin/_retire4227q.py (newest per `ls -la bin/_retire*q.py`); CYCLE
and the target set changed, and the single-pointer-rewrite step DROPPED (not needed --
see below), per STANDING c3280.

CENSUS RE-DERIVED FRESH by this cycle (STANDING c3280 lesson 1: never forward a count).
Post-rotation `check-doc-size`: floor 188.1KB = 124.5KB in 64 OPEN items + 57.7KB in 50
settled closures + 5.9KB floor-3-protected reports. Independently enumerated all 49
closure blocks with their byte spans and ranked them; the top candidate `CLOSED c3796`
(2,395B) is SKIPPED again, as at every lap since c4209, for its two intra-file
entanglements. The 4 taken here are ranks 2/5/9/13.

TARGETS (4 blocks, measured this cycle, total ~7,246B):
  `CLOSED c3856a by c3857` 2,033B -- a fleet measurement that returned ZERO (no
      local/live divergence outside the known case). A closed negative finding.
  `CLOSED c3820a by c3828` 1,915B -- README relocation shipped and verified
      (99,615B -> 71,946B, `check-readme-cap` 0 WARN fleet-wide). Closed write-verify
      loop.
  `CLOSED c3948b by c3955` 1,712B -- resolved a suspected before/after number pair as a
      genuine duplicate finding plus a tier-naming slip; both already corrected.
  `CLOSED c3916b by c3917` 1,586B -- concluded the "27 FAILED runs" lever is a
      structurally closed door, not an unexploited opening. Conclusion, not a to-do.

HAZARD GREP (intra-file, BY HAND per `NEW c3483` -- do NOT script this step).
`grep -n "\bc3856a\b" tasks/queue.md` -> line 101, the block's own head. NOTHING else.
`grep -n "\bc3857\b"  tasks/queue.md` -> same single line.
`grep -n "\bc3820a\b" tasks/queue.md` -> line 128, the block's own head. NOTHING else.
`grep -n "\bc3828\b"  tasks/queue.md` -> same single line (the head's own
  "see `CLOSED c3828`" back-reference, whose target was archived by an earlier
  rotation -- archive-resident provenance, and it travels with the block).
`grep -n "\bc3948b\b" tasks/queue.md` -> line 71, the block's own head. NOTHING else.
`grep -n "\bc3955\b"  tasks/queue.md` -> same single line.
`grep -n "\bc3916b\b" tasks/queue.md` -> line 81, the block's own head. NOTHING else.
`grep -n "\bc3917\b"  tasks/queue.md` -> same single line.
So UNLIKE c3796/c4181, none of these four has ANY inbound intra-file pointer -- not even
an entry in `NEW c4160a`'s candidate ranking list, which only ever ranked c3796 and
c4181. That is exactly why they are cheap, and it is why this script has no
pointer-rewrite step to get wrong. Nothing to repoint.

EXTERNAL hazard grep (`grep -rln "\b<id>\b" tasks/ state/ notes/ bin/ actors/ site/`)
checked for all four and clean. Live `state/STATUS.md` appears for NONE of them -- every
hit is self-contained provenance that does not depend on the block's position in
queue.md:
  tasks/queue_archive.md, state/STATUS_ARCHIVE.md -- historical narrative (all four).
  notes/LEARNINGS.md -- c3856a/c3820a/c3916b cited as standalone lessons, already
    independent of this file's text.
  bin/_trim3872q.py, _trim3888q.py, _trim3824q.py, _trim3831q.py, _trim3849q.py,
    _prepend3984q.py -- one-off trim/prepend scripts' docstrings naming these cycles as
    history; none reads queue.md's current text.
  tasks/settled_records.md (c3916b) -- only the provenance HEADER
    "## Retired by cycle 3916 (STANDING RULE 9: 2 new items admitted -- c3916a, c3916b
    -- so 2 retire)", which records which items were ADMITTED at c3916. Not a pointer to
    this block, and it stays true.
  state/audit_dates.json (c3916b) -- an `enum_audit`-adjacent note that narrates the
    same finding as history AND already carries its full substance independently ("GET
    /v2/acts/{actorId}/runs is scoped to OUR OWN account's runs ... NEW c3916b's claim
    is wrong on the facts and should not be re-attempted via this path"). This makes the
    queue block strictly REDUNDANT rather than load-bearing -- the strongest possible
    case for retiring it.

WHY SAFE TO RETIRE -- all four are fully served, with nothing forward-looking left.
Each states its own completion in its head (measured/shipped/verified/concluded), none
contains an open sub-bullet, and none is named as a dependency by any live OPEN item.
Two of them (c3856a, c3916b) are NEGATIVE findings -- "the count is 0", "the lever does
not exist" -- which are the safest class to retire, since a negative result cannot
become an unfinished action.

Writes nothing unless all 4 blocks are located unambiguously, no removed span contains a
live open bullet, no retired id survives on a live OPEN-item bullet afterwards, and every
non-blank line of all 4 blocks is findable in settled_records.md.
"""
import re, sys

Q = 'tasks/queue.md'
R = 'tasks/settled_records.md'
CYCLE = 4228

# (head prefix, expected size, low, high) -- sizes re-measured fresh this cycle.
TARGETS = [
    ("- [x] **CLOSED c3856a by c3857 -- measured first, as the item itself prescribed", 2033, ('c3856a', 'c3857')),
    ("- [x] **CLOSED c3820a by c3828 -- relocation shipped, README 99,615B", 1915, ('c3820a', 'c3828')),
    ("- [x] **CLOSED c3948b by c3955 -- the two numbers were NOT a legitimate before/after pair", 1712, ('c3948b', 'c3955')),
    ("- [x] **CLOSED c3916b by c3917 -- the \"27 FAILED runs\" lever does NOT exist", 1586, ('c3916b', 'c3917')),
]

q = open(Q, encoding='utf-8').read()
lines = q.split('\n')

# Locate every block first, against the ORIGINAL line numbering, so that removing one
# cannot shift the search for the next (the batch-specific hazard a single-block script
# never had to think about).
spans = []
for head, want, ids in TARGETS:
    starts = [i for i, l in enumerate(lines) if l.startswith(head)]
    assert len(starts) == 1, f'expected 1 block head for {ids[0]}, found {len(starts)}'
    s = starts[0]
    e = next((i for i in range(s + 1, len(lines)) if re.match(r'^- \[[ x]\] ', lines[i])), len(lines))
    block = '\n'.join(lines[s:e]).rstrip('\n')
    assert want - 150 < len(block) < want + 150, \
        f'{ids[0]} block is {len(block)}B, far from the {want}B measured -- re-read before trusting'
    assert not any(l.startswith('- [ ] ') for l in block.split('\n')), \
        f'GUARD: open bullet inside {ids[0]} block'
    spans.append((s, e, block, ids))
    print(f'  {ids[0]:8} lines {s+1}-{e}, {len(block)}B, '
          f'{len([l for l in block.split(chr(10)) if l.strip()])} non-blank line(s)')

# No two spans may overlap -- would mean a head prefix matched inside another block.
spans.sort()
for (s1, e1, _, i1), (s2, e2, _, i2) in zip(spans, spans[1:]):
    assert e1 <= s2, f'GUARD: spans for {i1[0]} and {i2[0]} overlap'

drop = set()
for s, e, _, _ in spans:
    drop.update(range(s, e))
blocks = [b for _, _, b, _ in spans]
total = sum(len(b) for b in blocks)
print(f'{len(spans)} block(s) located, {total}B total, {len(drop)} line(s) to remove')

new_q = '\n'.join(l for i, l in enumerate(lines) if i not in drop)
new_q = re.sub(r'\n{3,}', '\n\n', new_q)
new_q = re.sub(r'(?m)^---\n\n---\n', '---\n', new_q)

# POINTER GUARD: no retired id may survive anywhere on a live OPEN-item bullet, and the
# ids must be gone from the file entirely except for pre-existing handoff narration in
# older report blocks (which a future rotation archives on its own).
new_lines = new_q.split('\n')
for _, _, _, ids in spans:
    for mid in ids:
        hits = [i + 1 for i, l in enumerate(new_lines) if re.search(r'\b' + mid + r'\b', l)]
        bad = [i for i in hits if new_lines[i - 1].startswith('- [ ] ')]
        assert not bad, f'GUARD: {mid} survives on a live OPEN-item bullet at line(s) {bad}'
        print(f'  pointer guard ok: {mid} survives on line(s) {hits or "none"} (no OPEN bullet)')

r = open(R, encoding='utf-8').read()
if not r.endswith('\n'):
    r += '\n'
new_r = r + (f'\n---\n\n## Retired from tasks/queue.md by cycle {CYCLE} '
             f'(settled one-off ITEM closures, {len(blocks)} blocks, verbatim)\n\n'
             + '\n\n---\n\n'.join(blocks) + '\n')

nb = [l for b in blocks for l in b.split('\n') if l.strip()]
missing = [l for l in nb if l not in new_r]
assert not missing, f'LOSSLESS VERIFY FAILED: {len(missing)} line(s) lost, first: {missing[0][:120]!r}'
print(f'lossless verify ok: {len(nb)}/{len(nb)} non-blank line(s) present in {R}')

if '--dry-run' in sys.argv:
    print(f'DRY RUN -- queue would be {len(new_q)}B (was {len(q)}B, -{len(q)-len(new_q)}B), '
          f'{R} +{len(new_r)-len(r)}B')
    sys.exit(0)

open(Q, 'w', encoding='utf-8').write(new_q if new_q.endswith('\n') else new_q + '\n')
open(R, 'w', encoding='utf-8').write(new_r)
print(f'WROTE queue {len(q)}B -> {len(new_q)}B ({len(q)-len(new_q)}B removed), '
      f'{R} +{len(new_r)-len(r)}B, {len(blocks)} block(s) retired')
