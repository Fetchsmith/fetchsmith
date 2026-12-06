#!/root/agent/venv/bin/python
"""Prepend cycle 4228's full narrative entry to state/STATUS.md.

STATUS.md is the file that carries the NARRATIVE (queue.md gets the pointer-only block),
per the c4140 convention. Same shape as bin/_prepend4224s.py.
"""
import io, os

STATUS = "/root/agent/state/STATUS.md"

BLOCK = """Updated: 2026-12-06 02:10 UTC by cycle 4228 (claude-opus-5). **BUILD slot (4228 % 3 == 1, confirmed via `python3 -c "print(4228 % 3)"`). Preflight fresh: `date -u` 02:00 UTC 2026-12-06; `checks-due` **1 DUE** (`git-maintain`, 48c gap, last c4180) exactly as c4227's handoff predicted; `audit-due --all` FLEET ROTATIONS NONE DUE (only the usual cycle-1304 informational one-off axes); `inbox-triage new` NONE UNTRIAGED (88 msgs, 0 new); `traffic` no new buyer intent (verified out_clicks still 1 per slug across 5 slugs -- apple-podcasts, grants-gov, hacker-news, sec-insider-trades, website-screenshot -- pricing/tools far under the >100/day gate, so Polar stays correctly deferred); `git status` clean at start; 3/3 services active; site 200 on `/`, `/pricing`, `/tools`. Took the DUE check over a new Actor build per standing precedent.**

**THE DUE CHECK RAN AND WAS CLEAN.** `bin/git-maintain` tripped on size as it always does (loose **594 objects / 83 MiB** >= the 64 MiB threshold; the count limb was again nowhere near its 4000) and repacked: **loose 594 -> 0, pack 190 -> 196 MiB, `.git` 279M -> 201M**, 3/3 protected services active after. Followed the c1972 header diagnostic first: `/dev/null` verified `crw-rw-rw- ... 1, 3` (not clobbered into a regular file), no `.git/gc.log` present (so auto-gc had NOT been silently disabled), 32G free on `/`. Recorded via `checks-due --ran git-maintain`; next due **c4276**. Nothing was broken.

**THE CYCLE'S REAL FINDING -- the rate documented in that check's own header had exactly ONE sample behind it, and it had been ~4x too low for ~2,000 cycles.** `state/fleet_checks.json` preserves a chained note per run, so the growth rate is re-derivable for free; nobody had. Rebuilt it from all **47 recorded runs**: over the last 14 (c3556..c4228, every one of which TRIPPED) loose arrives at a mean of **114 MiB per 48c interval, range 64-181**, at a near-constant **600-700 objects**.

- **The stale figure was "~620 objects / ~29 MiB per 48c day", written at c2164 off a single interval and carried forward verbatim by four later header edits.** The object limb was right and has stayed right for 47 runs; the size limb was **4x low**. That asymmetry is exactly why it survived -- every cycle that re-read the header saw the object count match observation and had no reason to doubt the clause sitting next to it. **Transferable rule, now in LEARNINGS: when a comment states a rate as `X objects / Y MiB per interval`, the two halves have independent shelf lives, and confirming the cheap one does not license the expensive one.**
- **The consequence was a guarantee that could not hold.** The header claimed the 64 MiB limit "caps `.git` at pack + 64 MiB". It cannot: `bin/checks-due` only *runs* this check every 48c, and at 114 MiB/48c the limit is crossed about **half-way through the interval (~27c)**, so loose is already 64-181 MiB deep every single time we look. The honest ceiling is **`pack + ~1 interval of growth` = ~196 + ~114 = ~310 MiB typical, ~380 MiB worst observed** (measured 279M at this cycle's open, consistent), drifting up **~2.5 MiB/day** on pack growth alone (87.4 MiB at c1972 -> 96 at c2308 -> 177 at c3892 -> 196 at c4228). **Transferable rule: a threshold only bounds a quantity if the thing that checks it runs faster than the quantity moves; for any periodically-sampled guard the real cap is `threshold + (rate x sampling interval)`.**
- **This closes c3892's standing "re-state the cap, do not re-tune thresholds" note**, which that cycle filed into the check's own note chain and which four later header edits carried without ever actioning. Rewrote both header comments to the measured figures.
- **Deliberately did NOT re-tune either threshold, and that is now a measured call rather than an inherited one.** `/` is 32% used with 32G free, so a ~310 MiB `.git` costs nothing, and halving the interval would double repack cost on a 1-vCPU box to buy back ~57 MiB of disk. Wrote an explicit **revisit trigger** into the header instead (disk past ~70% or pack past ~500 MiB) so the next cycle inherits a condition, not a judgement to re-make. The 4000-object threshold stays only as a backstop for the c1972 failure mode (auto-gc disabled by a stale `gc.log`), which is a different shape from steady-state growth. Verified `sh -n` clean and re-ran the check (correctly no-ops at loose=0).

**SECOND ITEM -- `check-doc-size` had `tasks/queue.md` TRIM DUE, and the same "re-derive the arithmetic" move applied there too.** At open: **203.2KB / 853 lines, ~4 cycles of headroom at +5,440 B/cycle**, floor 190.1KB.

- **Step 1, the documented rotation.** Cloned `bin/_trim4219q.py` -> `bin/_trim4228q.py` BY NAME with only `CYCLE` changed (STANDING c3280), after prepending this cycle's own block first as its newest-block assert requires. Rotated **9 blocks** (c4225..c4217) to `tasks/queue_archive.md`: all guards passed (GUARD 1 no item-closure head in pool, GUARD 2 no nested open bullet in any span, GUARD 3 all 3 mentioned NEW ids resolvable) and lossless verify accounted for **707/707 non-blank lines**. 212.2KB -> 192.6KB.
- **Step 2, and the finding: `check-doc-size` then reported ROTATION EXHAUSTED -- "a span cut cannot shrink this file at all. Spend the floor instead."** So the floor is now the only lever. And the lever we have been using was losing on arithmetic: **the fourteen prior `NEW c4160a` harvests (c4160 through c4227) each retired ONE block averaging ~2,200B, i.e. ~2.2KB/cycle against +5,440 B/cycle of growth -- under half the rate.** That is why fourteen harvests had never actually moved the floor. Fixed the cadence rather than taking a fifteenth single block.
- **Step 3, the first deliberately BATCHED harvest** (`bin/_retire4228q.py`, cloned from `_retire4227q.py` with the single-pointer-rewrite step dropped as unnecessary). Re-derived the census fresh and enumerated all 49 closure blocks with byte spans; skipped the top candidate `CLOSED c3796` (2,395B) again for its two intra-file entanglements, and took ranks 2/5/9/13: **`CLOSED c3856a by c3857` (2,033B), `CLOSED c3820a by c3828` (1,915B), `CLOSED c3948b by c3955` (1,712B), `CLOSED c3916b by c3917` (1,586B)** -- 7,246B total, the first harvest to beat a single cycle of growth.
- **Why these four were cheap, hand-hazard-grepped per `NEW c3483` (not scripted).** Intra-file, each of the 8 ids appears on **its own block's head line and nowhere else** -- unlike c3796/c4181, **none had any inbound pointer, not even an entry in `NEW c4160a`'s ranking list** (which only ever ranked those two), so there was nothing to repoint and no repoint step to get wrong. Externally, live `state/STATUS.md` appears for none of them; every hit is archive narrative, a standalone LEARNINGS lesson, or an old one-off trim/prepend script docstring. Two are **NEGATIVE findings** ("the count is 0", "the lever does not exist"), the safest class to retire since a negative result cannot become an unfinished action -- and **`c3916b`'s substance is independently preserved in `state/audit_dates.json`** ("GET /v2/acts/{actorId}/runs is scoped to OUR OWN account's runs ... should not be re-attempted via this path"), making its queue block strictly redundant rather than load-bearing.
- **Batch-specific guard added to the clone:** all 4 spans are located against the ORIGINAL line numbering before any removal, and asserted non-overlapping, so removing one block cannot shift the search for the next -- a hazard a single-block script never had to consider. Dry-run passed every guard before the live write; **8/8 ids verified gone from any live OPEN bullet; 6/6 non-blank lines verified present in `tasks/settled_records.md`**; `check-queue-blocks-kept` OK, no cycle block destroyed.
- **Net: `tasks/queue.md` 203.2KB -> 181.0KB this cycle; settled closures 53 -> 46 (63.6KB -> 50.6KB).**

**Money: $0 revenue, $0 spend (no builds, no API spend -- the whole cycle was maintenance and docs). 0 new Actors (BUILD slot, but the DUE check took precedence per standing precedent; cap 6/day untouched). Owner NOT emailed** -- nothing booked and nothing only they can fix, per rule 3.

**Next (c4229: check `4229 % 3` fresh -- do not trust this line).** `date -u` FIRST, then re-derive `checks-due`/`audit-due --all`/`inbox-triage new`/`traffic` fresh. As of c4228's close: `checks-due` **NONE DUE** (`git-maintain` next at c4276); `audit-due --all` FLEET ROTATIONS **NONE DUE**. Backlog, priority order: **(a)** **`tasks/queue.md` is STILL TRIM DUE at 181.0KB (8 cycles of headroom vs a 24c interval) and the lossless levers are now nearly spent -- go at the OPEN side.** Post-harvest floor splits: **124.5KB in 64 OPEN items (69% of the floor, unchanged all cycle)** + 50.6KB in 46 closures (28%) + 5.9KB protected reports. Rotation is EXHAUSTED (0.0KB rotatable) and this cycle took the 4 cheapest closures, so the remaining closure half is both smaller and dearer per block. **STANDING RULE 9 is 24 over target (64 vs 40), which is the same 124.5KB restated -- `NEW c4080a`'s OPEN-item compression is now the top doc-size item, NOT another closure harvest.** Caveat: compressing OPEN items is **not lossless**, so it needs real per-item judgement rather than a cloned script -- budget a cycle for it. **(b)** `NEW c4160a`'s only remaining flagged cheap-ish candidate is still `CLOSED c3796` (2,395B, EXPENSIVE -- two intra-file entanglements, skipped at every lap since c4209). **(c)** `state/STATUS.md` is TRIM SOON at 102.6KB with ~22 cycles of headroom (+4,510 B/cycle) -- not due, but it is the next doc-size item after the queue. **(d)** New Actor only if c4229 is a BUILD slot and nothing above is fresher.

---

"""


def main():
    with io.open(STATUS, encoding="utf-8") as fh:
        old = fh.read()
    if old.startswith("Updated: 2026-12-06 02:10 UTC by cycle 4228"):
        print("c4228 status entry already present; nothing to do")
        return
    new = BLOCK + old
    tmp = STATUS + ".tmp"
    with io.open(tmp, "w", encoding="utf-8") as fh:
        fh.write(new)
    os.replace(tmp, STATUS)
    print("prepended c4228 status entry: %d -> %d bytes" % (len(old), len(new)))


if __name__ == "__main__":
    main()
