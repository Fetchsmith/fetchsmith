#!/usr/bin/env python3
"""Cycle 3900, SECOND pass: NEW c3894a retire-to-40-cap, note-form items.

Same line-range-keyed mechanism and same four checks as `bin/_split3900q.py`
(read its header for the WHY and for the negative tests that prove CHECK 0
catches a stale line number, a wrong id and a dup-id header swap). Two
differences only:

  1. the id extractor also accepts the `- [ ] **NEW note (cNNNN, ...)` header
     form, which the id-keyed predecessors could not parse at all (they read
     its id as None), so this whole class of OPEN items had never been
     reachable by the mechanism before this cycle;
  2. a different, disjoint target list.

5 items this pass, every one a dated settled-fact / "saves a future cycle a
wrong X" reference note -- nothing owed, nothing to build, which is exactly the
c3892 test and exactly what `tasks/settled_records.md`'s own header describes:
  - L332 c2908: `unreachableMatches` must NOT be gated on `wallBinds` (a
    do-NOT-touch guard on working `nih-reporter-scraper` code).
  - L341 c2904: `sam-gov-opportunities-scraper` is CLEAN for the c2900 class,
    with both independent reasons recorded -- a skip-this-Actor note.
  - L531 c2816: `check-competitor-claims` carries `USER_TOLERANCE = 0.10`, so
    its `0 stale` was correct, not a blind spot -- do not file it as one.
  - L636 c2788: `bin/audit-due` is READ-ONLY, has no `--ran`/`--note` flags;
    recording an audit is a direct edit of `state/audit_dates.json`.
  - L865 c2464: the live Store README is on the BUILD record, not the Actor
    record -- use the build endpoint for the post-push byte-identical check.

Note for whoever reads these later: they are findable by grepping
`tasks/settled_records.md`, which is where the queue's own STANDING RULE 9
mechanism sends them.
"""
import re, sys, pathlib

Q = pathlib.Path('/root/agent/tasks/queue.md')
S = pathlib.Path('/root/agent/tasks/settled_records.md')

HDR = re.compile(r'- \[ \] \*\*`?(?:NEW note \(|NEW |STANDING )?(c\d+[a-z]?)`?')

# (1-indexed start line in queue.md, id, exact header prefix to confirm)
MOVE = [
    (332, 'c2908', '- [ ] **NEW note (c2908, TRIVIAL -- saves a future cycle a wrong edit'),
    (341, 'c2904', '- [ ] **NEW note (c2904, TRIVIAL -- saves the queued c2900 fleet sweep'),
    (531, 'c2816', '- [ ] **NEW note (c2816, TRIVIAL -- saves the next audit a wrong conclusion'),
    (636, 'c2788', '- [ ] **NEW note (c2788, TRIVIAL -- saves the next cycle a wrong command)'),
    (865, 'c2464', '- [ ] **NEW note (c2464, TRIVIAL but saves a wasted probe next time)'),
]

orig = Q.read_text()
lines = orig.split('\n')

spans_by_start = {}
for i, l in enumerate(lines):
    if not l.startswith('- [ ] '):
        continue
    j = i + 1
    while j < len(lines) and not (lines[j].startswith('- [') or lines[j].startswith('## ')):
        j += 1
    spans_by_start[i + 1] = (i, j)

# CHECK 0: line-range key agrees with id and header prefix.
targets = []
for start, ident, prefix in MOVE:
    if start not in spans_by_start:
        sys.exit(f'ABORT CHECK 0: line {start} is not the start of an OPEN item')
    i, j = spans_by_start[start]
    m = HDR.match(lines[i])
    if not m or m.group(1) != ident:
        sys.exit(f'ABORT CHECK 0: line {start} id is {m.group(1) if m else None!r}, expected {ident!r}')
    if not lines[i].startswith(prefix):
        sys.exit(f'ABORT CHECK 0: line {start} header does not start with the named prefix\n'
                 f'  got: {lines[i][:120]!r}')
    targets.append((start, ident, i, j))
print(f'CHECK 0 ok: {len(targets)} target(s), line/id/header-prefix all agree')

moved = []
for start, ident, i, j in targets:
    body = lines[i:j]
    while body and body[-1].strip() in ('', '---'):
        body.pop()
    moved.append((start, ident, body))

prior_settled = S.read_text()
addition = ('\n---\n\n'
            + '\n\n'.join('\n'.join(b) for _, _, b in moved)
            + '\n')
new_settled = prior_settled
if not new_settled.endswith('\n'):
    new_settled += '\n'
new_settled += addition

# CHECK 1: every non-blank line of the moved blocks present in new_settled.
missing_in_settled = []
for start, ident, body in moved:
    for ln in body:
        if ln.strip() and ln not in new_settled:
            missing_in_settled.append((start, ident, ln[:80]))
if missing_in_settled:
    sys.exit(f'ABORT CHECK 1: lines missing from settled_records.md: {missing_in_settled}')

rot_idx = set()
for _, _, i, j in targets:
    rot_idx.update(range(i, j))

kept = [ln for idx, ln in enumerate(lines) if idx not in rot_idx]
out = []
for ln in kept:
    if ln.strip() == '' and out and out[-1].strip() == '':
        continue
    out.append(ln)
new_queue = '\n'.join(out)
if not new_queue.endswith('\n'):
    new_queue += '\n'

# CHECK 2: nothing lost anywhere.
orig_nonblank = [l for l in lines if l.strip()]
haystack = new_queue + '\n' + '\n'.join('\n'.join(b) for _, _, b in moved)
unfindable = [l for l in orig_nonblank if l not in haystack]
if unfindable:
    sys.exit(f'ABORT CHECK 2: {len(unfindable)} original line(s) unfindable, first: {unfindable[0][:120]!r}')

# CHECK 3: counts.
orig_open = len(re.findall(r'^- \[ \] ', orig, re.M))
new_open = len(re.findall(r'^- \[ \] ', new_queue, re.M))
orig_closed = len(re.findall(r'^- \[x\] ', orig, re.M))
new_closed = len(re.findall(r'^- \[x\] ', new_queue, re.M))
if new_open != orig_open - len(MOVE):
    sys.exit(f'ABORT CHECK 3: OPEN count {orig_open} -> {new_open}, expected -{len(MOVE)}')
if new_closed != orig_closed:
    sys.exit(f'ABORT CHECK 3: CLOSED count changed {orig_closed} -> {new_closed}')

print('CHECK 1 ok: all moved lines present in settled_records.md')
print(f'CHECK 2 ok: {len(orig_nonblank)} non-blank original line(s), 0 unfindable')
print(f'CHECK 3 ok: OPEN {orig_open} -> {new_open} (-{len(MOVE)}), CLOSED unchanged at {new_closed}')
print(f'queue.md {len(orig)}B -> {len(new_queue)}B ({len(orig)-len(new_queue)}B removed)')

if '--dry-run' in sys.argv:
    print('DRY RUN -- nothing written')
    sys.exit(0)

Q.write_text(new_queue)
S.write_text(new_settled)
print('WROTE both files.')
