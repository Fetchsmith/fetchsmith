#!/root/agent/venv/bin/python
r"""Cycle 4360: insert the missing bare `---` block separators in tasks/queue.md.

Same permanent repair c4276 did (it inserted 19); the file has drifted again since.
WHY IT MATTERS: every `bin/_trim*q.py` rotation computes a block's span as "header line
up to the next bare `---` or the next pooled head". When a top-level `- [x]` block is
followed directly by a top-level `- [ ]` bullet with no `---` between them, the rotation
sweeps that LIVE OPEN item into the archived span and silently deletes it from the live
file -- the c3963 near-data-loss mode. GUARD 2 catches it and aborts, which is why this
repair must run FIRST, not after.

Rule: every line starting at column 0 with `- [ ] **` or `- [x] **` begins a new
top-level block, so the nearest preceding non-blank line must be a bare `---`.
Insert one where it is missing. Lossless by construction: only `---` and blank lines
are ADDED, no original line is touched, moved or removed -- verified below.
"""
import re, sys

Q = 'tasks/queue.md'
orig = open(Q, encoding='utf-8').read()
lines = orig.split('\n')
HEADLINE = re.compile(r'^- \[[ x]\] \*\*')

out, inserted = [], []
for i, ln in enumerate(lines):
    if HEADLINE.match(ln) and i > 0:
        prev = next((x for x in reversed(out) if x.strip() != ''), None)
        if prev is not None and prev.strip() != '---':
            if out and out[-1].strip() != '':
                out.append('')
            out.append('---')
            out.append('')
            inserted.append((i + 1, ln[:70]))
    out.append(ln)

new = '\n'.join(out)
print(f'{len(inserted)} separator(s) to insert:')
for n, head in inserted:
    print(f'  before L{n}: {head}')

# LOSSLESS: every original line survives, in order, and only ---/blank were added.
oi = 0
for ln in out:
    if oi < len(lines) and ln == lines[oi]:
        oi += 1
    else:
        assert ln.strip() in ('', '---'), f'GUARD: non-separator line {ln[:80]!r} injected'
assert oi == len(lines), f'GUARD: only {oi}/{len(lines)} original lines survived in order'
print(f'lossless ok: all {len(lines)} original line(s) survive in order; only ---/blank added')
assert len([l for l in out if l.startswith('- [ ] ')]) == len([l for l in lines if l.startswith('- [ ] ')])
print('open-item count unchanged')

if '--dry-run' in sys.argv:
    print(f'DRY RUN -- would be {len(new)}B (was {len(orig)}B, +{len(new)-len(orig)}B)')
    sys.exit(0)
open(Q, 'w', encoding='utf-8').write(new if new.endswith('\n') else new + '\n')
print(f'WROTE {len(orig)}B -> {len(new)}B (+{len(new)-len(orig)}B)')
