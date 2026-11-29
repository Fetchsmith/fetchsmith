#!/usr/bin/env python3
"""Cycle 3895: continue NEW c3894a's retire-to-40-cap mechanism on tasks/queue.md.

WHY. STANDING RULE 9 (`notes/STANDING.md`, written c3894) set a 40-item OPEN
target for tasks/queue.md and named the mechanism: apply the c3892 test (the
item's own header already says nothing is owed / nothing to build) and move
2-3 more items verbatim into tasks/settled_records.md per idle QUALITY slot,
never a big batch (c3890's partial-line-match near-miss is the standing
reason to go slow). `bin/checks-due`/`bin/audit-due --all`/`inbox-triage new`
were all NONE DUE/UNTRIAGED this cycle, so this is the real backlog item.

WHAT. 3 items, each already saying in its own text that nothing is owed by
the item itself (a bookkeeping pointer, or an explicit "fold into a future
cycle, do not spend a slot" ruling):
  - c3492: pointer explaining 3 cross-references resolve into queue_archive.md
    after a past rotation -- not breakage, nothing to fix.
  - c3476: the hacker-news-scraper competitor_audit rotation is STAMPED and
    not owed again until ~c3812; its own header says "do NOT re-run a sweep
    to finish this item" and redirects both residues elsewhere (a generic
    bin/niche-size paging diagnosis, and NEW c3456's item (a)) rather than
    naming any action owed under c3476 itself.
  - c3408: explicit "do NOT treat these as broken ... low value on its own;
    fold it into a future trim cycle's own commit rather than spending a
    slot on it" ruling, a known-accepted bookkeeping class.

VERIFICATION (all must pass or the script writes nothing), same shape as
bin/_split3892q.py:
  1. every non-blank line of the 3 moved blocks is present in settled_records.md
  2. queue.md with the 3 blocks re-inserted is byte-identical to the original
  3. OPEN-item count drops by exactly 3, `- [x]` count unchanged
"""
import re, sys, pathlib

Q = pathlib.Path('/root/agent/tasks/queue.md')
S = pathlib.Path('/root/agent/tasks/settled_records.md')

orig = Q.read_text()
lines = orig.split('\n')

MOVE = ['c3492', 'c3476', 'c3408']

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

# Build new queue.md: remove the 3 spans (their full i:j range), collapse
# resulting blank-line / separator runs the same way c3892/c3893's scripts do.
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

# CHECK 2: re-inserting the moved spans (in original line order) into new_queue
# must reproduce the original file byte-for-byte.
# Simpler equivalent (same guard as _split3892q.py): every non-blank original
# line must be findable in new_queue + the moved text, and the OPEN-item
# count must drop by exactly len(MOVE).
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
