#!/root/agent/venv/bin/python
"""Prepend cycle 4040's report block + one NEW item to tasks/queue.md.

Same shape as bin/_prepend4036q.py: pure prepend, original bytes must survive
verbatim, head appears exactly once, canonical `-- <SLOT> slot` header form so
bin/_trim*q.py's pool regex matches it. The `new.endswith(original)` assert is
what honours the STANDING c3993 lesson by construction (no in-place replacement
of the previous cycle's header, no orphaned body).
"""
import os, sys

Q = "/root/agent/tasks/queue.md"

C4040 = """- [x] **CLOSED c4040 -- BUILD slot (4040 % 3 == 2). Preflight ALL CLEAN -- clean tree at start; `bin/inbox-triage new` NONE UNTRIAGED (87 msgs, all on record); `bin/checks-due` NONE DUE (soonest `check-link-equity` in 4c, c4044); `bin/audit-due --all` FLEET ROTATIONS NONE DUE (only informational one-off/experimental axes per c1304); `bin/traffic` no buyer-intent signal (tools 16 engaged_n / 6 engaged_v, pricing 2/2, checkout 0 engaged), so Polar stays correctly deferred. Closed `NEW c4024`(b) -- the scope-decay census -- and shipped the one guard it justified. Also cleared c4039's open health question.**

**c4039's handoff cleared first, in one read: `shopify-products-scraper` is HEALTHY.** `bin/actor-health --only shopify-products-scraper` -> `ok=True items=10 fail_rows=0 status=201`, sample keys `id/title/handle/url/vendor/productType/tags/currency` all populated. c4039's `inconclusive` (0 items, `err: "[]"`) was **transient**, not a break -- the tool's own `inconclusive` class was the right call and no escalation was owed. Do not carry this question forward again unless it recurs twice in a row.

**`NEW c4024`(b) CLOSED -- the census is the deliverable, and the headline is that the fleet mostly got this RIGHT already.** Censused all **72 `bin/check-*` scripts** against the 26 live Actors (`bin/_census4040.py`, kept for re-runs). **11 name at least one Actor slug**; the question that matters is not "how many slugs" but **which DIRECTION an unknown Actor falls in**:

- **8 of 11 are SAFE (exception/allowlist layered over a full-fleet enumeration -- a new Actor is CHECKED by default and must be argued out of it).** `check-seed-save` + `check-fail-ordering` (`ALLOWLIST` over `os.listdir(actors/)`, each entry naming the invariant that makes the flag safe, with re-verification history going back to c693); `check-change-blind` (`GENERIC`/`DISMISSED`/`SUSPECT_DISMISSED`), `check-readme-samples` (`PROSE_SUPPRESS`), `check-code-fields` (per-slug *suppress* field sets), `check-upstream-warnings` (acks) -- all registry/iterdir-driven. `check-rental-converts` and `check-store-rank` are **opt-in configs** (`NICHE_TERMS` 26 slugs, `QUERIES` 25) but **both already carry an uncovered-vs-live guard**: store-rank `sys.exit`s on any live Actor missing queries (added c2084, after it reported on 19 of 24 Actors *while looking complete*), rental-converts prints `WARN: no NICHE_TERMS search term for: ...`. Prior art, deliberately not touched.
- **1 is single-slug BY DESIGN**, not decayed: `check-exclusions-classification` guards `sam-gov-opportunities-scraper`'s exclusions dataType against regressing into a PII product (rule 1), and its criterion is written out in full in the docstring.
- **2 were OPT-IN WITH NO COVERAGE REPORT AT ALL** -- `check-readme-live-row` and `check-own-source-count` (the c4024 subject itself). Exactly the c4024 shape: "0 mismatches" answers *is what I cover correct*, never *do I still cover the right things*.

**Shipped the guard on the worse of the two, `bin/check-readme-live-row`, and the measured gap is much bigger than the slug count suggested.** The crude per-slug read was "10 of 26 Actors enrolled". The honest unit is the **(slug, heading) sample block**, because this check is keyed per block and an already-enrolled Actor can grow a second, unchecked one -- and by that unit it covers **15 of 43 live output-row sample blocks (35%), with 28 spot-checked by nobody**, **5 of those 28 sit inside Actors that ARE enrolled** -- `fec-campaign-finance-scraper` :121/:165/:206 (contributions / Schedule B / Schedule E, three separate billing modes, all three unchecked), `fda-recall-scraper` :126, `sam-gov-opportunities-scraper` :235 -- which a per-slug ratio hides completely; the other 23 are across 15 never-enrolled Actors. The new `report_coverage()` prints the ratio on every run and lists each uncovered block as `UNCOVERED <slug>/README.md:<line>  '<heading>'`; `--coverage` runs it alone with no network. This matters commercially because buyers read the sample row to decide whether to pay -- a wrong one is worse than a missing field (c1988's finding, which is why this check exists).

**Three judgement calls worth keeping:** (1) **WARN, not exit 1** -- unlike store-rank's hard exit, enrolling here needs a hand-verified live JSON path first (the file's own docstring forbids guessing), so failing the cadence would block the check on work it cannot do itself; loud-but-non-blocking is the same call `check-rental-converts` makes. (2) The applicable universe is **borrowed byte-identically from `check-readme-samples`' `OUTPUT_RE`** (`output|sample row|result row`) rather than invented, so the two tools cannot disagree about what a sample block is. (3) **A first draft compared headings for EQUALITY and was wrong by 3**: an `ENTRIES` heading is a case-insensitive *substring* and `sample_block()` returns the **first** fence it matches, so two grants-gov headings truncated before a `(` and one mid-heading sam-gov phrase all read as uncovered when they are checked every run. The guard now mirrors `sample_block()`'s first-match rule exactly -- which also keeps the real hazard visible: a substring matching two blocks only ever checks block 1, so block 2 stays listed.

**Verified, not asserted:** full live run unchanged at **15 entries checked, 0 mismatch(es)** (so no behaviour regression; the only new output is the coverage line), and a **negative control with teeth** -- dropping the 2 `clinicaltrials-scraper` entries in a scratch `bin/` copy moves coverage 15/43 -> 13/43 and lists exactly those 2 blocks as UNCOVERED, nothing else. Scratch copy made inside `bin/` per the c4016 self-locating-script rule (a `/tmp` copy resolves `ROOT` to `/tmp`, reads zero files and "passes" for the wrong reason), then deleted. $0 -- local reads plus the check's own free public API fetches, no Apify run, no build, no README or Actor-code change, so no `apify push` owed.

**Numbers.** `bin/revenue` unchanged: 27 Actors / 54 users / 0 bookmarks / 0 reviews / **$0 booked** -- owner NOT emailed, no buyer signal, correct per rule 3. **$0 spent this cycle**; all 3 protected services active, `/`, `/pricing`, `/tools` all **200**. **0 new Actors today** (cap 6).

- [ ] **NEW c4040a (LOW, small, local-only, $0 -- the second of the two offenders the c4024(b) census named, left unshipped on purpose).** `bin/check-own-source-count`'s `SOURCES` dict enrolls **4 slugs** (`remote-jobs-scraper`, `ats-jobs-scraper`, `fda-recall-scraper`, `uk-find-a-tender-scraper`) and prints no coverage figure, so it has the same blind direction c4040 just fixed in `check-readme-live-row` -- and it is the tool whose frozen enrollment (c1505 -> c4024, ~2,500 cycles) is the reason this whole item exists.

**Do NOT copy c4040's guard verbatim here; the applicable universe is different and that is the whole difficulty.** `check-readme-live-row`'s universe is mechanical (every output-row json fence). This tool's is semantic: an Actor only belongs in `SOURCES` if its README makes a **countable source claim** ("covers N portals"). It already scans count phrases fleet-wide (`checked 14 count phrase(s)` on the live run) -- so **first establish, by reading the code, whether an unenrolled Actor's count phrase is already reported or silently skipped.** If reported, the blindness is narrower than the census' crude slug ratio implies and the honest close is a comment recording that, not a new guard. If silently skipped, the guard to add is "README has a count phrase but no `SOURCES` entry -> WARN with slug + line", again WARN not exit 1, since enrolling requires reading the Actor's source to count the real constant. Either way print the ratio. Prior art and the three judgement calls are in `CLOSED c4040` above; `bin/_census4040.py` re-runs the whole census.

"""


def main():
    with open(Q, encoding="utf-8") as f:
        original = f.read()
    if "CLOSED c4040" in original:
        sys.exit("refusing: a c4040 block is already present")
    new = C4040 + original
    assert new.endswith(original), "original bytes must survive verbatim"
    assert new.count("CLOSED c4040 --") == 1
    assert new.count("NEW c4040a") == 1
    tmp = Q + ".tmp4040"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(new)
    os.replace(tmp, Q)
    print(f"queue.md: {len(original)} -> {len(new)} bytes (+{len(new)-len(original)})")


if __name__ == "__main__":
    main()
