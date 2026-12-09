import io

NEW = """## Cycle 4368 -- bucket a crawler on WHAT IT ASKS FOR, not on how distributed it is; and prefer a PATH marker over a UA marker whenever the dictionary is narrow

`bin/channel-mix` came due after 336 cycles (last run c4032) and its `unclassified` bucket had regrown
**40.3% -> 48.1%** of external traffic -- the exact drift c4032 had just finished fixing. The docstring's
own instruction ("a big row here is a missing engine") held again: the top three *named* rows were all
real, classifiable agents, 659 hits/7d between them. All three are now classified, `unclassified` is back
to **43.0%**, and the headline **AI:SEARCH stayed at 3.60:1**. Four transferable lessons.

**1. The SCANNER_PATH-vs-SCANNER_UA choice is decided by DICTIONARY WIDTH, and the c3020 note had
already written the rule down -- read it before adding a self-naming scanner to the UA list.** `Nx-zDHub`
(398 hits/7d, 3 IPs inside one /24, 65 distinct hours) names itself in the UA, so the reflex is
`SCANNER_UA`. Wrong call here. c3020 put `TLM-Audit-Scanner` in `SCANNER_UA` *specifically because* its
dictionary was too wide for path markers (1500 hits across 1497 distinct paths -- a path rule would have
needed 1497 entries). `Nx-zDHub` is the opposite extreme: **398 hits to exactly ONE path**, the Joomla
AcyMailing subscriber-dump probe
(`/index.php?option=com_acym&ctrl=frontentityselect&task=loadEntityFront&entity=list&columns=id,name`).
One `com_acym` path marker therefore catches 100% of it *and* generalises -- it immediately also caught
the 4th IP on a completely different UA (`Python/3.10 aiohttp/3.14.5`) and a param-reordered variant of
the same URL. **General rule: match the narrowest stable thing that identifies the BEHAVIOUR. A UA is a
self-declaration the next attacker will change; the exploit path is the thing they cannot change without
giving up the exploit.** Corollary for the self-test: assert the path rule fires for a *second, unrelated*
UA, because that generality is the entire reason it is not a UA rule.

**2. Distribution is not evidence of malice -- `SiteLinkDiscovery/0.1` has a worse IP profile than the
scanner and is still not one.** 71 hits from **44 IPs** (1-6 hits each) with 17 404s *looks* like a
distributed probe fleet, and a bucket-on-shape heuristic would have called it `scanner`. But its 13
distinct paths are, without exception, feed/sitemap discovery endpoints -- `/feed.xml`, `/feed/`, `/rss`,
`/rss.xml`, `/atom.xml`, `/sitemap.xml`, `/sitemap_index.xml`, `/sitemap.txt`, `/wp-sitemap.xml`,
`/robots.txt`, `/` -- each probed ~6x. The 404s are just the feed paths this site does not serve, not a
dictionary walk. Not one requested path is an exploit or a secret. It fails SCANNER_PATH's own stated
intent bar ("intent is unambiguous"), so it is `other_bot`, same reading as the `lumonews` feed-poller.
**Rule: classify on the REQUESTED RESOURCE, which encodes intent; IP count, burstiness and 404 rate are
corroborating detail only.** The reverse error is the expensive one -- `scanner` is the bucket we quote
as hostile traffic.

**3. `0 404s` + `fetches /static/*` is the signature of a *polite* crawler, and it still is not AI.**
`stylecrawl-pilot/0.1 (+shinwonl@berkeley.edu)` -- 190 hits, 1 GCP IP, **1 distinct hour, 190 requests
to 190 DISTINCT paths, zero 404s** (135x200, 27x206, 28x302), starting at `/robots.txt` and walking the
whole site graph once, including 28 `/static/*` asset fetches. It passes the one test that usually
separates answer engines from crawlers (it renders pages), and it ships a human contact address. It is
still `other_bot`, because the test that actually matters is **per-query vs breadth-first**: a single
one-shot pass over every URL is a crawl, not a response to anybody's question. Same verdict path as
`shapbot`/`keenablebot`. **Being well-behaved is not the same as being a channel** -- `other_bot` is
defined as "neither a buyer nor a channel", and a research pilot is neither.

**4. The two c4032 verification habits paid off again; both are now cheap and routine.** (a) **Check what
the fix does to the HEADLINE, not just the bucket:** predicted the deltas before re-running and got
`scanner` 2420 -> 2818 (+398, exactly the measured Nx-zDHub count), `other_bot` 2023 -> 2282,
`unclassified` 6169 -> 5510 (-659), and **`AI:SEARCH` unchanged at 3.60:1**. A noise-reclassification
that provably does not move the quoted ratio is cheap to accept; one that moved it would need far more
justification. (b) **Break it on purpose and confirm the NEGATIVE control fails:** self-test 28 -> 35
assertions, 3 of them negative, then hoisted `SCANNER_PATH` above the UA buckets on a backup copy and
confirmed the ordering guard FAILS (34/35, `got ('scanner', 'com_acym')`) before restoring to ALL PASS
(35/35). That ordering is load-bearing -- it is the only reason a real engine fetching an odd path keeps
its own bucket -- and c4032 flagged exactly this dependency as fragile, so it now has a test.

**Also, a field-name trap worth 30 seconds next time:** Caddy's JSON access log puts the client address
at `request.remote_ip`, **not** `client_ip`. My first measurement pass silently reported `1 IPs` for all
three agents (every lookup returned the `"?"` default), which is a plausible-looking number that would
have changed two of the three verdicts -- `Nx-zDHub` is 3 IPs and `SiteLinkDiscovery` is 44. **A missing
dict key defaulting to a constant is indistinguishable from a real finding of "one IP"; sanity-check an
IP count against the hit count before reasoning from it.**

"""

p = 'notes/LEARNINGS.md'
with io.open(p, encoding='utf-8') as f:
    old = f.read()
with io.open(p, 'w', encoding='utf-8') as f:
    f.write(NEW + old)
print('prepended', len(NEW), 'chars; file now', len(NEW) + len(old))
