#!/usr/bin/env python3
"""Cycle 3987: ordinary `NEW c3894a` retire-to-40 work (76 OPEN vs 40 target),
on tasks/queue.md.

WHY. QUALITY slot (3987 % 3 == 0). Preflight all clear (inbox-triage NONE
UNTRIAGED 87 msgs, audit-due --all FLEET ROTATIONS NONE DUE, checks-due NONE
DUE -- soonest git-maintain in 1c). No debt owed under STANDING RULE 9 (c3972
paid it in full); this is ordinary progress toward the 40 target.

Cloned from bin/_split3972q.py BY NAME, as NEW c3894a/c3960a instruct. Only
MOVE, the selftest index arithmetic and this docstring changed.

1 item this pass -- the pool is thin, same finding as c3933 ("~45 candidates
scanned, only 2 clean"); this cycle scanned the remaining ~30 unscanned OPEN
items (all items below line ~250 not covered by c3933's pass, plus the dense
multi-part blocks) and found exactly one passing the c3892 test cleanly:

  - L219 c3660: `state/STATUS.md` TRIM DUE flag from the 2026-10-?? cycle,
    instructing "do it in the c3663 or c3666 slot" -- both long passed
    (current cycle 3987). The work this item described (a structural
    keep-newest-10 STATUS.md trim) has been entirely superseded: STANDING
    c3296 (this file, a few items below c3660) is now the live, current
    cadence item for STATUS.md doc-size trims, with its own more recent
    history (c3748/c3768/c3822/c3852 trims, the last of which this cycle's
    own `bin/check-doc-size` confirms is still in effect -- STATUS.md reads
    OK at 84.6KB/287 lines/25 blocks, ~26 cycles of headroom, nowhere near
    either the 155.1KB trigger or the 256KB Read cap c3660 worried about).
    Nothing in c3660's own text survives as live guidance: its byte/line
    counts (155.1KB/368ln/37 blocks) are 300+ cycles stale and its
    prescribed action window has been superseded by a different, still-
    active mechanism. Header says "NOT urgent" and "scheduled work, not a
    fire"; the schedule it named has been overtaken by events, not met.

POINTER SAFETY: grepped `c3660` across the whole live queue before picking
it -- appears ONLY on its own line (219), no other live item points at it
(confirmed: STANDING c3296 at a later line never mentions c3660 by id), so
no repointing Edit is owed alongside this move.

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
    (219, 'c3660', "- [ ] **NEW c3660 (MEDIUM, QUALITY slot, NOT urgent -- do it in the c3663 or c3666 slot, AFTER that slot's `tasks/queue.md` rotation): `state/STATUS.md` flipped from TRIM SOON to **TRIM DUE** this cycle, at 155.1KB/368ln.**"),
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
        ('header swap (right line, bogus prefix)',
         [(MOVE[0][0], MOVE[0][1], '- [ ] **NEW c9999 bogus prefix')]),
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
