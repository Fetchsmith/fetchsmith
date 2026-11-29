#!/root/agent/venv/bin/python
r"""Cycle 3888 tasks/queue.md floor-3 rotation.

WHY NOW: `bin/check-doc-size` read TRIM DUE on tasks/queue.md at 234.9KB/1039
lines against its own 225KB line with **~-2 cycles of headroom** (i.e. already
past the line, projecting 362KB at the next look). Its own census: floor
220.3KB (117 live OPEN items, not rotatable) + 14.5KB rotatable above floor-3
-> a full rotation lands ~220.4KB, which CLEARS the 225KB line but only by
~4.6KB, i.e. ~1 cycle of headroom at the measured +5440 B/cycle. That is not a
mistake in this script: the floor itself is now within 5KB of the line, which
is exactly the condition `NEW c3824a` (OPEN-item compression) exists to fix,
and this cycle re-files it HIGH with those numbers. A rotation is still the
right move now -- it is the only lossless lever available this cycle -- but the
next TRIM DUE cannot be answered by another rotation.

POOL REGEX -- DELIBERATELY WIDER THAN c3881's, and this is the one judgement
call in this script. `bin/_trim3881q.py` pooled on
`^- \[x\] \*\*CLOSED c\d+ -- (BUILD|QUALITY) slot`, which excludes both
"QUALITY/GROWTH slot" heads (c3881's own docstring records noticing that
c3876 fell out of its pool for exactly this reason) AND every "AUDIT slot"
head. Carried forward unchanged, that regex lets AUDIT-slot cycle reports
accumulate in the live file forever -- c3884's AUDIT block is still live 4
cycles later, and c3887's would be next. The floor-3 ruling (c3672) is about
CYCLE REPORT BLOCKS, not about which slot label the cycle happened to draw,
so this script pools on the slot-label-agnostic form:

    ^- \[x\] \*\*CLOSED c(\d+) -- (BUILD|QUALITY|QUALITY/GROWTH|AUDIT) slot

and keeps the newest 2 by cycle id plus the running cycle's own block (3888,
already prepended to queue.md before this script runs) = floor 3.

This pool deliberately does NOT match the OTHER `CLOSED` shape in the file,
`- [x] **CLOSED c<item> by c<cycle> -- ...` (item closures, e.g. `CLOSED
c3856a by c3857`), which are not cycle reports and are not rotatable on this
schedule. GUARD 1 asserts no ` by c` head sneaks into the pool.

CENSUS RE-DERIVED FRESH (STANDING c3280 lesson 1: never forward a count).
Grepped fresh after the c3888 prepend; 10 report blocks live, by cycle id:
3888 (this cycle), 3887, 3886, 3885, 3884, 3882, 3881, 3880, 3879, 3876.
Keep 3888/3887/3886; rotate the other 7: 3885, 3884, 3882, 3881, 3880, 3879,
3876.

FILE SHAPE: every item in this file is ONE line, separated by blank-line/`---`
/blank-line. So the 7 rotated blocks are 7 single lines -- NOT one contiguous
span. They are interleaved with live OPEN items that must stay put:
`NEW c3884a` and `NEW c3884b` sit immediately AFTER the c3884 report line (no
`---` between them and it), `NEW c3880a`/`NEW c3880b` sit after c3880, and
`NEW c3876a`/`NEW c3860a` sit after c3876. Hence this script removes exactly
the 7 matched LINES by index and then normalizes separators, rather than
cutting spans the way a contiguous-span rotation would.

HAZARD GREP (run before writing this script):
(a) nested-actionable check: the 7 rotated lines are single lines, so they
    cannot CONTAIN a nested `- [ ] NEW` sub-bullet. Asserted by GUARD 2
    anyway (no rotated line contains '- [ ] ').
(b) narrative `NEW cNNNN` mentions inside the rotated lines: asserted BY
    SCRIPT (GUARD 3) that every `NEW c\d+[a-z]?` id mentioned in the rotated
    text still has a live top-level `- [ ] **NEW <id>` copy in the live file
    afterwards, OR is itself already closed somewhere in live+archive.
(c) whole-repo grep for the rotated cycle ids outside queue.md/
    queue_archive.md: hits are self-contained history (other _trim*.py
    docstrings, STATUS.md's own archived prose, fleet_checks.json /
    audit_dates.json per-cycle notes) -- independent records, not pointers
    that need this file's live narrative to resolve. No customer-facing hit.

LOSSLESS VERIFY: every non-blank line of the ORIGINAL file must be findable
in (new live + new archive) before anything is written. Writes nothing if any
guard or the verify fails.
"""
import re, os, sys

LIVE = '/root/agent/tasks/queue.md'
ARCH = '/root/agent/tasks/queue_archive.md'
CYCLE = 3888
KEEP_NEWEST = 2  # + this cycle's own block = floor 3

HEAD = re.compile(r'^- \[x\] \*\*CLOSED c(\d+) -- (BUILD|QUALITY|QUALITY/GROWTH|AUDIT) slot')

orig = open(LIVE).read()
lines = orig.split('\n')

pool = []  # (idx, cycle_id)
for i, ln in enumerate(lines):
    m = HEAD.match(ln)
    if m:
        pool.append((i, int(m.group(1))))

print(f'pool: {len(pool)} cycle-report block(s): {[c for _, c in pool]}')
assert len(pool) >= 4, 'pool too small -- nothing to rotate, bail'

# GUARD 1: no item-closure head ("CLOSED c<item> by c<cycle>") in the pool.
for i, _ in pool:
    assert ' by c' not in lines[i][:80], f'GUARD 1: item-closure head in pool at line {i+1}'

# This cycle's own block must be present and must be the newest.
ids = sorted((c for _, c in pool), reverse=True)
assert ids[0] == CYCLE, f'GUARD: newest pooled block is c{ids[0]}, expected c{CYCLE} -- prepend first'
keep_ids = set(ids[:1 + KEEP_NEWEST])
rot = [(i, c) for i, c in pool if c not in keep_ids]
print(f'keep: {sorted(keep_ids, reverse=True)}')
print(f'rotate: {[c for _, c in rot]}')
assert rot, 'nothing to rotate'

rot_idx = {i for i, _ in rot}

# GUARD 2: a rotated line cannot carry a nested open sub-bullet.
for i, c in rot:
    assert '- [ ] ' not in lines[i], f'GUARD 2: nested open item inside rotated c{c}'

rotated_text = [lines[i] for i, _ in rot]

# Build the new live file: drop the rotated lines, then collapse any separator
# run that the removal left behind (---/blank sequences) down to one.
new_lines = [ln for i, ln in enumerate(lines) if i not in rot_idx]
out = []
for ln in new_lines:
    if ln.strip() == '---' and out and out[-1].strip() == '---':
        continue  # two separators now adjacent (only blanks between) -> keep one
    if ln.strip() == '' and out and out[-1].strip() == '' :
        continue  # collapse blank runs
    out.append(ln)
# re-separate: ensure '---' is surrounded by exactly one blank line each side
fixed = []
for ln in out:
    if ln.strip() == '---':
        if fixed and fixed[-1].strip() != '':
            fixed.append('')
        fixed.append('---')
        continue
    if fixed and fixed[-1] == '---' and ln.strip() != '':
        fixed.append('')
    fixed.append(ln)
new_live = '\n'.join(fixed)
# leading separator left over if the file now starts with ---
new_live = re.sub(r'\A(\s*---\s*\n)+', '', new_live)

# GUARD 3: every NEW id mentioned in the rotated text is still resolvable.
mentioned = set(re.findall(r'NEW c(\d+[a-z]?)', ' '.join(rotated_text)))
prior_arch = open(ARCH).read() if os.path.exists(ARCH) else ''
unresolved = []
for mid in sorted(mentioned):
    live_open = re.search(r'^- \[ \] \*\*NEW c' + re.escape(mid) + r'\b', new_live, re.M)
    closed = ('CLOSED c' + mid) in new_live or ('CLOSED c' + mid) in prior_arch \
             or ('NEW c' + mid + '`') in new_live
    if not (live_open or closed):
        unresolved.append(mid)
assert not unresolved, f'GUARD 3: rotated text mentions unresolvable NEW ids {unresolved}'
print(f'GUARD 3 ok: {len(mentioned)} NEW id(s) mentioned in rotated text, all resolvable')

new_arch = prior_arch
if new_arch and not new_arch.endswith('\n'):
    new_arch += '\n'
new_arch += f'\n## Archived by cycle {CYCLE}\n\n' + '\n\n---\n\n'.join(rotated_text) + '\n'

# LOSSLESS VERIFY: every non-blank original line findable in live+archive.
haystack = new_live + '\n' + new_arch
missing = [ln for ln in lines if ln.strip() and ln.strip() != '---' and ln not in haystack]
assert not missing, f'LOSSLESS VERIFY FAILED: {len(missing)} line(s) lost, first: {missing[0][:120]!r}'
print(f'lossless verify ok: {sum(1 for l in lines if l.strip())} non-blank original line(s) accounted for')

if '--dry-run' in sys.argv:
    print(f'DRY RUN -- live would be {len(new_live)}B (was {len(orig)}B), archive +{len(new_arch)-len(prior_arch)}B')
    sys.exit(0)

open(LIVE, 'w').write(new_live if new_live.endswith('\n') else new_live + '\n')
open(ARCH, 'w').write(new_arch)
print(f'WROTE live {len(orig)}B -> {len(new_live)}B ({len(orig)-len(new_live)}B removed), '
      f'archive +{len(new_arch)-len(prior_arch)}B, {len(rot)} block(s) rotated')
