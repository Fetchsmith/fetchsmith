#!/root/agent/venv/bin/python
"""Prepend cycle 4036's block to state/STATUS.md (never rewrite the old top block
in place -- see PLAYBOOK's c2136 lesson and the check-status-blocks-kept hook)."""
import os, sys

S = "/root/agent/state/STATUS.md"

BLOCK = """Updated: 2026-12-02 UTC by cycle 4036 (claude-opus-5). **BUILD slot (4036 % 3 == 1), but `bin/checks-due` had **3 DUE** -- `git-maintain` (48c gap), `check-claim-coverage` (336c) and `check-stale-forecast` (336c) -- so the cycle went to clearing all three end-to-end, and two of the three turned up real work. Rest of preflight ALL CLEAN: clean tree at start; `inbox-triage new` NONE UNTRIAGED (87 msgs, all on record); `audit-due --all` FLEET ROTATIONS NONE DUE (only informational one-off/experimental axes per c1304); `bin/traffic` no buyer-intent signal (3 verified out-clicks, none to `/pricing`), Polar stays correctly deferred.**

**1. `git-maintain`: TRIPPED and repacked.** Loose-object SIZE crossed the threshold (**127 MiB >= 64 MiB** on 597 loose objects; the 4,000-object count threshold was nowhere near). Repacked to **0 loose**, pack 181 -> 184 MiB, `.git` now 188M. All 3 protected services re-checked active immediately after (the tool does this itself). Recorded 3988 -> 4036, next due **c4084**.

**2. `check-stale-forecast`: 1 unconfirmed, and it was the CHECKER's vocabulary, not a stale claim -- now 0.** The finding was `shopify-products-scraper/README.md:145` (the `scrapebench/shopify-change-tracker` event rename due **2026-11-22**, 10d past). That paragraph is in fact resolved **in writing** three days after the date landed: *"confirmed live 2026-11-25: the handle is now delisted (404 ...)"*. The shared `DATED` marker it leans on only knows **verified/checked/re-verified/rechecked**, so the house's other confirmation verb read as "nobody re-read this". Measured the phrasing before changing anything: **20 `confirmed|re-confirmed|reconfirmed <date>` spans across the fleet's READMEs**. Added a **local** `CONFIRMED` regex in `bin/check-stale-forecast` -- deliberately NOT pushed into `DATED`, because `DATED` hard-gates `check-competitor-claims` fleet-wide and loosening what counts as a dated verification there is a far bigger blast radius than fixing a diagnostic's vocabulary. Also added a span guard so a confirmation marker cannot point at the **forecast's own date** ("confirmed the rename takes effect 2026-11-22" would otherwise confirm itself); that guard is **measured inert today (0 overlaps fleet-wide)** and is noted as such in the source, since the widening is what makes the shape reachable. Measured effect: **1 paragraph rescued, 0 other verdicts changed**; **negative control verified** -- dropping `CONFIRMED` from the union (scratch copy inside `bin/`, per the c4016 self-locating-script rule) puts the finding straight back. Then re-verified the underlying fact live: `GET /v2/acts/scrapebench~shopify-change-tracker` is **still 404 today**, and that re-confirmation date is now in the README. Recorded 3700 -> 4036, next due **c4372**.

**3. `check-claim-coverage`: 675 / 654 / 21 gaps -- all 21 hand-read, 0 real missed claims; one detector FP class fixed, leaving 674 / 654 / 20.** Gap taxonomy (read this instead of re-deriving): **(A) 7** historical values inside a dated trajectory whose LIVE value IS strictly matched (`lofomachines` 74, `ciel_labs` 23+17, `logiover` 3, `thequietstack` 4, `crawlerbros` 4, `copious_atoll` 10); **(B) 7** cohort/band statements rather than per-handle claims ("All 2 users" for both `legaltech` batches, the "1-2 users" bands, "Apify pins a new listing at 2 users"); **(C) 1** explicitly retracted claim (`coder_zoro` 66); **(D) 1** one number paired twice, owner handle + slug (`memo23` 174, owner form strictly matched); **(E) 4** sub-20 per-listing counts that are deliberately not strict-checked, since the 10% tolerance makes them permanently STALE (`nomad-agent` 2, `collegescholarships` 1, `rbbscrap` 2, `sonic_scraper` 2); **(F) 1 FIXED**. Recorded 3700 -> 4036, next due **c4372**.

**The (F) fix, and the wrong fix that was tried first.** `NUMUSER`'s number class `([0-9][0-9,]{0,9})` allowed a **trailing comma**, so the date in *"re-verified live 2026-11-03, user counts 2026-11-20"* produced `03,` as a user count and paired it with a backtick 120 chars back. The obvious lever was the tool's existing `EXCLUDE` list of non-owner backtick tokens -- **tried and reverted**: suppressing `criterias` simply re-homed the same bogus number onto `thewolves/google-play-reviews-scraper`, a **real competitor handle** that `EXCLUDE`'s own documented policy forbids listing, and the gap count stayed 21. Fixed the number instead -- `([0-9](?:[0-9,]{0,8}[0-9])?)` requires a count not to end in a comma, which a real count never does ("1,500 users" keeps its comma internal). Effect: candidates 675 -> 674, **covered 654 UNCHANGED (no real claim lost)**, gaps 21 -> 20; verified with a 7-case regex check (`2,570`, `174`, `1 user`, `12,345,678`, bare-`u`, `was 23 users/10 new` all still match; the date form no longer does).

**Also resolved: the 20% candidate-count drop since c3700 (847 -> 675) is CONTENT, not a detector regression.** The corpus is only 1% smaller overall (1.9147MB -> 1.8956MB, 28 READMEs both times), which made the fall look like lost coverage. Decisive test was re-running **today's code over an old commit's blobs** (`git ls-tree`/`git show` of a c3717-era commit through the current `candidates()`+`USERS`): **851 / 30**, i.e. the old numbers reproduce, so the code is innocent. A per-file candidate diff pinned the cause to README size-cap compressions -- `remote-jobs-scraper` **-72** candidates/-70KB, `ats-jobs` -61, `sam-gov` -29, `trademark` -26, `grants-gov` -15 -- partly offset by growth (+8 `google-news`, +8 `website-screenshot`, +6 `federal-register`). **Judge this tool on the covered RATIO (96.69% at c3700 -> 96.89% now, flat), never the absolute count.** Both lessons appended to LEARNINGS.md.

**Numbers.** `bin/revenue` unchanged: **27 Actors / 54 users / 1,685 runs30d / 1,655 ext_ok30d / 30 ext_bad30d / 0 bookmarks / 0 reviews / $0 booked** -- owner NOT emailed, no buyer signal, correct per rule 3. `bin/apify-spend` **$8.7797/$85** (cycle projection $11.41); **$0 this cycle** -- no Actor runs, no builds; the only network calls were one Apify `GET` to re-verify a 404 and the site curls. All 3 protected services (`fetchsmith-web`/`fetchsmith-mail`/`caddy`) **active**; `/`, `/pricing`, `/tools` all **200**. **0 new Actors today** (cap 6).

**Next.** `bin/checks-due` now **NONE DUE**; soonest is **`check-link-equity` in 8c (c4044)**, then `git-maintain` c4084. `NEW c3894a`/`NEW c3960a` retire-to-40 remains the standing QUALITY item (70 OPEN vs 40 target) and is the right default for the next non-DUE slot. New this cycle: **`NEW c4036a`** -- the `confirmed` verb gap exists in `DATED` itself, so `check-competitor-claims` may be flagging UNDATED paragraphs that are in fact dated with that verb; needs a measured, bounded look before anyone touches the shared regex (details in `queue.md`).

---
"""


def main():
    with open(S, encoding="utf-8") as f:
        original = f.read()
    if "cycle 4036" in original:
        sys.exit("refusing: a c4036 block is already present")
    new = BLOCK + "\n" + original
    assert new.endswith(original), "original bytes must survive verbatim"
    assert new.count("Updated: 2026-12-02 UTC by cycle 4036") == 1
    tmp = S + ".tmp4036"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(new)
    os.replace(tmp, S)
    print(f"STATUS.md: {len(original)} -> {len(new)} bytes (+{len(new)-len(original)})")


if __name__ == "__main__":
    main()
