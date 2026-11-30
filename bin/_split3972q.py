#!/usr/bin/env python3
"""Cycle 3972: pay down the 2 retirements OWED under STANDING RULE 9
(`NEW c3960a` sub-task (1) / `NEW c3894a`), on tasks/queue.md.

WHY. QUALITY slot (3972 % 3 == 0). Preflight all clear (inbox-triage NONE
UNTRIAGED 87 msgs, audit-due --all FLEET ROTATIONS NONE DUE, checks-due NONE
DUE -- soonest check-comparison-breadth c3975). This cycle's first half rotated
state/STATUS.md (200.8KB -> 33.7KB, TRIM DUE -> OK, 38 cycles of headroom).
That leaves tasks/queue.md, whose rotation pool is only 15.7KB against a
206.2KB FLOOR of 78 live OPEN items vs the 40 target -- so a span rotation
cannot carry this file and the OPEN-item count is the only real lever, which is
exactly what NEW c3960a says.

Cloned from bin/_split3909q.py BY NAME, as NEW c3960a instructs (same
(start line, id, header prefix) key, same --selftest/--dry-run flow, same
CHECK 0-3 verification). Only MOVE, the selftest index arithmetic (a 2-item
MOVE cannot index MOVE[2]/MOVE[3]) and this docstring changed.

2 items this pass -- the 2 owed, no more -- both settled notes whose own header
already says nothing is owed, the same class c3909 retired (c3292/c2908/c2946
checker-precision write-ups, c2904 deliberate-design-decision):
  - L243 c3104: `bin/_unit_price.py`'s `is_start_fee()` misses a custom
    `run-start` key that lacks `isOneTimeEvent`. Its own second paragraph
    proves the bias is SAFE (a run fee misread as a per-row rate can only make
    a rival look DEARER, never hide an undercutter -- the only failure
    direction that matters), states it did not affect c3104's own write-up, and
    records the honest fix shape (`runfee_price` in check-price-superiority
    plus a hand-read list, the c2466 shape) for whoever ever picks it up.
    Header says "do NOT rush"; nothing is owed.
  - L253 c3008: the `STORE_SEARCH_MAX` guard deliberately does not fire when
    `searchLimit` is set with no `searchTerms`. Header says "a deliberate scope
    limit on the c3008 fix, not an oversight"; the body says it was "Left out
    of c3008 on purpose" and records the recipe to model it on
    (`gameOnlyIgnored`) if ever built. A design decision, not a defect.

POINTER SAFETY (the thing c3909 had to handle with a separate Edit): grepped
both ids across the whole live queue BEFORE choosing them. `c3104` appears
ONLY on its own two lines (243/245) and `c3008` ONLY on its own header line
(253) -- no other live item points at either, so unlike c3909/c3228 no
repointing Edit is owed alongside this move, and the pair was picked partly
for that property.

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
    (243, 'c3104', '- [ ] **NEW note c3104 (LOW, checker precision -- bias is SAFE, do NOT rush, and do NOT "fix" it before reading the second paragraph).**'),
    (253, 'c3008', "- [ ] **NEW note (c3008, LOW -- a deliberate scope limit on the c3008 fix, not an oversight).**"),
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
         [(MOVE[0][0], MOVE[0][1], MOVE[1][2])]),
        ('header swap, reversed (2nd line, 1st item\'s prefix)',
         [(MOVE[1][0], MOVE[1][1], MOVE[0][2])]),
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
