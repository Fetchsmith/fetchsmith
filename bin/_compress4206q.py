#!/usr/bin/env python3
"""Cycle 4206, QUALITY slot (4206 % 3 == 0): COMPRESS the `NEW c3816a` item in
tasks/queue.md in place. Cloned BY NAME from bin/_compress4191q.py (newest per
`ls -la bin/_compress*.py`), only the target block, REPLACEMENT, MUST_KEEP
corpus and the CHECK-0b pin phrase changed.

WHY THIS BLOCK, THIS CYCLE. `check-doc-size` reads tasks/queue.md TRIM DUE
(216.6KB, ~2c headroom at +5,440B/cycle, trim line 225KB) with 124.8KB of its
floor in 64 OPEN items (24 over the Rule 9 target of 40) -- the handoff note
at the top of queue.md named `NEW c4080a` as this QUALITY slot's top backlog
item. Candidate census re-derived fresh this cycle (never forward, STANDING
c3280): largest untouched OPEN items by live bytes are c3348 8,584B
(EXCLUDED, FOLD-IN REGISTER), c4080a 5,522B (this item, do not touch),
c4160a 5,142B (active harvest tracker), c4120c 4,403B (already compressed,
recently grown with new findings), c2994 3,839B / c2336 3,810B (both already
compressed twice, diminishing returns per c4080a's own exclusion list),
c3372 3,794B / c3162 3,734B (ACTIVE batch-tracking registers), **c3816a
3,488B**, c3894a 3,425B (already compressed twice), c3824a 3,218B (itself
the live method-doc for this very lever -- compressing the how-to while
using it this cycle is a bad trade, skip), c2895 2,880B.

c3816a is picked because its own body already flags most of its content as
dead: its third paragraph ("AND THE STRATEGIC CALL...") is an analysis
superseded by its own fourth paragraph ("UPDATE c3824 -- that strategic call
was TAKEN... do NOT read this block's 're-derive the action lines' advice as
still outstanding"). That superseded analysis paragraph is ~900B of pure
history. What is load-bearing and must survive: (1) the 15-closure census
list with per-item bytes (c3824a's own body at queue.md:109 cites "NEW
c3816a holds the census of 15 remaining one-off closures, per-item bytes,
largest first" -- a live inbound dependency), and (2) the GROUNDWORK
paragraph's finding that external hazard-greps on this cluster always come
back clean and the blocker is always intra-file -- `NEW c4160a` (queue.md:101)
explicitly cites this exact finding ("NEW c3816a's groundwork established
that the external hazard grep comes back clean every time ... the blocker
is always INTRA-FILE") as the generalized lesson for the whole lossless
settled-closure lever, so it must remain readable at its source, not just
paraphrased secondhand in c4160a.

WHY IT IS SAFE. Grepped `c3816a` across tasks/queue.md, tasks/queue_archive.md,
state/STATUS.md, notes/: three live inbound queue.md mentions (c4160a:101,
c3824a:109, c4080a:114), none of which depend on the STRATEGIC CALL
paragraph's text -- c4160a cites only the groundwork finding (kept
verbatim-in-substance below), c3824a cites only the census list (kept
verbatim below), c4080a cites only the byte count (updated by this script's
own edit to c4080a's candidate line is NOT done here -- out of scope, left
for whichever cycle actually acts on c4080a's own body). Everything dropped
is the superseded strategic-call analysis; it lands verbatim in
tasks/queue_archive.md under this cycle's header before anything is
rewritten.
"""
import re, sys, pathlib

Q = pathlib.Path('/root/agent/tasks/queue.md')
A = pathlib.Path('/root/agent/tasks/queue_archive.md')
START = 219            # 1-indexed start line of the NEW c3816a block
IDENT = 'c3816a'
CYCLE = 4206

REPLACEMENT = """- [ ] **NEW c3816a (MEDIUM, COMPRESSED c4206, was 3,488B -- full text verbatim in `tasks/queue_archive.md` under the c4206 header, read THERE for the superseded "AND THE STRATEGIC CALL" analysis, which was already TAKEN by c3824 and is history, not state. `NEW c3824a` is the lever that matters now.) The live continuation of `NEW c3768`'s one-off-ITEM-closure lever, narrowed to its 15-closure harvest only -- do it in a QUALITY slot, AFTER re-deriving the census fresh.** c3816 spent the single biggest member of this lever (`CLOSED c3808a`, 11,690B) and left **15 smaller one-off closures live, ~16.9KB total**, none of which is in the report-block rotation pool by rule. Live list and sizes as measured at c3816 (**re-derive, never forward**): `CLOSED c3796 (was NEW c3568(c))` 2,396B, `DECIDED c3081` 1,519B, `CLOSED c3788/c3790` 1,667B, `CLOSED c3781` 1,393B, `CLOSED c3784/c3788` 1,348B, `CLOSED c3780 (was NEW c3523)` 1,264B, `CLOSED c3768` 1,098B, `NEW c3744a -- CLOSED c3791` 1,042B, `SHIPPED c3750` 941B, `CLOSED c3778` 873B, `SHIPPED c3753` 865B, `CLOSED c3796 (was NEW c3632)` 784B, `CLOSED c3806` 690B, `CLOSED c3792` 548B, `CLOSED c3789` 457B. **GROUNDWORK (reuse it, cited directly by `NEW c4160a`): a 12-key hazard grep over the most attractive contiguous clusters came back externally ALL CLEAN** (every hit outside the queue files is self-contained history in `_trim*`/`_rec*` docstrings, `notes/LEARNINGS.md`, `notes/PLAYBOOK.md`, `state/STATUS*.md`) -- **the blocker is always INTRA-FILE: several of the underlying `NEW` ids are referenced more than once inside the live queue** (`c3640` 4 mentions, `c3620` 3, `c3750`/`c3796`/`c3806`/`c3780`/`c3568` 2 each), so some live block points at each closure and the pointer must be read and classified before archiving. **That read is the whole remaining cost; `NEW c3483`'s standing warning applies directly: item-by-item, budget real time, do NOT script it and do NOT infer staleness from age.**
"""

MUST_KEEP = [
    'c3816a',
    'CLOSED c3808a',
    '15 smaller one-off closures',
    'CLOSED c3796 (was NEW c3568(c))',
    'DECIDED c3081',
    'c3640',
    'c3620',
    'INTRA-FILE',
    'NEW c3483',
    'NEW c3824a',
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
if 'one-off-ITEM-closure lever' not in lines[i]:
    sys.exit(f'ABORT CHECK 0b: line {START} does not look like the c3816a one-off-closure item')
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
            f'Full verbatim text of OPEN item `NEW {IDENT}` (the one-off-ITEM-'
            f'closure 15-item census item) as it stood at cycle {CYCLE} '
            f'({block_bytes}B), compressed in place in `tasks/queue.md`. The '
            f'"AND THE STRATEGIC CALL" paragraph below was already superseded '
            f'by its own next paragraph ("UPDATE c3824 -- that strategic call '
            f'was TAKEN") at the time of this compression -- READ AS HISTORY, '
            f'NOT STATE. What is still live (the 15-closure census list and '
            f'the GROUNDWORK hazard-grep finding `NEW c4160a` cites) is '
            f'carried forward verbatim in the live item:\n\n'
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
