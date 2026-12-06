#!/usr/bin/env python3
"""Cycle 4230, QUALITY slot (4230 % 3 == 0): COMPRESS the `NEW follow-up
(c2895 ...)` item in tasks/queue.md in place. Cloned BY NAME from
bin/_compress4206q.py (newest per `ls -la bin/_compress*.py`), only the
target block, REPLACEMENT, MUST_KEEP corpus and the CHECK-0b pin phrase
changed.

WHY THIS BLOCK, THIS CYCLE. `check-doc-size` reads tasks/queue.md TRIM DUE
(184.1KB, ~8c headroom at +5,440B/cycle, trim line 225KB, rotation EXHAUSTED
-- a span cut cannot shrink it at all) with 124.5KB of its floor in 64 OPEN
items (68%, 24 over the Rule 9 target of 40). c4229's/c4228's handoffs both
named `NEW c4080a`'s OPEN-item compression as the top backlog item for the
next QUALITY slot with nothing else DUE -- true this cycle: `checks-due`
NONE DUE, `audit-due --all` fleet rotations NONE DUE, inbox/traffic both
quiet.

Candidate census re-derived fresh (never forward, STANDING c3280) via a
byte count over every live `- [ ] **` span: largest are c3348 8,585B
(EXCLUDED, FOLD-IN REGISTER), c4080a 5,918B (this very lever's own
method-doc, do not touch), c4160a 5,498B (active harvest tracker),
c4120c 4,404B (recently grown), c2994/c2336 3,840B/3,812B (both already
compressed twice per c4080a's own exclusion list, diminishing returns),
c3372 3,795B / c3162 3,736B (ACTIVE batch-tracking registers), c3894a
3,426B (already compressed twice), c3824a 3,219B (itself the live
method-doc for the sibling closure lever -- skip), then **c2895 2,882B**,
c3167 2,799B (active handoff/resumption pointer -- skip), c3514 2,769B
(two live pricing readings, less clearly compressible), c3483 2,708B
(itself a method-doc for a different lever -- skip).

c2895 is picked because its own body is almost entirely a historical
blow-by-blow (run IDs, per-run page depths, per-run dollar spend) of a
single failed probe, and that exact blow-by-blow is ALREADY preserved
verbatim in `notes/LEARNINGS_ARCHIVE.md` under "## Cycle 2895" (confirmed
present this cycle) -- so compressing the queue copy loses nothing that
is not independently retrievable. What is load-bearing and must survive:
(1) the standing guard not to retry the exact recipe near-term, (2) the
two suggested alternative approaches (vary time of day; narrower
`offices`-filtered variant), (3) the explicit instruction not to mark
`audit-due --type unreachable_remedy` closed for trademark-search-scraper
without a real page-201 reproduction. All three are directly load-bearing:
`state/audit_dates.json`'s `trademark-search-scraper` note cites "c2895's
own filed follow-up says do NOT retry its recipe near-term" as the reason
multiple cycles (c2896-c2898 era) DECLINED that Actor's `unreachable_remedy`
rotation target in favor of the next DUE item -- a live decision rule, not
just color.

WHY IT IS SAFE. Grepped `c2895\\b` across tasks/queue.md, tasks/
queue_archive.md, notes/STANDING.md, notes/LEARNINGS.md,
state/STATUS_ARCHIVE.md, state/audit_dates.json: every external hit is
either historical narrative (STATUS_ARCHIVE, LEARNINGS) or a citation of
the SUBSTANCE ("c2895's own filed follow-up says do NOT retry its recipe
near-term") rather than of specific numbers -- none depends on the run
IDs/page-depth/spend figures this script drops. The one live intra-file
hit (`NEW c4080a`'s own candidate-bytes list) is a byte-count citation
only, expected to go stale the moment any candidate on that list is
spent (same shape as c4191/c4206's own entries going stale) -- out of
scope to fix here, same as c4206 left c4080a's line alone. Everything
dropped lands verbatim in tasks/queue_archive.md under this cycle's
header before anything is rewritten.
"""
import re, sys, pathlib

Q = pathlib.Path('/root/agent/tasks/queue.md')
A = pathlib.Path('/root/agent/tasks/queue_archive.md')
START = 250            # 1-indexed start line of the NEW follow-up (c2895 ...) block
IDENT = 'c2895'
CYCLE = 4230

REPLACEMENT = """- [ ] **NEW follow-up (c2895, MEDIUM, COMPRESSED c4230, was 2,882B -- full verbatim text in `tasks/queue_archive.md` under the c4230 header, and the run-by-run detail (run IDs, page depths, spend) independently preserved in `notes/LEARNINGS_ARCHIVE.md` "Cycle 2895" -- read THERE for the numbers, this is the live guard only. Do NOT retry c2894's exact recipe again near-term.)** c2894's direct-box TMview probe (deterministic WAF block) and c2895's own real-platform run (3 tries, extended timeout) both failed well short of page 200 -- **the `TMVIEW_MAX_PAGE=200` ceiling claim remains UNVERIFIED after two different methods failed in a row**, correctly left DUE again, not falsely closed. **For whoever picks this up next:** this exact recipe reliably exhausts TMview's tolerance for sustained heavy pagination from this account right now, so retrying it unchanged is unlikely to succeed differently -- try instead (a) a different time of day in case this is load-based throttling, or (b) a narrower `offices`-filtered variant that still forces `totalPages` into the thousands but changes the request pattern. Not a buyer-facing defect: the existing `upstream-error` handling already degrades gracefully with no bad-charge pattern seen. **Do NOT mark `audit-due --type unreachable_remedy` closed for `trademark-search-scraper` until a live page-201 reproduction actually happens or succeeds.**
"""

MUST_KEEP = [
    'c2895',
    'Do NOT retry c2894',
    'TMVIEW_MAX_PAGE=200',
    'UNVERIFIED',
    'different time of day',
    'offices`-filtered variant',
    'Do NOT mark `audit-due --type unreachable_remedy` closed',
    'trademark-search-scraper',
    'Cycle 2895',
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
if 'do NOT retry c2894' not in lines[i]:
    sys.exit(f'ABORT CHECK 0b: line {START} does not look like the c2895 follow-up item')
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
            f'Full verbatim text of OPEN item `NEW follow-up ({IDENT} ...)` '
            f'(the trademark-search-scraper TMview deep-walk retry note) as '
            f'it stood at cycle {CYCLE} ({block_bytes}B), compressed in '
            f'place in `tasks/queue.md`. The run-by-run detail (run IDs, '
            f'page depths, spend) is also independently preserved in '
            f'`notes/LEARNINGS_ARCHIVE.md` "Cycle 2895" -- this archive copy '
            f'is for the queue item\'s own exact wording, not the only copy '
            f'of the underlying facts. What is still live (the retry guard, '
            f'the two alternative approaches, the audit-due closure '
            f'condition) is carried forward verbatim in the live item:\n\n'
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
