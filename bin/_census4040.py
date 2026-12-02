#!/usr/bin/env python3
"""c4024(b) census: which bin/check-* scripts carry a HAND-MAINTAINED subset of
Actor slugs instead of walking actors/*, and do they write down the criterion
that chose those slugs?

Deliverable is a LIST, not a refactor (per tasks/queue.md NEW c4024(b)).
Run: python3 bin/_census4040.py [--verbose]
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ACTORS = sorted(p.name for p in (ROOT / "actors").iterdir()
                if p.is_dir() and not p.name.startswith("_"))
FLEET = set(ACTORS)

# Does the script discover Actors dynamically (a walk) rather than naming them?
WALK = re.compile(r"""actors["']?\s*\)?\s*\.(?:glob|iterdir|rglob)|
                      glob\.glob\([^)]*actors|
                      os\.listdir\([^)]*actors|
                      iterdir\(\)|
                      registry\.json""", re.X)

# A criterion written down near the literal: why THESE slugs.
CRITERION = re.compile(
    r"(criteri|chosen because|chose |selected because|enrolled|enrolment|enrollment|"
    r"only .{0,40}(actors?|slugs?) (that|which|with)|subset of|"
    r"re-?run|re-?check(?:ed)? .{0,30}(selection|enrol))", re.I)

rows = []
for f in sorted((ROOT / "bin").glob("check-*")):
    src = f.read_text(errors="replace")
    named = sorted({s for s in FLEET if f'"{s}"' in src or f"'{s}'" in src})
    if not named:
        continue
    walks = bool(WALK.search(src))
    # Only the lines that actually mention a slug + 3 lines of context each way,
    # so "criterion documented" means documented AT the literal, not anywhere.
    lines = src.splitlines()
    hit_idx = [i for i, ln in enumerate(lines) if any(s in ln for s in named)]
    ctx = "\n".join("\n".join(lines[max(0, i - 4):i + 4]) for i in hit_idx)
    rows.append({
        "file": f.name,
        "n": len(named),
        "walks": walks,
        "criterion": bool(CRITERION.search(ctx)),
        "named": named,
    })

print(f"fleet = {len(ACTORS)} Actors; {len(list((ROOT/'bin').glob('check-*')))} check-* scripts; "
      f"{len(rows)} name at least one slug\n")

hand = [r for r in rows if not r["walks"]]
both = [r for r in rows if r["walks"]]

def show(title, group):
    print(f"== {title} ({len(group)})")
    print(f"{'file':40} {'slugs':>5} {'cover':>6}  criterion")
    for r in sorted(group, key=lambda r: (r["criterion"], -r["n"])):
        cov = "ALL" if r["n"] == len(ACTORS) else f"{r['n']}/{len(ACTORS)}"
        print(f"{r['file']:40} {r['n']:>5} {cov:>6}  "
              f"{'documented' if r['criterion'] else 'NOT WRITTEN DOWN'}")
    print()

show("HAND SUBSET -- no walk over actors/*, slugs are the whole universe", hand)
show("WALKS actors/* -- slug literals are exceptions/allowlists, not coverage", both)

if "--verbose" in sys.argv:
    for r in sorted(hand, key=lambda r: -r["n"]):
        missing = sorted(FLEET - set(r["named"]))
        print(f"-- {r['file']}: {r['n']} named, {len(missing)} UNCOVERED")
        if missing:
            print("   missing:", ", ".join(missing))
