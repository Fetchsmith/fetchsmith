#!/usr/bin/env python3
"""Cycle 3897: continue NEW c3894a's retire-to-40-cap mechanism on tasks/queue.md.

WHY. STANDING RULE 9 (`notes/STANDING.md`, written c3894) set a 40-item OPEN
target for tasks/queue.md and named the mechanism: apply the c3892 test (the
item's own header already says nothing is owed / nothing to build) and move
2-3 more items verbatim into tasks/settled_records.md per idle QUALITY slot,
never a big batch (c3890's partial-line-match near-miss is the standing
reason to go slow). `bin/checks-due`/`bin/audit-due --all`/`inbox-triage new`
were all NONE DUE/UNTRIAGED this cycle (3897 % 3 == 0, QUALITY slot), so this
is the real backlog item.

WHAT. 2 items this pass, both unique `NEW cNNNN` ids in the file (several
other candidates read nothing-owed-shaped too, e.g. the two "NEW c3268"
blocks and the two "NEW c3136" blocks, but those ids are each used TWICE in
queue.md for two different paragraphs -- the id-keyed matching this script
and its predecessors use would either collide or silently grab the wrong
half, so they are left for a future cycle that writes a line-range-keyed
variant instead of an id-keyed one):
  - c3140: checker-precision note, explicitly "a KNOWN FALSE POSITIVE, do NOT
    'fix' the README" -- bias is safe, no action owed, informational record
    for the next cycle that sees the same check-price-superiority flag.
  - c3044: method note on bin/store-price's liveBucket 4-tuple being safe to
    use for the RULE 6 anchor-map step; fully verified in its own text
    (13-term batch cross-checked byte-for-byte against 11 individual --why
    calls), nothing left to prove or build.

VERIFICATION (all must pass or the script writes nothing), same shape as
bin/_split3895q.py:
  1. every non-blank line of the 2 moved blocks is present in settled_records.md
  2. every non-blank original line is findable in new_queue + moved text
  3. OPEN-item count drops by exactly 2, `- [x]` count unchanged
"""
import re, sys, pathlib

Q = pathlib.Path('/root/agent/tasks/queue.md')
S = pathlib.Path('/root/agent/tasks/settled_records.md')

orig = Q.read_text()
lines = orig.split('\n')

MOVE = ['c3140', 'c3044']

starts = [i for i, l in enumerate(lines) if l.startswith('- [ ] ')]
spans = {}
for i in starts:
    j = i + 1
    while j < len(lines) and not (lines[j].startswith('- [') or lines[j].startswith('## ')):
        j += 1
    m = re.match(r'- \[ \] \*\*`?NEW (c\d+[a-z]?)`?', lines[i])
    if m and m.group(1) in MOVE:
        if m.group(1) in spans:
            sys.exit(f'ABORT: duplicate id {m.group(1)}')
        spans[m.group(1)] = (i, j)

missing = [k for k in MOVE if k not in spans]
if missing:
    sys.exit(f'ABORT: ids not found as OPEN items: {missing}')

moved = {}
for k, (i, j) in spans.items():
    body = lines[i:j]
    while body and body[-1].strip() in ('', '---'):
        body.pop()
    moved[k] = body

prior_settled = S.read_text()
addition = ('\n---\n\n'
            + '\n\n'.join('\n'.join(moved[k]) for k in MOVE)
            + '\n')
new_settled = prior_settled
if not new_settled.endswith('\n'):
    new_settled += '\n'
new_settled += addition

# CHECK 1: every non-blank line of the moved blocks present in new_settled.
missing_in_settled = []
for k in MOVE:
    for ln in moved[k]:
        if ln.strip() and ln not in new_settled:
            missing_in_settled.append((k, ln[:80]))
if missing_in_settled:
    sys.exit(f'ABORT CHECK 1: lines missing from settled_records.md: {missing_in_settled}')

rot_idx = set()
for i, j in spans.values():
    for k in range(i, j):
        rot_idx.add(k)

kept = [ln for idx, ln in enumerate(lines) if idx not in rot_idx]
out = []
for ln in kept:
    if ln.strip() == '' and out and out[-1].strip() == '':
        continue
    out.append(ln)
new_queue = '\n'.join(out)
if not new_queue.endswith('\n'):
    new_queue += '\n'

orig_nonblank = [l for l in lines if l.strip()]
haystack = new_queue + '\n' + '\n'.join('\n'.join(moved[k]) for k in MOVE)
unfindable = [l for l in orig_nonblank if l not in haystack]
if unfindable:
    sys.exit(f'ABORT CHECK 2: {len(unfindable)} original line(s) unfindable, first: {unfindable[0][:120]!r}')

orig_open = len(re.findall(r'^- \[ \] ', orig, re.M))
new_open = len(re.findall(r'^- \[ \] ', new_queue, re.M))
orig_closed = len(re.findall(r'^- \[x\] ', orig, re.M))
new_closed = len(re.findall(r'^- \[x\] ', new_queue, re.M))
if new_open != orig_open - len(MOVE):
    sys.exit(f'ABORT CHECK 3: OPEN count {orig_open} -> {new_open}, expected -{len(MOVE)}')
if new_closed != orig_closed:
    sys.exit(f'ABORT CHECK 3: CLOSED count changed {orig_closed} -> {new_closed}')

print(f'CHECK 1 ok: all moved lines present in settled_records.md')
print(f'CHECK 2 ok: {len(orig_nonblank)} non-blank original line(s), 0 unfindable')
print(f'CHECK 3 ok: OPEN {orig_open} -> {new_open} (-{len(MOVE)}), CLOSED unchanged at {new_closed}')
print(f'queue.md {len(orig)}B -> {len(new_queue)}B ({len(orig)-len(new_queue)}B removed)')

if '--dry-run' in sys.argv:
    print('DRY RUN -- nothing written')
    sys.exit(0)

Q.write_text(new_queue)
S.write_text(new_settled)
print('WROTE both files.')
