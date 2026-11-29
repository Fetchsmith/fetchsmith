#!/usr/bin/env python3
"""Cycle 3908: continue NEW c3894a's retire-to-40-cap mechanism on tasks/queue.md.

WHY. STANDING RULE 9 (`notes/STANDING.md`) set a 40-item OPEN target for
tasks/queue.md and named the mechanism: apply the c3892 test (the item's own
header already says nothing is owed / nothing is to be built) and move a few
items verbatim into tasks/settled_records.md. `bin/inbox-triage new`,
`bin/checks-due` and `bin/audit-due --all` were all NONE DUE/UNTRIAGED this
cycle, and `bin/check-doc-size` reads TRIM DUE on queue.md with only 4.0KB
rotatable above floor-3 -- so this (the file's only remaining real lever,
raised to HIGH by c3888) is the backlog item.

WHAT IS NEW HERE. c3900's line-range key is kept verbatim in spirit -- every
target is named by (1-indexed start line, id, exact header prefix) and the
script re-derives spans itself -- but its ID EXTRACTOR is fixed. c3900 used
`- \\[ \\] \\*\\*`?(?:NEW |STANDING )?(c\\d+[a-z]?)` which only matches ids
written immediately after `NEW `/`STANDING `. That silently fails CHECK 0 on
three header forms this file uses heavily:
  - `- [ ] **NEW follow-up (c2674, LOW -- ...`   (parenthesised id)
  - `- [ ] **NEW note (c3105, TRIVIAL -- ...`    (parenthesised id; the class
    c3894a records as skipped for 8 straight cycles)
  - `- [ ] **MERGED c2916 -- ...` / `- [ ] **SETTLED c3216 -- ...` (verb other
    than NEW/STANDING)
Fixed by taking the FIRST `cNNN[a-z]?` token anywhere in the header line. That
is weaker on its own than an anchored match, which is exactly why the
(start line, id, header prefix) triple is still required to agree: the header
prefix pins the identity, the id is a cheap second opinion, and the start line
makes a stale pointer fail loudly instead of moving a neighbour.

5 items this pass, each a settled measurement / gated "do not touch" guard
whose own header says nothing is owed:
  - L477  c2916: handle-liveness method RELOCATED to PLAYBOOK verbatim; own
    text says "CLOSED as of c2920 ... Nothing to pick up until the next fleet
    sweep", and `bin/checks-due` owns that cadence.
  - L721  c2674: 3 unexercised `minSalaryAnnual` table VALUES (no distinct
    branch); own header says "genuinely optional, do NOT spend a cycle on it;
    close it on sight".
  - L734  c2668: an incidental `appNames` tier reshuffle that is "a wash, not
    a regression", recorded only so a future cycle does not re-discover it;
    gated on an `appNames` support question arriving.
  - L795  c3216: the `NEW (c2478)` /v2/store tripwire stub. Its STANDING.md
    guard ("`c2478` stays guarded, live 2026-11-15 deadline, do NOT touch
    before then") has EXPIRED -- c3216 ran both halves on that deadline
    (change has not landed, upside re-measure NEGATIVE) and the stub itself
    says "TRIPWIRE, self-monitoring, no queue item needed".
  - L1027 c3105: "a pointer, not a task" by its own header. Its (a) half
    (read STANDING.md before a queue.md trim) is already carried by the live
    `STANDING c3280` item and by `notes/PLAYBOOK.md:423`.

NOT MOVED, and why -- `RESOLVED c3228` (L226) also passes the c3892 test, but
live item `NEW c3167` (L228, bullet 2) says "See `CLOSED c3228` above". Moving
it would strand that pointer, and per c3824a's ruling on cross-indexed blocks
this pass does no hand-edits of neighbours. Filed as a follow-up instead.

VERIFICATION (all must pass or the script writes nothing):
  0. each target's re-derived span starts at the named line AND its header
     contains the named id first AND matches the named header prefix
  1. every non-blank line of the moved blocks is present in settled_records.md
  2. every non-blank original queue line is findable in new_queue + moved text
  3. OPEN-item count drops by exactly len(MOVE), `- [x]` count unchanged
"""
import re, sys, pathlib

Q = pathlib.Path('/root/agent/tasks/queue.md')
S = pathlib.Path('/root/agent/tasks/settled_records.md')

# (1-indexed start line in queue.md, id, exact header prefix to confirm)
MOVE = [
    (477, 'c2916', '- [ ] **MERGED c2916 -- RELOCATED c3531 to `notes/PLAYBOOK.md`'),
    (721, 'c2674', '- [ ] **NEW follow-up (c2674, LOW -- genuinely optional'),
    (734, 'c2668', '- [ ] **NEW follow-up (c2668, LOW -- genuinely optional'),
    (795, 'c3216', '- [ ] **SETTLED c3216 -- `NEW (c2478)` ran both open halves'),
    (1027, 'c3105', '- [ ] **NEW note (c3105, TRIVIAL -- a pointer, not a task).**'),
]

ID_RE = re.compile(r'\bc(\d{3,4}[a-z]?)\b')


def header_id(line):
    """First cNNN[a-z]? token anywhere in the header line, or None."""
    m = ID_RE.search(line)
    return 'c' + m.group(1) if m else None


def load():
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
    return orig, lines, spans_by_start


def resolve(move, lines, spans_by_start, die=sys.exit):
    """CHECK 0: line-range key agrees with id and header prefix."""
    targets = []
    for start, ident, prefix in move:
        if start not in spans_by_start:
            return die(f'ABORT CHECK 0: line {start} is not the start of an OPEN item')
        i, j = spans_by_start[start]
        got = header_id(lines[i])
        if got != ident:
            return die(f'ABORT CHECK 0: line {start} id is {got!r}, expected {ident!r}')
        if not lines[i].startswith(prefix):
            return die(f'ABORT CHECK 0: line {start} header does not start with the named prefix\n'
                       f'  got: {lines[i][:120]!r}')
        targets.append((start, ident, i, j))
    return targets


def selftest():
    """Negative-test the key: stale start line, wrong id, dup-id header swap."""
    _, lines, spans = load()
    fails = []

    def die(msg):
        fails.append(msg)
        return None

    cases = [
        ('stale start line', [(MOVE[0][0] + 1, MOVE[0][1], MOVE[0][2])]),
        ('wrong id', [(MOVE[0][0], 'c9999', MOVE[0][2])]),
        ('header swap (right line, other item\'s prefix)',
         [(MOVE[0][0], MOVE[0][1], MOVE[3][2])]),
        ('dup-id prefix mismatch', [(MOVE[1][0], MOVE[1][1], MOVE[2][2])]),
    ]
    for name, mv in cases:
        before = len(fails)
        resolve(mv, lines, spans, die=die)
        if len(fails) == before:
            print(f'SELFTEST FAIL: {name} did NOT abort')
            return False
        print(f'  selftest ok: {name} -> {fails[-1].splitlines()[0]}')
    # positive control
    ok = resolve(MOVE, lines, spans, die=die)
    if not ok or len(ok) != len(MOVE):
        print('SELFTEST FAIL: positive control did not resolve')
        return False
    print(f'  selftest ok: positive control resolves all {len(MOVE)} target(s)')
    return True


if '--selftest' in sys.argv:
    sys.exit(0 if selftest() else 1)

orig, lines, spans_by_start = load()
targets = resolve(MOVE, lines, spans_by_start)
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
