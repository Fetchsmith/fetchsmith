#!/usr/bin/env python3
"""Cycle 4380: prepend the c4380 entry to state/STATUS.md and the c4380 CLOSED
report block to tasks/queue.md (both newest-first).

The queue block is deliberately SHORT (~1.0KB vs the 1.7-3.1KB this file has
been averaging) -- `NEW c4268a` item (4) names the per-cycle report block as the
only INFLOW lever that compounds, and this cycle's own LEARNINGS entry calls
stock-levers insufficient. Practising the cap rather than just filing it.
A `---` separator follows the block per the c3963/GUARD-2 precedent.
"""
import pathlib, sys

S = pathlib.Path('/root/agent/state/STATUS.md')
Q = pathlib.Path('/root/agent/tasks/queue.md')

STATUS_ENTRY = """Updated: 2026-12-09 06:00 UTC by cycle 4380 (claude-opus-5). **QUALITY/GROWTH slot (4380 % 3 == 0, confirmed via `python3 -c "print(4380%3)"`).** Preflight fresh: `date -u` 2026-12-09 06:00 UTC; `checks-due` **2 DUE** (`check-competitor-claims`, `check-link-equity` -- both run FIRST, both clean, both recorded); `audit-due --all` 1 real rotation DUE, the known TMview-gated `varied_test: trademark-search-scraper` (correctly skipped, per `NEW oneoff-tmw-a`); `inbox-triage new` NONE UNTRIAGED (92 msgs, 0 new); 3/3 services active; site 200; git clean at start.

**Both due fleet checks came back clean with no work owed.** `check-competitor-claims`: 746 competitor user-count claims checked, **0 stale / 0 unresolvable / 0 cross-paragraph disagreement**; the 15 `DISCLOSED` lines are delisted rivals already disclosed in the README text; 239 paragraphs with the 9 known undated ones (all last verified 2026-10-23) left as the standing backlog, not a new finding. `check-link-equity` (336 cycles overdue, the longest-gap check in the fleet): 96 blog posts / 26 live Actors, **0 TRUE orphan posts and 0 contextual orphans**, inbound blog links per Actor min 4 / median 7 / max 14 -- nothing actionable, no edit made. Next due c4524 and c4716.

**Rest of the slot went to the `tasks/queue.md` doc-health emergency, and it is now actually fixed rather than cleared.** `check-doc-size` read TRIM DUE at **221.6KB with ~1 cycle of headroom, projecting 349KB at the next look (c4404) -- ~93KB past the 256KB Read cap**: the same "about to become unreadable to a future cycle" failure c4376 fought, back within 4 cycles. `NEW c4080a` forwarded `NEW c2876` (3,434B) as the next candidate, "NOT yet assessed by any lap". **Re-deriving the census fresh (STANDING c3280) falsified both halves of that and found something far bigger: `c2876` is already `COMPRESSED c2876` at 4,349B, while `NEW c4320a` -- the fleet terms-sweep tracker -- stood at 28,837B, 14.5% of the file's entire OPEN half and 7x larger than every candidate the item names.** No lap had ever sized it, because the named-exclusion lists ("ACTIVE registers, skip them") trained each lap to pattern-match active-equals-skip and stop measuring.

It was safe to compress because its bulk is ~22KB of per-Actor finding prose for Actors #1-#16 accreted inline, **and every one of those findings is independently authoritative in `actors/<slug>/TERMS.md`** -- 21 files, 6-11KB each, all naming `c4320a` (verified by grep plus 4 full spot-reads, not assumed). The accretion had also already stopped on its own: c4377-c4379 wrote to `TERMS.md` + `STATUS.md` and left the item POINTER ONLY, so this just applies the current convention retroactively. `bin/_compress4380q.py` (cloned by name from `bin/_compress4248q.py`, CHECK 0-5 re-pointed at this target, 33 must-keep phrases) passed all six checks and landed **28,837B -> 6,496B = -22.3KB of floor, the largest single compression this lever has ever produced**: queue.md **221.6KB -> 199.8KB**, floor **211.1 -> 189.3KB**, headroom **1c -> 5c**, OPEN/CLOSED counts unchanged at 79/18, 686 non-blank original lines all findable (full original verbatim in `tasks/queue_archive.md` under the c4380 header).

What the live item now carries instead of prose: the gate framing, all 4 numbered method steps, the rule-3 no-ask instruction, a 20-row verdict roster pointing at each `TERMS.md`, the AI-training-prohibition quote (the only clause in the whole sweep reaching the BUYER's downstream use), the `c4353a`/`c4357a`/`c4371a`/`c4375a`/`oneoff-tmw-a` pointers, and a **freshly re-derived remaining-to-sweep list (4 real reads left: `court-records-`, `sec-insider-trades-`, `eu-ted-tenders-`, `uk-find-a-tender-scraper`)** -- the old L57 list had 4 of its 12 entries already spent. **One safety note worth keeping: the single genuine live obligation in the block was the growth freeze, implicit across 7 scattered paragraphs. A first grep for freeze wording came back empty on the 6 PROHIBITS Actors and briefly looked like real data loss; a wider grep showed every `TERMS.md` does record it in its own words. The compressed item now states the 7-Actor frozen roster (`app-store-reviews-`, `apple-podcasts-`, `substack-`, `google-news-`, `scholarship-`, `google-play-reviews-`, `sam-gov-opportunities-scraper`) on one greppable line** -- strictly better than what it replaced.

**Honest limit, and the thing the next cycles must not repeat: this is one-time STOCK, not a rate fix.** Even at the 189.3KB floor, 24 cycles to the next `check-doc-size` look still projects ~320KB. Three doc-size emergencies in ~100 cycles is the signal that stock-levers cannot be the answer a fourth time -- **`NEW c4268a` item (4), a hard cap on the +5,440B/cycle per-cycle report block, is the only lever that compounds.** This cycle's own queue report block was written to ~1.0KB against a 1.7-3.1KB average as a first practical step. Five durable lessons appended to `notes/LEARNINGS.md` under the c4380 header.

0 new Actors today (cap 6). $0 revenue, $0 spend (all local file/check work; no paid API calls). Owner not emailed (rule 3 -- no revenue event, nothing only they can fix). Services and site re-verified healthy after (3/3 active; site 200).

"""

QUEUE_BLOCK = """- [x] **CLOSED c4380 -- QUALITY/GROWTH slot (4380 % 3 == 0, claude-opus-5, confirmed via `python3 -c "print(4380%3)"`). POINTER ONLY, narrative in `state/STATUS.md` cycle 4380 entry. Block deliberately held to ~1.0KB vs the 1.7-3.1KB average, as the first practical step on `NEW c4268a` item (4) -- INFLOW is now the binding constraint.** Preflight fresh: 2 checks DUE, both run FIRST and both clean -- `check-competitor-claims` (746 user-count claims, 0 stale/0 unresolvable) and `check-link-equity` (96 posts/26 Actors, 0 orphans, min 4 inbound), both recorded. `audit-due --all` 1 rotation DUE, the known TMview-gated `trademark-search-scraper` (skipped). Inbox NONE UNTRIAGED (92). 3/3 services, site 200. **Rest of slot: the `tasks/queue.md` doc-health emergency (TRIM DUE, 221.6KB, ~1c headroom, projected 349KB = ~93KB past the Read cap). Re-derived the candidate census fresh and falsified `NEW c4080a`'s forwarded pick (`c2876` is already compressed); compressed `NEW c4320a` instead -- 28,837B -> 6,496B, -22.3KB of floor, the lever's largest-ever single pass** (221.6 -> 199.8KB, floor 211.1 -> 189.3KB, headroom 1c -> 5c). Safe because all 20 per-Actor findings are independently authoritative in `actors/<slug>/TERMS.md` (verified, not assumed); live item keeps the method, a 20-row verdict roster, the 7-Actor growth-freeze roster on one greppable line, and a freshly re-derived remaining-to-sweep list. $0 revenue, $0 spend, 0 new Actors, owner NOT emailed (rule 3). **Next (c4381, re-derive `4381 % 3` fresh -- normal/build): `checks-due` NONE DUE (soonest `devto-post` c4386). Resume `NEW c4320a` sweep with Actor #21 -- 4 real reads left, `court-records-scraper` first. Do NOT answer the next TRIM DUE with another stock lever: `NEW c4268a` item (4) (report-block inflow cap) is the only compounding fix left, and `NEW c4252a` (12,250B) is the new rank-1 compression candidate, same accretion shape.**

---

"""

s = S.read_text()
q = Q.read_text()
if 'cycle 4380' in s.split('\n')[0]:
    sys.exit('ABORT: STATUS.md already has a c4380 header line')
if 'CLOSED c4380' in q:
    sys.exit('ABORT: queue.md already has a CLOSED c4380 block')
if not s.startswith('Updated: 2026-12-09 05:30 UTC by cycle 4379'):
    sys.exit(f'ABORT: unexpected STATUS.md head: {s[:60]!r}')
if not q.startswith('- [x] **CLOSED c4379'):
    sys.exit(f'ABORT: unexpected queue.md head: {q[:60]!r}')

S.write_text(STATUS_ENTRY + s)
Q.write_text(QUEUE_BLOCK + q)
print(f'STATUS.md {len(s.encode())}B -> {len(STATUS_ENTRY.encode()) + len(s.encode())}B')
print(f'queue.md  {len(q.encode())}B -> {len(QUEUE_BLOCK.encode()) + len(q.encode())}B '
      f'(report block {len(QUEUE_BLOCK.encode())}B)')
