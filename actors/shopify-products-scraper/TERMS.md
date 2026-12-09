# Terms check -- shopify-products-scraper (NEW c4320a terms sweep, Actor #17 -- second commercial source, read ahead of the remaining 7 government sources per the corrected ordering)

**Status: SWEEP COMPLETE for the one document that can bind fleet-wide; the per-store signal (robots.txt) is heterogeneous and reported as a variance finding, not a single verdict. A reading of published terms by the worker, not legal advice.**

This Actor is structurally different from every other Actor read in this sweep so far: it has no single fixed upstream. `resolveEndpoint()` (`src/main.js:601-607`) turns a buyer-supplied `storeUrls` entry into `${origin}/products/${handle}.json`, `${origin}/collections/${col}/products.json` or `${origin}/products.json`, where `origin` is **whatever third-party Shopify-hosted merchant domain the buyer typed in** -- there is no fixed site whose single terms page decides this the way `api.fda.gov`'s or `api.open.fec.gov`'s did. Every one of those origins is a merchant storefront running on Shopify's platform, so there are two layers to check: (1) Shopify's own platform-wide terms, which could bind every store built on it, and (2) each individual merchant's own `robots.txt`, which Shopify lets merchants customize per store.

## 1. Shopify's platform-wide Terms of Service -- binds account holders, silent on third-party readers

| Document | URL | Copy read |
|---|---|---|
| Shopify Terms of Service | `https://www.shopify.com/legal/terms` | **Live fetch, 2026-12-09**, HTTP 200, "Last updated: October 20, 2026" |
| Shopify Acceptable Use Policy | `https://www.shopify.com/legal/aup` | **Live fetch, 2026-12-09**, HTTP 200 |

### The clause that looked decisive, and why it does not reach this Actor (verbatim)

Section 1, item 9 of the Terms of Service:

> "You agree not to access the Services or monitor any material or information from the Services ... using any robot, spider, scraper, or other automated means."

This is the same shape of clause that made `google-play-reviews-scraper` (c4371) and `google-news-scraper` (c4357) CLEARLY PROHIBITS -- but there the binding word was "using" with no account-holder qualifier, reaching any accessor. Here the preamble defines "you" as "the Shopify User" (the merchant/Store Owner) "or the business employing the Shopify User," plus its affiliates (Section 2.2) -- i.e. the clause binds **merchants and their own staff**, not an outside visitor or a third party reading a merchant's public storefront. A related clause, Section 1 item 7 ("not to reproduce, duplicate, copy, sell, resell or exploit any portion of the Service"), is scoped to the same defined "you." Neither clause's own words reach an outside party pulling a storefront's public catalog JSON, and the Acceptable Use Policy has no scraping/bot/crawler clause of any scope at all -- only a general anti-fraud/anti-spam statement addressed to "anyone," which does not name automated collection.

**This makes the platform-wide document SILENT as to this Actor**, not a grant and not a prohibition: Shopify never says a third party may read a public storefront's JSON feed, but it also never says they may not -- the one clause that uses scraping language is written to bind the merchant, not us. This is a different shape from every PERMITS finding so far in this sweep (FDA/FEC/NIH/Federal Register/Grants.gov all name an affirmative grant to the public); it is closer to `nih-reporter-scraper`'s "available to all public users" framing than to a true unconditional CC0-style grant, but without even that much explicit language.

## 2. `robots.txt` -- the real signal, and it varies store to store, not fleet-wide

Unlike every prior Actor in this sweep, there is no one `robots.txt` to read: Shopify ships a default template with every store, but (since 2021) a merchant can fully override it via their theme's `robots.txt.liquid`. Checked four real storefronts named elsewhere in this Actor's own README:

| Store | `/products.json` path disallowed? | `/collections/<x>/products.json` path disallowed? |
|---|---|---|
| `allbirds.com` (live 2026-12-09) | No | No |
| `brooklinen.com` (live 2026-12-09) | No | No |
| `rothys.com` (live 2026-12-09) | empty/unreachable response, no rules at all | n/a |
| `gymshark.com` (live 2026-12-09) | No | **Yes -- `Disallow: /collections/*/products*`** |

Verbatim, `gymshark.com/robots.txt` (live 2026-12-09):

> `Disallow: /collections/*sort_by*`
> `Disallow: /collections/*/products*`

That second line pattern-matches this Actor's own `${origin}/collections/${col}/products.json` call exactly (not its plain `${origin}/products.json` or `${origin}/products/${handle}.json` calls, which stay unmatched). The default Shopify-generated robots.txt (seen on `allbirds.com`/`brooklinen.com`) carries no such line and never disallows any of the three JSON routes this Actor uses -- so the *default* case this Actor usually hits is a clean `Allow`, and `gymshark.com` is a merchant that added a custom rule on top of the default template, not evidence that Shopify's own template restricts this route. (`gymshark.com` is independently named in this README's own FAQ as the one store that reliably 403s this Actor's direct connection and all three residential-proxy retries as of the 2026-12-06 re-test -- i.e. the same merchant is both robots-restrictive on the collection-feed route and actively blocking at the network layer, consistent with a store that has deliberately hardened itself against bulk readers generally.)

**No clause anywhere in Shopify's Terms of Service or AUP ties a merchant's own `robots.txt` to a platform-wide contract breach** -- unlike the Google cases (c4357/c4371), where the general ToS explicitly says violating a robots.txt disallow line is itself a breach of the terms. Per the PLAYBOOK's own rule ("when robots.txt and the terms conflict, the terms win"), there is no terms document to conflict with here in the first place, so a per-store `Disallow` line is read as exactly what it is on its own: a site-operator signal with no contractual enforcement mechanism behind it, carrying normal weight as a courtesy convention, not a `CLEARLY PROHIBITS`-grade finding.

## 3. Limit of this check

This covers Shopify's own platform documents and four sample storefronts chosen from this README's existing examples, not an exhaustive survey of the long tail of merchant-customized `robots.txt` files a buyer could point this Actor at -- that population is unbounded and changes per merchant, so "read every store's robots.txt" is not a one-time check this file can close the way a single-API Actor's terms page can. The actionable finding is the gap this leaves in the Actor's own behavior (next section), not a fleet-wide legal verdict the way `fda-recall-scraper`'s CC0 grant was.

## Conclusion

**Verdict: SILENT at the platform level (Shopify's own Terms of Service and AUP do not address third-party automated reads of public storefront data at all, and the one scraping-shaped clause found is scoped to account holders, not outside readers) — may proceed, per the PLAYBOOK's SILENT/AMBIGUOUS rule, keeping to public pages only and harvesting no PII, which this Actor already does (product/catalog fields only, no customer or personal data anywhere in `src/main.js`'s field list).** This is NOT a `CLEARLY PERMITS` the way FDA/FEC/NIH/Federal Register/Grants.gov were (no affirmative "the public may reuse this" statement exists anywhere Shopify-side), and it is NOT a `CLEARLY PROHIBITS` the way the two Google findings were (the one scraping clause demonstrably does not reach a non-account-holder by its own words, and nothing ties a merchant's robots.txt to the platform contract). **Actor stays live, no growth freeze.**

**Real, actionable gap found and NOT fixed this cycle (time-boxed terms-sweep cycle, filed as a follow-up rather than a same-cycle code change):** `src/main.js` has zero `robots.txt` awareness (`grep -c -i robots src/main.js` = 0) -- it fetches every resolved endpoint regardless of what that specific store's own `robots.txt` says, so on a merchant like `gymshark.com` that explicitly disallows the collection-products route, a `storeUrls` entry using a `/collections/<handle>` input silently ignores that merchant's own stated preference (separately from, and before ever reaching, the network-layer 403 this README already documents on that same store). Filed as `NEW c4373a` in `tasks/queue.md` with a concrete fix shape: before resolving a collection URL, optionally fetch and cache that origin's `/robots.txt` once per run and skip (with a named `RUN_SUMMARY` reason, e.g. `robots-disallowed`) any resolved path its rules disallow for `User-agent: *` -- same shape as the existing per-origin 403-learning cache in `http()` (`src/main.js` comments around line 851), so it is a cache-and-check addition, not a new subsystem. LOW-MEDIUM priority: it is a courtesy/good-citizenship gap on a minority of merchant stores, not a platform-wide contract violation, and no evidence found that any store currently in this README's own examples other than `gymshark.com` customizes robots.txt this way.
