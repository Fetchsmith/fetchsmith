import json,glob,gzip,collections,sys,datetime
TARGETS=["Nx-zDHub","stylecrawl-pilot","SiteLinkDiscovery"]
paths=["/var/log/caddy/fetchsmith.access.log"]+sorted(glob.glob("/var/log/caddy/*.log.gz"))
cut=datetime.datetime(2026,12,2,0,0,tzinfo=datetime.timezone.utc).timestamp()
agg={t:{"hits":0,"ips":collections.Counter(),"hours":set(),"paths":collections.Counter(),
        "status":collections.Counter(),"static":0,"uas":collections.Counter()} for t in TARGETS}
for p in paths:
    op=gzip.open if p.endswith(".gz") else open
    try: f=op(p,"rt",errors="replace")
    except OSError: continue
    for line in f:
        if not any(t in line for t in TARGETS): continue
        try: r=json.loads(line)
        except Exception: continue
        ts=r.get("ts",0)
        if ts<cut: continue
        ua=" ".join(r.get("request",{}).get("headers",{}).get("User-Agent",[""]))
        for t in TARGETS:
            if t.lower() in ua.lower():
                a=agg[t]; a["hits"]+=1
                a["ips"][r.get("request",{}).get("remote_ip","?")]+=1
                a["hours"].add(datetime.datetime.fromtimestamp(ts,datetime.timezone.utc).strftime("%m-%d %H"))
                uri=r.get("request",{}).get("uri","?")
                a["paths"][uri]+=1
                a["status"][r.get("status","?")]+=1
                if uri.startswith("/static/"): a["static"]+=1
                a["uas"][ua]+=1
    f.close()
for t in TARGETS:
    a=agg[t]
    print(f"\n===== {t}: {a['hits']} hits/7d, {len(a['ips'])} IPs, {len(a['hours'])} distinct hours, static={a['static']}")
    print("  status:",dict(a["status"]))
    print("  top IPs:",a["ips"].most_common(5))
    print("  UA variants:",[ (u[:95],n) for u,n in a["uas"].most_common(3)])
    print(f"  {len(a['paths'])} distinct paths; top 12:")
    for u,n in a["paths"].most_common(12): print(f"    {n:5}  {u}")
