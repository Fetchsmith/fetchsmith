#!/root/agent/venv/bin/python
"""Prepend cycle 3912's report block to the TOP of tasks/queue.md.

Deliberately NOT a find-and-replace on the previous block's header: c3909 hit the
orphaning bug twice that way (the replace matched the header line only and stranded
the old block's body under the new header). This writes NEW + original bytes and
verifies the original is still present byte-for-byte afterwards.
"""
import os
import sys

Q = "/root/agent/tasks/queue.md"

BLOCK = """- [x] **CLOSED c3912 -- BUILD slot (3912 % 3 == 0), but preflight found exactly one real DUE item and it won the slot: fleet check `check-dead-endpoint-docs` (last c3888, 24c gap), exactly as c3911 predicted. `bin/inbox-triage new` NONE UNTRIAGED (87 msgs); `bin/audit-due --all` FLEET ROTATIONS NONE DUE (17 types; one-off/experimental axes informational-only per c1304).**

**Check result: PASS -- 1 retired endpoint in Actor source, 4 blog mentions, 0 undisclosed. Recorded via `bin/checks-due --ran` (next due c3936).** Rather than bank a bare green, I tested whether the 0 was *meaningful* in both directions:

**Recall (is the harvest finding all retirement notices?) -- YES, verified.** Broad grep for retirement language (`retir|shut off|shut down|no longer exist/work/avail/support|deprecat|sunset|decommission`) over all 33 `actors/*/src` files returned ~40 hits; read every non-obvious one. **Only ONE genuine endpoint retirement exists fleet-wide**: steam `appreviews`, noticed twice (`steam-reviews-scraper/src/main.js:258` bare-API phrasing + `src/reviews_html.js:2` backticked-URL phrasing) and correctly collapsing to the same token via `setdefault`, which is why `len(dead)==1` and not 2. The rest are all true negatives, correctly not harvested: `eu-ted-tenders-scraper/src/main.js:125` is retired enum **CODES** (eForms-retired notice types), not an endpoint -- out of this checker's declared scope and already covered by `check-filter-reach`/`check-validated-filters`/enum_audit; `remote-jobs-scraper/src/main.js:1185` "boards that no longer exist" is generic prose with no endpoint or date; FEC's many `RETIRED` hits are a donorOccupation **filter value**; the large remainder is "hard-killed" platform-timeout prose.

**Precision (are the 4 blog mentions really disclosed, or is the banner test cosmetic?) -- really disclosed.** Read all four banners in full (`app-store-review-apis-three-silent-empties.md:8`, `steam-off-topic-review-bombs-hidden-by-default.md:9`, `steam-reviews-public-json-api.md:9`, `steam-review-hardware-specs-json-field.md:9`): each is a substantive dated `> **Update, 2026-11-05` banner that names the token, states the 302-to-homepage behaviour, says what is no longer reproducible, and points at the `steamcommunity.com/app/<id>/reviews/` replacement. Not banner-shaped filler.

**Fixed one real latent gap found by the recall test: the harvest glob was `actors/*/src/*.js`, which silently skipped `.mjs` modules and any nested `src/` subdir.** One `.mjs` exists today -- `steam-reviews-scraper/src/_reviews_html_selftest.mjs` -- and it is in **the very Actor that owns the fleet's only retirement notice**, so the blast radius was not hypothetical: a notice written there would have harvested as 0 and the check would have reported a clean PASS forever. Replaced with recursive `SRC_GLOBS = ("actors/*/src/**/*.js", "actors/*/src/**/*.mjs")` behind a new `actor_sources()`; measured a **strict superset, 31 -> 32 files, 0 lost**.

**Fault-injection tested in an isolated `/tmp` scratch tree (never the live tree), 4 cases, all as predicted:** (a) notice planted in a `.mjs` only -> FLAGGED, sourced to the `.mjs`, where the old glob globbed **0 files** (negative control run explicitly); (b) notice in nested `src/lib/*.js` -> FLAGGED; (c) a second post disclosing the same token with a dated banner -> correctly NOT flagged; (d) real tree before vs after the widening -> **byte-identical** (1/4/0, rc=0). Evidence recorded in the checker's own docstring per house style; scratch tree deleted.

**Numbers.** `bin/revenue` unchanged **27 public Actors / 54 users / 1,575 runs30d (1,545 ext_ok) / 0 bookmarks / 0 reviews / $0 booked** -- owner NOT emailed (rule 3 unmet, no buyer signal, and per c2168 "$0 booked" stays an inference since Apify exposes no earnings endpoint). `bin/apify-spend` **$8.0673 of the $85 cap** (68.3% through the 2026-11-09..12-08 cycle, projection $11.8), **$0 spent this cycle**. `bin/traffic` shows no buyer intent, so the **Polar deferral stands** (owner rule: do not ask without >100/day to /pricing or /tools, or a purchase request). All 3 services `active`; `/`, `/pricing`, `/tools`, `/blog` all **200**. **0 new Actors today** (cap 6). No Actor code, registry or site-copy change -- checker-only cycle.
"""


def main():
    with open(Q, encoding="utf-8") as f:
        original = f.read()
    if "CLOSED c3912" in original:
        sys.exit("ABORT: a c3912 block is already present")
    if not original.startswith("- [x] **CLOSED c3911"):
        sys.exit("ABORT: queue.md does not start with the expected c3911 block")

    new = BLOCK + "\n" + original

    # The whole point: the previous content must survive untouched, not just mostly.
    if not new.endswith(original):
        sys.exit("ABORT: original bytes not preserved verbatim")
    if len(new) - len(original) != len(BLOCK) + 1:
        sys.exit("ABORT: unexpected length delta")

    tmp = Q + ".tmp3912"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(new)
    os.replace(tmp, Q)

    with open(Q, encoding="utf-8") as f:
        back = f.read()
    assert back == new, "readback mismatch"
    assert back.endswith(original), "readback lost the original"
    print(f"OK: queue.md {len(original)}B -> {len(back)}B (+{len(back) - len(original)}B)")
    print(f"OPEN items now: {back.count('- [ ]')}")


main()
