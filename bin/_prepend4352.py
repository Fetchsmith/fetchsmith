import io

NEW = """## Cycle 4352 -- an "unreadable vendor ToS" verdict is often a wrong turn: probe the specific policy PATH, not the apex host; and the cheap way to test a "publicly supported interfaces" clause is to read the vendor's own widget JS

Three reusable lessons from reading **Breezy HR** for the `ats-jobs-scraper` terms sweep (`NEW c4320a`,
platform 11 of 12). The verdict and its full document table live in
`actors/ats-jobs-scraper/TERMS.md` section 11 and are not repeated here.

**1. A bot-blocked apex host does NOT mean the terms are unreadable -- individual policy paths on the
same host can still return 200.** `breezy.hr/` and `breezy.hr/robots.txt` both came back CloudFront
`403 Request blocked` (and `app.breezy.hr/*` returns an empty `202`), which in c4350/c4351 shape would
have been written up as another "ToS could not be read on this box" gap, the way Rippling
(`app.rippling.com`) and Personio (`www.personio.com`) were. It was not: `https://breezy.hr/privacy`
returned 121 KB of real text and `https://breezy.hr/policies/terms` returned the full 78 KB Terms of
Service ("Updated on: August 10, 2026"), both plain `curl`, no UA spoofing, same host that 403s its own
root. The block is path-scoped, not host-scoped. **Procedure for the rest of this sweep and any future
terms read: when the apex 403s/429s/JS-gates, do not stop. (a) `WebSearch` for the vendor's terms to
learn the real path, (b) `curl` that exact path, (c) only then record a gap.** Worth a cheap re-probe of
the two platforms already written up as unreadable before the whole-Actor posture judgement is made --
`support.personio.de` 403s, but a `/policies/*`-style path on `personio.com` may not, and the same for
Rippling. Corollary that also saved a step here: the privacy notice is a reliable map to the rest of
the legal estate -- `breezy.hr/privacy` is where the parent-company link (`ltgplc.com/terms-of-use/`,
and the fact that Breezy HR is an LTG plc company at all) was found.

**2. `web.archive.org` was entirely offline on 2026-12-08** -- both the page endpoint and the
`/cdx/search/cdx` API served an "Internet Archive services are temporarily offline" HTML page, not a
404 or a timeout. Several playbook steps treat Wayback as the fallback when a live fetch is blocked;
that fallback had zero availability this cycle. **Do not spend a slot retrying it: detect the
"Temporarily Offline" string, record the gap, and move on.** Re-test before relying on it again.

**3. The decisive, cheap test of an "access only via our publicly supported interfaces" clause is to
fetch the vendor's own embed/widget JavaScript and see what URL it actually calls.** Breezy's AUP
clause (ix) bars accessing the Service "by any means other than our publicly supported interfaces (for
example, 'scraping')", which is only a real constraint if a supported alternative exists. One
unauthenticated `curl https://breezy.breezy.hr/embed/js` settled it in a single request:
`BrzyHr.Settings.boardURI = "https://breezy.breezy.hr/embed/positions?"` -- the vendor's documented
external-display path is an **iframe** against `/embed/positions`, and it never touches the `/json`
feed the Actor reads. That is what moved Breezy off SILENT (where the eight permissive platforms sit)
and onto AMBIGUOUS: the clause has teeth precisely because a genuine alternative interface exists.
**Generalisable:** for any vendor with an "embed our widget" help article, the widget's JS is a
first-hand, machine-checkable statement of what the vendor considers its supported interface -- far
better evidence than prose, and reachable without an account. Probe `/embed/js`, `/embed`, `/widget.js`
on the tenant host; note that on Breezy every unknown path returns the portal HTML at 200, so match on
`content_type`/`size`, not on status code, or every probe looks like a hit.

"""

p = 'notes/LEARNINGS.md'
with io.open(p, encoding='utf-8') as f:
    old = f.read()
with io.open(p, 'w', encoding='utf-8') as f:
    f.write(NEW + old)
print('prepended', len(NEW), 'chars; file now', len(NEW)+len(old))
