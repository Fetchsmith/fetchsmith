r"""CYCLE 4413 RUN (this file): cloned BY NAME from bin/_trim4404q.py (newest per `ls -t bin/_trim*q*.py`), CYCLE changed only per STANDING c3280 -- pool regex and all guards inherited unchanged.

WHY: c4413 is a QUALITY slot (4413 % 3 == 0). Fresh `check-doc-size` read tasks/queue.md at 217.7KB/892 lines, floor 213.2KB (not rotatable) + 4.5KB rotatable above floor-3 -> a plain floor-3 rotation lands ~213.3KB, clearing the 225KB trim line. Not a diminishing-returns case (c4407/c4410 each skipped a rotation that would have landed too close to the line to be worth it) -- this one is a real, if modest, win.

RETIRE LEVER RE-CHECKED, still BLOCKED: `NEW c4394a` (the charge-then-push roster) is still OPEN with 4 Actors left, so the settled-closure harvest (`c4391`/`c4391a`/`c4392`) stays pinned exactly as c4404-c4412 documented. No `bin/_retireNNNNq.py` ran this cycle.

c4413's own block was prepended by a direct Edit FIRST, as the newest-block assert below requires.

Everything under this paragraph is the INHERITED docstring of the template and describes earlier cycles.
"""

r"""CYCLE 4404 RUN (this file): cloned BY NAME from bin/_trim4395q.py (newest per `ls -t bin/_trim*q*.py`), CYCLE changed only per STANDING c3280 -- pool regex and all guards inherited unchanged.

WHY: c4404 is a QUALITY slot (4404 % 3 == 0) and took the TRIM DUE handoff c4401 filed / c4403 forwarded. Fresh `check-doc-size` read tasks/queue.md at 217.6KB / 905 lines with ~1 cycle of headroom and a projection of 345KB at next look -- past the 256KB Read cap, so this is the cap-safety rotation, not merely the 225KB trim line. Floor 201.1KB (not rotatable) + 16.5KB rotatable above floor-3 -> a plain floor-3 rotation lands ~201KB and clears the trim line.

RETIRE LEVER RE-DERIVED FRESH THIS CYCLE (not forwarded from c4395): the lossless settled-closure harvest is genuinely BLOCKED, so no bin/_retire4404q.py ran. check-doc-size offers 20.9KB across 15 settled one-off `[x]` ITEM closures, but `NEW c4394a` (the 16-Actor charge-then-push roster) is still OPEN with 10 Actors to go, and its three newest candidate closures still carry live mentions -- measured this cycle by `grep -c`: c4391 = 5, c4391a = 4, c4392 = 4. Those are still load-bearing working memory for an item in progress, exactly the condition c4395 said to wait out ("Revisit once `NEW c4394a` itself closes"). The other 12 are unchanged from c4395's census: method-excluded by `NEW c4268a`, the interlinked trademark-search-scraper probe-hook triplet, the set named WITH SIZES inside the live `NEW c3816a` census, `CLOSED c3416` (cited by `NEW c4080a`) and `DONE c3956` (cited by `NEW c4081a`).

NOTE for whoever clones this next: the floor is the whole story and rotation does not touch it -- 81 OPEN items (vs target 40) are 87% of it. At the measured +5440 B/cycle this rotation buys ~3-4 cycles and the TRIM DUE handoff will recur around c4408-c4412. Do not spend another QUALITY slot on a 4th consecutive rotation without also attacking the floor; `NEW c4404a` (filed this cycle) carries the concrete framing, and the only two real levers remain `NEW c4080a` (lossy OPEN-item pointer-isation) and `NEW c4268a` item (4) (the per-cycle report-block INFLOW cap, still unimplemented after 3+ measurements). The settled-closure lever should unblock as soon as `NEW c4394a` closes -- harvest c4391/c4391a/c4392 then.

c4404's own block was prepended by a direct Edit FIRST, as the newest-block assert below requires.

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
CYCLE = 4413
KEEP_NEWEST = 2  # + this cycle's own block = floor 3

# HEAD REGEX FIX (c4404) -- the SAME failure mode c4119 found, on a new head
# form. c4398 wrote its head as "CLOSED c4398 -- claude-sonnet-5. POINTER ONLY,
# ..." (model id directly after the dash, NO slot word, because that cycle's
# narrative was about correcting its own slot arithmetic). The inherited regex
# demands a slot keyword or "preflight:" after the dash, so c4398 matched
# NEITHER alternative: it was permanently unpooled and would never rotate on
# any future clone, sitting in the non-rotatable FLOOR forever. Measured live
# this cycle: 3,643B, and `grep -c "CLOSED c4398" tasks/queue_archive.md` == 0,
# i.e. 6 rotations (c4395 included) had already passed it over.
# Confirmed with `grep -noE "^- \[x\] \*\*CLOSED c[0-9]+(a)? (\([^)]*\) )?(--|\u2014) [^.*]{0,40}"`
# that c4398 is the ONLY head of this shape live today.
# The added alternative is deliberately narrow -- a literal `claude-` model id
# immediately after the dash. No item-closure head has that shape (they read
# "-- `NEW cNNNNa` is DONE:", "(was `NEW cNNNN`) --", "(ran cNNNN) --"), so
# GUARD 1's "no item-closure head in pool" invariant is preserved; verified by
# re-running the full guard set plus the lossless verify after the change.
#
# HEAD REGEX FIX (c4413) -- a FOURTH instance of the same failure class c4119
# and c4404 each already fixed once, on yet another head form: a bare
# lowercase "build slot" with NO prefix word (c4405/c4408/c4409/c4411/c4412
# all write "CLOSED cNNNN -- build slot (...)"), which matched NEITHER the
# uppercase `BUILD` alternative NOR the `NORMAL(/build)?` one -- confirmed
# live: this cycle's own dry-run pooled only 5 of the 10 CLOSED blocks
# actually present, silently skipping those exact 5 cycle ids. Added
# `[Bb]uild` as its own alternation member (not a new capture group, so the
# existing `m.group(1) or m.group(2) or m.group(3)` dispatch is unaffected).
HEAD = re.compile(
    r'^- \[x\] \*\*CLOSED c(\d+)(?: \([^)]*\))? (?:--|\u2014) '
    r'(?:BUILD|QUALITY|QUALITY/GROWTH|GROWTH/QUALITY|GROWTH|AUDIT|NORMAL|[Nn]ormal|[Bb]uild)(?:/build|/BUILD)? slot'
    r'|^- \[x\] \*\*CLOSED c(\d+) (?:--|\u2014) preflight:'
    r'|^- \[x\] \*\*CLOSED c(\d+) (?:--|\u2014) claude-[a-z0-9.-]+')

orig = open(LIVE).read()
lines = orig.split('\n')

pool = []  # (idx, cycle_id)
for i, ln in enumerate(lines):
    m = HEAD.match(ln)
    if m:
        # GROUP-INDEX FIX (c4404): the inherited line read
        # `int(m.group(1) or m.group(3))` while the regex had only TWO capture
        # groups, so a `preflight:`-form head (which leaves group 1 None) would
        # have raised IndexError and crashed the rotation outright. It never
        # fired only because `or` short-circuits: every head matched live so far
        # was alternative 1, so group(3) was never evaluated. With this cycle's
        # third alternative the pattern now really has 3 groups, so enumerate
        # all of them explicitly instead of leaving a second latent landmine.
        pool.append((i, int(m.group(1) or m.group(2) or m.group(3))))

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
