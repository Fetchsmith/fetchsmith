import re,html,sys
for fn in sys.argv[1:]:
    t=open(fn,encoding='utf-8',errors='replace').read()
    t=re.sub(r'(?is)<(script|style|svg|nav|header|footer)[^>]*>.*?</\1>',' ',t)
    m=re.search(r'(?is)<main[^>]*>(.*?)</main>',t)
    if m: t=m.group(1)
    t=re.sub(r'(?s)<[^>]+>',' ',t); t=html.unescape(t)
    t=re.sub(r'[ \t\r]+',' ',t); t=re.sub(r'\n\s*\n+','\n',t)
    print('########',fn)
    print(t.strip())
