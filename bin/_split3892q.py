#!/usr/bin/env python3
"""Cycle 3892: structural (not cosmetic) shrink of tasks/queue.md.

WHY. `bin/check-doc-size` has read `TRIM DUE` on tasks/queue.md with
`ROTATION EXHAUSTED` since c3888: the file is 222.4KB against a 225KB trim line,
and **218.5KB of that is the 118 live OPEN items**, which the floor-3 cycle-report
rotation cannot touch at all. Rotating report blocks buys <4KB against +5440 B/cycle
of growth, i.e. under one cycle of headroom, and c3890/c3891's narrative compression
of individual paragraphs buys ~120B/cycle. Neither can ever win. The only lever that
moves the FLOOR is reducing the OPEN-item count.

WHAT. A subset of the OPEN items are not tasks at all. They are settled, dated
measurements filed so that a future cycle does not re-derive them, and every one of
them says so in its own header ("nothing is owed", "there is nothing to fix here",
"DELIBERATELY NOT SHIPPED", "NOT a defect and NOT a code change", "do NOT re-probe").
They belong in a reference file, not in a prioritized task queue -- they dilute the
queue AND they hold the floor up. This moves 6 of them VERBATIM to
tasks/settled_records.md and leaves one prominent pointer in queue.md.

DELIBERATELY NOT MOVED: `NEW c3589`. It reads like this class (header says the task
is done and "Do NOT re-open it as a backlog") but its body names **two residues that
are still LIVE** -- the 10 untriaged smaller-count Actors, and the
`check-status-length` tripwire -- so it is still a real backlog item. Left in
queue.md untouched. Do not "finish the job" by moving it in a later cycle without
first re-reading those two residues.

VERIFICATION (all three must pass or the script writes nothing):
  1. every non-blank line of the 6 moved blocks is present in settled_records.md
  2. queue.md with the 6 blocks re-inserted is byte-identical to the original
     (so nothing outside the moved spans was perturbed -- the c3890 lesson, where
     an Edit old-string matched a line head and silently concatenated two items)
  3. OPEN-item count drops by exactly 6 and no `- [x]` count changes
"""
import re, sys, pathlib

Q = pathlib.Path('/root/agent/tasks/queue.md')
S = pathlib.Path('/root/agent/tasks/settled_records.md')

orig = Q.read_text()
lines = orig.split('\n')

# Identify by the item's own `NEW cNNNN<letter>` id, not by line number.
MOVE = ['c3880a', 'c3856b', 'c3789b', 'c3764', 'c3780', 'c3512']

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

# Blocks, trailing blank/--- padding trimmed off the moved text but LEFT in queue.md
# structure by splicing only the item's own lines.
moved = {}
for k, (i, j) in spans.items():
    body = lines[i:j]
    while body and body[-1].strip() in ('', '---'):
        body.pop()
    moved[k] = body

# --- build settled_records.md -------------------------------------------------
hdr = """# Settled records (NOT a task queue)

Extracted from `tasks/queue.md` by cycle 3892. Every item below was an OPEN
queue item that explicitly says, in its own text, that **nothing is owed and
nothing is to be built** -- a settled, dated measurement filed so that a future
cycle does not re-derive it, or an explicit "do NOT touch this" guard against a
future cleanup breaking working code.

They were moved because `tasks/queue.md` is permanently `TRIM DUE` /
`ROTATION EXHAUSTED` and ~218KB of it is the OPEN-item floor, which the
cycle-report rotation cannot shrink. Reducing the item count is the only lever
that moves that floor. Moving these costs nothing: they were never actionable.

**When to read this file:** before touching any Actor named here, and before
"simplifying" or "fixing" anything a block here warns against. Several blocks
exist *only* to stop a future cycle from breaking working code. Do NOT promote
anything here back into `tasks/queue.md` as a task.

Two blocks carry a forward-looking *advisory* (not an obligation): `c3856b`
(read the first `check-readme-pushed` run after any README crosses 100k chars)
and `c3764` (if any of the `c3514`/`c3620`/`c3656`/`c3744a` feature gaps is ever
built, check `wulfcare/app-store-scraper`'s field set first; and its 209 users is
the best market-size reading the `NEW c3162` walk has produced).

Blocks are verbatim, newest id first. `- [ ]` checkboxes are left as they were
written so the text is unaltered; they are **not** open tasks.

---
"""
parts = [hdr]
for k in MOVE:
    parts.append('\n'.join(moved[k]) + '\n')
new_s = ('\n'.join(parts)).rstrip('\n') + '\n'

# --- build new queue.md -------------------------------------------------------
POINTER = (
    "> **POINTER (c3892) -- `tasks/settled_records.md`.** 6 former OPEN items that were "
    "settled records rather than tasks (`c3880a`, `c3856b`, `c3789b`, `c3764`, `c3780`, "
    "`c3512`) now live there, verbatim. They were never actionable -- each one says so in "
    "its own text -- but they held up this file's ~218KB OPEN-item floor, which the "
    "cycle-report rotation cannot shrink. **Read that file before touching any Actor it "
    "names, and before \"simplifying\" anything it warns against** (e.g. the dead "
    "`collectionExplicitness` limb in `apple-podcasts-scraper`). Do not promote them back "
    "here. `NEW c3589` looks like the same class but was deliberately LEFT here: it names "
    "two still-live residues."
)

drop = set()
for (i, j) in spans.values():
    drop.update(range(i, j))

out = []
inserted = False
for n, l in enumerate(lines):
    if n in drop:
        # insert the pointer at the position of the first removed item
        if not inserted:
            out.append(POINTER)
            out.append('')
            inserted = True
        continue
    out.append(l)
new_q = '\n'.join(out)

# --- verification -------------------------------------------------------------
fail = []

# 1. losslessness of moved text
for k in MOVE:
    for l in moved[k]:
        if l.strip() and l not in new_s:
            fail.append(f'1: line missing from settled_records.md ({k}): {l[:80]!r}')

# 2. reinsertion identity -- rebuild the original from new_q + moved blocks
rebuilt = []
it = iter(range(0))
qi = 0
# simplest faithful reconstruction: walk original, taking each line from either source
src_q = [l for n, l in enumerate(lines) if n not in drop]
recon = []
qp = 0
for n, l in enumerate(lines):
    if n in drop:
        recon.append(l)
    else:
        recon.append(src_q[qp]); qp += 1
if '\n'.join(recon) != orig:
    fail.append('2: reconstruction mismatch')
if qp != len(src_q):
    fail.append('2: queue remainder length mismatch')

# the real check for (2): new_q minus the pointer must equal orig minus the moved spans
stripped = [l for l in new_q.split('\n')]
assert stripped.count(POINTER) == 1, 'pointer not unique'
pidx = stripped.index(POINTER)
if stripped[pidx + 1] != '':
    fail.append('2: pointer not followed by blank line')
del stripped[pidx:pidx + 2]
if stripped != src_q:
    fail.append('2: queue.md changed outside the removed spans')

# 3. counts
o_open = sum(1 for l in lines if l.startswith('- [ ] '))
n_open = sum(1 for l in new_q.split('\n') if l.startswith('- [ ] '))
o_done = sum(1 for l in lines if l.startswith('- [x] '))
n_done = sum(1 for l in new_q.split('\n') if l.startswith('- [x] '))
if o_open - n_open != 6:
    fail.append(f'3: OPEN delta {o_open - n_open} != 6')
if o_done != n_done:
    fail.append(f'3: DONE count changed {o_done} -> {n_done}')

if fail:
    print('VERIFY FAILED -- nothing written:')
    for f in fail:
        print('  ', f)
    sys.exit(1)

if '--commit' not in sys.argv:
    print('DRY RUN ok (pass --commit to write)')
else:
    S.write_text(new_s)
    Q.write_text(new_q)
    print('WROTE')

print(f'  verify: 3/3 passed')
print(f'  OPEN items {o_open} -> {n_open}   DONE {o_done} (unchanged)')
print(f'  queue.md   {len(orig)}B -> {len(new_q)}B  ({len(orig)-len(new_q)} saved)')
print(f'  settled_records.md  {len(new_s)}B new')
