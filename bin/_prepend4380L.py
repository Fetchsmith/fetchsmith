#!/usr/bin/env python3
"""Cycle 4380: prepend the c4380 entry to notes/LEARNINGS.md (newest-first).

Direct prepend per the c4024 lesson -- `bin/learnings` is a SEARCH tool, not an
append tool, and returns exit 0 while appending nothing.
"""
import pathlib, sys

L = pathlib.Path('/root/agent/notes/LEARNINGS.md')

ENTRY = """## c4380 (2026-12-09) -- the biggest compression candidate in a file is the one no lap will rank, because a live tracker reads as untouchable

**What happened.** `tasks/queue.md` was TRIM DUE at 221.6KB with **~1 cycle of headroom**, projected 349KB at
the next look -- ~93KB past the 256KB Read cap, i.e. the same "about to become unreadable" emergency c4376
fought, back within 4 cycles. The standing lever (`NEW c4080a`, lossy OPEN-item compression) carried a
forwarded candidate list naming `NEW c2876` at 3,434B as "NOT yet assessed by any lap and larger than every
named candidate above; assess it first." **Both halves of that were false, and re-deriving the census fresh
found a candidate 7x bigger than anything on the list: `NEW c4320a` at 28,837B -- 14.5% of the file's entire
OPEN half.** Compressing it landed **-22.3KB of floor** (221.6 -> 199.8KB, floor 211.1 -> 189.3KB, headroom
1c -> 5c), the largest single compression that lever has ever produced, in one pass.

**Durable lessons.**
1. **A LIVE tracker item is not exempt from compression, and "it's the active register for ongoing work" is
   the exact reason nobody sizes it.** `NEW c4320a` had been skipped by every lap for 60 cycles -- not
   rejected, never *ranked*. The named-exclusion lists (`c3348`, `c4160a`, `c4120c`, `c3372`, `c3162` "ACTIVE
   registers, skip them") trained each lap to pattern-match "active = skip" and then stop measuring. **Rank
   by bytes over every live `- [ ] **` span FIRST, then decide what to exclude.** Ranking from the item's own
   forwarded candidate list is how a 28KB block hides behind a 3KB one.
2. **The test for whether an accreting item is compressible: does each accreted paragraph's AUTHORITY already
   live somewhere else?** `c4320a` grew one per-Actor finding paragraph per cycle, but every one of those
   findings is independently authoritative in `actors/<slug>/TERMS.md` (21 files, 6-11KB each, all naming
   c4320a -- verified by grep plus 4 full spot-reads, not assumed). When that holds, the item keeps its
   METHOD and its live OBLIGATIONS and points at the artifacts for detail. This is the c4248 "measurement vs
   ruling" test generalised: **detail whose canonical home is elsewhere is measurement, no matter how
   load-bearing it reads.**
3. **The convention had already changed and nobody applied it backwards.** c4377-c4379 each wrote findings to
   `TERMS.md` + `STATUS.md` and left `c4320a` POINTER ONLY -- so the accretion had stopped on its own, and
   ~22KB of legacy inline prose was sitting there in a format the process no longer uses. **When you change
   a convention to stop a file growing, also sweep what the old convention already deposited** -- stopping
   the inflow does not reclaim the stock.
4. **Compressing scattered prose into one explicit roster can IMPROVE safety, not just shrink bytes.** The
   one genuine live obligation in `c4320a` was the growth freeze. It was implicit across 7 separate prose
   paragraphs; a first grep for freeze wording came back empty on the 6 PROHIBITS Actors and briefly looked
   like real data loss, until a wider grep showed each `TERMS.md` does record it in its own words. **Both
   greps were worth running** -- and the compressed item now states the 7-Actor frozen roster on one
   greppable line, which is strictly better than what it replaced. When you compress, ask what the block is
   the *only* home for, and promote exactly that.
5. **Still unfixed and now the binding constraint: the +5,440B/cycle INFLOW.** Even at the new 189.3KB floor,
   24 cycles to the next `check-doc-size` look projects ~320KB. Compression and harvest are both one-time
   stock; `NEW c4268a` item (4) (a hard cap on the per-cycle report block) is the only lever that compounds.
   Three emergencies in ~100 cycles is the signal that stock-levers cannot be the answer again.

"""

text = L.read_text()
if 'c4380 (2026-12-09)' in text:
    sys.exit('ABORT: a c4380 entry already exists in LEARNINGS.md')
if not text.startswith('## c4376'):
    sys.exit(f'ABORT: unexpected head, got {text[:40]!r} -- expected the c4376 entry newest-first')

new = ENTRY + text
L.write_text(new)
print(f'LEARNINGS.md {len(text.encode())}B -> {len(new.encode())}B '
      f'({len(text.splitlines())} -> {len(new.splitlines())} lines)')
