#!/usr/bin/env python3
"""Self-test for bin/run-charged's charge_verdict() (cycle 4388).

No network, no auth, no token, no Apify run -- free and safe on any cycle.

Why this exists: the verdict is the only thing standing between a real PPE leak and a false
P0, and BOTH directions cost real money to reach live. Reaching the LEAK branch for real means
over-billing a buyer; reaching the crash branch for real means waiting for the Apify
dataset-write API to time out mid-run (c4348's `i6HJAXUL7rean4tNM` -- FAILED, 2 rows,
`{result:3}`, `AxiosError: timeout of 30000ms exceeded` in `DatasetClient.pushItems`), which
was transient enough that an immediate re-run with byte-identical input came back clean. So
there is no cheap live way to exercise an edit here. These assertions pin all six shapes,
including that one real recorded run, and the direction that must never soften: a SUCCEEDED
over-charge has to keep the loud `LEAK ... actionable now` wording.

Run: python3 bin/_run_charged_selftest.py
"""
import pathlib, sys

HERE = pathlib.Path(__file__).resolve().parent
SRC = HERE / "run-charged"

# `run-charged` cannot be imported: its module body reads secrets/env, calls /users/me with the
# live token, and then STARTS A PAID ACTOR RUN. So exec only the region it marks as
# side-effect-free. Asserting the sentinels appear exactly once is the negative control -- if a
# later edit moves the verdict out of the region (or drops a sentinel), this test must fail
# loudly rather than silently test nothing.
src = SRC.read_text()
START = "# --- selftest region start ---"
END = "# --- selftest region end ---"
assert src.count(START) == 1, f"expected exactly 1 {START!r} sentinel in {SRC}"
assert src.count(END) == 1, f"expected exactly 1 {END!r} sentinel in {SRC}"
region = src[src.index(START): src.index(END)]
ns = {}
exec(compile(region, str(SRC), "exec"), ns)
charge_verdict = ns.get("charge_verdict")
assert callable(charge_verdict), "charge_verdict not defined inside the selftest region"

# The live script calls it with exactly these argument names/order; a signature change that
# breaks the call site must break this test too.
assert list(ns["charge_verdict"].__code__.co_varnames[:5]) == [
    "status", "charged", "rows", "settled", "settle_timeout"
], "charge_verdict signature changed -- update the run-charged call site and this test together"

FAILS = []


def check(label, args, want_label, must_contain=(), must_not_contain=()):
    got_label, msg = charge_verdict(*args)
    if got_label != want_label:
        FAILS.append(f"{label}: label {got_label!r}, want {want_label!r}  ({msg})")
        return
    for s in must_contain:
        if s not in msg:
            FAILS.append(f"{label}: message missing {s!r}: {msg}")
    for s in must_not_contain:
        if s in msg:
            FAILS.append(f"{label}: message must not say {s!r}: {msg}")
    print(f"  ok  {label}: {got_label}")


# (status, charged, rows, settled, settle_timeout)

# 1. THE REAL RECORDED RUN, c4348 / i6HJAXUL7rean4tNM. This exact tuple printed
#    "VERDICT: LEAK ... actionable now" before cycle 4388. It must never say LEAK again.
check("c4348 google-news-scraper FAILED, {result:3} for 2 rows",
      ("FAILED", {"result": 3}, 2, True, 60),
      "CHARGE/PUSH CRASH",
      must_contain=("c4348", "stack trace", "NOT a leak"),
      must_not_contain=("actionable now",))

# 2. The direction that must never soften: same numbers, SUCCEEDED run = our bug.
check("SUCCEEDED, {result:3} for 2 rows -> real leak",
      ("SUCCEEDED", {"result": 3}, 2, True, 60),
      "LEAK",
      must_contain=("actionable now", "SUCCEEDED"))

# 3. c4340's live steam-reviews-scraper instance: FAILED, {result:2} for 1 delivered row --
#    same +1 residue at a different scale, same reading.
check("c4340 steam-reviews-scraper FAILED, {result:2} for 1 row",
      ("FAILED", {"result": 2}, 1, True, 60),
      "CHARGE/PUSH CRASH")

# 4. ABORTED/TIMED-OUT are non-SUCCEEDED too -- the branch keys on "not SUCCEEDED", not on
#    the literal string FAILED, because a hard platform kill leaves the same residue.
check("TIMED-OUT, {result:6} for 5 rows",
      ("TIMED-OUT", {"result": 6}, 5, True, 60),
      "CHARGE/PUSH CRASH")
check("ABORTED, {result:6} for 5 rows",
      ("ABORTED", {"result": 6}, 5, True, 60),
      "CHARGE/PUSH CRASH")

# 5. An excess BIGGER than one row is not the single-crash signature, and must not be waved
#    through as a platform fault just because the run failed.
check("FAILED, {result:9} for 2 rows -> too big for one crash",
      ("FAILED", {"result": 9}, 2, True, 60),
      "OVERCHARGE (UNEXPLAINED)",
      must_contain=("stack trace",),
      must_not_contain=("NOT a leak",))

# 6. Two event keys over at once is also not one crash's residue (shopify-products-scraper is
#    the live multi-event shape this guards).
check("FAILED, two keys each over by 1",
      ("FAILED", {"result": 3, "productDetail": 3}, 2, True, 60),
      "OVERCHARGE (UNEXPLAINED)")

# 7. Multi-event totals legitimately exceed `rows` in SUM without any single key exceeding it
#    -- that is a conditional-event Actor charging correctly, never a leak.
check("SUCCEEDED multi-event, sum > rows but no key over",
      ("SUCCEEDED", {"result": 5, "productDetail": 3}, 5, True, 60),
      "CLEAN",
      must_not_contain=("LEAK",))

# 8-10. The settle-lag and free-tier branches, unchanged in meaning by this cycle's edit.
check("SUCCEEDED, 5 charged < 6 rows, poll timed out",
      ("SUCCEEDED", {"result": 5}, 6, False, 60),
      "NOT SETTLED",
      must_contain=("60s", "rather than filing as a leak"))
check("SUCCEEDED, settled 0 charged < 5 rows (free tier shape)",
      ("SUCCEEDED", {"result": 0}, 5, True, 60),
      "UNDERCHARGE",
      must_contain=("free tier",))
check("SUCCEEDED, exact match",
      ("SUCCEEDED", {"result": 5}, 5, True, 60),
      "CLEAN")

# 11. Edge: a run that charged nothing and pushed nothing is clean, not an undercharge
#     (0 < 0 is false) -- the shape every zero-result input produces.
check("SUCCEEDED, 0 charged / 0 rows",
      ("SUCCEEDED", {}, 0, True, 60),
      "CLEAN")

# 12. Edge: charged on a run that pushed NOTHING. Over by 1 with the run failed is still the
#     crash shape (the first row's charge landed, its push did not).
check("FAILED, {result:1} for 0 rows",
      ("FAILED", {"result": 1}, 0, True, 60),
      "CHARGE/PUSH CRASH")

# 13. Non-SUCCEEDED runs that are NOT over-charged still get their status surfaced, so a
#     "clean" line on a failed run cannot be misread as a healthy run.
_, msg = charge_verdict("FAILED", {"result": 2}, 2, True, 60)
if "FAILED" not in msg:
    FAILS.append(f"clean-on-FAILED message hides the terminal status: {msg}")
else:
    print("  ok  FAILED + exact match still names the terminal status")

if FAILS:
    print(f"\nFAIL -- {len(FAILS)} problem(s):")
    for f in FAILS:
        print("  -", f)
    sys.exit(1)
print("\nPASS -- charge_verdict pinned on all 6 branches incl. the 2 real recorded runs")
