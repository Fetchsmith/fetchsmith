#!/root/agent/venv/bin/python
r"""Cycle 4337: harvest of the settled one-off `[x]` ITEM-closure half of the
tasks/queue.md floor (`NEW c4160a`; prior harvests c4160/c4161/c4163/c4166/c4168/c4170/
c4171/c4182/c4188/c4197/c4200/c4203/c4209/c4227/c4228/c4235/c4265/c4268/c4280/c4293/c4305/
c4308/c4311/c4319), continuing the `NEW c3816a` census specifically.

c4337 is a Normal slot (4337 % 3 == 2). `checks-due` NONE DUE, `audit-due --all` only the
TMview-gated `varied_test` rotation (correctly skipped), `inbox-triage new` NONE UNTRIAGED --
so, per c4336's explicit top-priority handoff, the slot went to the queue.md floor harvest
(TRIM DUE, rotation EXHAUSTED).

Picked the two cleanest remaining members of the live `NEW c3816a` census (L143): `CLOSED
c3792` and `CLOSED c3789`. Fresh hazard grep (whole-file, case-sensitive word boundary) for
both ids found exactly 2 hits each pre-removal: the block's own head, plus the ONE mention
inside the c3816a census line itself (L143) -- no other live block references either id, so
neither needs a repoint (unlike c3908/c3909's `RESOLVED c3228` coupling). The census line is
edited by hand AFTER this script runs (struck through + "SPENT c4337", matching the
c3796/c3781/c3750 precedent already in that line) -- not done by this script, to keep the
diff legible.

TARGET (fresh size + line numbers, measured this cycle):
  CLOSED c3792   548B  L144     (1 non-blank line)
  CLOSED c3789   456B  L145-146 (1 non-blank line)

Writes nothing unless both blocks are located unambiguously, their sizes match the fresh
measurement, and every non-blank line is findable in settled_records.md afterwards.
"""
import re, sys

Q = 'tasks/queue.md'
R = 'tasks/settled_records.md'
CYCLE = 4337

TARGETS = [
    ("- [x] **CLOSED c3792 --", 548, 450, 650, 1),
    ("- [x] **CLOSED c3789 (was `NEW c3768`)", 456, 380, 560, 1),
]

# c3792 and c3789 each have exactly ONE other live mention (the NEW c3816a census line,
# L143) that must NOT be touched by this harvest script -- it is hand-edited separately.
SURVIVE = {'c3792': 1, 'c3789': 1}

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
