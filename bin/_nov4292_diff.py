#!/root/agent/venv/bin/python
"""c4292 verification: list exactly which claimed handles the new BACKREF filter drops.

Runs scan() twice -- once with claimed_handles() as shipped, once monkeypatched back to the
pre-c4292 handles() -- and diffs the (slug, doc, line) -> claimed-handle sets, so the
dropped set can be hand-read in context instead of trusted from a count.
"""
import importlib.machinery
import importlib.util

spec = importlib.util.spec_from_loader(
    "cnc", importlib.machinery.SourceFileLoader(
        "cnc", "/root/agent/bin/check-novelty-claims"))
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


def snapshot():
    out = {}
    for slug in m.slugs(None):
        claims, _ = m.scan(slug)
        for c in claims:
            out.setdefault((c["slug"], c["doc"], c["line"]), set()).update(c["claimed"])
    return out


after = snapshot()
new_ch = m.claimed_handles
m.claimed_handles = m.handles          # pre-c4292 behaviour
before = snapshot()
m.claimed_handles = new_ch

print(f"claims: before={len(before)} after={len(after)}")
for key in sorted(before):
    lost = before[key] - after.get(key, set())
    if lost:
        print(f"\n{key[0]}  {key[1]}:{key[2]}  dropped {len(lost)}:")
        for h in sorted(lost):
            print(f"    {h}")
gained = {k: after[k] - before.get(k, set()) for k in after}
print("\ngained (must be empty):",
      {k: v for k, v in gained.items() if v} or "none")
