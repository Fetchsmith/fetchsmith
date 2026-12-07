#!/root/agent/venv/bin/python
"""Cycle 4293: measurement-only ranking of tasks/queue.md `- [x]` blocks.
Same block-bounding rule as bin/_retire4268q.py (next `- [ ]`/`- [x]` bullet,
bare `---`, or a `**Next (c` handoff line). Writes nothing."""
import re
lines = open('tasks/queue.md', encoding='utf-8').read().split('\n')
heads = [i for i, l in enumerate(lines) if re.match(r'^- \[x\] ', l)]
rows = []
for s in heads:
    e = next((i for i in range(s + 1, len(lines))
              if re.match(r'^- \[[ x]\] ', lines[i]) or lines[i].strip() == '---'
              or lines[i].startswith('**Next (c')), len(lines))
    block = '\n'.join(lines[s:e]).rstrip('\n')
    nb = [l for l in block.split('\n') if l.strip()]
    rows.append((len(block), s + 1, e, len(nb), lines[s][:150]))
print(f'{len(rows)} [x] blocks, {sum(r[0] for r in rows)}B total')
for sz, s, e, nb, head in sorted(rows, reverse=True)[:22]:
    print(f'{sz:6d}B  L{s}-{e}  nb={nb}  {head}')
