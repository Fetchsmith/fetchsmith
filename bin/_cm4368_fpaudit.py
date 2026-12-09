import json,glob,gzip,collections
paths=["/var/log/caddy/fetchsmith.access.log"]+sorted(glob.glob("/var/log/caddy/*.log.gz"))
MARK="com_acym"
st=collections.Counter(); uris=collections.Counter(); uas=collections.Counter(); ips=set()
tot=0
for p in paths:
    op=gzip.open if p.endswith(".gz") else open
    try: f=op(p,"rt",errors="replace")
    except OSError: continue
    for line in f:
        tot+=1
        if MARK not in line: continue
        try: r=json.loads(line)
        except Exception: continue
        uri=r.get("request",{}).get("uri","?")
        if MARK not in uri: continue
        st[r.get("status","?")]+=1
        uris[uri]+=1
        uas[" ".join(r.get("request",{}).get("headers",{}).get("User-Agent",[""]))]+=1
        ips.add(r.get("request",{}).get("remote_ip","?"))
    f.close()
print(f"FP AUDIT marker={MARK!r} over ENTIRE log history ({tot} lines, {len(paths)} files)")
print("  matched requests:",sum(st.values()))
print("  status breakdown:",dict(st))
print("  200s:",st.get(200,0),"  distinct URIs:",len(uris),"  distinct IPs:",len(ips))
print("  UAs:",uas.most_common(5))
print("  URIs:",[u[:120] for u in uris])
