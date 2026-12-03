#!/usr/bin/env python3
"""Cycle 4080, SECOND compression pass: COMPRESS the `NEW c3824a` block in
tasks/queue.md in place. Cloned BY NAME from bin/_compress4080q.py (this
cycle's first pass), which was itself cloned from bin/_compress4052q.py per
c4052's standing instruction.

WHY THIS BLOCK. 5,716B, the 3rd-largest OPEN item after this cycle's first
pass. Its own header calls it "status history", and it is the clearest case
in the file of the accretion shape c4052 named: five successive passes
(c3824 origin, c3883 re-assess, c3888 raise, c3890/c3891 progress, c4038
re-measure) each APPENDED its own measurement log instead of replacing the
last, and the block now explicitly disowns its own numbers in two places
("do not trust either stale label below", "its quoted byte counts ... are
stale -- re-read `bin/check-doc-size` fresh every time"). Narrative whose
own text says do not trust it is exactly what belongs in the archive.

WHAT IS KEPT LIVE: the three-way method (CLOSE / COMPRESS / MERGE), the
standing lever and its cadence, the REJECTED/PERMANENTLY-live exclusion
list (so a future slot does not re-propose a settled rejection), the
c3883 token-multiset-diff verification method, and the one genuinely
load-bearing finding from the c3890/c3891 slices -- that the FOLD-IN
REGISTER's `ats-jobs-scraper` paragraph is a POOR narrative-trim fit and
should get method (ii) instead. Every byte count is dropped on purpose:
the block itself instructs re-deriving them from `bin/check-doc-size`.

STRANDING CHECK (standing c4076 rule): the true span (152-165) declares no
new follow-up. It mentions `NEW c3162`, `NEW c3372`, `NEW c3483` and
`NEW c3894a`, all four of which have their own live OPEN heads elsewhere in
queue.md (verified c4080), plus its own id. Nothing is stranded.

VERIFICATION: identical CHECK 0-5 to the first pass; see that script's
docstring. CHECK 5's must-keep corpus is re-pointed at this block's own
live obligations.
"""
import re, sys, pathlib

Q = pathlib.Path('/root/agent/tasks/queue.md')
A = pathlib.Path('/root/agent/tasks/queue_archive.md')
START = 152           # 1-indexed start line of the NEW c3824a block
IDENT = 'c3824a'
CYCLE = 4080

REPLACEMENT = """- [ ] **NEW c3824a (COMPRESSED c4080, was 5,716B of accreted per-pass status history from c3824/c3883/c3888/c3890/c3891/c4038 -- full text verbatim in `tasks/queue_archive.md` under the c4080 header, read THERE for history). The lever that shrinks `tasks/queue.md` by reducing OPEN-item bulk, for when rotation alone cannot clear the trim line. Do it a batch at a time in QUALITY slots, never all at once. [Merged from two drifted-apart duplicates by `CLOSED c4037a`; this is the only live `NEW c3824a`.]**
      **RE-DERIVE PRIORITY AND EVERY BYTE COUNT FROM A FRESH `bin/check-doc-size` READ.** This item has carried stale numbers three separate times (a since-reversed `ROTATION EXHAUSTED` reading, c3888's 225,411B/117-item floor, c4038's 72-item/227.5KB floor), which is why the archived history is not worth quoting. OPEN-item bulk is the binding lever whenever a full rotation still lands over the line; rotation is the lever when it does not.
      **Method, in the order that has actually worked on this file.** (i) **CLOSE** items whose work is done -- a settled measurement note belongs in `notes/LEARNINGS.md` or `notes/PLAYBOOK.md`, not a task queue (`STANDING c3296`/`STANDING c3280` were both RELOCATED to PLAYBOOK this way, `MERGED c2916` too). (ii) **COMPRESS** a big one to a short live entry plus full text verbatim in `tasks/queue_archive.md` under a `## Compressed by cycle N` header (applied to c2994 twice, c2876, c2907, c3046, c3589, c3894a, and this item). (iii) **MERGE** overlapping items (`MERGED c2805`; `FOLD-IN REGISTER c3348` consolidated 8). **Do NOT infer staleness from age and do NOT script it** -- `NEW c3483`'s standing warning governs here: each item needs a read.
      **Exclusions -- already settled, do not re-propose:** `COMPRESSED c2994` and `c3046` are REJECTED as archive candidates, and `c2336`/`c3020` are PERMANENTLY-live, all per `notes/STANDING.md` + `bin/_trim3540q.py`. The `FOLD-IN REGISTER` is **COMPRESS-only, never archive** (`queue_archive.md`'s c3705b note), because other live items cross-index its entries and each one is consumed at its Actor's next `competitor_audit`.
      **Verification method for any narrative trim (c3883's, used for real at c3890/c3891):** extract a token multiset -- backtick `owner/slug` handles, `$` prices, `%`, `README.md:NNN`/bare `:NNN` refs, `cNNNN` ids, `Nu` counts, ISO dates -- and diff it before/after, rather than relying on line survival. c3890 trimmed the 4 smallest FOLD-IN REGISTER paragraphs and c3891 the `remote-jobs-scraper` one at 0 facts lost this way.
      **The one finding worth carrying forward from those slices:** the FOLD-IN REGISTER's `ats-jobs-scraper` paragraph (the densest) is a **POOR fit for another narrative pass** -- nearly every clause carries a vendor/price/%/field fact with little connective prose to cut. If a future slot wants real bytes from it, use method (ii), not method (i)-style trimming. The REGISTER's header line has also already been compressed twice (c3756) and may be at its floor.
      See `NEW c3894a`/`NEW c3960a` for the parallel retire-to-40 lever operating on the same file, and c3894a's measured conclusion that compression beats retirement per slot by roughly 5x.
"""

# CHECK 5 corpus: live obligations that MUST survive the compression verbatim.
MUST_KEEP = [
    'RE-DERIVE PRIORITY AND EVERY BYTE COUNT FROM A FRESH `bin/check-doc-size` READ',
    'notes/STANDING.md',
    'COMPRESS-only, never archive',
    'POOR fit for another narrative pass',
    'Do NOT infer staleness from age and do NOT script it',
    'token multiset',
    'CLOSED c4037a',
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
addition = (f'\n## Compressed by cycle {CYCLE} (second pass)\n\n'
            f'Full verbatim text of OPEN item `NEW {IDENT}` (the OPEN-item-bulk '
            f'reduction lever and its accreted per-pass status history) as it stood '
            f'at cycle {CYCLE} ({block_bytes}B), compressed in place in '
            f'`tasks/queue.md`:\n\n' + '\n'.join(block) + '\n')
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
