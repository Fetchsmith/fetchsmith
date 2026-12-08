#!/usr/bin/env python3
"""CYCLE 4333 RUN (this file): cloned BY NAME from bin/_trim4316s.py, CYCLE changed only per STANDING c3280. Run because c4332 explicitly flagged state/STATUS.md TRIM DUE at 163.8KB with ~9 cycles of headroom and ranked the rotation on both docs AHEAD OF growth work for c4333.

cycle 4137: rotate state/STATUS.md to the newest KEEP cycle blocks, appending the
remainder VERBATIM to state/STATUS_ARCHIVE.md. Writes NOTHING unless every check passes.
Method per bin/_trim1836.py / check-doc-size's printed process. Cloned BY NAME from bin/_trim4116s.py, only CYCLE changed (STANDING c3280)."""
import re, sys, shutil

LIVE = 'state/STATUS.md'
ARCH = 'state/STATUS_ARCHIVE.md'
CYCLE = 4353
# KEEP=9 not 10 this run: block index 9 (c4341) is immediately preceded by a
# legacy "PRIOR: Updated: ..." (c4340) line that does NOT match the `^Updated: `
# split regex (it's prefixed with "PRIOR: "), so the script's block-9 actually
# contains BOTH c4341 and c4340's narrative concatenated, ending with no '---'
# separator before c4339's block starts. KEEP=9 moves the boundary one block
# earlier, which lands cleanly on a real '---' (end of the c4343 block).
KEEP = 9

orig = open(LIVE, encoding='utf-8').read()

# Split on block starts; each block begins at a line starting with "Updated: ".
starts = [m.start() for m in re.finditer(r'(?m)^Updated: ', orig)]
if len(starts) <= KEEP:
    sys.exit(f'only {len(starts)} block(s), nothing to rotate')
preamble = orig[:starts[0]]
bounds = starts + [len(orig)]
blocks = [orig[bounds[i]:bounds[i + 1]] for i in range(len(starts))]
print(f'{len(blocks)} block(s), preamble {len(preamble)}B, keeping newest {KEEP}')

kept, moved = blocks[:KEEP], blocks[KEEP:]
new_live = preamble + ''.join(kept)
# Trailing separator hygiene: the kept tail must still end with its own '---' separator.
assert new_live.rstrip().endswith('---'), 'kept tail does not end on a --- separator'

moved_text = ''.join(moved)

# CHECK 1 -- losslessness: every non-blank original line findable in live+moved.
live_lines = set(l.strip() for l in new_live.splitlines() if l.strip())
moved_lines = set(l.strip() for l in moved_text.splitlines() if l.strip())
orig_lines = [l.strip() for l in orig.splitlines() if l.strip()]
unfindable = [l for l in orig_lines if l not in live_lines and l not in moved_lines]
print(f'CHECK 1 losslessness: {len(orig_lines)} non-blank line(s), {len(unfindable)} unfindable')
if unfindable:
    sys.exit('CHECK 1 FAILED: ' + repr(unfindable[:3]))

# CHECK 2 -- exact reconstruction: preamble + kept + moved == original, byte for byte.
if preamble + ''.join(kept) + moved_text != orig:
    sys.exit('CHECK 2 FAILED: split is not a byte-exact partition of the original')
print('CHECK 2 byte-exact partition: OK')

# CHECK 3 -- block accounting.
if len(re.findall(r'(?m)^Updated: ', new_live)) != KEEP:
    sys.exit('CHECK 3 FAILED: new live block count != KEEP')
if len(re.findall(r'(?m)^Updated: ', moved_text)) != len(blocks) - KEEP:
    sys.exit('CHECK 3 FAILED: moved block count wrong')
print(f'CHECK 3 accounting: {KEEP} kept / {len(blocks)-KEEP} moved: OK')

shutil.copy(LIVE, '/tmp/STATUS.md.pre4116')
with open(ARCH, 'a', encoding='utf-8') as f:
    f.write(f'\n## Archived by cycle {CYCLE}\n\n{moved_text}')
open(LIVE, 'w', encoding='utf-8').write(new_live)
print(f'WROTE: live {len(orig)}B -> {len(new_live)}B (-{len(orig)-len(new_live)}B), '
      f'{len(moved_text)}B appended to {ARCH}')
