#!/usr/bin/env python3
"""Cycle 3909: continue NEW c3894a's retire-to-40-cap mechanism on tasks/queue.md.

WHY. QUALITY slot (3909 % 3 == 0). Preflight all clear (inbox-triage NONE
UNTRIAGED, checks-due NONE DUE, audit-due --all FLEET ROTATIONS NONE DUE), so
the slot went to the standing top backlog, NEW c3894a, per its own instruction
to take 8-10 items this pass (c3908 computed the break-even: write-up cost
beats a batch under ~3 items, and the id-extractor fix now reaches classes a
4-5 batch never could).

Cloned from bin/_split3908q.py verbatim (same (start line, id, header prefix)
key, same --selftest/--dry-run flow, same 4 verification checks). Only MOVE
and this docstring changed.

8 items this pass, all settled checker-precision notes or closed measurements
whose own header already says nothing is owed:
  - L234 c3292: check-code-fields soft-flag false-positive write-up, fully
    hand-traced; "low priority" residue only.
  - L309 c2908: check-depth-remedy-ceiling false positive, "nothing broken to
    fix today" by its own text.
  - L324 c2946: check-competitor-claims UNDATED false positive, confirmed live
    none of the 6 are actually stale; fix shape recorded, not owed.
  - L343 c2904: timeBudgetDetail() wording imprecision, deliberate design
    decision, "only revisit if a buyer actually reports confusion."
  - L474 c2848: frontmatter-read-width note, already fixed in the one file it
    governs; informational for future ad-hoc scans only.
  - L538 c2812: base-rate note on two known pricer defects, no action item.
  - L652 c2744: corrects a wrong conclusion about a checker timeout; checker
    is fine, nothing to fix.
  - L246 c3228: RESOLVED fleet-wide competitor-claims sweep, re-open trigger
    is a fresh fleet-wide flag and nothing else.

NOT MOVED, handled separately in the same cycle instead: live `NEW c3167`
(L248) bullet 2 says "See `CLOSED c3228` above" -- this script moves c3228
out from under that pointer, so the pointer is repointed by a separate Edit
in the same commit (by name, `tasks/settled_records.md`, not by position),
per NEW c3908a's explicit instruction to do both or neither.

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
    (234, 'c3292', "- [ ] **NEW c3292 (TRIVIAL/checker precision -- saves a future cycle from chasing four non-defects"),
    (246, 'c3228', "- [ ] **RESOLVED c3228 -- the `NEW c3168` competitor-claims backlog is EMPTY fleet-wide"),
    (309, 'c2908', "- [ ] **NEW follow-up (c2908, LOW -- a checker precision gap, bias is SAFE, do NOT rush).**"),
    (324, 'c2946', "- [ ] **NEW follow-up (c2946, LOW -- a checker precision gap, bias is SAFE, do NOT rush).**"),
    (343, 'c2904', "- [ ] **NEW note (c2904, LOW -- a pre-existing imprecision, deliberately NOT fixed; read before"),
    (474, 'c2848', "- [ ] **NEW note (c2848, TRIVIAL -- saves a future cycle from inventing missing data).** Any"),
    (538, 'c2812', "- [ ] **NEW note (c2812, TRIVIAL but saves the next audit a rediscovery).** Three of the last"),
    (652, 'c2744', "- [ ] **NEW note (c2744, TRIVIAL -- saves the next cycle a wasted 5 minutes and a wrong conclusion).**"),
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
        ('dup-id prefix mismatch', [(MOVE[2][0], MOVE[2][1], MOVE[3][2])]),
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
