#!/root/agent/venv/bin/python
r"""Cycle 4268: NINETEENTH harvest of the settled one-off `[x]` ITEM-closure half of the
tasks/queue.md floor (`NEW c4160a`; prior harvests c4160/c4161/c4163/c4166/c4168/c4170/
c4171/c4182/c4188/c4197/c4200/c4203/c4209/c4227/c4228(4-block batch)/c4235/c4265(2 blocks)).

Cloned BY NAME from bin/_retire4265q.py + bin/_retire4265bq.py (newest per
`ls -la bin/_retire*q.py`), with the c4228 multi-block batch shape restored, per
STANDING c3280 (re-derive every candidate fresh, never trust a forwarded size/rank).

WHY A 5-BLOCK BATCH THIS LAP, not the usual 1-2. `check-doc-size` at c4268 reads
TRIM DUE with only ~3 cycles of headroom and projects 335KB at the next look --
*above the 256KB Read cap*, i.e. the next failure mode is not a warning but an
unreadable queue.md. The lever's own measured rate (~2KB/lap vs +5.44KB/cycle of
growth) loses that race by 2.7x, so a single-block lap would be ceremony. Ranked
fresh this cycle by parsing every `- [x]` item's own block (bounded by the next
`- [ ]`/`- [x]` bullet, a bare `---` separator, or a `**Next (c` handoff line --
NOT just the next bullet, which wrongly swallows trailing plain-paragraph cycle-
report prose that has no bullet wrapper of its own): 53 `[x]` blocks, 65,079B
total. Excluding the floor-3-protected recent "<word> slot (...)" cycle-report
blocks (c4267/c4265/c4264/c4263/c4262/c4260/c4259/c4258/c4252 -- inside the
newest-10-cycle-blocks keep window), the five TARGETs below are the largest
genuine one-off ITEM closures whose hazard greps came back clean.

TARGETS (fresh sizes + line numbers, measured this cycle, pre-removal):
  1. `CLOSED c3970 -- NEW c3731a (CORRECTED c3750)`   1,888B  L195  (3 lines, 2 paras)
  2. `CLOSED c4048 (was NEW c4047a)`                  1,732B  L132
  3. `CLOSED c4013 -- NEW c4008a`                     1,771B  L124
  4. `CLOSED c4055 (was NEW c3356)`                   1,634B  L224  (3 lines, + sub-bullet)
  5. `CLOSED c4028 (was NEW c4020b)`                  1,627B  L120
  = 8,652B of the floor, lossless.

DELIBERATELY SKIPPED, both bigger than #5 -- the two largest non-cycle-report
`[x]` blocks in the file are exactly the two this family's method says to leave:
  - `CLOSED by c4152` (1,945B, L137): POINTER-ONLY, its own head says "do NOT act
    on its pointers" and the evidence lives in a second live `CLOSED c4152` block
    elsewhere in this file. Intra-file dependency. (Also skipped by c4265.)
  - `NEW c3788 CLOSED c3790` (1,666B, L193): `grep -n 'c3790\b'` is NOT a single
    hit -- line 184's **OPEN** item `NEW c3816a` names c3788/c3790/c3744a/c3750,
    so there is a live inbound pointer from an unfinished item. Not self-contained.

HAZARD GREP (intra-file, BY HAND per `NEW c3483` -- do NOT script this step).
`grep -n '\bID\b' tasks/queue.md` for all 10 ids of the 5 targets:
  c4028, c4020b  -> 1 hit each, both the target's own head (L120).
  c4013, c4008a  -> 1 hit each, both the target's own head (L124).
  c4048, c4047a  -> 1 hit each, both the target's own head (L132).
  c3970, c3731a  -> 1 hit each, both the target's own head (L195).
  c4055          -> 1 hit, the target's own head (L224).
  c3356          -> 2 hits, L224 + L225, BOTH inside the target block (its own
                    `Also worth recording` sub-bullet). Zero external to it.
ZERO live inbound pointers -> no pointer-rewrite step owed this lap.

Three outbound mentions were checked INDIVIDUALLY rather than waved through,
because an outbound name is how this lever silently drops an open item:
  - c4028/c4048 each say "see the `CLOSED c4028`/`CLOSED c4048` block at the top
    of this file". Those top blocks are ALREADY GONE (grep: 1 hit each, the
    target's own head) -- retired or rotated in an earlier lap. The pointers are
    already dangling, which is an argument FOR retiring, not against: the text
    that remains is settled residue pointing at nothing.
  - c4013 ends "`NEW c4008b` (per-branch hit-count printing) remains open,
    unattempted". That sentence is SUPERSEDED: `grep -n 'c4008b\b'` hits L124
    (this target) and L126, and L126 is `CLOSED c4042 (was NEW c4016a)`, which
    closes exactly that residue -- "per-alternative instrumentation would mean
    splitting the alternation ... No code change owed; closing as a decision,
    not a defect." So c4008b is a decided NO on record in a block that SURVIVES
    this removal, not a live open item. Guard below asserts it survives.
  - c3970 ends "`NEW c3372` remains the general backlog for this filed-future-
    price class." c3372 is a live **OPEN** item in its own right at L223 and is
    untouched here; this is an outbound cite to a standing item, not the item.

EXTERNAL hazard grep (`grep -rln '\bID\b' tasks/ state/ notes/ bin/ actors/ site/`)
run per id and read: every hit is self-contained provenance narrating these as past
cycles, independent of any block's physical position in queue.md --
  tasks/queue_archive.md, tasks/settled_records.md, state/STATUS_ARCHIVE.md,
  notes/LEARNINGS.md: historical narrative.
  state/fleet_checks.json (c4048, c3356): recorded check-run notes, by cycle number.
  bin/_prepend4020.py, bin/_prepend4024q.py, bin/_prepend4056q.py, bin/_trim3732q.py,
  bin/_trim3855q.py, bin/_retire4265q.py, bin/_retire4265bq.py, bin/_trim33[48-88]*.py,
  bin/_split4035q.py, bin/_prepend4032{q,s}.py: prior scripts' own docstrings quoting
  the same history (c4265's two docstrings cite `CLOSED c3970` as the then-next-largest
  candidate -- a ranking note about this very block, not a pointer into it).
  bin/channel-mix (c3356): a code comment citing c3356's measurement as a past fact.

WHY ALL FIVE ARE SAFE TO RETIRE -- each is a closed write-verify loop with nothing
forward-looking left pending:
  c3970: waited out the filed future price live, shipped the README edit, build
    0.1.138 SUCCEEDED, verified the LIVE build's readme (not just git), fleet
    check-readme-pushed 27/27. Its second paragraph is the earlier c3959 RE-CHECKED
    note the closure itself supersedes.
  c4048: rival's two pricing revisions written up, our own factual error corrected,
    Actor pushed, a pre-existing undeployed README cleared, check-primary-event
    NEEDS REVIEW 1 -> 0.
  c4013: both sub-items resolved -- one-line fix shipped + fault-injected +
    file restored byte-identical, the other proved a no-op (893 matches both ways,
    0 diffs on 27 READMEs) and correctly left alone.
  c4055: both flagged rows re-verified GONE live (not guessed), the third was a
    one-off fleet that stopped, "nothing left to action; closing rather than
    re-filing a stale finding". Sub-bullet is a historical ratio series + a
    read-it-correctly caution, preserved verbatim.
  c4028: gate passed, resolved live, the claim was our own reading error, corrected
    in-paragraph and pushed as build 0.1.114.

Writes nothing unless every block is located unambiguously, every size matches the
fresh measurement, and every non-blank line of all five is findable in
settled_records.md afterwards.
"""
import re, sys

Q = 'tasks/queue.md'
R = 'tasks/settled_records.md'
CYCLE = 4268

# (head prefix, measured size, low, high, expected non-blank line count)
TARGETS = [
    ("- [x] **CLOSED c3970 -- `NEW c3731a` (CORRECTED c3750).**", 1888, 1750, 2050, 2),
    ("- [x] **CLOSED c4048 (was `NEW c4047a`) -- actioned end-to-end", 1732, 1600, 1880, 1),
    ("- [x] **CLOSED c4013 -- NEW c4008a, both sub-items resolved.**", 1771, 1650, 1900, 1),
    ("- [x] **CLOSED c4055 (was NEW c3356) -- both named rows are now gone", 1634, 1500, 1780, 2),
    ("- [x] **CLOSED c4028 (was `NEW c4020b`) -- gate passed, resolved live", 1627, 1500, 1760, 1),
]

# ids that must be GONE from queue.md after the removal (1 in-block hit each, or
# all hits in-block for c3356) -- see the per-id hazard grep in the docstring.
GONE = ['c4028', 'c4020b', 'c4013', 'c4008a', 'c4048', 'c4047a',
        'c3970', 'c3731a', 'c4055', 'c3356']
# ids that must SURVIVE, with their post-removal hit count: the outbound mentions
# whose live home is another block. c3790 is 3 because its OWN block (L193) is the
# one this lap deliberately SKIPS, so it stays on top of the L184/L190 mentions.
SURVIVE = {'c4008b': 1, 'c3372': 4, 'c3750': 2, 'c3790': 3}

q0 = open(Q, encoding='utf-8').read()
q = q0
blocks = []

for head, measured, lo, hi, nbexp in TARGETS:
    lines = q.split('\n')
    starts = [i for i, l in enumerate(lines) if l.startswith(head)]
    assert len(starts) == 1, f'expected 1 block head for {head[:48]!r}, found {len(starts)}'
    s = starts[0]
    e = next((i for i in range(s + 1, len(lines))
              if re.match(r'^- \[[ x]\] ', lines[i]) or lines[i].strip() == '---'
              or lines[i].startswith('**Next (c')), len(lines))
    block = '\n'.join(lines[s:e]).rstrip('\n')
    nb = [l for l in block.split('\n') if l.strip()]
    print(f'block L{s+1}-{e}: {len(block)}B (measured {measured}B), {len(nb)} non-blank line(s)'
          f'  {head[6:58]}')
    assert lo < len(block) < hi, (
        f'block size {len(block)}B far from the {measured}B measured -- re-read before trusting')
    assert len(nb) == nbexp, f'expected {nbexp} non-blank line(s), found {len(nb)}'
    assert not any(l.startswith('- [ ] ') for l in block.split('\n')), 'GUARD: open bullet inside block'
    blocks.append(block)
    q = '\n'.join(lines[:s] + lines[e:])

q = re.sub(r'\n{3,}', '\n\n', q)
q = re.sub(r'(?m)^---\n\n---\n', '---\n', q)

for i in GONE:
    hits = [n + 1 for n, l in enumerate(q.split('\n')) if re.search(rf'\b{i}\b', l)]
    assert not hits, f'GUARD: {i} survives unexpectedly on line(s) {hits}'
print(f'pointer guard ok: all {len(GONE)} retired ids gone, removals are self-contained')

for i, n in SURVIVE.items():
    hits = [k + 1 for k, l in enumerate(q.split('\n')) if re.search(rf'\b{i}\b', l)]
    assert len(hits) == n, f'GUARD: {i} must survive {n}x (its live home), found {len(hits)}: {hits}'
print(f'survival guard ok: {", ".join(f"{i} x{n}" for i, n in SURVIVE.items())} still live')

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
