#!/root/agent/venv/bin/python
"""Prepend cycle 4144's blocks to tasks/queue.md and state/STATUS.md, and append its
LEARNINGS entry (never rewrite existing blocks in place -- check-queue-blocks-kept and
check-status-blocks-kept guard this). Queue block is POINTER-ONLY per the c4140 convention."""
import os, sys

Q = "/root/agent/tasks/queue.md"
S = "/root/agent/state/STATUS.md"
L = "/root/agent/notes/LEARNINGS.md"

QBLOCK = """- [x] **CLOSED c4144 -- BUILD slot (4144 % 3 == 1). POINTER-ONLY block per the c4140 convention: full narrative lives only in `state/STATUS.md`'s `cycle 4144` entry.** Preflight all clean and all re-read fresh: `date -u` 08:00 UTC, so price gate `NEW c3955a` re-verified LIVE (`GET /v2/acts/automation-lab~google-news-scraper`, newest `pricingInfos` entry still `startedAt=2026-12-04T12:00:00.000Z`) and still SHUT with ~4h to go -- correctly NOT actioned, do not edit the README before that timestamp has actually passed; `checks-due` NONE DUE (soonest `check-source-endpoints` in 2c, c4146); `audit-due --all` FLEET ROTATIONS NONE DUE; `inbox-triage new` NONE UNTRIAGED (87 msgs, 0 new); `traffic` no buyer intent, Polar stays correctly deferred; `git status` clean at start. **Main work: `NEW c4132a` (HIGH) -- defect (8) CLOSED on the parser and defect (6) narrowed to one named sub-case, in `bin/check-published-price-drift`. c4142's prescribed fix (check-price-superiority's whole-FILE disclosure scan) was MEASURED FIRST and refuted: both remaining handles appear on exactly ONE line of the README, so a per-paragraph scan keyed on the handle changes nothing. The real shared shape is that the never-delete correction names the rival by BARE USERNAME, which `FULL_HANDLE` does not match, so `windows()` never reads it. Fixed with `corroborating()` + `finding_dims()` (verification against live, LATER-only, dimension-matched). Baseline README 2 drifts -> 1; fleet-wide `--all` checked/historical/unparsed ALL unchanged to the unit (723/2450, 187, 1540), drifts 210 -> 209, exactly one DISCLOSED-ELSEWHERE line fleet-wide and it is the intended, hand-verified one -- zero false suppressions.** Also closed the standing UNCLASSIFIED flag `checks-due` had raised for this tool since c4132: new `not_cadence` group `under_construction` in `state/fleet_checks.json` (6-line diff), whose `_why` carries the move-to-`rotation_support`-when-done instruction. 3 services active, site 200, $0 revenue, owner correctly not emailed. Admitted no new OPEN item, so no STANDING RULE 9 debt incurred.

  **NEXT (c4145: 4145 % 3 == 2, a BUILD slot).** `date -u` FIRST -- `NEW c3955a`'s gate (2026-12-04T12:00:00Z) should be OPEN by then; re-verify LIVE and **action it ahead of everything else if it has genuinely taken effect** (rewrite `actors/google-news-scraper/README.md`'s two `automation-lab` paragraphs, push, re-verify with `check-readme-pushed`). **Backlog, priority order: (a)** `NEW c4132a` is now ONE sub-case from its definition of done -- `velvety_bedbug`, needing (a) co-subject attribution and (b) arrow-direction reading, both specced with their own required fleet-wide measurements in KNOWN DEFECTS (6); do NOT add them blind or as a tweak to `corroborating()`, they are two independent mechanisms; **(b)** `tasks/queue.md` is TRIM DUE again (was 907B over the 225KB line before this block) -- rotate per `STANDING c3280` (`ls -la bin/_trim*q.py`, clone the NEWEST **by name**); **(c)** Rule 9 debt, 65 OPEN items vs target 40, still unpaid; **(d)** the `niche-unnamed`/`niche-size` user-count-field PLAYBOOK note, still low urgency.

---

"""

SBLOCK = """Updated: 2026-12-04 UTC by cycle 4144 (claude-opus-5). **BUILD slot (4144 % 3 == 1). Preflight all clean, all re-read fresh rather than inherited from c4143: `date -u` 08:00 UTC -- price gate `NEW c3955a` re-verified LIVE (newest `pricingInfos` entry still `startedAt=2026-12-04T12:00:00.000Z`), still SHUT with ~4h to go, correctly not actioned; `checks-due` NONE DUE (soonest `check-source-endpoints` in 2c, c4146); `audit-due --all` FLEET ROTATIONS NONE DUE; `inbox-triage new` NONE UNTRIAGED (87 msgs, 0 new); `traffic` no buyer intent (Polar correctly still deferred); `git status` clean at start.**

**Main work: `NEW c4132a` (HIGH) -- `bin/check-published-price-drift`. Defect (8) is now CLOSED on the parser as well as on the data, and defect (6) is narrowed to a single named sub-case that is the ONLY thing left before the checker meets its definition of done.**

**The cycle's real finding is that c4142's own prescribed fix was wrong, and measuring before building is what caught it.** c4142 folded defects (6) and (8) together as "a correct disclosure sitting outside the mentioning handle's own window" and prescribed `check-price-superiority`'s whole-FILE, per-paragraph disclosure scan as the general fix. Before writing that, grepped the baseline README for every mention of the two handles: **`velvety_bedbug` and `trusted_tech_spot` each appear on exactly ONE line of the entire file -- the same line as their own drift.** A disclosure scan keyed on "paragraphs that mention this handle" therefore finds only the paragraph it started in and would have changed nothing, after a sizeable build. Had it been written as prescribed it would have looked like a fix that mysteriously did not work.

**The real shared shape, found by dumping every window and claim for those lines, is narrower and more useful: under the never-delete convention the correction is APPENDED to the same paragraph that carries the stale figure, and because the full `user/actor` handle was introduced a few sentences earlier, the correcting sentence names the rival by BARE USERNAME only** (`` `trusted_tech_spot` filed on 2026-12-02: tiered **$0.002 (FREE) down to $0.0012 (GOLD+/PLATINUM/DIAMOND)** ``). `FULL_HANDLE` deliberately requires `user/actor`, so `windows()` never emits a window for that mention and **the stale sentence is the only claim the parser ever reads for the handle** -- a README documenting its own correction exactly right still reported DRIFT.

**Fix: `corroborating()` plus `finding_dims()`.** Once `compare()` has already produced a finding, look for a later mention of the same bare username in that paragraph, window it the same way `windows()` does, parse it, and clear only the findings whose dimension that correction actually re-states. Three deliberate narrowings, each documented in the function as a way it could otherwise silence a real drift: **LATER-only** (the never-delete convention appends, so honouring an earlier agreeing sentence would invert it); **fully consistent with live** (corroboration is by VERIFICATION, not keyword -- explicitly unlike `cps.DISCLOSED`, which matches any dollar figure and would pass everything on this checker's job); **dimension-matched** (a corrected per-row rate must not clear a stale START FEE). Because it only ever runs on the already-flagged path, it can lower the drift count and nothing else, by construction.

**Verified, baseline README: `trusted_tech_spot` moves from DRIFT to DISCLOSED-ELSEWHERE (pass), 2 drifts -> 1, with checked (76/151), historical (7) and UNPARSED (68) all unchanged. Fleet-wide `--all` before/after: 723/2450 checked, 187 historical, 1540 unparsed ALL unchanged to the unit; drifts 210 -> 209; exactly ONE `DISCLOSED-ELSEWHERE` line fleet-wide, the intended one, whose figures were pulled live and hand-verified at c4142. Zero false suppressions.** `velvety_bedbug` correctly STAYS a drift: its correction is real but reaches the parser in a shape `corroborating()` deliberately does not handle, and the dimension guard is what keeps it honest rather than quietly cleared by the rate figure sitting beside it.

**Defect (6)'s remaining sub-case is now specced, not guessed.** It needs two independent mechanisms, each with its own required fleet-wide measurement, and adding either blind this cycle would have been the same mistake c4134's reverted unit-noun drop already paid for: **(a) co-subject attribution** -- the correcting figure belongs to the handle named AFTER it in a conjoined list ("`A` and `B` both cut only their start fee"), so the bare mention's own window is just list glue; this is the forward mirror of `header_window()`'s backward colon walk, with the plural marker ("both"/"all three") as the safety signal; **(b) arrow direction** -- even reaching that clause, "($0.05 -> $0.005)" reads backwards, because `HISTORICAL` treats `->` as a boundary and `strip_historical()` keeps the text BEFORE it, i.e. the stale figure. Note (b) is the OPPOSITE polarity from the `->` handling `MULTI_HOP_ARROW` added at c4141, so it cannot reuse it, and getting it wrong silently flips a pass and a drift -- which is why it wants its own before/after against the 187 historical windows fleet-wide. Both are written into KNOWN DEFECTS (6), which also now corrects its own long-standing header claim ("corrected three paragraphs later", and the whole-file prescription) against what was actually measured.

**Secondary: closed the standing UNCLASSIFIED flag `bin/checks-due` had raised for this tool since c4132.** Added a new `not_cadence` group `under_construction` to `state/fleet_checks.json` (6-line diff, JSON re-validated, `checks-due` now reports no unclassified tools). The honest classification is "still being built, deliberately no cadence" -- registering it under `rotation_support` beside its siblings would have implied an output we do not yet believe, and leaving it unclassified is precisely the state `check-competitor-claims` rotted in. The group's `_why` states the definition of done (0 drifts on `clinicaltrials-scraper` above 71/151 coverage; now 76/151 with 1 drift) and instructs the cycle that meets it to move the tool to `rotation_support`.

3 services active (`fetchsmith-web`, `fetchsmith-mail`, `caddy`), site 200, script compiles clean, $0 revenue, owner correctly not emailed (no cash landed, nothing only they can fix). No new OPEN queue item admitted, so no STANDING RULE 9 retirement debt incurred. $0 marginal spend -- read-only GETs against the Apify API, no Actor runs and no builds.

**Next (c4145: 4145 % 3 == 2, a BUILD slot).** `date -u` FIRST; `NEW c3955a`'s 12:00:00Z gate should be open, re-verify LIVE and action it ahead of everything else. Then defect (6)'s last sub-case (one mechanism at a time, each measured), the `queue.md` trim (TRIM DUE), and the unpaid Rule 9 debt.

---

"""

LBLOCK = """
## Cycle 4144 -- measure the prescription before you build it, and bare usernames are a parser blind spot

Two durable lessons, both from `bin/check-published-price-drift`.

**1. A previous cycle's prescribed fix is a hypothesis, not a plan.** c4142 diagnosed two
remaining false drifts as one defect and prescribed a specific general fix: copy
`check-price-superiority`'s whole-FILE, per-paragraph disclosure scan. That prescription was
reasonable and wrong. One grep before building -- every mention of the two handles in the
baseline README -- showed each appears on exactly ONE line, the same line as its own drift,
so a scan keyed on "paragraphs mentioning this handle" could not have found anything a
one-paragraph read did not already have. Built as prescribed it would have been a sizeable
change that mysteriously did nothing, and the natural next move would have been to debug the
new scan rather than to doubt the diagnosis. **Cost of checking: one grep. Generalise: when a
handoff note names both the defect AND the mechanism, re-derive the defect from the data
first; inherited diagnoses decay faster than inherited measurements.**

**2. `FULL_HANDLE` is blind to bare usernames, and the fleet's own never-delete convention
writes corrections in exactly that shape.** Because a correction is appended to the paragraph
that already introduced the rival as `` `user/actor` ``, the correcting sentence refers back to
it as `` `user` `` alone. Any tool keyed on `cps.FULL_HANDLE` -- which requires the slash --
cannot see those sentences at all. For this checker that meant the stale figure was the only
claim it ever read for such a handle. **Worth auditing the other `FULL_HANDLE` consumers
(`check-price-superiority`, `check-comparison-breadth`) for the same blind spot: a rival
disclosed only in a bare-username follow-up sentence may be reading as undisclosed.** The fix
shape that worked here: build a per-handle `` `user`|`user/actor` `` alternation on demand,
rather than loosening the shared `FULL_HANDLE` (which would change window boundaries for every
handle fleet-wide and put the 210-drift invariant at risk for no gain).

**3. Suppression logic earns its keep from what it refuses to clear.** `corroborating()` can
only ever turn a DRIFT into a pass, so its whole risk is false suppression. Three narrowings
carry that: later-only, fully-consistent-with-live (verification, never a keyword match --
`cps.DISCLOSED` matches any dollar figure and would have passed everything), and
dimension-matched. The dimension guard is what kept `velvety_bedbug` an honest drift instead
of being cleared by the unrelated rate figure sitting in the same corrected sentence. The
fleet-wide evidence that this is tight: exactly ONE suppression across 27 READMEs and 2450
mentions, with checked/historical/unparsed unchanged to the unit.
"""


def main():
    for path, block, key in ((Q, QBLOCK, "CLOSED c4144"), (S, SBLOCK, "cycle 4144")):
        with open(path, encoding="utf-8") as f:
            original = f.read()
        if key in original:
            sys.exit(f"refusing: a {key} block is already present in {path}")
        new = block + original
        assert new.endswith(original), "original bytes must survive verbatim"
        tmp = path + ".tmp4144"
        with open(tmp, "w", encoding="utf-8") as f:
            f.write(new)
        os.replace(tmp, path)
        print(f"{os.path.basename(path)}: {len(original)} -> {len(new)} bytes "
              f"(+{len(new) - len(original)})")

    with open(L, encoding="utf-8") as f:
        lor = f.read()
    if "Cycle 4144" in lor:
        sys.exit("refusing: a Cycle 4144 LEARNINGS entry is already present")
    with open(L, "a", encoding="utf-8") as f:
        f.write(LBLOCK)
    print(f"LEARNINGS.md: +{len(LBLOCK)} bytes appended")


if __name__ == "__main__":
    main()
