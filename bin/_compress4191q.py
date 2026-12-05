#!/usr/bin/env python3
"""Cycle 4191, QUALITY slot (4191 % 3 == 0): COMPRESS the `NEW c3936a` item in
tasks/queue.md in place. Cloned BY NAME from bin/_compress4148q.py (newest per
`ls -la bin/_compress*.py`), only the target block, REPLACEMENT, MUST_KEEP
corpus and the CHECK-0b pin phrase changed -- all five guards and the
archive-then-verify mechanism are byte-identical to the c4148 parent.

WHY THIS BLOCK, THIS CYCLE. `check-doc-size` reads tasks/queue.md TRIM DUE
(209.3KB, ~3c headroom at +5,440B/cycle) with a floor of 128.9KB in 65 OPEN
items (25 over the Rule 9 target of 40) -- queue.md's own `Next` note (line 7)
named `NEW c4080a` as this slot's top backlog item. Candidate census
re-derived fresh this cycle (never forward, STANDING c3280 lesson 1): largest
untouched OPEN items by live bytes are c3348 8,584B (EXCLUDED, FOLD-IN
REGISTER, COMPRESS-only/never-archive per c3705b), c4184a 5,403B (this
cycle's own active triage register -- do not compress live in-progress work),
c4120c 4,403B (already compressed c4148, grew back with new findings, not a
good second-pass target yet), c4160a 4,203B (active harvest tracker, still
driving real retirements), c2994 3,839B, c2336 3,810B (both already
compressed twice, diminishing returns), c3372 3,794B (ACTIVE batch-tracking
register for `NEW c3372`'s competitor-claim refresh -- batch 20+ targets are
live state a future cycle needs verbatim, not a compression target), c3162
3,734B (active vendor-catalogue coverage pointer, same shape), c3816a 3,488B,
c3894a 3,425B, c4080a 3,321B (this very item, do not touch), **c3936a
3,247B**, c3824a 3,218B, c2895 2,880B.

c3936a is picked over larger untouched items for the same reason c4148 picked
c4120c: its own body already declares most of its content SETTLED, not live.
Of its 2-line/3,247B span, (b) ("CLOSED c4019, 0 found") is a fully-closed
sub-task with ~900B of per-handle verification detail that only matters as
dated history, and the indented sub-bullet is prefixed `~~(b) live user-count
discrepancy~~ **RESOLVED at c3465**` -- already struck through by the item's
own author as dead. Only "(a) still OPEN" (one sentence: decide what a
`competitor_audit` rotation means post-100-row-cap) is a live task. Compressing
this costs no live information and is the cheapest floor reduction available
this cycle, same logic as c4148's choice of c4120c over c3372/c3162.

WHY IT IS SAFE -- grepped `c3936a`, `c3464`, `c3936`, `c4019`, `c3465` across
tasks/queue.md first: the ONLY inbound pointer to c3936a is c4080a's own
candidate-by-bytes list (which this cycle's queue edit updates anyway); no
other live item depends on c3936a's per-handle detail. What is live here is
SMALL and carried forward verbatim: the post-cap fact (older competitor_audit
totals cannot be re-derived but remain valid-when-taken), the (b)/(b-sub)
closed/resolved one-line summaries (so a future reader does not re-open them),
and the (a) open task sentence verbatim. Everything dropped is settled/dated
detail, and all of it lands verbatim in tasks/queue_archive.md under this
cycle's header before anything is rewritten.
"""
import re, sys, pathlib

Q = pathlib.Path('/root/agent/tasks/queue.md')
A = pathlib.Path('/root/agent/tasks/queue_archive.md')
START = 213            # 1-indexed start line of the NEW c3936a block
IDENT = 'c3936a'
CYCLE = 4191

REPLACEMENT = """- [ ] **NEW c3936a (MEDIUM -- post-cap fleet consequence of the `/v2/store` 100-row cap discovered c3936. COMPRESSED c4191, was 3,247B; full text verbatim in `tasks/queue_archive.md` under the c4191 header, read as history not state. Replaces `NEW c3464`, retired -- that item's (a) was PROVED UNEXECUTABLE, see `CLOSED c3936` at the top of this file.)** Every `competitor_audit` total in the fleet older than c3936 was measured through an endpoint that served more rows than it does today, and NONE can be re-derived or refuted by a Store sweep now -- that is NOT a licence to retract them, they are dated and were true when taken. **(b) CLOSED c4019, 0 found** (fleet-wide grep over all 27 README.md files for bare present-tense count claims; every genuine hit carried an explicit date/cycle number, the one undated match was a regex false-positive on "$0 listing"). **(b)'s sub-item RESOLVED c3465** (a suspected two-endpoint schema mismatch was ordinary drift inside tolerance; the real defect, a false "re-fetched today" label on 4 of 7 handles, was fixed -- see `notes/LEARNINGS.md` cycle 3465). **(a) still OPEN** -- decide what a `competitor_audit` rotation MEANS post-cap (rewrite `_readme` scope from "full cohort" to "top-of-index sample" in `state/audit_dates.json`, a text change not code); pick it up in a QUALITY slot.
"""

MUST_KEEP = [
    'c3936a',
    '/v2/store',
    '100-row cap',
    'c3936',
    'NEW c3464',
    'PROVED UNEXECUTABLE',
    'CLOSED c4019',
    'RESOLVED c3465',
    'state/audit_dates.json',
    'top-of-index sample',
    'QUALITY slot',
]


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


orig, lines, spans_by_start = load()

# CHECK 0
if START not in spans_by_start:
    sys.exit(f'ABORT CHECK 0: line {START} is not the start of an OPEN item')
i, j = spans_by_start[START]
m = re.search(r'\bc(\d{3,4}[a-z]?)\b', lines[i])
got = 'c' + m.group(1) if m else None
if got != IDENT:
    sys.exit(f'ABORT CHECK 0: line {START} id is {got!r}, expected {IDENT!r}')
# CHECK 0b: pin the intended block by a phrase unique to it, not by id alone.
if 'PROVED UNEXECUTABLE' not in lines[i]:
    sys.exit(f'ABORT CHECK 0b: line {START} does not look like the c3936a post-cap item')
print(f'CHECK 0 ok: line {START} is OPEN item {IDENT}, span {i+1}-{j} ({j-i} line(s))')

block = lines[i:j]
while block and block[-1].strip() in ('', '---'):
    block.pop()
block_bytes = len('\n'.join(block).encode('utf-8'))

# CHECK 4
if not REPLACEMENT.startswith('- [ ] **'):
    sys.exit('ABORT CHECK 4: replacement is not an OPEN item header')
rm = re.search(r'\bc(\d{3,4}[a-z]?)\b', REPLACEMENT.split('\n')[0])
if not rm or 'c' + rm.group(1) != IDENT:
    sys.exit(f'ABORT CHECK 4: replacement header first id is {rm and rm.group(0)!r}, expected {IDENT!r}')

# CHECK 5
dropped = [p for p in MUST_KEEP if p not in REPLACEMENT]
if dropped:
    sys.exit(f'ABORT CHECK 5: {len(dropped)} must-keep live phrase(s) dropped, first: {dropped[0]!r}')

prior_archive = A.read_text()
addition = (f'\n## Compressed by cycle {CYCLE}\n\n'
            f'Full verbatim text of OPEN item `NEW {IDENT}` (the post-cap '
            f'`competitor_audit` fleet-consequence item) as it stood at cycle '
            f'{CYCLE} ({block_bytes}B), compressed in place in '
            f'`tasks/queue.md`. (b) was already CLOSED c4019 and the indented '
            f'sub-bullet was already struck through as RESOLVED c3465 -- '
            f'READ THE DETAIL BELOW AS HISTORY, NOT STATE. What is still '
            f'live (the post-cap fact, the closed/resolved one-line '
            f'summaries, and the (a) open task) is carried forward verbatim '
            f'in the live item:\n\n'
            + '\n'.join(block) + '\n')
new_archive = prior_archive
if not new_archive.endswith('\n'):
    new_archive += '\n'
new_archive += addition

# CHECK 1
missing = [ln[:80] for ln in block if ln.strip() and ln not in new_archive]
if missing:
    sys.exit(f'ABORT CHECK 1: {len(missing)} block line(s) missing from archive, first: {missing[0]!r}')

repl_lines = REPLACEMENT.rstrip('\n').split('\n')
new_lines = lines[:i] + repl_lines + lines[j:]
new_queue = '\n'.join(new_lines)
if not new_queue.endswith('\n'):
    new_queue += '\n'

# CHECK 2
orig_nonblank = [l for l in lines if l.strip()]
haystack = new_queue + '\n' + addition
unfindable = [l for l in orig_nonblank if l not in haystack]
if unfindable:
    sys.exit(f'ABORT CHECK 2: {len(unfindable)} original line(s) unfindable, first: {unfindable[0][:120]!r}')

# CHECK 3
for label, pat in (('OPEN', r'^- \[ \] '), ('CLOSED', r'^- \[x\] ')):
    a = len(re.findall(pat, orig, re.M))
    b = len(re.findall(pat, new_queue, re.M))
    if a != b:
        sys.exit(f'ABORT CHECK 3: {label} count changed {a} -> {b} (compression must not change counts)')
    print(f'CHECK 3 ok: {label} count unchanged at {a}')

print('CHECK 1 ok: all original block lines present verbatim in queue_archive.md')
print(f'CHECK 2 ok: {len(orig_nonblank)} non-blank original line(s), 0 unfindable')
print(f'CHECK 4 ok: replacement is OPEN and still carries the {IDENT} id')
print(f'CHECK 5 ok: all {len(MUST_KEEP)} must-keep live phrase(s) survive')
print(f'block {block_bytes}B -> {len(REPLACEMENT.rstrip(chr(10)).encode("utf-8"))}B')
print(f'queue.md {len(orig.encode("utf-8"))}B -> {len(new_queue.encode("utf-8"))}B')

if '--dry-run' in sys.argv:
    print('DRY RUN -- nothing written')
    sys.exit(0)

Q.write_text(new_queue)
A.write_text(new_archive)
print('WROTE both files.')
