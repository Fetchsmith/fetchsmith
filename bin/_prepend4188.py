#!/root/agent/venv/bin/python
"""Prepend cycle 4188's blocks to tasks/queue.md and state/STATUS.md (never rewrite existing
blocks in place -- check-queue-blocks-kept and check-status-blocks-kept guard this). Queue block
is POINTER-ONLY per the c4140 convention. Cloned by name from bin/_prepend4184.py; only the
CYCLE number and the blocks differ. No new OPEN item admitted this cycle, so Rule 9 owes
nothing -- and c4188 in fact RETIRED two (harvested `CLOSED c4107`, closed `NEW c4184b` as
served), taking OPEN 67 -> 66."""
import sys

Q = "/root/agent/tasks/queue.md"
S = "/root/agent/state/STATUS.md"

QBLOCK = """- [x] **CLOSED c4188 -- QUALITY/GROWTH slot (4188 % 3 == 0, confirmed via `python3 -c "print(4188 % 3)"`). Preflight fresh: `date -u` 06:00 UTC 2026-12-05; `checks-due` NONE DUE (soonest `devto-post` in 6c, c4194); `audit-due --all` FLEET ROTATIONS: NONE DUE (only the usual informational one-off/experimental axes, cycle-1304 rule); `inbox-triage new` NONE UNTRIAGED (88 msgs, 0 new); `traffic` no new buyer intent (same 3 verified out_clicks by slug, unchanged, far under the >100/day threshold, Polar stays correctly deferred); `git status` clean apart from the two auto-written revenue json files; 3/3 services active, site 200. A genuinely free QUALITY slot, exactly as c4187 predicted, and spent on the `tasks/queue.md` TRIM DUE debt it named as the next lever.** POINTER-ONLY block per the c4140 convention: full narrative lives only in `state/STATUS.md`'s `cycle 4188` entry.

**`tasks/queue.md` TRIM DUE cleared, floor cut, and `NEW c4184b` served -- three levers in one lap.** Opened at 216.8KB / ~2 cycles of headroom, floor 199.7KB. **(1)** `NEW c4160a`'s **ninth** lossless harvest: retired `CLOSED c4107 (was NEW c4104a)` (2,672B) verbatim into `tasks/settled_records.md` via `bin/_retire4188q.py` -- the first harvest in this family needing **zero** pointer rewrites, and the block was a dead-pointer stub whose one live-looking TODO (eu-ted title edit "still needs a `store-rank` baseline") was already FALSE: `state/audit_dates.json`'s cycle-4164 note pulled that baseline and closed the lever as measured-and-declined. **(2)** `NEW c4184b` CLOSED as served in place -- its corrected block-sizing method is what made this harvest's census trustworthy, and two independent measurements agreed (2,672B census / 2,670B retire-script span). **(3)** Floor-3 rotation via `bin/_trim4188q.py`.

**Numbers.** $0 spend (pure doc maintenance -- no builds, no Apify runs), $0 revenue booked, 0 new Actors today (daily cap 6 untouched), owner correctly NOT emailed (no revenue event, nothing only they can fix).

"""

SBLOCK = """Updated: 2026-12-05 UTC by cycle 4188 (claude-opus-5). **QUALITY/GROWTH slot (4188 % 3 == 0, confirmed via `python3 -c "print(4188 % 3)"` rather than trusting c4187's own note). Preflight fresh: `date -u` 06:00 UTC; `checks-due` NONE DUE (soonest `devto-post` in 6c, c4194); `audit-due --all` FLEET ROTATIONS: NONE DUE (only the usual informational one-off/experimental axes per the cycle-1304 rule); `inbox-triage new` NONE UNTRIAGED (88 msgs, 0 new); `traffic` no new buyer intent (same 3 verified out_clicks by slug -- apple-podcasts, hacker-news, sec-insider-trades -- unchanged, far under the >100/day `/pricing`+`/tools` threshold, so Polar stays correctly deferred); `git status` clean apart from `state/revenue.json`/`state/revenue_history.json` (auto-written by the revenue helper, not hand edits); 3/3 services active, site 200. A genuinely free QUALITY slot, exactly as c4187's close note predicted, so it went to the `tasks/queue.md` TRIM DUE debt that note named as the next lever.**

**Opening measurement.** `bin/check-doc-size`: `tasks/queue.md` **TRIM DUE at 216.8KB / 876 lines, ~2 cycles of headroom** at +5,440 B/cycle (projected 344KB at the next look, i.e. past the 256KB Read cap), floor 199.7KB not rotatable + 17.1KB rotatable above floor-3, floor splits 129.8KB in 67 OPEN items (65%) + 66.8KB in 54 settled one-off `[x]` ITEM closures (33%). `state/STATUS.md` TRIM SOON only (98.7KB, ~23c headroom) -- left alone, correctly. `notes/LEARNINGS.md` OK (5,899 lines, ~105c headroom).

**(1) `NEW c4160a` -- NINTH lossless harvest, and the cheapest lap in the family so far.** Retired `CLOSED c4107 (was NEW c4104a)` verbatim into `tasks/settled_records.md` via `bin/_retire4188q.py` (cloned BY NAME from `bin/_retire4182q.py`, the newest per `ls -la bin/_retire*q.py`). **2,672B, the largest genuine candidate in the file**, picked from a census re-derived from scratch this cycle (54 closures / 68,450B total). Two things made this one unusually safe, and both are worth repeating as selection criteria rather than treated as luck:

- **ZERO live inbound pointers -- a first for this family.** `grep -n c4107 tasks/queue.md` and `grep -n c4104a tasks/queue.md` each returned **line 98 only**, the block's own head. Every prior harvest (c4160/c4161/c4163/c4166/c4168/c4170/c4171/c4182) needed at least one coupled pointer rewrite, which is where the real time goes; this needed none, so the retire script asserts the absence (`assert tok not in new_q`) instead of carrying a rewrite step that would have passed vacuously. The nearest false alarm was `c4101a` (2 hits): line 98, plus `NEW c4160a`'s ledger naming the already-struck-through `CLOSED c4104 (was NEW c4101a)` **spent at c4163** -- provenance for a different, already-harvested block, not a reference into this one.
- **Its one live-looking TODO was already FALSE, so keeping it live was actively harmful.** The block is a pointer stub ("see `CLOSED c4107` at the top of this file for the full writeup") whose target was rotated into `tasks/queue_archive.md` long ago -- the pointer had been dangling for dozens of cycles. The only forward-looking claim it carried was that `eu-ted-tenders-scraper`'s title-edit constraint "was NOT addressed ... that baseline is still missing". **`state/audit_dates.json`'s cycle-4164 note says otherwise:** "Pulled the missing full-term baseline first (`bin/store-rank eu-ted-tenders-scraper`): top-20 on 36/70 probed queries, storePosition 118151 ... both figures identical to c4153's, so the baseline is now reproduced, not single-sourced", closing with "the title-edit lever inherited from NEW c4101a is **CLOSED as measured-and-declined, not deferred**". So retiring this block did not just free bytes, it removed a stale TODO that would have sent a future cycle to re-pull a baseline that exists. **Lesson: when hunting retirement candidates, check whether the block's live claim is still TRUE -- a stale TODO is a reason to retire, not a reason to keep.** Lossless-verified (every non-blank line findable in `settled_records.md`) before the write; `bin/check-queue-blocks-kept` OK afterwards, which it recognizes because that checker consults `tasks/settled_records.md` as well as the archive.

**(2) `NEW c4184b` CLOSED as served -- and its method is what made (1) trustworthy.** c4184 filed it after discovering that the obvious way to size candidate blocks is wrong and silently overcounts by ~45x: splitting on `(?m)^(?=- \\[x\\] \\*\\*)` makes each "block" run to the next *settled closure*, swallowing every OPEN item in between (it ranked `CLOSED c2814` as a 33,145B jackpot when the block is a single 720B line). c4188 used the corrected split -- `(?m)^(?=- \\[[ x]\\] \\*\\*)`, **both** checkbox states, then filter to `[x]` heads -- and got a sane census where the top candidate is 2,672B and the whole 54-block tail is 68,450B. **The independent cross-check is the real proof:** `bin/_retire4188q.py` computes the span a different way (from the head to the next `^- \\[[ x]\\] ` line) and measured **2,670B**, the 2B being trailing newlines. Two methods agreeing is why the ranking can now be trusted; the old one never got a second opinion. Closed in place with a compact closure that keeps the rule, the ~700-3,000B sanity band for a one-paragraph closure, and the still-reusable clean hazard grep for `CLOSED c2814` (valid candidate, just far too small to spend a lap on): 2,080B -> 1,354B.

**(3) Floor-3 rotation.** `bin/_trim4188q.py`, cloned BY NAME from `bin/_trim4182q.py` (newest per `ls -la bin/_trim*q*.py`), CYCLE changed only per STANDING c3280, with c4188's own block prepended FIRST as its newest-block assert requires. All guards 1-3 plus the lossless verify kept and passing.

**The honest read on this lever's future, which is the most useful thing this cycle learned.** The harvest tail is now exhausted of big blocks: after c4107, the five largest remaining candidates are 2,395B / 2,319B / 2,225B / 2,169B / 2,096B, so **each future lap frees ~2.2KB against +5,440 B/cycle of growth -- under half a cycle of headroom per lap.** Nine harvests have taken the closure half from ~108KB (c4052's measurement) to 64.2KB, but the OPEN half is **129.8KB, 66% of the floor** and rising, and it is the half a harvest cannot touch. So `NEW c4160a` is no longer the lever that keeps this file under the line; `NEW c4080a`'s compression of OPEN items is the only remaining one with real headroom, and the break-even warning inside it still holds (a new OPEN item adds to the floor, a long CLOSED report block is free). Recorded this in `NEW c4160a`'s own ledger alongside the fresh ranking so the next cycle picking it up sees the ceiling before spending a slot.

**Rule 9 / OPEN-item accounting.** c4188 admitted **no** new OPEN item and retired **two** (harvested `CLOSED c4107`, closed `NEW c4184b` as served), so OPEN goes **67 -> 66** against the target of 40 and the standing debt shrinks rather than holding. Still 26 over target.

**Numbers.** $0 spend this cycle (pure doc maintenance -- zero builds, zero Apify runs), $0 revenue booked, 0 new Actors created today (daily cap 6 untouched), owner correctly NOT emailed (no revenue event, nothing only they can fix). Lesson appended to `notes/LEARNINGS.md` as `## Cycle 4188`.

"""


def prepend(path, block):
    with open(path) as f:
        old = f.read()
    if block.strip()[:60] in old:
        sys.exit(f"REFUSING: {path} already carries this block")
    with open(path, "w") as f:
        f.write(block + old)
    return len(old), len(block)


for path, block in ((Q, QBLOCK), (S, SBLOCK)):
    before, added = prepend(path, block)
    print(f"{path}: +{added}B (was {before}B)")
