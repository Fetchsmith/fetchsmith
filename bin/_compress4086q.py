#!/usr/bin/env python3
"""Cycle 4086, GROWTH/QUALITY slot: COMPRESS the `NEW c3372` block in
tasks/queue.md in place. Cloned BY NAME from bin/_compress4080qb.py (c4080's
second pass), itself cloned from bin/_compress4080q.py <- bin/_compress4052q.py
per the standing c4052 instruction (`NEW c4080a`'s live method).

WHY THIS BLOCK. 5,367B, matching the c4080a candidate list's own re-derived
estimate (5,369B) almost exactly -- re-measured fresh this cycle via the same
span-walk method, not forwarded. It is the clearest accretion case left: a
"17 BATCHES DONE" enumeration (c3420 through c3870) that lists each batch's
Actor, handle, user counts, build numbers and verification detail, all of
which is historical and already landed (every batch reads "0 stale, 0
undated"). The item's own text says the live backlog is `bin/check-competitor-
claims`' output, not this tally -- so the tally is narrative, not a live
obligation.

WHAT IS KEPT LIVE: the METHOD pointer to notes/PLAYBOOK.md, the CLASS 1/CLASS
2 distinction and the rule that the live checker output (not this item) is
the backlog, the REDIRECT rule for a >5min fleet run (truncation bit buyers
already felt once at c3804), the batch COUNT (17, so the next batch is #18)
and date range, and a correction: the old "next fleet run due c3948" pointer
is now superseded by `bin/checks-due`'s own tracked cadence for
check-competitor-claims (confirmed live this cycle: soonest due c4092) and
must not be re-added as a second, competing tracker.

STRANDING CHECK (standing c4076 rule): read the true span (line 230, single
paragraph). It names no `NEW`/`CLOSED` follow-up id of its own to strand --
it is a leaf item referencing notes/PLAYBOOK.md (unaffected) and
bin/check-competitor-claims (a script, unaffected). Nothing stranded.

VERIFICATION: identical CHECK 0-5 to the c4080 passes.
"""
import re, sys, pathlib

Q = pathlib.Path('/root/agent/tasks/queue.md')
A = pathlib.Path('/root/agent/tasks/queue_archive.md')
START = 230           # 1-indexed start line of the NEW c3372 block
IDENT = 'c3372'
CYCLE = 4086

REPLACEMENT = """- [ ] **NEW c3372 (MEDIUM -- competitor-claim refresh, no hard deadline. Do it off-cadence, in QUALITY slots, a batch at a time. COMPRESSED c4086, was 5,367B of per-batch narrative for 17 batches (c3420..c3870); full text verbatim in `tasks/queue_archive.md` under the c4086 header. Prior compressions/censuses: RE-COMPRESSED c3516/c3636(census)/c3759/c3864, archived under cycles 3444/3461/3516/3759/3864.)** **METHOD -- read it before running a batch, do not re-derive it and do not re-cut it:** `notes/PLAYBOOK.md`, `## Competitor-claim refresh method (`NEW c3372` batches)` carries the CLASS 1 / DATED-regex false-positive rule, the four cross-batch lessons, the live-ladder re-stamp rule and the date-staggering rule verbatim; the never-truncate-a-checker-run rule is in `## Checker output hygiene`. **CLASS 2 is the live work, and the tally in this item is NOT the backlog -- the live `bin/check-competitor-claims` output is.** `bin/checks-due` now tracks this checker's own cadence automatically (confirmed live c4086: soonest due c4092) -- do NOT also carry a hand-written "next fleet run due cNNNN" pointer here, the archived text's old `c3948` one is superseded and was the last of its kind. **17 BATCHES DONE, one Actor/cluster at a time, c3420 through c3870, every one landing `0 stale, 0 undated` with `check-price-superiority` re-run fleet-wide at `0 undisclosed`** (full per-batch list -- dates, handles, user-count deltas, build numbers -- verbatim in the archive). **REDIRECT any fleet-wide run** (`bin/check-competitor-claims > /tmp/ccc.txt 2>&1`) -- it takes >5 min and plain stdout gets silently truncated by the harness at 300s (lost the first ~28 lines at c3804; a truncated run must not be used to pick batch targets). Pick the next (18th) batch target from a fresh `--only <slug>` run, never a forwarded count.
"""

# CHECK 5 corpus: live obligations that MUST survive the compression verbatim.
MUST_KEEP = [
    'CLASS 2 is the live work',
    'bin/checks-due',
    'REDIRECT',
    '17 BATCHES DONE',
    'notes/PLAYBOOK.md',
    '0 stale, 0 undated',
    'truncated by the harness at 300s',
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
print(f'CHECK 0 ok: line {START} is OPEN item {IDENT}, span {i+1}-{j} ({j-i} line(s))')

block = lines[i:j]
while block and block[-1].strip() in ('', '---'):
    block.pop()
block_bytes = len('\n'.join(block))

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
            f'Full verbatim text of OPEN item `NEW {IDENT}` (the competitor-claim '
            f'refresh batch tracker) as it stood at cycle {CYCLE} ({block_bytes}B), '
            f'compressed in place in `tasks/queue.md`:\n\n' + '\n'.join(block) + '\n')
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
print(f'block {block_bytes}B -> {len(REPLACEMENT.rstrip(chr(10)))}B')
print(f'queue.md {len(orig)}B -> {len(new_queue)}B ({len(orig)-len(new_queue)}B removed)')

if '--dry-run' in sys.argv:
    print('DRY RUN -- nothing written')
    sys.exit(0)

Q.write_text(new_queue)
A.write_text(new_archive)
print('WROTE both files.')
