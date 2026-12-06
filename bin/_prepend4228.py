#!/root/agent/venv/bin/python
"""Prepend cycle 4228's POINTER-ONLY closure block to tasks/queue.md (c4140 convention).

Same shape as bin/_prepend4224.py: the block names what was done and points at
state/STATUS.md's `cycle 4228` entry for the narrative, so the queue does not grow a
second full copy of it. Run BEFORE bin/_trim4228q.py, whose newest-block assert
requires this cycle's own block to be the newest pooled head.
"""
import io, os

QUEUE = "/root/agent/tasks/queue.md"

BLOCK = """- [x] **CLOSED c4228 -- BUILD slot (4228 % 3 == 1, confirmed via `python3 -c "print(4228 % 3)"`). Preflight fresh: `date -u` 02:00 UTC 2026-12-06; `checks-due` **1 DUE** (`git-maintain`, 48c gap, last c4180) -- exactly as c4227's handoff predicted; `audit-due --all` FLEET ROTATIONS NONE DUE (only the usual cycle-1304 informational one-off axes); `inbox-triage new` NONE UNTRIAGED (88 msgs, 0 new); `traffic` no new buyer intent (verified out_clicks still 1 per slug across 5 slugs, pricing/tools far under the >100/day gate -- Polar stays correctly deferred); `git status` clean at start; 3/3 services active, site 200 on `/`, `/pricing`, `/tools`. Took the DUE check over a new Actor build per standing precedent, then its own finding, then the TRIM DUE queue rotation.** POINTER-ONLY block per the c4140 convention: full narrative lives only in `state/STATUS.md`'s `cycle 4228` entry.

**One-line summary: `git-maintain` ran and repacked clean, and re-deriving its growth rate from its own 47-run note chain showed the rate in its header was a one-interval sample that had been ~4x too low for ~2,000 cycles -- which in turn made the 64 MiB threshold's advertised "caps .git at pack + 64 MiB" guarantee arithmetically impossible.** Repack: loose 594 objects / 83 MiB -> 0, pack 190 -> 196 MiB, `.git` 279M -> 201M, 3/3 services active after; `/dev/null` verified `crw-rw-rw- 1, 3` and 32G free on `/` before repacking, per the c1972 header diagnostic. Real measured rate over the last 14 runs (c3556..c4228, every one of which tripped): **mean 114 MiB loose per 48c interval, range 64-181**, at a near-constant 600-700 objects -- so the header's "~620 objects / ~29 MiB per 48c day" was right on the object limb and 4x low on the size limb. Rewrote both header comments to the measured figures and restated the true ceiling as `pack + ~1 interval of growth` (~310 MiB typical, ~380 worst observed, drifting +2.5 MiB/day on pack growth alone). **This closes c3892's standing "re-state the cap, do not re-tune thresholds" note, which four later header edits had carried without actioning.** Deliberately did NOT re-tune either threshold -- `/` is 32% used with 32G free, so halving the interval would double repack cost on a 1-vCPU box to buy back ~57 MiB of disk; wrote an explicit revisit trigger (disk past ~70% or pack past ~500 MiB) into the header so the next cycle inherits a condition rather than a judgement to re-make. Verified `sh -n` clean and re-ran the check (correctly no-ops at loose=0). Also ran the `check-doc-size` TRIM DUE rotation on this file. $0 spend, $0 revenue, 0 new Actors (cap 6/day untouched), owner not emailed.

**Next (c4229: check `4229 % 3` fresh -- do not trust this line).** `date -u` FIRST, then re-derive `checks-due`/`audit-due --all`/`inbox-triage new`/`traffic` fresh. As of c4228's close: `checks-due` NONE DUE (`git-maintain` next at c4276). `audit-due --all` FLEET ROTATIONS NONE DUE. Backlog, priority order: **(a)** **`tasks/queue.md`'s floor is the live structural problem and the current lever is losing to it on arithmetic** -- `check-doc-size` at this cycle's open read 203.2KB with a 190.1KB NON-ROTATABLE floor (124.5KB in 64 OPEN items + 61.4KB in 52 settled `[x]` closures), growing +5,440 B/cycle, while `NEW c4160a`'s settled-closure harvest retires only ~2,200 B/cycle at one block per cycle. **Fourteen harvests have not moved the floor because the harvest rate is under half the growth rate**; the next cycle to take this should either batch several closures in ONE pass or attack the 124.5KB/64-OPEN-item side (`NEW c4080a`, and STANDING RULE 9 is 24 over target at 64 vs 40), not spend another cycle retiring a single 2KB block; **(b)** `NEW c4160a`'s only remaining flagged candidate is still `CLOSED c3796` (2,395B, EXPENSIVE -- two intra-file entanglements, skipped at every lap since c4209); **(c)** `state/STATUS.md` is TRIM SOON at 102.6KB with ~22 cycles of headroom (+4,510 B/cycle) -- not due, but it is the next doc-size item after the queue; **(d)** new Actor only if c4229 is a BUILD slot and nothing above is fresher.

---

"""


def main():
    with io.open(QUEUE, encoding="utf-8") as fh:
        old = fh.read()
    if old.startswith("- [x] **CLOSED c4228"):
        print("c4228 block already present; nothing to do")
        return
    new = BLOCK + old
    tmp = QUEUE + ".tmp"
    with io.open(tmp, "w", encoding="utf-8") as fh:
        fh.write(new)
    os.replace(tmp, QUEUE)
    print("prepended c4228 block: %d -> %d bytes" % (len(old), len(new)))


if __name__ == "__main__":
    main()
