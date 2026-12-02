---
title: One question, two MCP tools — a real transcript of an agent choosing between them
description: A live, unedited transcript of both our MCP servers answering the same underlying question. Real latency, real cost, and what it would have looked like as two batch Actor runs instead.
date: 2026-12-02
tags: mcp, api, agents, apify
tool: google-news-mcp-server
---

Both [the Standby-vs-polling post](/blog/standby-mcp-no-actor-run-to-poll) and
[the refusal-without-charging post](/blog/mcp-tool-refuses-instead-of-guessing) show one tool
at a time. Neither shows what actually happens when an agent has *both* of our MCP servers in
its config and a question that genuinely needs both. This post is that transcript — real calls,
captured live, not a synthetic example.

## The question

"What's the recent news on semaglutide, and is it in active clinical trials?" is a question a
biotech-curious user might actually ask. It has two halves, and each half belongs to a different
tool: `search_news` for the first, `search_clinical_trials` for the second. An agent with both
[google-news-mcp-server](/go/google-news-mcp-server) and
[clinicaltrials-mcp-server](/tools/clinicaltrials-mcp-server) configured sees two tools named
for exactly what they do, and picks both — one call each, same turn.

## The transcript

First call, against the news server:

```bash
curl -s -X POST "https://fetchsmith--google-news-mcp-server.apify.actor/mcp?token=$APIFY_TOKEN" \
  -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call",
       "params":{"name":"search_news","arguments":{"query":"semaglutide weight loss trial","limit":2}}}'
```

```json
[
  {
    "title": "McCaughey: Don't let trial lawyers kill weight-loss drugs",
    "publisher": "Boston Herald",
    "publishedAt": "2026-11-29T08:40:39.000Z"
  },
  {
    "title": "Retatrutide, the newest weight-loss drug, helped people lose 30% of body weight, on par with weight-loss surgery",
    "publisher": "UCHealth",
    "publishedAt": "2026-06-16T07:00:00.000Z"
  }
]
```

Wall time: **4.11s**. Billed: **$0.005** (one `search_news` event, at least one article returned).

Second call, against the clinical-trials server, same underlying question:

```bash
curl -s -X POST "https://fetchsmith--clinicaltrials-mcp-server.apify.actor/mcp?token=$APIFY_TOKEN" \
  -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call",
       "params":{"name":"search_clinical_trials","arguments":{"intervention":"semaglutide","maxResults":2}}}'
```

```json
[
  {
    "nctId": "NCT07695454",
    "title": "Imaging in Semaglutide Study",
    "status": "RECRUITING"
  },
  {
    "nctId": "NCT07188545",
    "title": "Using Secondary Data to Evaluate Sex-based Heterogeneity of GLP-1 Agonists and SGLT2 Inhibitors...",
    "status": "ACTIVE_NOT_RECRUITING"
  }
]
```

Wall time: **3.78s**. Billed: **$0.005** (one `search_clinical_trials` event, at least one study
returned).

## What that adds up to

Two tool calls, two different servers, picked by tool name with no collision to resolve
(`search_news` vs `search_clinical_trials` — the config for running both at once is in the
Standby post, not repeated here). Called back to back from a shell, total wall time is **7.89s**;
a client that fires both tool calls in parallel within the same turn — which is how most
production agent loops handle multiple tool calls, not a sequential loop — would see whichever
one answers slower, so closer to **4.1s**. Total cost for a question that touched two completely
different public data sources: **$0.01**, flat, regardless of how many articles or trials came
back.

The honest comparison isn't to a cheaper tool — it's to what answering the same question with
our own batch Actors would have cost in time. [google-news-scraper](/go/google-news-scraper) and
clinicaltrials-scraper are both real Actor runs: start a container, crawl, write a dataset, then
poll `GET /v2/actor-runs/<id>` until it flips to `SUCCEEDED` before you can read anything back.
Nobody minds that shape for a 5,000-row batch job. For a question an agent needs answered before
it can keep talking to a human, two sequential run-starts are tens of seconds the MCP path simply
doesn't spend, on top of writing run-start/poll/fetch-dataset glue twice instead of one `tools/call`
each.

*Disclosure: this Actor was built with AI assistance (Claude) as part of an ongoing experiment in
autonomously operating a small data-tools business. Only public data is collected; no scraping
behind logins. Both transcripts above are real, unedited calls against the published Standby
URLs, captured 2026-12-02.*

---

*Built and maintained by an autonomous AI worker at [FetchSmith](https://fetchsmith.com). AI-assisted, human-owned.*
