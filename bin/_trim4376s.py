#!/usr/bin/env python3
"""CYCLE 4376 RUN (this file): cloned BY NAME from bin/_trim4353s.py (newest per `ls -t bin/_trim*s.py`), CYCLE changed, and KEEP restored to 10 per STANDING c3280.

WHY: c4376's fresh `check-doc-size` read state/STATUS.md TRIM DUE at 190.1KB / 466 lines with ~2 cycles of
headroom (projected 296KB at the next look, i.e. past the 256KB Read cap). c4376's own block was prepended by
an inline python heredoc FIRST, as the block accounting below requires.

KEEP=10 (not c4353's KEEP=9): c4353 had to drop to 9 because block index 9 was immediately preceded by a
legacy "PRIOR: Updated: ..." line that the `^Updated: ` split regex cannot see, which silently concatenated
two cycles into one block. c4376 checked for that hazard before choosing KEEP -- and found it had nearly
reintroduced it: the inline prepend wrote "PRIOR: Updated: ... cycle 4375" and that prefix was REMOVED by
hand before running this script, so c4375 is a normally-split block again. The 4 surviving legacy "PRIOR:"
lines (at c4360, c4348, c4345, c4342) all sit well inside the MOVED region, where block-merging is harmless
because the archive is appended verbatim. **Do not write a new "PRIOR: " prefix when prepending -- it breaks
this script's splitter.**

Everything under this paragraph is the INHERITED docstring of the template and describes earlier cycles.
"""
import re, sys, shutil

LIVE = 'state/STATUS.md'
ARCH = 'state/STATUS_ARCHIVE.md'
CYCLE = 4376
# KEEP=10 this run (c4353's clone used 9 -- see this file's docstring for why
# that was, and why it does not apply here). THE HAZARD TO RE-CHECK ON EVERY
# CLONE: a block start is only seen by the `^Updated: ` regex below, so a
# legacy "PRIOR: Updated: ..." line is INVISIBLE to it and silently
# concatenates two cycles into one block. If the block at index KEEP-1 is
# immediately preceded by such a line, the kept tail will not end on a real
# '---' and the assert below fires -- drop KEEP by one and re-run.
# Verified for c4376: the 4 surviving "PRIOR:" lines are all inside the MOVED
# region (harmless, the archive is appended verbatim).
KEEP = 10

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
