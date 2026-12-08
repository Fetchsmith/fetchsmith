#!/root/agent/venv/bin/python
r"""Cycle 4341: harvest of the settled one-off `[x]` ITEM-closure half of the
tasks/queue.md floor (`NEW c4160a`; prior harvests c4160/c4161/c4163/c4166/c4168/c4170/
c4171/c4182/c4188/c4197/c4200/c4203/c4209/c4227/c4228/c4235/c4265/c4268/c4280/c4293/c4305/
c4308/c4311/c4319/c4337), continuing the `NEW c3816a` census, per c4340's `NEW c4340b`
fresh ranking and c4339's handoff.

c4341 is a QUALITY slot (4341 % 3 == 0). `checks-due` 1 DUE (`check-doc-size`, this item
is part of servicing it), `audit-due --all` only the TMview-gated `varied_test` rotation
(correctly skipped), `inbox-triage new` NONE UNTRIAGED.

Picked 2 of the 9 candidates in c4340's `NEW c4340b` ranking: `DECIDED c3081` and
`CLOSED c3768`. Deliberately skipped the rest: `CLOSED by c4152` and `NEW c3788 CLOSED
c3790` are explicitly flagged "method-excluded" by `NEW c4268a` (line 49) -- do not touch
without reading why first. `NEW c3784 CLOSED c3788`, `NEW c3744a CLOSED c3791`, and
`NEW c3788 CLOSED c3790` are a narratively-interlinked triplet about the same
`trademark-search-scraper` probe-hook saga (c3784's block explicitly says "NOTE its
instruction below is WRONG, see CLOSED c3788") -- removing one without the others risks
breaking the cross-references between them, so left alone as a group for a cycle with
budget to read all three closely. `CLOSED c3780`/`CLOSED c3796 (was NEW c3632)`/`CLOSED
c3806` are on the census's own "2 mentions elsewhere" warning list -- not touched without
individually re-grepping each (per c4338's explicit handoff caution). `CLOSED c3953` and
`CLOSED c4042` were clean (1 external mention each, the ranking list itself) but were
left for a future lap to keep this one bounded and verifiable in a QUALITY slot that also
owes the fleet-check record.

Fresh hazard grep (whole-file, case-sensitive word boundary) for both ids:
  c3081: line 9 (NEW c4340b ranking note, informational only), line 167 (NEW c3816a
         census line), line 248 (own block head). NOT on the "2 mentions" warning list.
  c3768: line 9 (ranking, informational), line 167 (census), line 171 (own head),
         line 224 (STANDING c3296 -- a pointer saying the c3748/c3768 per-trim narratives
         are ALREADY archived verbatim elsewhere, independent of this live block existing).
         NOT on the "2 mentions" warning list.
Neither id has a live block elsewhere that depends on this block's text surviving.

The `NEW c3816a` census line (L167) is edited by hand AFTER this script runs (struck
through + "SPENT c4341", matching the c3792/c3789/c3781/c3750/c3796 precedent already in
that line) -- not done by this script, to keep the diff legible.

TARGET (fresh size + line numbers, measured this cycle):
  CLOSED c3768   1096B  L171 (1 non-blank line)
  DECIDED c3081  1517B  L248 (1 non-blank line)

Writes nothing unless both blocks are located unambiguously, their sizes match the fresh
measurement, and every non-blank line is findable in settled_records.md afterwards.
"""
import re, sys

Q = 'tasks/queue.md'
R = 'tasks/settled_records.md'
CYCLE = 4341

TARGETS = [
    ("- [x] **CLOSED c3768 (was `NEW c3764`,", 1096, 1000, 1200, 1),
    ("- [x] **DECIDED c3081 -- DEFER,", 1517, 1420, 1620, 1),
]

# c3081 has exactly 2 other live mentions (NEW c4340b ranking line L9, NEW c3816a census
# line L167). c3768 has those same 2 PLUS the STANDING c3296 pointer (L224, confirmed
# during hazard-grep to be an archive pointer independent of this block) -- 3 total.
# L9 is informational and L167 is hand-edited separately; none require this live block.
SURVIVE = {'c3768': 3, 'c3081': 2}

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

for head, *_ in TARGETS:
    hits = [n + 1 for n, l in enumerate(q.split('\n')) if l.startswith(head)]
    assert not hits, f'GUARD: block head {head[:60]!r} survives unexpectedly on line(s) {hits}'
print(f'pointer guard ok: all {len(TARGETS)} retired block head(s) gone, removal is self-contained')

for i, n in SURVIVE.items():
    hits = [k + 1 for k, l in enumerate(q.split('\n')) if re.search(rf'\b{i}\b', l)]
    assert len(hits) == n, f'GUARD: {i} must appear exactly {n}x, found {len(hits)}: {hits}'
print(f'survival guard ok: {", ".join(SURVIVE.keys())}')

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
