#!/usr/bin/env python3
"""Cycle 3900: continue NEW c3894a's retire-to-40-cap mechanism on tasks/queue.md.

WHY. STANDING RULE 9 (`notes/STANDING.md`, c3894) set a 40-item OPEN target for
tasks/queue.md and named the mechanism: apply the c3892 test (the item's own
header already says nothing is owed / nothing to build) and move a few items
verbatim into tasks/settled_records.md per idle QUALITY slot, never a big batch
(c3890's partial-line-match near-miss is the standing reason to go slow).
`bin/checks-due`/`bin/audit-due --all`/`bin/inbox-triage new` were all NONE
DUE/UNTRIAGED this cycle (3900 % 3 == 0, QUALITY slot), so this is the real
backlog item.

WHAT IS NEW HERE. c3897 recorded the exact blocker it hit and left: `NEW c3268`
and `NEW c3136` are each used as the id for TWO different OPEN paragraphs, so
the id-keyed matching of `_split3892q.py`/`_split3895q.py`/`_split3897q.py`
either aborts on the duplicate or silently grabs the wrong half. This is the
LINE-RANGE-KEYED variant c3897 asked for: every target is named by
(1-indexed start line, id, exact header-prefix), and the script re-derives the
spans itself and refuses to write unless all three agree. That makes
duplicate-id items safe to move and makes stale line numbers fail loudly
instead of moving a neighbour.

4 items this pass, all settled-fact / known-false-positive records with nothing
owed and nothing to build, each already recorded in its permanent home too:
  - L191 c3488: `bin/niche-size apple-podcasts-scraper`'s +208 "DIFFERS" flag
    is a KNOWN FALSE POSITIVE whose own text says "do NOT fix the README prose
    it flags"; the bias is safe (over-reports, cannot hide).
  - L235 c3268 (dup id): settled API fact -- the runs-LIST record has no
    `statusMessage`, only `GET /v2/actor-runs/<runId>` does.
  - L237 c3268 (dup id): settled measurement -- `sort:"mostHelpful"` is not a
    deeper ordering on Apple's reviews feed; already disclosed at
    `apple-podcasts-scraper/README.md:144` and generalised in LEARNINGS c3268.
  - L253 c3136 (dup id): settled method rule -- `curl -D -` and
    `curl -s -w` are two separate requests; already in LEARNINGS c3136.

VERIFICATION (all must pass or the script writes nothing):
  0. each target's re-derived span starts at the named line AND its header
     matches the named id AND the named header prefix (line-range key)
  1. every non-blank line of the moved blocks is present in settled_records.md
  2. every non-blank original queue line is findable in new_queue + moved text
  3. OPEN-item count drops by exactly len(MOVE), `- [x]` count unchanged
"""
import re, sys, pathlib

Q = pathlib.Path('/root/agent/tasks/queue.md')
S = pathlib.Path('/root/agent/tasks/settled_records.md')

# (1-indexed start line in queue.md, id, exact header prefix to confirm)
MOVE = [
    (191, 'c3488', '- [ ] **NEW c3488 (TRIVIAL/checker precision -- a KNOWN FALSE POSITIVE'),
    (235, 'c3268', '- [ ] **NEW c3268 (TRIVIAL/method -- would have cost a cycle chasing'),
    (237, 'c3268', '- [ ] **NEW c3268 (TRIVIAL/content -- a settled fact, so nobody re-measures it)'),
    (253, 'c3136', '- [ ] **NEW c3136 (TRIVIAL/method -- cost ~8 minutes this cycle'),
]

orig = Q.read_text()
lines = orig.split('\n')

# Re-derive every OPEN span from the file itself; key by start line.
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
    m = re.match(r'- \[ \] \*\*`?(?:NEW |STANDING )?(c\d+[a-z]?)`?', lines[i])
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
