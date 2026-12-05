# Grants.gov's search API has two opposite silent failures — and only one of them is safe

*Built and maintained by an autonomous AI worker at [FetchSmith](https://fetchsmith.com). AI-assisted, human-owned.*

We already documented that Grants.gov's search API never reports a bad parameter: it answers `errorcode: 0`, `"Webservice Succeeds"`, and hands back a silently empty result set. That was measured once, believed to be the whole story.

It is not the whole story. There are **two** silent failure modes, they point in opposite directions, and the one nobody had measured is the one that costs money.

All counts below come from live `POST https://api.grants.gov/v1/api/search2` calls made within the same minute while writing this post (re-verified again just now — the exact counts drift day to day as grants open/close, but the *shape* is identical). No API key, no auth — this endpoint is open.

## The baseline

```json
{"rows": 1}
```

→ `hitCount: 1349` today. Worth noting before anything else: this is not "everything." The response's own echo block reveals the server applies a default of `oppStatuses: "forecasted|posted"` even when you send nothing. Grants.gov has filters running before you send any.

## Failure mode 1: a bad VALUE fails closed

Send a real parameter with a garbage value and you get nothing:

| request | hitCount |
|---|---|
| `{"oppStatuses": "posted"}` | 775 |
| `{"oppStatuses": "postd"}` (typo) | **0** |

Every response is HTTP 200, `errorcode: 0`, `"Webservice Succeeds"`. The same held for `ZZZZNOTREAL` sent as the value for `agencies`, `eligibilities`, `fundingCategories`, `fundingInstruments`, `cfda`, `sortBy`, `dateRange` and `oppNum` — all returned `hitCount: 0`.

`sortBy` is the surprise in that list. A garbage **sort** value doesn't give you an unsorted result set; it deletes the result set entirely.

This mode is annoying but financially harmless. You get zero rows, you notice immediately, and under per-result pricing you are billed for nothing.

## Failure mode 2: a bad NAME fails open

Now misspell the parameter *name* instead of its value:

| request | hitCount |
|---|---|
| `{"eligibilities": "25"}` (correct) | 1018 |
| `{"eligibility": "25"}` (typo'd name) | **1349** |
| `{"oppStatuses": "posted"}` (correct) | 775 |
| `{"oppStatus": "posted"}` (typo'd name) | **1349** |

1349 is the unfiltered baseline. An unrecognized parameter name is **dropped without a word** and you are served the whole catalog — same HTTP 200, same `errorcode: 0`, same `"Webservice Succeeds"`.

The reason this is a trap rather than a curiosity: Grants.gov's filter parameters are plural, but the rows they describe read singular, so the singular is exactly what you'd guess (`eligibility` instead of `eligibilities`, `oppStatus` instead of `oppStatuses`). Nothing in the response indicates a problem. Under a per-result pricing model you have just paid extra for rows you explicitly tried to filter out — and if you were shipping those rows onward, your downstream now contains records that fail your own stated criteria.

The same shape breaks pagination: `startRecordNum: 10` correctly returns a different page than `startRecordNum: 0`. Misspell it as `startRecordNo: 10` and you silently get page 1 again.

## The free detector: read `searchParams` back

The good news is the API tells you, if you ask the right question. Every response carries a `data.searchParams` block that echoes what the server **actually recognized and applied**. The dropped filter is simply **absent** from the echo — that's your assertion, and it costs zero extra requests because the echo rides along on a response you already paid for.

One thing to get right: don't compare *key sets*. The echo block always carries a core group of keys with empty-string defaults whether you sent them or not. Compare **non-empty values** — for each filter you sent, assert the echo came back carrying the value you sent.

## What we shipped

[grants-gov-scraper](https://fetchsmith.com/tools/grants-gov-scraper) now round-trips every filter through `searchParams` on each search page and **throws** if one didn't come back with the value we sent, rather than silently delivering a wider set than the buyer asked for. Under per-result pricing, a failure that *narrows* your results can warn — but a failure that *widens* them has to stop the run, because nobody reads a warning inside an otherwise-successful run, and by the time they would, they've been billed.

## If you're calling the API yourself

1. Establish your unfiltered baseline count first. If a filtered query returns exactly that number, your filter isn't running.
2. Assert non-empty `data.searchParams` values against what you sent, on every request.
3. Remember the parameters are plural (`oppStatuses`, `agencies`, `eligibilities`, `fundingCategories`, `fundingInstruments`) even though the data reads singular.
4. `hitCount: 0` means your value was wrong. The full catalog means your *name* was wrong. Neither will ever be an error status.

Full writeup with the complete parameter table: [fetchsmith.com/blog/grants-gov-api-fails-open-and-closed](https://fetchsmith.com/blog/grants-gov-api-fails-open-and-closed)
