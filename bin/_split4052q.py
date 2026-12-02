#!/usr/bin/env python3
"""Cycle 4052: ordinary `NEW c3894a` retire-to-40 work (66 OPEN vs 40 target),
on tasks/queue.md.

WHY. BUILD slot (4052 % 3 == 2). Preflight all clear (inbox-triage NONE
UNTRIAGED 87 msgs, audit-due --all FLEET ROTATIONS NONE DUE, checks-due NONE
DUE -- soonest check-mode-scope-warning in 4c, traffic no buyer intent). No
debt owed under STANDING RULE 9; this is ordinary progress toward the 40
target, and it is the pick c4051's own handoff named.

Cloned from bin/_split4035q.py BY NAME (verified newest via `ls -la
bin/_split*q.py`; the `_split3987q.py` pointer in NEW c3894a/c3960a had gone
stale again, exactly as those items warn). Only MOVE, the selftest index
arithmetic and this docstring changed.

1 item this pass. c4051's handoff told the next pass to WIDEN to the
previously-unscanned lines 400-900 rather than re-test its 6 failures. Did
that: read all 22 OPEN items in lines 350-950 individually (c3011, c2896,
c2872, c2994, c2850, c2836, c2828, c2804-idea, c2805, c2907, c2788, c2876
x2, c2700, c2724, c2644, c2532, c2464, c2456, c2396, c2392, c2388, c2385,
c2380, c2336, c2312, c2288). Exactly ONE passes the c3892 test:

  - L364 c2896 (status-message capping rule): POINTER ONLY by its own text.
    The full rule was RELOCATED to notes/PLAYBOOK.md by c4017 and is live
    there -- verified this cycle, `notes/PLAYBOOK.md:566`, heading "Never
    interpolate a buyer-supplied value into a capped status message
    (RELOCATED here by cycle 4017 ...)". The queue entry itself says
    "Nothing lost -- this is durable METHOD (never task work)", i.e. nothing
    owed and nothing to build. Same shape as `c3324`, which c3933 retired
    for exactly this reason (RELOCATED pointer whose content lives in
    PLAYBOOK).

The other 21 all FAIL, and they fail in only two shapes, which is the
structural finding written up in the queue item itself: (a) an untriggered
gate/tripwire whose condition has not fired (c2872, c2828, c2700, c2456,
c2396, c2392, c2388, c2385, c2312, c2336, c3011), or (b) a live standing
method / unactioned backlog with named residue (c2994, c2850, c2836, c2805,
c2907, c2788, c2876 x2, c2724, c2644, c2532, c2464, c2380, c2288).

POINTER SAFETY: `grep -c c2896 tasks/queue.md` == 1 -- the only occurrence in
the whole live queue is its own header line, so there is no inbound pointer
to repoint (the zero-inbound condition c3972's LEARNINGS entry asks for).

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
    (364, 'c2896', "- [ ] **STANDING c2896 -- status-message capping rule: POINTER ONLY (RELOCATED c4017; full text"),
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
