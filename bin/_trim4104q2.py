#!/root/agent/venv/bin/python
r"""Cycle 4104, SECOND tasks/queue.md pass -- archive the three settled CLOSED blocks
that the floor-3 rotation structurally CANNOT reach.

WHY: `bin/_trim4104q.py` (and every `_trim*q.py` clone before it) pools only heads
matching `CLOSED c<N> -- <slot> slot` or `CLOSED c<N> -- preflight:`. Cycles 4101,
4102 and 4103 each wrote their cycle report with an ITEM-closure head instead
(`CLOSED c4103 -- \`NEW c4102a\`, the last 3 ...`), so those blocks are invisible to
the pool regex and sit live forever. That is exactly the 8.2KB `bin/check-doc-size`
reports as "rotatable above floor-3" while a full floor-3 rotation only moved 2.8KB
and left the file 0.3KB OVER its 225KB trim line.

These three are settled history (each one's full narrative is also in state/STATUS.md
per rule 6), so archiving them is a real trim, not a deferral. Keeps the newest
(c4104, pooled form) plus the three most recent pooled blocks untouched.

NOT a clone target: fix the HEAD FORM in future cycles instead -- write the pooled
`CLOSED c<N> -- <slot> slot (...)` head so the normal rotation can reach it.
"""
import re, sys

LIVE = '/root/agent/tasks/queue.md'
ARCH = '/root/agent/tasks/queue_archive.md'
CYCLE = 4104
TARGETS = [4103, 4102, 4101]

orig = open(LIVE).read()
lines = orig.split('\n')

# Locate each target by its exact item-closure head form, anchored to line start.
heads = {}
for i, ln in enumerate(lines):
    m = re.match(r'^- \[x\] \*\*CLOSED c(\d+) -- ', ln)
    if m and int(m.group(1)) in TARGETS:
        heads.setdefault(int(m.group(1)), i)
assert set(heads) == set(TARGETS), f'expected heads for {TARGETS}, found {sorted(heads)}'

# GUARD A: none of these may be a pooled-form head (that would mean the normal
# rotation could already reach it and this script would be double-handling it).
POOLED = re.compile(r'^- \[x\] \*\*CLOSED c\d+ -- (BUILD|QUALITY|QUALITY/GROWTH|GROWTH/QUALITY|AUDIT) slot|^- \[x\] \*\*CLOSED c\d+ -- preflight:')
for c, i in heads.items():
    assert not POOLED.match(lines[i]), f'GUARD A: c{c} IS pooled-form -- use the normal rotation'

# Span: head line up to (not including) the next bare '---' or the next top-level
# bullet, whichever comes first -- same convention as the floor-3 rotation.
BULLET = re.compile(r'^- \[[x ]\] ')
spans = []
for c in TARGETS:
    i = heads[c]
    end = i + 1
    while end < len(lines) and lines[end].strip() != '---' and not BULLET.match(lines[end]):
        end += 1
    spans.append((i, end, c))
    print(f'  c{c}: lines {i+1}-{end} ({end-i} lines)')

# GUARD B: no live OPEN item may be swept into any span.
OPEN_BULLET = re.compile(r'^\s*- \[ \] ')
for s, e, c in spans:
    for i in range(s, e):
        assert not OPEN_BULLET.match(lines[i]), f'GUARD B: open item inside c{c} span at line {i+1}'

rot_idx = set()
for s, e, _ in spans:
    rot_idx.update(range(s, e))
rotated_text = ['\n'.join(lines[s:e]) for s, e, _ in spans]

new_lines = [ln for i, ln in enumerate(lines) if i not in rot_idx]
# collapse separator/blank runs left behind
out = []
for ln in new_lines:
    if ln.strip() == '---':
        last_sig = next((x for x in reversed(out) if x.strip() != ''), None)
        if last_sig is not None and last_sig.strip() == '---':
            continue
    if ln.strip() == '' and out and out[-1].strip() == '':
        continue
    out.append(ln)
new_live = re.sub(r'\A(\s*---\s*\n)+', '', '\n'.join(out))

# GUARD C: every NEW id mentioned in the rotated text stays resolvable.
blob = '\n'.join(rotated_text)
prior_arch = open(ARCH).read()
mentioned = set(re.findall(r'NEW c(\d+[a-z]?)', blob))
unresolved = []
for mid in sorted(mentioned):
    ok = (re.search(r'^- \[ \] \*\*NEW c' + re.escape(mid) + r'\b', new_live, re.M)
          or ('CLOSED c' + mid) in new_live or ('CLOSED c' + mid) in prior_arch
          or ('DONE c' + mid) in new_live or ('DONE c' + mid) in prior_arch
          or ('NEW c' + mid + '`') in new_live
          or ('CLOSED c' + mid) in blob or ('NEW c' + mid + '`') in blob)
    if not ok:
        unresolved.append(mid)
assert not unresolved, f'GUARD C: unresolvable NEW ids {unresolved}'
print(f'GUARD C ok: {len(mentioned)} NEW id(s) mentioned, all resolvable')

new_arch = prior_arch if prior_arch.endswith('\n') else prior_arch + '\n'
new_arch += f'\n## Archived by cycle {CYCLE} (second pass -- item-closure-form blocks the pool regex cannot reach)\n\n' \
            + '\n\n---\n\n'.join(rotated_text) + '\n'

haystack = new_live + '\n' + new_arch
missing = [ln for ln in lines if ln.strip() and ln.strip() != '---' and ln not in haystack]
assert not missing, f'LOSSLESS FAILED: {len(missing)} lost, first {missing[0][:120]!r}'
print(f'lossless ok: {sum(1 for l in lines if l.strip())} non-blank line(s) accounted for')

if '--dry-run' in sys.argv:
    print(f'DRY RUN -- live {len(orig)}B -> {len(new_live)}B, archive +{len(new_arch)-len(prior_arch)}B')
    sys.exit(0)
open(LIVE, 'w').write(new_live if new_live.endswith('\n') else new_live + '\n')
open(ARCH, 'w').write(new_arch)
print(f'WROTE live {len(orig)}B -> {len(new_live)}B ({len(orig)-len(new_live)}B removed), '
      f'archive +{len(new_arch)-len(prior_arch)}B, {len(spans)} block(s) archived')
