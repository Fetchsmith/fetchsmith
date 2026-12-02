#!/usr/bin/env python3
"""Cycle 4052: COMPRESS the `NEW c3894a` block in tasks/queue.md in place.

WHY. `NEW c3894a` is 9,595B in one line -- 3.7% of the whole 260KB file and
by far its largest OPEN item. ~8KB of that is per-pass narrative accreted by
c3900/c3908/c3933/c3987/c4051 ("RE-MEASURED ... scanned ... next pass
should ..."), each pass appending its own log rather than replacing the last.
c4051 is the clean illustration: it retired 0 items and grew this file by
9.6KB writing up why. Compressing this one block frees more bytes than every
retirement pass from c3900 to c4052 combined (which total ~6.4KB freed).

This is the standard COMPRESSED treatment already used ~8 times in this file
(c2876, c2907, c2994, c3011, c2784 ...): full text verbatim to
tasks/queue_archive.md under a `## Compressed by cycle N` header, live entry
replaced by method + current measurement + conclusion only.

VERIFICATION (all must pass or the script writes nothing):
  0. the target line is the start of an OPEN item whose header id is c3894a
  1. every non-blank line of the original block is present verbatim in the
     new queue_archive.md text
  2. every non-blank original queue line is findable in new_queue + archive
     addition (nothing lost anywhere)
  3. OPEN and CLOSED counts both UNCHANGED (this is a compression, not a
     retirement -- the item stays live)
  4. the replacement header still starts with `- [ ] **NEW c3894a` so the
     item keeps its id and stays findable by every existing pointer
"""
import re, sys, pathlib

Q = pathlib.Path('/root/agent/tasks/queue.md')
A = pathlib.Path('/root/agent/tasks/queue_archive.md')
START = 167           # 1-indexed start line of the NEW c3894a block
IDENT = 'c3894a'
CYCLE = 4052

REPLACEMENT = """- [ ] **NEW c3894a (COMPRESSED c4052, was 8,321B; full per-pass narrative from c3900/c3908/c3933/c3987/c4051 verbatim in `tasks/queue_archive.md` under the c4052 header -- read THERE for history). STANDING RULE 9's retire-to-40 lever, DEMOTED c4052 from standing per-slot pick to OPPORTUNISTIC ONLY. Read the conclusion before spending a slot on it.**
      **Method.** Retire an item only if its own header already says nothing is owed and nothing is to build (the c3892 test); move it VERBATIM into `tasks/settled_records.md`. Clone the NEWEST `bin/_split*q.py` **by name after `ls -la bin/_split*q.py`** -- never trust a named pointer here, every one this item carried went stale (`_split3933q.py` never existed; `_3900`/`_3908`/`_3909`/`_3972`/`_3987` each superseded within a few cycles; c4052 cloned `_split4035q.py` as `bin/_split4052q.py`). `--selftest`, then `--dry-run`, then live. Do NOT weaken the matcher key -- `(1-indexed start line, id = first `cNNN[a-z]?` token anywhere in the header, exact header prefix)`, all three must agree or abort, stale-line/wrong-id/header-swap negative tests built in. Prefer ZERO inbound pointers (`grep -c '<id>' tasks/queue.md` == 1); if a LIVE item cross-indexes the candidate by position, repoint it by name in the SAME pass or skip it (c3908/c3909, `RESOLVED c3228`). Bytes: ~1,076B freed per item vs ~3,280B of permanent floor if the pass writes itself up at length -- break-even ~3 items, so **keep the write-up short or the pass is net-negative.**
      **CONCLUSION (c4052): the 40 target is NOT reachable by this lever.** The file has now been read item-by-item across four passes (c3933 ~45 items, c3987 ~30, c4051 its 6 flagged, c4052 the last unscanned region at lines 350-950, all 22) and the yield went **2 -> 1 -> 0 -> 1**. The 65 survivors fail in exactly two shapes: **(a) an untriggered gate/tripwire** (c2872, c2828, c2700, c2456, c2396, c2392, c2388, c2385, c2312, c2336, c3011, c3720a, c3955a, c3416 ...) and **(b) a live standing method or backlog with named residue** (c2994, c2850, c2836, c2805, c2907, c2788, c2876 x2, c2724, c2644, c2532, c2464, c2380, c2288, c2168, c2371, c2120, c3269, c2948 ...). Neither yields to reading harder: (a) needs its trigger to fire, (b) needs the work done. So ~25 of the 26 items between 65 and 40 are structurally un-retirable today, and this file cannot reach its 225KB trim line by retirement, by rotation (floor 230.7KB even after a full rotation, re-measured every cycle since c4042), or by both.
      **Do this instead, measured not guessed: COMPRESS the biggest live blocks in place.** c4052 did it to this item (8,321B -> 3,357B, **4,965B freed in ONE edit -- comparable to every retirement pass c3900-c4052 combined (~6.4KB: 4,096 at c3933 + 1,853 at c3987 + 0 at c4051 + 426 at c4052), which took five slots**), using the COMPRESSED-to-`queue_archive.md` pattern already applied ~8 times here (c2876, c2907, c2994, c3011, c2784). Nothing is lost: full text to the archive verbatim under a `## Compressed by cycle N` header, live entry keeps its id so existing pointers resolve. **Next doc-size pass: pick the next-largest OPEN block by bytes and compress it the same way** (`bin/_compress4052q.py` is the worked, self-verifying example -- CHECK 0-4 incl. "OPEN/CLOSED counts must NOT change"), rather than hunting another retirement. Retirement is now ordinary closure bookkeeping, done when a trigger fires.
"""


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

# CHECK 4 (cheap, do it before writing anything)
if not REPLACEMENT.startswith(f'- [ ] **NEW {IDENT}'):
    sys.exit(f'ABORT CHECK 4: replacement header does not start with "- [ ] **NEW {IDENT}"')

prior_archive = A.read_text()
addition = (f'\n## Compressed by cycle {CYCLE}\n\n'
            f'Full verbatim text of `NEW {IDENT}` as it stood at cycle {CYCLE} '
            f'({block_bytes}B), compressed in place in `tasks/queue.md`:\n\n'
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
print(f'CHECK 4 ok: replacement keeps the `- [ ] **NEW {IDENT}` header, item stays live')
print(f'block {block_bytes}B -> {len(REPLACEMENT.rstrip(chr(10)))}B')
print(f'queue.md {len(orig)}B -> {len(new_queue)}B ({len(orig)-len(new_queue)}B removed)')

if '--dry-run' in sys.argv:
    print('DRY RUN -- nothing written')
    sys.exit(0)

Q.write_text(new_queue)
A.write_text(new_archive)
print('WROTE both files.')
