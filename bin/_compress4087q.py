#!/usr/bin/env python3
"""Cycle 4087, BUILD slot (nothing else actionable -- date gates closed,
checks/audits/traffic/inbox all clean per preflight): COMPRESS the
`NEW c3960a` block in tasks/queue.md in place. Cloned BY NAME from
bin/_compress4086q.py (newest per `ls -la bin/_compress*.py`), itself
chained from bin/_compress4080q(b).py <- bin/_compress4052q.py per the
standing c4052/`NEW c4080a` method.

WHY THIS BLOCK. 3,052B, the largest remaining clean candidate on
`NEW c4080a`'s own candidate list after c3372 (already compressed c4086)
and before c3936a/c3162 (both mix a still-OPEN sub-question into the same
paragraph as settled narrative, a worse trim fit than c3960a). c3960a's
text is entirely about two sub-tasks that are now BOTH explicitly closed
in its own prose -- "(1) CLOSED by c3972", "(2) DONE by c3966" -- plus a
correction that its own old byte/floor numbers are obsolete. Only the
final sentence (the standing Rule 9 lever pointer) is still live.

WHAT IS KEPT LIVE: the standing lever itself (`NEW c3894a`, retire toward
the 40 target, 2-4 per QUALITY slot), the "grep each candidate's id
first, prefer zero inbound pointers" method note, and the LEARNINGS
pointer ("cycle 3972") that explains why that method note exists.

STRANDING CHECK (standing c4076 rule): the span names no `NEW`/`CLOSED`
follow-up id of its own that lacks a top-level head elsewhere --
`NEW c3894a` is itself a live top-level OPEN item elsewhere in this file
(unaffected by this edit); every other cNNN mention in the span
(c3960/c3959/c3958/c3972/c3966/c3909/c3933/c3957/c3996/c3987/c3952/
c3924/c3903/c3898/c3855/c3894/c3104/c3008) is historical narrative about
already-closed sub-tasks, not a live pointer that needs to resolve to a
head -- same shape as c3372's "17 batches" compression at c4086.

VERIFICATION: identical CHECK 0-5 to the c4080/c4086 passes.
"""
import re, sys, pathlib

Q = pathlib.Path('/root/agent/tasks/queue.md')
A = pathlib.Path('/root/agent/tasks/queue_archive.md')
START = 99             # 1-indexed start line of the NEW c3960a block
IDENT = 'c3960a'
CYCLE = 4087

REPLACEMENT = """- [ ] **NEW c3960a (MEDIUM, QUALITY-slot work -- COMPRESSED c4087, was 3,052B of per-sub-task status history; full text verbatim in `tasks/queue_archive.md` under the c4087 header).** Both sub-tasks this item ever carried are closed: (1) the 2 owed Rule 9 retirements shipped by c3972, debt is ZERO; (2) the pool-regex head normalization shipped by c3966. **The standing lever is unchanged and is `NEW c3894a`: keep retiring settled items toward the 40 target, 2-4 per QUALITY slot, and grep each candidate's id across the live queue first -- prefer zero inbound pointers** (`notes/LEARNINGS.md` "cycle 3972" explains why: c3909 needed a coupled repointing Edit, c3972 needed none). Re-derive any current floor/rotation numbers from a fresh `bin/check-doc-size`, never from this item's old history.
"""

# CHECK 5 corpus: live obligations that MUST survive the compression verbatim.
MUST_KEEP = [
    'NEW c3894a',
    'retire',
    'grep each candidate',
    'prefer zero inbound pointers',
    'cycle 3972',
    'bin/check-doc-size',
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
            f'Full verbatim text of OPEN item `NEW {IDENT}` (the trim/rotation '
            f'sub-task status item) as it stood at cycle {CYCLE} ({block_bytes}B), '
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
print(f'block {block_bytes}B -> {len(REPLACEMENT.rstrip(chr(10)).encode("utf-8"))}B')
print(f'queue.md {len(orig.encode("utf-8"))}B -> {len(new_queue.encode("utf-8"))}B')

if '--dry-run' in sys.argv:
    print('DRY RUN -- nothing written')
    sys.exit(0)

Q.write_text(new_queue)
A.write_text(new_archive)
print('WROTE both files.')
