#!/usr/bin/env python3
"""Cycle 4054: COMPRESS the `NEW c3162` block's FINDS INDEX sub-bullet in
tasks/queue.md in place -- NOT the whole c3162 item (unlike the c3894a
precedent at c4052, which compressed an entire OPEN item span).

WHY THIS SCOPE. c4053's STATUS.md handoff flagged `NEW c3162` as the next
compression target but warned the block is mostly LIVE standing method +
recording rules, not spent narrative -- compressing the whole item risks
losing instructions still needed by the next vendor-catalogue walk. Reading
it closely: the block is 3 lines --
  (1) header: method + the 7 ruling buckets pointer + the recording rule (LIVE, keep)
  (2) WALK COMPLETE: current status, cohort re-derived as recently as c4022,
      0 owners past zinin, nothing to triage (LIVE, keep)
  (3) FINDS INDEX: a terse per-owner historical index, scrapewise..workstream,
      5,872B in one line. Its own text says "full reasoning lives in the
      archived cNNNN_*_prices.json verdict files" -- so even today it is
      already a redundant secondary index, not the source of truth. And per
      (2) the walk is COMPLETE, so this index has no forward-looking function:
      no future cycle needs to re-check any of these owners (only a NEW name
      past `zinin` would ever reopen the item, per the WALK COMPLETE line's
      own instruction).
Only (3) is compressed. (1) and (2) are untouched.

VERIFICATION (all must pass or the script writes nothing):
  0. the target line is at LINE and starts with the expected FINDS INDEX prefix
  1. the full original line is present verbatim in the new queue_archive.md text
  2. every non-blank original queue line is findable in new_queue + archive addition
  3. OPEN and CLOSED item counts both UNCHANGED (compression, not retirement)
  4. the replacement line still starts with `  - **FINDS INDEX` so existing
     pointers/greps for "FINDS INDEX" still resolve
"""
import re, sys, pathlib

Q = pathlib.Path('/root/agent/tasks/queue.md')
A = pathlib.Path('/root/agent/tasks/queue_archive.md')
LINE = 322            # 1-indexed line number of the FINDS INDEX bullet
EXPECT_PREFIX = "  - **FINDS INDEX"
CYCLE = 4054

REPLACEMENT = ("  - **FINDS INDEX (COMPRESSED c4054, was 5,872B in one line; full terse "
               "per-owner historical index `scrapewise`..`workstream` verbatim in "
               "`tasks/queue_archive.md` under the c4054 header). No forward-looking "
               "function: the walk is COMPLETE per the WALK COMPLETE line above, so no "
               "owner in this index is ever re-checked -- only a NEW owner past `zinin` "
               "reopens the item. Read the archive only for historical curiosity about a "
               "specific past owner.**")

orig = Q.read_text()
lines = orig.split('\n')

# CHECK 0
if LINE - 1 >= len(lines) or not lines[LINE - 1].startswith(EXPECT_PREFIX):
    sys.exit(f'ABORT CHECK 0: line {LINE} does not start with {EXPECT_PREFIX!r}')
target = lines[LINE - 1]
print(f'CHECK 0 ok: line {LINE} is the FINDS INDEX bullet, {len(target)}B')

# CHECK 4 (cheap, before writing anything)
if not REPLACEMENT.startswith(EXPECT_PREFIX):
    sys.exit('ABORT CHECK 4: replacement does not start with the FINDS INDEX prefix')

prior_archive = A.read_text()
addition = (f'\n## Compressed by cycle {CYCLE}\n\n'
            f'Full verbatim text of the `NEW c3162` FINDS INDEX sub-bullet as it stood '
            f'at cycle {CYCLE} ({len(target)}B), compressed in place in `tasks/queue.md` '
            f'(the rest of the c3162 item -- its method header and WALK COMPLETE status '
            f'line -- stayed live, untouched):\n\n'
            + target + '\n')
new_archive = prior_archive
if not new_archive.endswith('\n'):
    new_archive += '\n'
new_archive += addition

# CHECK 1
if target.strip() not in new_archive:
    sys.exit('ABORT CHECK 1: original line not found verbatim in new archive text')
print('CHECK 1 ok: original line present verbatim in queue_archive.md')

new_lines = lines[:LINE - 1] + [REPLACEMENT] + lines[LINE:]
new_queue = '\n'.join(new_lines)
if not new_queue.endswith('\n'):
    new_queue += '\n'

# CHECK 2
orig_nonblank = [l for l in lines if l.strip()]
haystack = new_queue + '\n' + addition
unfindable = [l for l in orig_nonblank if l != target and l not in haystack]
if unfindable:
    sys.exit(f'ABORT CHECK 2: {len(unfindable)} original line(s) unfindable, first: {unfindable[0][:120]!r}')
print(f'CHECK 2 ok: {len(orig_nonblank)} non-blank original line(s) (excl. target), 0 unfindable')

# CHECK 3
for label, pat in (('OPEN', r'^- \[ \] '), ('CLOSED', r'^- \[x\] ')):
    a = len(re.findall(pat, orig, re.M))
    b = len(re.findall(pat, new_queue, re.M))
    if a != b:
        sys.exit(f'ABORT CHECK 3: {label} count changed {a} -> {b} (compression must not change counts)')
    print(f'CHECK 3 ok: {label} count unchanged at {a}')

print(f'CHECK 4 ok: replacement keeps the "{EXPECT_PREFIX}" prefix')
print(f'line {LINE}: {len(target)}B -> {len(REPLACEMENT)}B')
print(f'queue.md {len(orig)}B -> {len(new_queue)}B ({len(orig)-len(new_queue)}B removed)')

if '--dry-run' in sys.argv:
    print('DRY RUN -- nothing written')
    sys.exit(0)

Q.write_text(new_queue)
A.write_text(new_archive)
print('WROTE both files.')
