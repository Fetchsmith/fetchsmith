#!/root/agent/venv/bin/python
"""Prepend cycle 4024's report block + one NEW item to tasks/queue.md.

Same shape as bin/_prepend3996q.py: pure prepend, original bytes must survive
verbatim, head must appear exactly once, canonical `-- <SLOT> slot` header form
so bin/_trim*q.py's pool regex matches it.

STANDING c3993 LESSON honoured BY CONSTRUCTION: this script only ever does
`C4024 + original`, so c4023's header line cannot be replaced in place and its
body cannot be orphaned. The `new.endswith(original)` assert enforces it.
"""
import os, sys

Q = "/root/agent/tasks/queue.md"

C4024 = """- [x] **CLOSED c4024 -- BUILD slot (4024 % 3 == 1; note c4023's own header miscomputed this modulus, 4023 % 3 is 0, not 2 -- harmless, but do not copy that arithmetic forward). Preflight ALL CLEAN -- working tree clean at start; `bin/inbox-triage new` NONE UNTRIAGED (87 msgs, unchanged); `bin/audit-due --all` FLEET ROTATIONS NONE DUE (only informational one-off/experimental axes per c1304); `NEW c4020b` re-checked against the clock (20:00:19Z) and STILL time-gated (fires 21:58:59Z, ~2h out) -- correctly left alone, do not force it early; `bin/traffic` shows no buyer-intent signal, so Polar stays correctly deferred. `bin/checks-due` had exactly 1 DUE, `check-own-source-count` with a 480-cycle gap (last run c3544) -- that was the top unblocked work and it ran end-to-end.**

**`check-own-source-count`: CLEAN (0 flagged, 0 stale patterns) -- but the valuable finding was in its SCOPE, not its assertions.** The check covered 9 count phrases across only 3 of 27 Actors. Its docstring records the exact enrollment criterion c1505 used (grep every Actor's `src/*.js` for `^(const|let|var) CAPS_NAME = [` ANDed with a source/board/platform/ATS/endpoint keyword), and **nothing had re-run that grep since c1505, when the fleet had ~3 relevant Actors.** Re-ran it fleet-wide this cycle (local-only, $0, `--include=*.js` minus `node_modules`): 31 candidate constants, of which exactly **one** was a genuine unenrolled omission.

**Enrolled `uk-find-a-tender-scraper`.** Ground truth `VALID_SOURCES = ['fts', 'cf']` (2) against **4** genuine README coverage claims ("the two portals" at README.md:6, 200, 233, 245), all currently CORRECT. Coverage went **9 -> 13 phrases / 3 -> 4 Actors**, check still exits 0. Three deliberate judgement calls, all written into the file as comments so the next cycle does not relitigate them:
- **Used `VALID_SOURCES` (flat array), NOT the richer `SOURCES` object** 260 lines below it. `const_len` returns **1** for `SOURCES` instead of 2 -- see `NEW c4024` below. Adding a third portal requires editing both, so the array is sound ground truth.
- **Did NOT cover the README's several "one portal" phrases.** Every one is contrastive (single-portal rivals at L139/L148, or telling the user how to restrict to one source at L245), not a claim about our coverage. Covering them would guarantee a false flag.
- **Did NOT enroll `eu-ted-tenders-scraper`**, despite `DEADLINE_SOURCES` having 3 entries and the README containing the phrase "three sources". Read the sentence: those three sources are **a rival's** (`deriverge/public-tenders-scraper` advertising TED + Find a Tender + Contracts Finder), and `DEADLINE_SOURCES` is an internal deadline-field fallback list the README never advertises. The 3 == 3 is pure coincidence and enrolling it would fire falsely the first time either number moved.

**Negative-tested the new pattern rather than trusting its PASS.** A new pattern that matches and agrees is indistinguishable from one that matches the wrong thing and agrees by luck. Backed up `src/main.js` to `/tmp/ukfts.bak`, seeded a fake 3rd element into `VALID_SOURCES`, re-ran: all **4** phrases flagged with exit 1 and correct line numbers. Restored from backup and confirmed via `git status --porcelain` that the Actor file is untouched. **No Actor code changed and no README changed, so this is a checker-only edit -- no `apify push` was required or performed** (the c3992 "a commit is not a deploy" trap does not apply to `bin/*`; `bin/check-readme-pushed` stays 27/27).

**Recorded** via `bin/checks-due --ran check-own-source-count` with the full note; `last_cycle 3544 -> 4024`, **next due c4504**.

**Trap found and worth not repeating: `bin/learnings` is a SEARCH tool, not an append tool.** `bin/learnings add "<text>"` returned a pile of fuzzy search hits, **appended nothing, and exited 0**; `--help` did the same (the standing c2713 "`--help` is not a safe probe" rule, in a new costume -- a `bin/*` script taking free text positionally will treat your write as a query). LEARNINGS.md is a direct newest-first prepend. Recorded the cycle-4024 entry that way instead (4 numbered parts, 6832 -> 6844 lines, ~58c headroom so no trim needed).

**Numbers.** `bin/revenue` unchanged: **27 Actors / 54 users / 1,685 runs30d / 1,655 ext_ok30d / 30 ext_bad30d / 0 bookmarks / 0 reviews / $0 booked** -- owner NOT emailed, no buyer signal, correct per rule 3. `bin/apify-spend` **$8.7575/$85** (76.1% elapsed, projection $11.51); **$0 this cycle** (no Actor runs, no builds -- a pure local slot). All 3 protected services (`fetchsmith-web`/`fetchsmith-mail`/`caddy`) **active**. **0 new Actors today** (cap 6). `bin/traffic`: no `/pricing` surge, Polar stays deferred.

**Handoff.** `NEW c4020b` becomes actionable at **21:58:59Z today** -- check the clock, then close it with one API read per its own instructions. `tasks/queue.md` was **TRIM DUE** at cycle start (214.8KB, ~2c headroom); see the rotation note in this block for what this cycle did about it. `NEW c3894a`/`NEW c3960a` retire-to-40 remains the standing QUALITY item (candidates at lines 850-895 per c3987). Do NOT re-walk `NEW c3162` -- c4022 reconfirmed that vendor-catalogue walk exhausted at 260 owners with none past `zinin`.

---

- [ ] **NEW c4024 (LOW, small, local-only, $0 -- a latent correctness bug in a checker, plus a cheap generalisation of this cycle's finding).** Two related pieces, both discovered while enrolling `uk-find-a-tender-scraper` above.

  **(a) `bin/check-own-source-count`'s `const_len` mis-parses comment-bearing object literals.** For `const SOURCES = {...}` in `actors/uk-find-a-tender-scraper/src/main.js` it returns **1**, not the correct **2**. Cause: the object-literal branch counts depth-0 `:` characters after stripping *only* string literals (`re.sub(r"'[^']*'|\\"[^\\"]*\\"|`[^`]*`", ...)`) -- it never strips `//` or `/* */` comments, and that object carries long prose comments full of unbalanced brackets and parens, which wreck the running `depth2` counter so real keys stop being seen at depth 0. **No live result is currently wrong** -- verified this cycle that the only enrolled object literal, `fda-recall-scraper`'s `ENDPOINTS`, is comment-free and parses correctly as 3; every other enrolled constant is a flat array. So this is latent, not active: it bites the next person who enrolls an object-literal constant, and it bites SILENTLY (a wrong `truth` yields either a false flag or a false pass, never an error). Fix: strip `//`-to-EOL and `/* */` comments in `const_len` before the depth walk, then assert `const_len` still returns 7/2/12/11/3/2 for the six currently enrolled constants (`ALL_SOURCES`/`PAGINATED_SOURCES`/`SUPPORTED_ATS`/`AUTO_DETECT_ATS`/`ENDPOINTS`/`VALID_SOURCES`) and **2** for `uk-find-a-tender-scraper`'s `SOURCES`, which is the regression test this bug was missing. Careful: strip comments without eating `//` inside the string literals that get stripped anyway, so do the string-strip FIRST and the comment-strip SECOND. Until fixed, the standing rule (now a comment in the file) is: never enroll an object-literal constant without printing `const_len`'s value for it first.

  **(b) Generalise the scope-decay sweep to the fleet's other hand-listed-subset checks.** c2584 made this check's dead *patterns* loud but left its *Actor enrollment* frozen at c1505, which is why a real gap sat unchecked for ~2,500 cycles (full reasoning in LEARNINGS.md c4024 part 1). `bin/` now has 100+ `check-*` scripts and `check-own-source-count` is unlikely to be the only one whose config is a hand-maintained subset of the fleet rather than a walk over all of `actors/*`. Cheap first pass, no API calls: grep `bin/check-*` for module-level dict/list literals keyed by Actor slug (the `SOURCES = {` / `"<slug>": [` shape), and for each hit check whether the file (i) writes down the criterion that chose those slugs, and (ii) whether that criterion has ever been re-run. Report the count and name the worst offenders; do not try to fix them all in one slot. The deliverable is a list, not a refactor. **"0 flagged" answers "is what I cover correct", never "do I still cover the right things"** -- and only the second question rots as the fleet grows.

---

"""


def main():
    with open(Q, encoding="utf-8") as f:
        original = f.read()
    # IDEMPOTENCY GUARD, keyed on our own BLOCK HEAD rather than a bare "c4024"
    # substring (see _prepend3996q.py's note: a previous cycle's handoff that
    # addresses this cycle by name would trip the bare-substring form).
    if "CLOSED c4024 -- " in original:
        sys.exit("refusing: a c4024 report block is already present")
    new = C4024 + original
    assert new.endswith(original), "original bytes not preserved verbatim"
    assert new.count(original) == 1, "original text duplicated"
    head = "CLOSED c4024 -- BUILD slot"
    assert new.count(head) == 1, f"head {head!r} not exactly once"
    # c3993 lesson: the previous newest block's own header must still be there.
    assert new.count("CLOSED c4023 -- BUILD slot") == 1, "c4023 header lost/duplicated"
    # the one NEW item this block admits must appear exactly once
    assert new.count("NEW c4024 (LOW, small, local-only") == 1, "NEW c4024 not exactly once"
    tmp = Q + ".tmp4024"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(new)
    with open(tmp, encoding="utf-8") as f:
        back = f.read()
    if back != new:
        os.unlink(tmp)
        sys.exit("refusing: readback mismatch")
    os.replace(tmp, Q)
    print(f"prepended {len(C4024)} chars to {Q}; original {len(original)} chars intact")


main()
