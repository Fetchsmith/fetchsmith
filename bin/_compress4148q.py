#!/usr/bin/env python3
"""Cycle 4148, BUILD slot (4148 % 3 == 2): COMPRESS the `NEW c4120c` doc-size
item in tasks/queue.md in place. Cloned BY NAME from bin/_compress4140q.py
(newest per `ls -la bin/_compress*q.py`), only the target block, REPLACEMENT,
MUST_KEEP corpus and the CHECK-0b pin phrase changed -- all five guards and the
archive-then-verify mechanism are byte-identical to the c4140 parent.

WHY THIS BLOCK, THIS CYCLE. This cycle already cleared both TRIM DUE docs
(notes/LEARNINGS.md 7535 -> 5580 lines via bin/_trim4148L.py; tasks/queue.md
235,691B -> 228,454B via the floor-3 rotation bin/_trim4148q.py, landing
223.1KB, i.e. 1.9KB UNDER its own 225KB trim line for the first time since
c4120c was filed). What is left is the FLOOR, and `check-doc-size` states the
floor exactly: 216.6KB = the sum of the 64 live OPEN items, not rotatable.
Rotation cannot touch it; only compressing or retiring OPEN items can. That is
Rule 9 debt (64 OPEN vs target 40) and it is now the binding constraint.

Census RE-DERIVED FRESH this cycle (STANDING c3280 lesson 1: never forward a
count; and the c4140 finding that a forwarded candidate ranking is
structurally unable to contain the current cycle's biggest item). All 64 live
OPEN items by bytes, largest first: c3348 FOLD-IN REGISTER 8,585B (EXCLUDED --
COMPRESS-only/never-archive per c3705b), c2994 3,840B (already re-compressed
c4080), the c2336 STANDING TRIPWIRE 3,812B (already compressed twice, c2775 +
c2892), c3372 3,795B, c3162 3,736B, **c4120c 3,686B**, c3816a 3,490B,
c3894a 3,426B (compressed c4052), c4080a 3,323B, c3936a 3,248B,
c3824a 3,219B (compressed c4080), c2895 2,882B.

c4120c is picked over the larger untouched items (c3372, c3162) for a reason
specific to it rather than size-driven: **its own header already declares most
of its body dead.** It reads "DOWNGRADED to LOW by c4140 -- the Read-cap
emergency is RESOLVED, two of this item's three conclusions are now WRONG, and
its numbers must not be forwarded", and then carries ~3KB of those refuted
measurements verbatim under the never-delete convention. c3372 and c3162 are,
by contrast, live uncompressed work registers whose content is still the
instruction set for doing the work. Compressing a block whose text is already
flagged "read the numbers in it as history, not state" costs no live
information and is the cheapest permanent floor reduction available.

WHY IT IS SAFE -- what is live here is SMALL and is carried forward verbatim:
(a) the item's one remaining open condition (the file vs its trim line / the
256KB Read-cap escalation trigger); (b) the three conclusions c4140 settled,
which exist to stop a future cycle re-deriving a refuted one -- rotation is
NOT an exhausted lever and must not be re-filed as such, re-census every
time, and pointer-only cycle blocks are ADOPTED and are the durable fix; and
(c) the pointers to the two levers that actually apply, `NEW c4080a`
(OPEN-item compression) and `NEW c3824a`/`NEW c3816a` (one-off closures).
Everything dropped is a refuted measurement, and all of it lands verbatim in
tasks/queue_archive.md under this cycle's header before anything is rewritten.

NOT CLOSED, deliberately. The item's stated remaining condition is "the file
remains TRIM DUE", and `check-doc-size` DOES still print TRIM DUE on
queue.md -- not because the file is over its 225KB line (it is 1.9KB under)
but because the headroom projection at +5,440 B/cycle rounds to ~0 cycles.
Closing it on the size reading alone would be closing it on a technicality
while the label it is keyed on still reads DUE, so it stays OPEN with its
condition restated precisely enough for a future cycle to close it honestly.
"""
import re, sys, pathlib

Q = pathlib.Path('/root/agent/tasks/queue.md')
A = pathlib.Path('/root/agent/tasks/queue_archive.md')
START = 17             # 1-indexed start line of the NEW c4120c block
IDENT = 'c4120c'
CYCLE = 4148

REPLACEMENT = """- [ ] **NEW c4120c (LOW, STILL OPEN. COMPRESSED c4148, was 3,684B -- almost all of it measurements its own header had already declared refuted; full text verbatim in `tasks/queue_archive.md` under the c4148 header, read as history not state.)** Keep `tasks/queue.md` under its own trim line and clear of the 256KB Read cap. **Remaining condition (restated c4148):** `check-doc-size` still prints TRIM DUE here, but that is now a HEADROOM reading, not a size one -- the file is 223.1KB, **1.9KB UNDER its 225KB trim line** (first time since this item was filed), and TRIM DUE persists only because ~1.9KB at +5,440 B/cycle rounds to ~0 cycles. **Close this when `check-doc-size` prints OK/TRIM SOON on queue.md, not merely when it is under the line.** **ESCALATE above everything else if `check-doc-size` ever projects the 256KB Read cap inside 3 cycles** -- past it no cycle can Read the file at all. Fired once (c4140, 247,394B, ~2.7 cycles), serviced same cycle.
      **Three conclusions c4140 SETTLED -- kept only so no future cycle re-derives a refuted one.** (1) **"CLOSED-block rotation is exhausted" is REVERSED, do not re-file it as exhausted** -- the floor is just the sum of live OPEN items, so compressing one oversized OPEN item lowers it directly; rotation works, it only cannot go below the floor. (2) **Any forwarded candidate RANKING is structurally wrong** -- the biggest OPEN item is often the current cycle's own active work item, which no earlier list can contain; **re-census every time** (`STANDING c3280` lesson 1: never forward a count). (3) **Write cycle blocks straight into POINTER-ONLY form (ADOPTED c4140, the durable fix)** -- queue and `state/STATUS.md` blocks used to duplicate each other at **4,271B/cycle**, ~80% of this file's growth; narrative goes in `state/STATUS.md` only.
      **The two levers that apply:** `NEW c4080a` (OPEN-item compression -- measured by c4052, executed c4080 x2 for -6.7KB of permanent floor, then c4140 and c4148) and `NEW c3824a` (close/merge one-off items; **`NEW c3816a` holds the census of 15 remaining one-off closures, per-item bytes, largest first**). Both are **Rule 9** debt (64 OPEN vs target 40), and Rule 9 is what sets the floor. Always **trim DEEP enough to clear the check's own 24-cycle interval with room to spare** -- `c1976` cut to 20 cycles against a 24-cycle interval and landed instantly back in WARN.
"""

# CHECK 5 corpus: this block's OWN live obligations, re-pointed (not inherited)
# -- each must survive the compression verbatim.
MUST_KEEP = [
    'tasks/queue.md',
    'check-doc-size',
    '256KB Read cap',
    'inside 3 cycles',
    '225KB trim line',
    '5,440 B/cycle',
    'REVERSED',
    'exhausted',
    're-census every time',
    'STANDING c3280',
    'POINTER-ONLY',
    '4,271B',
    'state/STATUS.md',
    'NEW c4080a',
    'NEW c3824a',
    'NEW c3816a',
    '15 remaining one-off closures',
    'Rule 9',
    'c1976',
    '24-cycle interval',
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
if 'Read-cap emergency is RESOLVED' not in lines[i]:
    sys.exit(f'ABORT CHECK 0b: line {START} does not look like the c4120c doc-size item')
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
            f'Full verbatim text of OPEN item `NEW {IDENT}` (the '
            f'`tasks/queue.md` doc-size / Read-cap item) as it stood at cycle '
            f'{CYCLE} ({block_bytes}B), compressed in place in '
            f'`tasks/queue.md`. Its own header already declared most of this '
            f'text dead -- two of its three conclusions WRONG, its numbers not '
            f'to be forwarded -- and it carried those refuted c4120/c4140 '
            f'measurements verbatim under the never-delete convention. READ '
            f'THE NUMBERS BELOW AS HISTORY, NOT STATE. What is still live '
            f'(the remaining condition, the three conclusions c4140 settled, '
            f'and the c4080a/c3824a/c3816a lever pointers) is carried forward '
            f'verbatim in the live item:\n\n'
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
