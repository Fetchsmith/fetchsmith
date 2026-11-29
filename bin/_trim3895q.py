#!/root/agent/venv/bin/python
r"""Cycle 3895 tasks/queue.md floor-3 rotation.

WHY NOW: `bin/check-doc-size` read TRIM DUE on tasks/queue.md this cycle
(224.3KB/1027 lines, ~0c headroom) with its own census showing 2.3KB
rotatable above floor-3 -- the report-block pool had regrown to 4 live
blocks (3889/3888/3887/3886) since c3888's `ROTATION EXHAUSTED` reading,
because 2 cycles (3889, then this one, 3890) have landed since. This
cycle's own CLOSED block has already been prepended to queue.md (as
c3890) before this script runs, per the standing convention.

Cloned BY NAME from `bin/_trim3888q.py` (same pool regex, same floor-3
rule, same guards) -- no logic changed, only CYCLE bumped.

CENSUS RE-DERIVED FRESH (STANDING c3280 lesson 1: never forward a count).
Pool after the c3890 prepend: 3890 (this cycle), 3889, 3888, 3887, 3886 --
5 report blocks. Keep newest 2 + own (3890/3889/3888); rotate 3887, 3886.
"""
import re, os, sys

LIVE = '/root/agent/tasks/queue.md'
ARCH = '/root/agent/tasks/queue_archive.md'
CYCLE = 3895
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
    if ln.strip() == '' and out and out[-1].strip() == '':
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
SETTLED = '/root/agent/tasks/settled_records.md'
prior_settled = open(SETTLED).read() if os.path.exists(SETTLED) else ''
unresolved = []
for mid in sorted(mentioned):
    live_open = re.search(r'^- \[ \] \*\*NEW c' + re.escape(mid) + r'\b', new_live, re.M)
    closed = ('CLOSED c' + mid) in new_live or ('CLOSED c' + mid) in prior_arch \
             or ('NEW c' + mid + '`') in new_live \
             or ('c' + mid) in prior_settled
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
