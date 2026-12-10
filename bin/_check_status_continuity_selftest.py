#!/root/agent/venv/bin/python
"""Self-test for bin/check-status-continuity. No network, no auth, no platform cost.

Filed as queue `NEW c4420a`: the check grew three behaviours at cycle 4420 (forward-claim
checking, the quote/attribution + conditional + "also-correct" exclusions, the
worker.log-bounded upper window) and started running 48x/day from `worker/run.sh`, but the
five mutations that verified it at c4420 were run against throwaway temp copies and then
discarded. Rebuilds those five as permanent assertions, via a synthetic STATUS.md/worker.log
pair so the real ground-truth files are never touched (added `--log` to the script for exactly
this -- it previously only took --status/--queue).

The two false-positive shapes (c, d below) matter most: a regression there fires a cycle-end
alarm every ~30 minutes that everyone learns to ignore, which is worse than missing a real one.

Uses sentinel cycle numbers in the 90000s, nowhere near the real fleet's ~4400s, so nothing in
this file can collide with a real header in STATUS_ARCHIVE.md/queue_archive.md/settled_records.md
(those files are read for real by the queue leg even in this test -- only tasks/queue.md and
state/STATUS.md and logs/worker.log are swapped for synthetic copies).

Follows the c2688 standing rule: sys.dont_write_bytecode, invalidate_caches, and unlink any
stale extensionless .pyc BEFORE the first load.
"""
import contextlib
import importlib
import io
import os
import sys
import tempfile

sys.dont_write_bytecode = True
BIN = os.path.dirname(os.path.abspath(__file__))
for stale in ("check-status-continuity.pyc",
              "check-status-continuity.cpython-%d%d.pyc" % sys.version_info[:2]):
    p = os.path.join(BIN, "__pycache__", stale)
    if os.path.exists(p):
        os.unlink(p)
importlib.invalidate_caches()
from importlib.machinery import SourceFileLoader  # noqa: E402

csc = SourceFileLoader("csc", os.path.join(BIN, "check-status-continuity")).load_module()

RAN, FAIL = [], []


def run(status_text, log_text="", window=0):
    """Run csc.main() against a synthetic status/log pair, return (exit_code, stdout)."""
    with tempfile.TemporaryDirectory() as d:
        status_path = os.path.join(d, "STATUS.md")
        log_path = os.path.join(d, "worker.log")
        with open(status_path, "w") as f:
            f.write(status_text)
        with open(log_path, "w") as f:
            f.write(log_text)
        old_argv = sys.argv
        sys.argv = [
            "check-status-continuity",
            "--status", status_path,
            "--log", log_path,
            "--queue-window", str(window),
        ]
        buf = io.StringIO()
        code = 0
        try:
            with contextlib.redirect_stdout(buf):
                csc.main()
        except SystemExit as e:
            code = e.code or 0
        finally:
            sys.argv = old_argv
        return code, buf.getvalue()


def check(name, code, out, want_code, want_substr, forbid_substr=None):
    RAN.append(name)
    ok = code == want_code and want_substr in out
    if forbid_substr is not None:
        ok = ok and forbid_substr not in out
    if not ok:
        FAIL.append(
            "%s: got code=%r want=%r; want_substr=%r forbid_substr=%r present=%r\n---\n%s"
            % (name, code, want_code, want_substr, forbid_substr,
               (forbid_substr in out) if forbid_substr else None, out)
        )


# ---- baseline: a clean block with no claims at all is clean -------------------------------
N0 = 90000  # 90000 % 3 == 0
code, out = run(f"Updated: 2026-01-01 00:00 UTC by cycle {N0} (claude-sonnet-5). Clean block.\n")
check("baseline clean block exits 0 with no violations",
      code, out, 0, "NONE MISSING",
      forbid_substr="FIX NOW")

# ---- (a) wrong OWN claim in the newest block -> exit 1 + "FIX NOW" -------------------------
N1 = 90001  # 90001 % 3 == 1
status_a = (
    f"Updated: 2026-01-01 00:00 UTC by cycle {N1} (claude-sonnet-5). "
    f"This is a build slot because {N1} % 3 == 0 (wrong on purpose).\n"
)
code, out = run(status_a)
check("(a) wrong OWN claim in newest block", code, out, 1, "FIX NOW")

# ---- (b) wrong FORWARD claim in the newest block -> exit 1 + "FORWARD claim about cycle" --
N2 = 90002  # 90002 % 3 == 2
status_b = (
    f"Updated: 2026-01-02 00:00 UTC by cycle {N2} (claude-sonnet-5). "
    f"Next, cycle {N1} is {N1} % 3 == 2 (a build slot).\n"
)
code, out = run(status_b)
check("(b) wrong FORWARD claim in newest block",
      code, out, 1, f"FORWARD claim about cycle {N1}")

# ---- (c) the same wrong claim preceded by `note said "..."` -> exit 0 ---------------------
status_c = (
    f"Updated: 2026-01-01 00:00 UTC by cycle {N1} (claude-sonnet-5). "
    f"An earlier note said \"{N1} % 3 == 0\" which was wrong.\n"
)
code, out = run(status_c)
check("(c) quoted/attributed wrong claim is excluded",
      code, out, 0, "SLOT TYPES OK", forbid_substr="FIX NOW")

# ---- (d) the same wrong claim preceded by `if` -> exit 0 ----------------------------------
status_d = (
    f"Updated: 2026-01-01 00:00 UTC by cycle {N1} (claude-sonnet-5). "
    f"If `{N1} % 3 == 0` then treat this as a quality slot.\n"
)
code, out = run(status_d)
check("(d) conditional wrong claim is excluded",
      code, out, 0, "SLOT TYPES OK", forbid_substr="FIX NOW")

# ---- (e) a block whose cycle is rc=0 in the log but absent from the file -> exit 1 + MISSING
N3, N4 = 90010, 90011
status_e = f"Updated: 2026-01-03 00:00 UTC by cycle {N3} (claude-sonnet-5). Only {N3} has a block.\n"
log_e = f"cycle={N3} model=claude-sonnet-5 start\ncycle={N3} rc=0 turns=5\n" \
        f"cycle={N4} model=claude-sonnet-5 start\ncycle={N4} rc=0 turns=5\n"
code, out = run(status_e, log_e)
check("(e) rc=0 cycle missing its block", code, out, 1, "MISSING")
check("(e) names the missing cycle number", code, out, 1, f"cycle {N4}")

print("\n".join("FAIL  " + f for f in FAIL) if FAIL else "", end="")
print("%s %d/%d checks" % ("FAIL" if FAIL else "ALL PASS", len(RAN) - len(FAIL), len(RAN)))
sys.exit(1 if FAIL else 0)
