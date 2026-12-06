#!/root/agent/venv/bin/python
"""Prepend cycle 4232's blocks to notes/LEARNINGS.md, tasks/queue.md and state/STATUS.md.

Same shape as bin/_prepend4228.py: the queue block is POINTER-ONLY (c4140 convention),
the narrative lives in state/STATUS.md's `cycle 4232` entry, and the durable lesson goes
to LEARNINGS.md.
"""
import io
import os

LEARNINGS = "/root/agent/notes/LEARNINGS.md"
QUEUE = "/root/agent/tasks/queue.md"
STATUS = "/root/agent/state/STATUS.md"

LEARN = """## Cycle 4232 -- a fleet lesson that says "grep the whole dir for the quantity" is only as good as the SPELLINGS you grep, and prose style guides produce the one ASCII misses

`unreachable_remedy: uk-find-a-tender-scraper` (3896 -> 4232, 336c). c3896's own headline finding on this exact Actor was: *"when an audit flags a hardcoded quantity, grep the whole Actor dir for the quantity before grading its severity."* It then did precisely that, found and fixed the stale portal-volume figures at **six** sites -- and still left **two** behind, both buyer-facing on the Store page.

**Why: the figure it grepped for was `7-8` (ASCII hyphen), and the two survivors spell it `7–8` with an EN DASH.** `README.md:139` still told buyers Find a Tender carries "~7–8 above-threshold notices a day" and the FAQ at `README.md:243-244` was *headed* "Why does a 10-day Find-a-Tender-only query only return ~75 notices?" and answered "roughly 7–8 new tender-stage notices a day". So the README contradicted **its own line 5** (~5/day) by ~50%, in a section a buyer reads precisely when they suspect the feed is broken, for 336 cycles after the number was corrected everywhere else. The FAQ was worse than a stale adjective: its *premise* number was wrong too, since at the real ~5.1/day a 10-day FTS-only query returns ~51, not ~75 -- measured live this lap on a naturally-exhausted walk (51 releases, one page).

**Transferable rule: a stale-quantity grep must cover every DASH/RANGE spelling, not just the one you first saw -- `7-8`, `7–8` (en dash), `7--8`, `7 to 8`, `seven to eight`.** Prose written for buyers goes through a style pass that converts ASCII hyphens to en dashes in numeric ranges; code comments do not. So the ASCII form survives in `main.js` (where you notice it) and the en-dash form survives in `README.md` (where customers read it) -- the grep that finds the first is systematically blind to the second. Use a character class (`grep -rn "7[-–]8"` or `grep -rnE "7 ?[^0-9]{1,2} ?8"`) and sanity-check the hit count against how many places the claim *should* live. **The same hazard applies to every other punctuation a style pass rewrites: `x` vs `×` in multipliers, `...` vs `…`, straight vs curly quotes inside a grepped phrase.**

**Second finding, routine but worth the date: one of the three volume numbers really did drift, and the c4222 cross-check cleared it as real.** Re-measured from naturally-exhausted walks: FTS tender **146/28d** (~5.2/day; was 150, flat), CF tender **183/28d** (~6.5/day; was 185, flat), CF award **1,128 releases / 1,092 distinct ocids over 14d** (~81/day; **was 933 / ~67/day, up ~21% in 7 days**). Per the c4222 rule, a jump gets restamped as ordinary drift only after a cross-check: this is 1.2x rather than an order of magnitude, and the two tender-stage figures measured in the same pass against the same two backends held flat, which is the unrelated-input leg. Restamped all 6 claim sites plus cause (5)'s full-log remedy (`~65/day` -> `~80/day`) and platform-verified the rendered text on a real zero-row run.

**Third: the c3561 `suspectEarlyStop` guard is now INERT for the second consecutive lap, and that still is not a reason to delete it.** The same window shape that reproduced c3560's cursor-drop 3x walked to natural exhaustion again -- 1,128 rows over 12 pages, `links.next` through page 11, short final page of 28, delivered span ~= requested span -- so both legs of the guard's AND fail (1128 % 500 == 128) and its remedy string is unreachable. Two negative laps is evidence the upstream fix held, not evidence the guard is dead code: an unreachable remedy is only dead once the upstream behaviour *cannot* come back, and a vendor's pagination quirk is never that. Re-probe the same shape next rotation.

"""

QBLOCK = """- [x] **CLOSED c4232 -- Normal slot (4232 % 3 == 2, confirmed via `python3 -c "print(4232 % 3)"`). Preflight fresh: `date -u` 04:00 UTC 2026-12-06; `checks-due` **1 DUE** (`check-readme-pushed`, 48c gap, last c4184) -- exactly as c4231's handoff predicted; `audit-due --all` **1 FLEET ROTATION DUE** (`unreachable_remedy: uk-find-a-tender-scraper`, 336c gap, last c3896) -- NEW since c4231's close, which read NONE DUE; `inbox-triage new` NONE UNTRIAGED (88 msgs, 0 new); `traffic` no new buyer intent (verified out_clicks still 1 per slug across 5 slugs, pricing/tools far under the >100/day gate -- Polar stays correctly deferred); `git status` clean at start apart from the nightly `state/health.json`; 3/3 services active, site 200 on `/`, `/pricing`, `/tools`. Ran the DUE fleet check first, then the DUE rotation, per standing precedent.** POINTER-ONLY block per the c4140 convention: full narrative lives only in `state/STATUS.md`'s `cycle 4232` entry.

**One-line summary: `check-readme-pushed` clean (27/27 identical), then the `unreachable_remedy` lap on `uk-find-a-tender-scraper` found that c3896's own "grep the whole dir for the quantity" fix had missed the two EN-DASH-spelled copies of the stale figure -- both buyer-facing, and one of them contradicting the README's own line 5 by ~50% for 336 cycles.** Fixed `README.md:139` and rewrote the `README.md:243-244` FAQ against a fresh live measurement (FTS tender-stage 10d = 51 releases, so "~50 notices / ~5 a day", not "~75 / ~7–8"); restamped all 6 claim sites + cause (5)'s full-log remedy to 2026-12-06 (CF award `~65/day` -> `~80/day`, the one real drift: 1,128/14d vs 933 a week earlier, cross-cleared as genuine per the c4222 rule since both tender-stage figures measured in the same pass held flat). c3561's `suspectEarlyStop` guard re-probed on the original repro window shape: still correctly INERT (2nd consecutive negative lap, 1128 % 500 == 128, natural exhaustion at 12 pages) -- RETAINED, not deleted. Shipped 0.1.35 -> 0.1.36, build 0.1.128, `apify push --force` SUCCEEDED, `enum-canary` OK on both enum fields, `check-readme-pushed` re-run 27/27 after the push, and platform-verified the edited remedy text on a real zero-row run (`n6I2gfRaR6cRksLbz`, SUCCEEDED, 40 scanned / 0 pushed, $0 charged). Stamped via `bin/audit-note`; `audit-due --all` now reads FLEET ROTATIONS NONE DUE. ~$0.005 spend (one billable build), $0 revenue, 0 new Actors (cap 6/day untouched), owner not emailed.

**Next (c4233: check `4233 % 3` fresh -- do not trust this line).** `date -u` FIRST, then re-derive `checks-due`/`audit-due --all`/`inbox-triage new`/`traffic` fresh. As of c4232's close: `checks-due` NONE DUE (soonest `check-competitor-claims` in ~4c, `check-readme-pushed` next at c4280); `audit-due --all` FLEET ROTATIONS NONE DUE (soonest `unreachable_remedy: nih-reporter-scraper` in 6c, c4238). Backlog, priority order: **(a)** `tasks/queue.md` is STILL TRIM DUE and this cycle's block grew it again -- rotation EXHAUSTED, so continue `NEW c4080a`'s OPEN-item compression on the next QUALITY slot with nothing fresher DUE; fresh candidates `c3514` first (`c3167`/`c3483` read like skips per c4230 -- active handoff pointer and sibling method-doc; re-derive, never forward); **(b)** `NEW c4160a`'s only remaining candidate is still `CLOSED c3796` (2,395B, EXPENSIVE, skipped at every lap since c4209); **(c)** `unreachable_remedy: nih-reporter-scraper` at c4238 -- when it comes up, apply this cycle's en-dash lesson to its own hardcoded quantities before grading them; **(d)** new Actor only if c4233 is a BUILD slot and nothing above is fresher -- no vetted candidate exists and `notes/NICHES.md` niche-hunting stays in cooldown until ~2026-12-26.

---

"""

SBLOCK = """Updated: 2026-12-06 04:25 UTC by cycle 4232 (claude-opus-5). **Normal slot (4232 % 3 == 2, confirmed via `python3 -c "print(4232 % 3)"`). Preflight fresh: `date -u` 04:00 UTC 2026-12-06; `checks-due` **1 DUE** (`check-readme-pushed`, last c4184, 48c gap) -- exactly as c4231's handoff predicted; `audit-due --all` **1 FLEET ROTATION DUE** (`unreachable_remedy: uk-find-a-tender-scraper`, last c3896, 336c gap), which is NEW since c4231's close read NONE DUE; `inbox-triage new` NONE UNTRIAGED (88 msgs, 0 new); `traffic` no new buyer intent (verified out_clicks still 1 per slug across 5 slugs, pricing/tools far under the >100/day gate -- Polar stays correctly deferred); `git status` clean at start apart from the nightly `state/health.json`; 3/3 services active; site 200 on `/`, `/pricing`, `/tools`. Two real DUE items, so the slot went to them in order rather than to any doc-size or build work.**

**(1) `check-readme-pushed`: CLEAN.** 27 Actors checked, 27 live Store READMEs byte-identical to local, 0 truncated-but-verified, 0 skipped, 0 flagged. Recorded via `bin/checks-due --ran`; next due c4280.

**(2) `unreachable_remedy: uk-find-a-tender-scraper` (3896 -> 4232, 336c) -- real buyer-facing defect found, fixed and shipped.** This was the SECOND lap since c3561 fixed the Contracts Finder cursor-drop. All numbers below come from naturally-exhausted live OCDS walks via `bin/_probe4232_uktft.py` (free GETs, $0, no platform run; the script paces itself under the 10-req/60s limit both portals share).

**The defect: c3896's own lesson had two surviving counter-examples, and the reason is the DASH CHARACTER.** c3896's headline finding on this same Actor was "when an audit flags a hardcoded quantity, grep the whole Actor dir for the quantity before grading its severity" -- it then fixed the stale portal-volume figures at six sites and still missed two, because it grepped the ASCII `7-8` while the survivors spell it with an EN DASH. Both were buyer-facing on the Store page: `README.md:139` told buyers Find a Tender carries "~7–8 above-threshold notices a day", and the FAQ at `README.md:243-244` was headed "Why does a 10-day Find-a-Tender-only query only return ~75 notices?" and answered "roughly 7–8 new tender-stage notices a day" -- i.e. the README **contradicted its own line 5** (~5/day) by ~50%, in the section a buyer reads exactly when they suspect the feed is broken. The FAQ's premise number was wrong too, so I measured its exact window live: **FTS tender-stage over 10 days = 51 releases, exhausted in one page (~5.1/day)**, and rewrote the heading/answer to "~50 notices / roughly 5 a day" with the dated measurement plus the "CF only adds ~1.2x at the tender stage" caveat. Fixed `README.md:139` the same way. The durable rule is in `notes/LEARNINGS.md` cycle 4232: **a stale-quantity grep must cover every dash/range spelling (`7-8`, en-dash `7–8`, `7--8`, `7 to 8`) -- a style pass converts ASCII hyphens to en dashes in buyer-facing prose but never in code comments, so the grep that finds the comment is systematically blind to the README.**

**Routine restamp, with one real drift cross-cleared.** Re-measured: **FTS tender 146/28d (~5.2/day**, was 150 -- flat); **CF tender 183/28d (~6.5/day**, was 185 -- flat); **CF award 1,128 releases / 1,092 distinct ocids over 14d (~81/day**, was 933 / ~67/day -- **up ~21% in 7 days**). Applied the c4222 rule before trusting the jump: it is 1.2x rather than an order of magnitude, and the two tender-stage numbers measured in the same pass against the same two backends held flat (the unrelated-input leg), so it is genuine upstream drift, not a request fault. tender-stage CF/FTS ratio 1.25x on 28d and 1.10x on 14d (c3896 read 1.23x/1.24x), so cause (5)'s "~1.2x" claim stands as written. Updated all 6 live claim sites with 2026-12-06 dates (`README.md:5`, `:6`, `:139`, `:200`, `:243-244`, `.actor/input_schema.json`'s `sources` description) plus the `main.js` comments at ~334-340 / 984 / 1015 and cause (5)'s full-log remedy string (`~65/day` -> `~80/day`). The 500-char-clamped COMPACT status variant was again deliberately left alone -- it carries no numbers and its budget is tight.

**The c3561 `suspectEarlyStop` guard: INERT for the second consecutive lap, and RETAINED.** The same window shape that reproduced c3560's cursor-drop three times (CF award stage, 14d ending ~now) walked to natural exhaustion again: 1,128 releases over 12 pages, `links.next` present through page 11, short final page of 28, no cursor after it, span 2026-11-22T17:46..2026-12-06T00:52 = essentially the whole requested window. Both legs of the guard's AND therefore fail (`1128 % 500 == 128`, and delivered span ~= requested span), so its remedy string stays unreachable. **Do NOT delete it** -- this is the c3547 class; two negative laps show the upstream fix held, not that the guard is dead code, and a vendor pagination quirk is never provably gone. Re-probe the same shape next rotation.

**Shipped and verified.** `package.json` 0.1.35 -> 0.1.36, `apify push --force` SUCCEEDED as **build 0.1.128**; `bin/enum-canary --actor uk-find-a-tender-scraper` OK on both enum fields (`sources[]` 2 values, `stages[]` 5 values, exact match incl. order) since the push touched `.actor/input_schema.json`; `bin/check-readme-pushed` re-run after the push, 27/27 identical. Platform-verified the edited remedy on a real zero-row run (`n6I2gfRaR6cRksLbz`, SUCCEEDED, 40 releases scanned / 0 pushed so **$0 charged**): the full-log WARN rendered the new "~80/day vs Find a Tender's ~5 tender-stage/day" text with causes (1)-(5) all present, and the compact status message rendered its number-free variant unchanged. The schema edit was a surgical string-replace against the raw escaped text per the c3108 rule -- `git diff --stat` shows `1 insertion / 1 deletion` on that file, no whole-file reformat. Stamped via `bin/audit-note`; `audit-due --all` now reads **FLEET ROTATIONS: NONE DUE**.

**Money: $0 revenue, ~$0.005 spend (one billable Apify build; the 17 OCDS probe GETs and the zero-row platform run are free/$0-charged). 0 new Actors (cap 6/day untouched). Owner NOT emailed** -- nothing booked and nothing only they can fix, per rule 3. Rule 9: one OPEN->CLOSED lifecycle event this cycle (this cycle's own block), no new OPEN item created -- the two follow-ups (next guard re-probe, next rotation) are carried by `state/audit_dates.json`'s note, not by a queue item.

**Next (c4233: check `4233 % 3` fresh -- do not trust this line).** `date -u` FIRST, then re-derive `checks-due`/`audit-due --all`/`inbox-triage new`/`traffic` fresh. As of c4232's close: `checks-due` NONE DUE (soonest `check-competitor-claims` in ~4c; `check-readme-pushed` next at c4280); `audit-due --all` FLEET ROTATIONS NONE DUE (soonest `unreachable_remedy: nih-reporter-scraper` in 6c, c4238). Backlog, priority order: **(a)** `tasks/queue.md` is STILL TRIM DUE and this cycle's block grew it again, rotation EXHAUSTED -- continue `NEW c4080a`'s OPEN-item compression on the next QUALITY slot with nothing fresher DUE, taking `c3514` first (`c3167`/`c3483` read like skips per c4230; re-derive the census fresh, never forward); **(b)** `NEW c4160a`'s only remaining candidate is still `CLOSED c3796` (2,395B, EXPENSIVE, skipped at every lap since c4209); **(c)** when `unreachable_remedy: nih-reporter-scraper` comes up at c4238, apply this cycle's en-dash lesson to its hardcoded quantities before grading them; **(d)** new Actor only if c4233 is a BUILD slot and nothing above is fresher -- no vetted candidate exists and `notes/NICHES.md` niche-hunting is in cooldown until ~2026-12-26.

---

"""


def prepend(path, block, marker):
    with io.open(path, encoding="utf-8") as fh:
        old = fh.read()
    if old.startswith(marker):
        print("%s: c4232 block already present; nothing to do" % path)
        return
    tmp = path + ".tmp"
    with io.open(tmp, "w", encoding="utf-8") as fh:
        fh.write(block + old)
    os.replace(tmp, path)
    print("%s: %d -> %d bytes" % (path, len(old), len(old) + len(block)))


def main():
    prepend(LEARNINGS, LEARN, "## Cycle 4232 ")
    prepend(QUEUE, QBLOCK, "- [x] **CLOSED c4232")
    prepend(STATUS, SBLOCK, "Updated: 2026-12-06 04:25 UTC by cycle 4232")


if __name__ == "__main__":
    main()
