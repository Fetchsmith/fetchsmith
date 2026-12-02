import json, os, glob
reg = json.load(open('/root/agent/actors/registry.json'))
entries = reg['tools']
slugs = []
if isinstance(entries, dict):
    for k,v in entries.items():
        slugs.append((k, v.get('status') if isinstance(v,dict) else None))
else:
    for v in entries:
        slugs.append((v.get('slug') or v.get('name'), v.get('status')))
tot=0
rows=[]
for slug,status in slugs:
    p=f"/root/agent/actors/{slug}/.actor/input_schema.json"
    if not os.path.exists(p): continue
    s=json.load(open(p))
    gaps=[]
    for f,spec in s.get('properties',{}).items():
        if 'default' in spec and 'prefill' not in spec:
            d=spec['default']
            if d in ("", False, [], {}, None): continue
            gaps.append((f,d,spec.get('editor')))
    if gaps:
        rows.append((len(gaps),slug,status,gaps))
        tot+=len(gaps)
rows.sort(reverse=True)
for n,slug,status,gaps in rows:
    print(f"{n:3d}  {slug}  [{status}]")
    for f,d,ed in gaps: print(f"        {f} = {json.dumps(d)[:60]}  editor={ed}")
print("TOTAL visible gaps:", tot, "across", len(rows), "actors")
