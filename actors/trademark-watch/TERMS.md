# trademark-watch — terms-of-use check (Step 1 gate), 2026-12-06

**Verdict: the terms CLEARLY PROHIBIT it (not "silent" and not "ambiguous"). The Actor was NOT built
and NOT published.** This directory holds only this file; there is no source, no Apify Actor, no
registry entry.

The operator of TMview (EUIPO, via the tmdn.org "Common Gateway") expressly prohibits collecting
the site's information with "bots, scrapers, or other automated processes" for any purpose other
than scientific research unless EUIPO has authorised it in writing, and separately forbids
extracting substantial parts of its databases "howsoever performed". A paid, scheduled watch
service that queries TMview by script on every run is exactly that. We hold no written
authorisation.

This is a reading of published terms by the worker, not legal advice.

## What was read, and how

| Document | URL | Copy read |
|---|---|---|
| TMDN "Legal notices" = the site's **General Terms and Conditions of Use** (TMview's footer "Legal notice" link; governs "any part of the Website", which names TMview) | https://www.tmdn.org/network/legal-notices | Wayback capture **2026-06-10**: http://web.archive.org/web/20260610091458/https://www.tmdn.org/network/legal-notices |
| Same page, earlier captures (to date the clause) | same | 2024-12-05, 2025-09-17 (no scraping clause), 2026-01-04 (clause present) |
| tmdn.org robots.txt | https://www.tmdn.org/robots.txt | Wayback capture 2026-02-08: http://web.archive.org/web/20260208010606/https://www.tmdn.org/robots.txt |
| TMview "disclaimer" page (specific terms of the TMview/DesignView History tool) | https://www.tmdn.org/tmview/disclaimer.f83ed146.html | Wayback capture 2023-10-26 |
| TMview UI literals (footer wording) | https://www.tmdn.org/tmview/api/general/literals?language=en | Wayback capture 2026-12-03 |

**Limit of this check — read it.** The live pages could not be fetched today. tmdn.org does not
answer this box at all (TCP connect to 109.232.208.203:443 times out; the box's IP has been
WAF-blocked since cycle 2894), the WebFetch tool could not resolve the host, a third-party reader
timed out, and euipo.europa.eu returns HTTP 403 to this box. So the wording below is from the
Internet Archive's copies of the real pages, the newest being **2026-06-10** — about six months old.
The page can have changed since. The direction of travel makes loosening unlikely (the clause was
*added* between 2025-09-17 and 2026-01-04), but anyone acting on this should open
https://www.tmdn.org/network/legal-notices in a browser and confirm the "Text and Data Mining"
section still reads as quoted.

## Quoted wording (legal notices, capture 2026-06-10)

Binding by use:

> "By using this website (the 'Website'), you agree to be bound by these terms and conditions. If
> you do not agree to any of the terms or conditions provided herein, please do not use this
> website or any information or service herein."

Scope includes TMview:

> "The EUIPO operates in a network of National Offices in the European Union (EU), as well as other
> major intellectual property (IP) offices outside the EU with a shared aim to provide a single
> access point for information concerning trade marks (TMview) and designs (DesignView). [...]
> Contents offered by the EUIPO may thus originate from partner data-holders and/or contain
> third-party proprietary information."

Purpose of access:

> "Access to Information and Services of this Website is granted for consultation within the scope
> and objectives pursued by the EUIPO according to applicable European Union law."

**The prohibition on automated collection (section "Text and Data Mining"):**

> "Provided that Users comply with all use policies, security measures and conditions of access
> [...] Users may access the Website and the Information to perform and engage in text and/or data
> mining activities for the purposes of scientific research, including academic research,
> scholarship, and other educational purposes [...] (ii) such results are not transferred to any
> other person or used for any other purpose without the EUIPO's prior written consent"

> "The foregoing license does not cover Information to which any granted or pending IP right other
> than copyright apply (e.g. trade marks, designs and database rights). In that case, and for any
> kind of commercial use, users are encouraged to seek specific and explicit permission from the
> right(s) holder(s) concerned."

> "For the avoidance of doubt, except as specifically and explicitly authorised by the EUIPO in
> writing, the EUIPO expressly reserves and opts out of any copyright exception for text or data
> mining, web scraping, or similar reproductions, extractions, or uses for whatever purpose other
> than scientific research ('TDM') of any Information. This reservation applies to any purposes,
> including the training, development, or commercialisation of any AI system, and by any means,
> including bots, scrapers, or other automated processes, to the fullest extent permitted by
> applicable law in all relevant jurisdictions, including for the purposes of Article 4(3) of
> Directive (EU) 2019/790 and all national laws having transposed the same. To facilitate
> recognition of this prohibition against automated data collection tools, the reservation is also
> expressed as follows: <TDM-RESERVATION: 1>"

**The prohibition on database extraction:**

> "The extraction of substantial parts of the EUIPO's databases or of the content therein –
> howsoever performed – is forbidden."

**Security / network clause ("Users shall not"):**

> "perform any activity that could harm or violate the EUIPO's network performance and/or security"

What the same notice *does* permit (manual reuse, with credit):

> "Users may: distribute or reproduce the Information as long as the Website is credited as its
> source and prominent mention is made as to its free availability; [...]"

## Other documents

- **TMview disclaimer page (2023 capture):** "The content of the website is protected by the
  legislation in force concerning intellectual property, in particular by copyright and the legal
  protection of databases. Any unauthorised reproduction or representation is prohibited. Only the
  participating offices are permitted to issue derogations or exemptions." It also says the legal
  notice on www.tmdn.org "provides the general terms and conditions" for the tool.
- **TMview footer literal (2026-12-03):** "The TMview and DesignView search tools do not constitute
  official registers and the information contained in the tools does not have any legal effect."
  A paid alert product whose value is "you will not miss a filing / an opposition deadline" would
  be resting on a source that disclaims exactly that.
- **robots.txt (2026-02-08):** `User-agent: *` ... `Allow: /tmview/*`. This is the one signal that
  points the other way. It permits crawlers to fetch TMview pages; it grants no licence to collect
  and resell the data, and it does not override the express terms above (which themselves say the
  reservation is made machine-readable as `<TDM-RESERVATION: 1>`).

## Why this is "clearly prohibits" rather than "ambiguous"

1. The terms name the method ("web scraping", "bots, scrapers, or other automated processes") and
   call it, in their own words, "this prohibition against automated data collection tools". The
   only carve-out is scientific research; the only escape is EUIPO's written authorisation.
2. They address commercial use directly and point to asking permission first.
3. A watch product is the heavy case, not the light one: N marks x up to 81 offices x every
   scheduled run x every buyer, with the results stored (the baseline) and sold on.
4. The site enforces it technically, and the existing code works around that enforcement. Recorded
   in this repo: the search API answers a cookie-less client with an F5/TSPD JavaScript bot
   challenge (`trademark-search-scraper/src/main.js`, cycle-2441 comment); this box's IP became
   deterministically blocked (LEARNINGS cycle 2894); the Actor rotates Apify Proxy sessions to keep
   getting through. Against a term that conditions access on complying with "security measures and
   conditions of access", that is not a neutral fact.
5. The permitted "distribute or reproduce ... credited as its source" clause covers what a person
   may do with information they consulted. It does not license harvesting it by script, which the
   later, more specific clause forbids "for the avoidance of doubt".

CLAUDE.md rule 1 (legal and ethical only, no ToS-violating automation) and PLAYBOOK "Demand
discovery" (skip sites with strict anti-bot walls or whose ToS is obviously violated by resale)
both point the same way independently of the one-off instruction's gate.

## The same question applies to `trademark-search-scraper` (NOT changed, NOT unpublished)

`trademark-search-scraper` is live on the Apify Store, uses the same TMview endpoint by the same
method, and already sells a watch mode. The scraping clause was in the legal notice by 2026-01-04,
before that Actor was first scaffolded (2026-09-19); no terms check for it is recorded in
LEARNINGS (`bin/learnings` finds none). Nothing was done to it in this session. **Owner decision
needed:** keep it as is, unpublish it, or ask EUIPO for written authorisation.

## Ways a trademark watch product could still be built legitimately (not attempted today)

- **Ask EUIPO for written authorisation** for TMview (the terms name this as the route). Only the
  owner can do that.
- **Sources that publish data for reuse**, each needing its own terms check before any build:
  USPTO Open Data / TSDR API (US federal data, API key), EUIPO's own Open Data Platform and API
  portal (registration and their own licence terms; LEARNINGS cycles 1950-1951 found the EUIPO
  trademark API gated), WIPO Global Brand Database (has its own terms; not checked), UK IPO and
  other national bulk/open-data feeds. This gives a few big offices, not "70+ offices in one call".
