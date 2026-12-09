r"""CYCLE 4376 RUN (this file): cloned BY NAME from bin/_trim4372q.py (newest per `ls -t bin/_trim*q*.py`), CYCLE changed only per STANDING c3280 -- pool regex and all guards inherited unchanged.

WHY: c4376's fresh `check-doc-size` read TRIM DUE on tasks/queue.md at **238.1KB / 933 lines with ~-1 to -2
cycles of headroom** (13KB PAST the 225KB trim line, projected 355-366KB at the next look, ~100KB past the
256KB Read cap) -- the worst this file has ever been read at.

**DIFFERENT FROM THE LAST SIX CLONES: this cycle ran the lossless harvest FIRST.** Every clone since ~c4228
carried a note saying the ~208-222KB FLOOR, not the rotatable remainder, is the binding constraint, that only
STANDING RULE 9's harvest lowers it, and that it was "parked for the next QUALITY slot" -- and the two QUALITY
slots since (c4371, c4374) both spent themselves elsewhere, so the park outlived its own deadline twice while
headroom went negative. c4376 (a BUILD slot) did the harvest anyway: `bin/_retire4376q.py` retired 9 settled
one-off `[x]` ITEM closures / 10,556B into tasks/settled_records.md, cutting the floor **222.7KB -> 212.4KB**
BEFORE this rotation ran. That is why this rotation buys ~3 cycles instead of the ~0 a bare rotation would
have.

NOTE for whoever clones this next: settled stock is now down to 13.0KB in 12 closures, and 194.8KB of the
212.4KB floor (92%) is the 79 OPEN items -- so the lossless lever is nearly spent and the NEXT structural fix
is `NEW c4080a`'s lossy OPEN-item compression (pointer-ise the largest OPEN items the way c4206 did
`NEW c3816a`) and/or `NEW c4268a` item (4): capping the per-cycle report block's ~1.7-3.1KB INFLOW. Read
bin/_retire4376q.py's docstring for the named candidates this cycle deliberately SKIPPED and why, rather than
re-deriving those hazards.

c4376's own block was prepended by an inline python heredoc FIRST, as the newest-block assert below requires.

Everything under this paragraph is the INHERITED docstring of the template and describes earlier cycles.
"""

"""CYCLE 4333 RUN (this file): cloned BY NAME from bin/_trim4326q.py (newest per `ls -t bin/_trim*q*.py`), CYCLE changed only per STANDING c3280. Run because c4332 explicitly flagged tasks/queue.md TRIM DUE at 212.0KB with ~4 cycles of headroom and ranked this rotation AHEAD OF growth work for c4333. c4333's own CLOSED block was prepended by a direct Edit FIRST, as the newest-block assert below requires.
"""
"""CYCLE 4326 RUN (this file): cloned BY NAME from bin/_trim4314q.py (newest per `ls -t bin/_trim*q*.py`), CYCLE changed only per STANDING c3280. Run because `check-doc-size` at c4326's fresh preflight read TRIM DUE on tasks/queue.md at 212.1KB with only ~2 cycles of headroom (floor 203.9KB not rotatable + 8.2KB rotatable above floor-3 -> a full rotation lands 203.9KB, clearing the 225KB trim line). c4326's own block was prepended by a direct Edit FIRST (not a separate prepend script), as the newest-block assert below requires. NOTE for whoever clones this next: the 203.9KB floor remains the binding constraint (136.9KB in 69 OPEN items, 59.7KB in 32 settled closures) -- rotation alone only buys ~1.5-2 cycles; STANDING RULE 9's lossless settled-closure harvest into tasks/settled_records.md is the lever that actually lowers the floor, and needs its own fresh-census QUALITY slot.
"""
r"""CYCLE 4276 RUN (this file): cloned BY NAME from bin/_trim4260q.py (newest per `ls -t bin/_trim*q*.py`), CYCLE changed only per STANDING c3280. Run because `check-doc-size` at c4276's fresh preflight read TRIM DUE on tasks/queue.md at 227.6KB / 48 pooled-or-not CLOSED blocks -- the largest this file has ever been read at, and only ~28KB under the 256KB Read cap, so this is the cap-safety rotation, not just the trim line. c4276's own block was prepended by an inline python heredoc FIRST (not a `_prependNNNN.py` clone), as the newest-block assert below requires; c4276 also CLOSED no queue ITEM, but it did advance `NEW c4269a` (8th Actor fixed) and the rotation precondition in this script is about the newest-block assert, not about item closures. NOTE for whoever clones this next: the ~205KB FLOOR remains the binding constraint -- rotation buys ~2 cycles at the measured +5,440 B/cycle, and the only lever that actually moves the floor is the LOSSLESS harvest of settled one-off `[x]` ITEM closures into tasks/settled_records.md (`NEW c4160a`, worked examples in bin/_retire*q.py). Spend a QUALITY slot on THAT, not on another rotation. Everything under this paragraph is the INHERITED docstring of the template and describes earlier cycles, not this one; the guard history in it is what matters and is unchanged.
"""
r"""CYCLE 4228 RUN (this file): cloned BY NAME from bin/_trim4219q.py (newest per `ls -la bin/_trim*q*.py`), CYCLE changed only per STANDING c3280. Run because `check-doc-size` at c4228's fresh preflight had tasks/queue.md TRIM DUE at 203.2KB / 853 lines with ~4 cycles of headroom (projected 331KB at next look), floor 190.1KB (not rotatable) + 13.1KB rotatable above floor-3 -- so a floor-3 rotation alone lands ~190KB and clears the trim line, no compression pass in this cycle. c4228's own block was prepended by bin/_prepend4228.py FIRST, as the newest-block assert below requires. NOTE for whoever clones this next: the 190.1KB FLOOR is now the binding constraint, not the rotatable remainder -- rotation buys only ~2 cycles at the measured +5,440 B/cycle growth. Everything under this paragraph is the INHERITED docstring of the template and describes earlier cycles, not this one; the guard history in it is what matters and is unchanged.
"""
r"""CYCLE 4164 RUN (this file): cloned BY NAME from bin/_trim4160q.py (newest per `ls -la bin/_trim*q*.py`), CYCLE changed only per STANDING c3280. Run because `check-doc-size` at c4164's fresh read had tasks/queue.md TRIM DUE at 220.1KB / 850 lines with ~1 cycle of headroom, floor 200.9KB (not rotatable) + 16.6KB rotatable above floor-3 -- so a floor-3 rotation alone clears the 225KB line and lands ~201KB, no compression pass needed. c4164's own block was prepended by bin/_prepend4164.py FIRST, as the newest-block assert below requires. Everything under this paragraph is the INHERITED docstring of the template and describes earlier cycles, not this one; the guard history in it is what matters and is unchanged.

Cycle 4124 tasks/queue.md floor-3 rotation. Cloned BY NAME from bin/_trim4123q.py (newest per `ls -la bin/_trim*q*.py`), CYCLE changed only (STANDING c3280). Run because check-doc-size said TRIM DUE at 219.5KB with ~1 cycle of headroom; this cycle's own `bin/_compress4124q.py` pass first cut the non-rotatable FLOOR 214.2KB -> 212.5KB (compressing `NEW c3488`, the `up.cheap_legs` rollout item), and this rotation then clears the rotatable remainder above floor-3. Census RE-DERIVED fresh by the script, as always -- the 212.5KB floor figure above is read from the post-compression check-doc-size run, not forwarded from c4123.

HEAD REGEX FIX (c4119): c4116 found that the HEAD regex never matched the
`CLOSED cNNNN (was `NEW cMMMMa`) -- SLOT slot` head form used by c4107/c4108/
c4109 (an item closed in place keeps its original NEW-id lineage in the
head), so those 3 blocks were permanently unpooled and would never rotate on
any future clone -- confirmed live via
`grep -noE "^- \[x\] \*\*CLOSED c[0-9]+ \(was [^)]*\) -- [A-Za-z/]+ slot"`.
Added an optional `(was ...)` group between the cycle id and `--` so this
clone (and future ones) actually pools them.

WHY THIS VERSION EXISTS: `NEW c3902a` found that every `_trim38/39XXq.py`
clone since ~c3892 (when cycle reports became several paragraph lines
instead of one giant physical line) has rotated only a block's HEADER
line, not its full body -- `rotated_text = [lines[i] for i, _ in rot]`
keyed on the single matched header index. It already fired twice (c3895 on
c3892, c3899 on c3896/3895/3894/3893), orphaning 16,409B of headerless body
text live in the file; c3903 reunited those 5 orphans with their archived
stubs separately (see `state/STATUS.md` cycle-3903 entry), a one-time
repair, NOT something this script does.

THE FIX: for each pooled header at line index `i`, the block's span runs
from `i` up to (but not including) the next bare `---` line -- that is the
file's own block-separator convention (confirmed: every top-level CLOSED
block, old- or new-format, ends at the next bare `---`). Compute that span
BEFORE building `rotated_text`/`rot_idx`, so a multi-paragraph block is
archived whole, the same way a one-line block always was.

GUARD 3 FIX (c3963): resolution check only recognized `CLOSED cNNN`/`NEW cNNN\``
heads, not the `DONE cNNN (CLOSED by cMMMM...)` head form used when an item is
closed in-place by a later cycle's narrative (e.g. `c3840a` closed by `c3958`) --
added `DONE c<id>` as a third recognized resolution marker, live+archive.
Also inserted a `---` separator in queue.md between `CLOSED c3960`'s prose and
the nested `NEW c3960a` open bullet that directly followed it with no blank-line
separator: GUARD 2 correctly caught that the un-separated bullet was being swept
into c3960's rotated span, which would have silently deleted a live OPEN item.

Cloned BY NAME from `bin/_trim3957q.py` (same pool regex, same floor-3
rule, same guards 1-3) -- only the span computation changed.

CENSUS RE-DERIVED FRESH (STANDING c3280 lesson 1: never forward a count).
"""
import re, os, sys

LIVE = '/root/agent/tasks/queue.md'
ARCH = '/root/agent/tasks/queue_archive.md'
CYCLE = 4376
KEEP_NEWEST = 2  # + this cycle's own block = floor 3

HEAD = re.compile(
    r'^- \[x\] \*\*CLOSED c(\d+)(?: \([^)]*\))? (?:--|\u2014) '
    r'(?:BUILD|QUALITY|QUALITY/GROWTH|GROWTH/QUALITY|GROWTH|AUDIT|NORMAL|[Nn]ormal)(?:/build|/BUILD)? slot'
    r'|^- \[x\] \*\*CLOSED c(\d+) (?:--|\u2014) preflight:')

orig = open(LIVE).read()
lines = orig.split('\n')

pool = []  # (idx, cycle_id)
for i, ln in enumerate(lines):
    m = HEAD.match(ln)
    if m:
        pool.append((i, int(m.group(1) or m.group(3))))

print(f'pool: {len(pool)} cycle-report block(s): {[c for _, c in pool]}')
assert len(pool) >= 4, 'pool too small -- nothing to rotate, bail'

# GUARD 1: no item-closure head ("CLOSED c<item> by c<cycle>") in the pool.
for i, _ in pool:
    assert ' by c' not in lines[i][:80], f'GUARD 1: item-closure head in pool at line {i+1}'

# This cycle's own block must be present and must be the newest.
# DISTINCT-CYCLE FIX (c4122): a cycle that ALSO closes an item in-place
# (e.g. "CLOSED c4122 (was `NEW c4120a`) -- SLOT slot") contributes a SECOND
# header matching HEAD for the same cycle id, so de-duping via plain set()
# on the raw id list could collapse two distinct cycles' slots into one and
# rotate away a whole cycle that should still be kept live. Dedupe to
# DISTINCT ids first, then take the newest KEEP_NEWEST+1 of those.
ids = sorted(set(c for _, c in pool), reverse=True)
assert ids[0] == CYCLE, f'GUARD: newest pooled block is c{ids[0]}, expected c{CYCLE} -- prepend first'
keep_ids = set(ids[:1 + KEEP_NEWEST])
rot = [(i, c) for i, c in pool if c not in keep_ids]
print(f'keep: {sorted(keep_ids, reverse=True)}')
print(f'rotate: {[c for _, c in rot]}')
assert rot, 'nothing to rotate'

# SPAN FIX: each rotated block runs from its header line to (not including)
# whichever comes first: the next bare '---' line, or the next pool head
# (kept or rotated) -- most top-level blocks are '---'-separated, but a few
# pairs in this file abut with no separator at all, so relying on '---'
# alone can walk a span straight through a neighboring block's header.
spans = []  # (start, end_exclusive, cycle_id)
pool_idx_sorted = sorted(idx for idx, _ in pool)
for i, c in rot:
    next_pool_idx = next((p for p in pool_idx_sorted if p > i), len(lines))
    end = i + 1
    while end < next_pool_idx and lines[end].strip() != '---':
        end += 1
    spans.append((i, end, c))
    print(f'  c{c}: lines {i+1}-{end} ({end-i} lines, header to line before --- or next block)')

rot_idx = set()
for s, e, c in spans:
    rot_idx.update(range(s, e))

# GUARD 2: a rotated SPAN cannot carry a nested open sub-bullet anywhere in
# it. Anchor to line-start (real list syntax), not a bare substring search --
# body prose can legitimately quote "- [ ] **NEW note (cNNNN" in backticks
# to describe the header FORM itself, which is not an actual open item.
OPEN_BULLET = re.compile(r'^\s*- \[ \] ')
for s, e, c in spans:
    for i in range(s, e):
        assert not OPEN_BULLET.match(lines[i]), f'GUARD 2: nested open item inside rotated c{c} at line {i+1}'

rotated_text = ['\n'.join(lines[s:e]) for s, e, _ in spans]

# Build the new live file: drop the rotated lines, then collapse any separator
# run that the removal left behind (---/blank sequences) down to one.
new_lines = [ln for i, ln in enumerate(lines) if i not in rot_idx]
out = []
for ln in new_lines:
    if ln.strip() == '---':
        # SEPARATOR-COLLAPSE FIX (c3960): compare against the last NON-BLANK
        # line emitted, not `out[-1]`. Removing a block leaves '---', blank,
        # '---' behind, so `out[-1]` is the blank and the old condition never
        # fired -- every rotation since this template was written leaked one
        # orphan '---' per rotated block (measured: 49 such lines had piled up
        # in 6 runs by c3959, in a file whose size is itself a tracked budget).
        last_sig = next((x for x in reversed(out) if x.strip() != ''), None)
        if last_sig is not None and last_sig.strip() == '---':
            continue  # two separators with only blanks between -> keep one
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
rotated_blob = '\n'.join(rotated_text)
mentioned = set(re.findall(r'NEW c(\d+[a-z]?)', rotated_blob))
prior_arch = open(ARCH).read() if os.path.exists(ARCH) else ''
SETTLED = '/root/agent/tasks/settled_records.md'
prior_settled = open(SETTLED).read() if os.path.exists(SETTLED) else ''
unresolved = []
for mid in sorted(mentioned):
    live_open = re.search(r'^- \[ \] \*\*NEW c' + re.escape(mid) + r'\b', new_live, re.M)
    # SELF-CONTAINED FIX (c3969): a backtick-quoted "NEW c<id>`" or a
    # CLOSED/DONE marker for <id> found anywhere WITHIN the rotated blob
    # itself also counts -- the mention and its own resolution narrative
    # travel to the archive together in the same span, so nothing is
    # orphaned even though neither half lands in new_live/prior_arch.
    # (Measured live: c3884a/c3892a/c3902a/c3948a are each resolved only
    # by in-place prose inside the very cycle block that mentions them --
    # e.g. c3898's own paragraph says "ran the `NEW c3884a` fleet screen
    # ... No defect found" -- never via a separate "CLOSED c<id>" header.)
    closed = ('CLOSED c' + mid) in new_live or ('CLOSED c' + mid) in prior_arch \
             or ('DONE c' + mid) in new_live or ('DONE c' + mid) in prior_arch \
             or ('NEW c' + mid + '`') in new_live \
             or ('c' + mid) in prior_settled \
             or ('CLOSED c' + mid) in rotated_blob \
             or ('DONE c' + mid) in rotated_blob \
             or ('NEW c' + mid + '`') in rotated_blob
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
