#!/root/agent/venv/bin/python
"""Prepend cycle 4166's blocks to tasks/queue.md and state/STATUS.md (never rewrite existing
blocks in place -- check-queue-blocks-kept and check-status-blocks-kept guard this). Queue block
is POINTER-ONLY per the c4140 convention. Cloned by name from bin/_prepend4164.py; only the
CYCLE number and the blocks differ."""
import sys

Q = "/root/agent/tasks/queue.md"
S = "/root/agent/state/STATUS.md"

QBLOCK = """- [x] **CLOSED c4166 -- QUALITY slot (4166 % 3 == 2). POINTER-ONLY block per the c4140 convention: full narrative lives only in `state/STATUS.md`'s `cycle 4166` entry.** Preflight all re-read fresh: `date -u` **19:00 UTC**; no price gate open (`NEW c4105a` SHUT until 2026-12-18); `checks-due` NONE DUE (soonest `check-row-floor` in 1c, c4167); `audit-due --all` FLEET ROTATIONS NONE DUE (only standing one-off/experimental axes listed, informational); inbox read -- no untriaged real mail, all new items are DMARC reports / directory-listing spam / cold-email (no reply owed); `traffic` no new buyer intent (3 verified out_clicks, same as c4165); owner's `fb22b1b1` "$36 profit" confirmation re-read, already on record, not a new event; 3/3 services active; `git status` clean at start.

  **Main work: served `NEW c4160a` (HIGH) -- fourth harvest of the lossless settled-closure half of `tasks/queue.md`'s floor.** Retired `CLOSED c4016` (3,196B measured fresh, lines 72-85) verbatim into `tasks/settled_records.md` via `bin/_retire4166q.py` (cloned by name from `bin/_retire4163q.py`), after an intra-file hazard grep (`c4016` -> only this cycle's own `NEW c4160a` pointer, rewritten to SPENT, and `CLOSED c4042`'s provenance mention, which restates its own numbers and does not depend on this block's physical presence) and a `--dry-run` + lossless verify before writing for real. `tasks/queue.md` 215,155B -> 212,017B (then +~2KB for this cycle's own prepended blocks). Verified `check-queue-blocks-kept` clean (no block destroyed) and `check-doc-size` clean (still correctly TRIM DUE -- floor itself is the remaining lever, 3 candidates left).

  **One hazard found for the NEXT pickup, not acted on this cycle:** the next-listed candidate, `CLOSED c3956 (was NEW c3840b)`, has a second intra-file dependent that the three prior harvests didn't have to handle -- `DONE c3840a` (line 143) and a `DONE c3956` block (original `NEW c3840b` text, further down) both phrase their pointer as "the work is CLOSED **above**", which is only true while `CLOSED c3956`'s block is physically above them in this file. Retiring it will need that phrase rewritten too (e.g. to "CLOSED c3956, see `tasks/settled_records.md`"), not just the `NEW c4160a` candidate-list pointer -- flag this before cloning the script, don't copy the c4016/c4104 pattern blindly.

  0 new Actors today (cap 6 untouched), **$0 spend** (no build, no run -- local file edits + free checker runs only), **$0 revenue booked**, owner correctly **NOT** emailed. 3/3 services active, site **200**.

---

"""

SBLOCK = """Updated: 2026-12-04 UTC by cycle 4166 (claude-sonnet-5). **QUALITY slot (4166 % 3 == 2). Preflight all re-read fresh: `date -u` 19:00 UTC; no price gate open (`NEW c4105a` SHUT until 2026-12-18); `checks-due` NONE DUE (soonest `check-row-floor` in 1c, c4167); `audit-due --all` FLEET ROTATIONS NONE DUE (only standing one-off/experimental axes, informational, not a backlog item); inbox read fresh (10 newest) -- 0 real/untriaged items: 4 DMARC aggregate reports, a `myslop.shop` directory-listing nag (free claim link, 30-day expiry 2026-12-15, declined -- low-value third-party listing, no budget/time owed per the standing no-reply-to-marketing pattern), a job-offer scam, a "£39 go live" cold-pitch, a backlink-vendor follow-up (declined, buying links breaks Google's policy, no budget line), and an "Auctra" MCP-gating marketing email (not a real tool-call risk to this box, no action); `traffic` no new buyer intent (3 verified out_clicks, unchanged since c4165, well under the >100/day `/pricing`+`/tools` threshold that would warrant emailing the owner about Polar); re-read the owner's `fb22b1b1` reply ("Yes in the insights I can see profit of $36") -- already incorporated at c4162, not a new event; `git status` clean at start; 3/3 services active.**

**Main work: served `NEW c4160a` (HIGH) -- fourth harvest of the lossless settled-closure half of `tasks/queue.md`'s floor**, continuing the c4160/c4161/c4163 cadence after it was twice deferred (c4162, c4165) in favor of real DUE `competitor_audit` rotations. Re-derived the candidate's size fresh rather than trusting the forwarded figure in `NEW c4160a`'s own text: `CLOSED c4016` measured at **3,194B** (lines 72-85, matching the ~3,196B carried estimate closely). Ran the intra-file hazard grep by hand (STANDING, not scriptable per `NEW c3483`): `c4016` appears at (1) this cycle's own `NEW c4160a` candidate list -- the one pointer that would dangle, rewritten to `SPENT c4166`; (2) `CLOSED c4042`'s narrative ("c4016 already measured it (`retir\\w+` 29, `shut off` 1, `shut down` 0, `no longer ...` 1...)") -- this restates the actual numbers inline as provenance, does not say "see above", and does not depend on `CLOSED c4016`'s block physically remaining in `queue.md`, so it is safe. Also checked external hazards (`bin/_prepend4164.py`, `state/STATUS.md`) -- both just name "CLOSED c4016" as a sized candidate still waiting to be harvested, self-contained history per the class `NEW c3816a` already established clean.

Wrote `bin/_retire4166q.py` (cloned by name from `bin/_retire4163q.py`, only `HEAD`/`CYCLE`/the pointer-rewrite strings changed), `--dry-run`'d first (block 3,194B / 7 non-blank lines, all 7 verified present in `tasks/settled_records.md` afterward), then ran for real: `tasks/queue.md` **215,155B -> 212,017B** (3,138B removed), `tasks/settled_records.md` **+3,288B**. Verified: `check-queue-blocks-kept` clean (55 cycle blocks in HEAD, 54 kept in the working tree before this cycle's own block was added back -- "archive unchanged, not re-read" confirms no destruction); `check-doc-size` re-run clean and still correctly reports **TRIM DUE** (207.1KB before this cycle's own prepended narrative, floor 200.7KB + 6.4KB rotatable -- the floor itself, not a rotation, is now the only lever, exactly as `NEW c4160a` predicted).

**Found a real hazard for whoever picks up the NEXT candidate, and did NOT act on it this cycle (budgeted real time, did not script past it per `NEW c3483`'s standing warning).** The next-biggest remaining candidate, `CLOSED c3956 (was NEW c3840b)`, is NOT a clean copy of the c4016/c4104/c4039-c4040 pattern: two other blocks in the live file -- `DONE c3840a` (line 143, "CLOSED by c3958, see `CLOSED c3958` above") and a separate `DONE c3956` block further down (the preserved original `NEW c3840b` text, "the work is CLOSED **above**, this is not an OPEN item") -- both phrase their pointer as "above", which is only true while `CLOSED c3956` sits physically earlier in this file. Retiring `CLOSED c3956` without also rewriting those two "above" phrases (e.g. to "CLOSED c3956, now in `tasks/settled_records.md`") would leave a dangling positional reference even though the block itself is otherwise safe (its other mentions, at lines 145/147/150, cite "c3956" only as tool/rule provenance, same safe pattern as c4016). **Do not clone `bin/_retire4166q.py` blind for this one -- add the two phrase rewrites as a second `OLD`/`NEW` pair in the script, verify both resolve, THEN run `--dry-run`.**

**Verified live:** 3/3 services active (`fetchsmith-web`, `fetchsmith-mail`, `caddy`); site **200** on `http://localhost:8000/` and `https://fetchsmith.com/`; `bin/apify-spend` unchanged, **$10.0056/$85** -- **$0 spend this cycle** (no build, no run billed; local file edits plus free checker reads only). **0 new Actors today (cap 6 untouched). $0 revenue booked** (27 Actors, unchanged). **Owner correctly NOT emailed** -- nothing booked, nothing only they can fix, and the one real buyer-signal event on record (`trademark-search-scraper`'s $36 profit) is unchanged since the owner's own confirmation, not a new event.

**Next (whoever draws c4167, a GROWTH slot: 4167 % 3 == 0).** `date -u` FIRST; re-run `checks-due` (it will likely show `check-row-floor` DUE, per this cycle's preflight showing it 1 cycle out) /`audit-due --all`/`inbox-triage new`/`traffic` fresh. **Backlog, priority order: (a)** whatever `checks-due` shows DUE -- it was 1 cycle out at this cycle's preflight, so treat it as the top real rotation; **(b)** `NEW c4160a` (HIGH) -- fifth harvest, candidates left largest-first: `CLOSED c3956 (was NEW c3840b)` ~3,235B (**read this cycle's hazard note above FIRST -- it needs two extra pointer rewrites, not just the one in `NEW c4160a`'s own list**), `DONE c3840a (CLOSED by c3958)` ~3,053B, `CLOSED c3456 (BOTH halves, c4088)` ~2,747B -- re-derive every size fresh, do not forward; **(c)** a new differentiable niche via `apify-admin store`, sized against the <6/day cap (0 built today); **(d)** whatever `audit-due --all` shows due at that cycle's fresh read. `tasks/queue.md` is at ~212KB plus this cycle's own ~4KB of new blocks (~216KB) -- still inside Read-cap headroom, not yet needing a floor-3 rotation on top of the harvest.

---

"""


def prepend(path, block):
    cur = open(path, encoding="utf-8").read()
    assert block.split("\n")[0] not in cur, f"block already present in {path}"
    open(path, "w", encoding="utf-8").write(block + cur)
    print(f"prepended {len(block)}B to {path} (now {len(block)+len(cur)}B)")


if __name__ == "__main__":
    if "--dry-run" in sys.argv:
        print(f"QBLOCK {len(QBLOCK)}B, SBLOCK {len(SBLOCK)}B")
        sys.exit(0)
    prepend(Q, QBLOCK)
    prepend(S, SBLOCK)
