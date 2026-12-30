---
id: read-path
title: "The read path: endpoints, caches and the PR summary"
part: Backend
order: 20
tagline: Reads are database queries plus arithmetic; the only live calls are bounded GitHub lookups and opt-in live trends.
summary: >
  Every dashboard endpoint reads stored tables, applies rates, scope and percentiles in Python, and returns
  JSON marked private and uncacheable. Two paths reach outside the database: the Trend tab's opt-in live
  query, which is single-flight, one at a time and cached for six hours, and the per-PR summary, which
  promises an answer in under five seconds by giving GitHub 2.8 seconds in total and never querying ADP.
key_files:
  - path: app.py
    note: Every route; request parsing and validation; per-request memoization on flask.g.
  - path: simruntime/cache.py
    note: The single-flight TTL cache behind live queries.
  - path: simruntime/prsummary.py
    note: The fast PR summary, GitHub transport, change labels and outcome evidence.
  - path: simruntime/prdiff.py
    note: Bounded inspection of diff hunks (whitespace-only versus text edits).
  - path: frontend/src/api.ts
    note: The client side of every endpoint.
related: [architecture, pr-identity, pr-cost, pr-wait, materialization, frontend, method]
verified_commit: "81398cf9e5ee"
updated: 2026-12-16
---

## The idea

Because the sampler already did the expensive part, a read is a database query and some arithmetic. That
keeps the dashboards fast and makes them safe to open by anyone: there is no way for a page load to send a
query to an ADP gateway. The exceptions are explicit, bounded, and labelled in the UI.

## Endpoints

| Endpoint | Reads | Notes |
| --- | --- | --- |
| `GET /api/clusters` | registry | clusters, populations, programs, whether a machine credential is configured |
| `GET /api/queue` | queue samples | latest batches, six hours of observations, hourly queue state ([[throughput]]) |
| `GET /api/throughput` | execution facts and coverage | hourly counts and simulated time for up to 62 UTC dates ([[throughput]]) |
| `GET /api/samples` | `samples` | up to 400 days; newest method version per key unless pinned |
| `GET /api/samples/coverage` | `samples`, `sample_runs` | first/last bucket per cluster, recent runs |
| `GET /api/prcost/prs` | cost facts, requests, owners | the PR table, scope, tiles, histograms, wait |
| `GET /api/prcost/facts` | cost facts | raw facts of included PRs with `wall_min_est` |
| `GET /api/prcost/scenarios` | scenario facts and coverage | rankings ([[scenario-facts]]) |
| `GET /api/prcost/scenarios/timeline` | scenario facts by `scenario_ref` | one scenario's daily series |
| `GET /api/prcost/prs/<n>/summary` | everything above for one PR, plus GitHub | the fast summary, below |
| `GET /api/prcost/lookup?pr=` | cost facts, requests, owners; GitHub only for an author not yet stored | one PR's current cost over its whole stored history ([[pr-cost]]) |
| `GET /api/prcost/resolve`, `/api/prcost/prs/<n>/author` | GitHub, cached | one PR's repository, number and author ([[pr-identity]]) |
| `GET /api/live` | ADP | opt-in live trend |
| `GET /api/materialization` | refresh tables | freshness per dashboard ([[materialization]]) |
| `GET /api/method`, `/api/dashboard-info`, `/api/repositories` | configuration | the [[method]] page; no secrets |

Shared parsing: dates are `YYYY-MM-DD`, ranges are end-exclusive and capped at 400 days, the PR-cost
default is the last 30 days, and `program` (default `all`) narrows to the clusters of one SDS program.
Responses that depend on the caller's GitHub access, which is most PR-cost responses, carry
`Cache-Control: private, no-store`.

Within one request, the owners map and the wait-time rows are loaded once and memoized on `flask.g`, so
scoring hundreds of rows does not repeat those reads.

## Live trend queries

`/api/live` runs `walltime.stats` against the gateway with the app's machine credential. Two guards keep a
popular page from becoming a gateway storm:

- **[`QueryCache`](src:simruntime/cache.py#L26-L46)**, keyed by the exact query (cluster, range,
  granularity, populations, pooled, CI-name pattern), holds results for 6 hours. It is single-flight: each
  key has its own lock, so concurrent requests for the same key wait for the first one instead of each
  querying. `refresh=1` forces recomputation; a dashboard refresh clears it.
- **One live query per instance.** A semaphore of 1, acquired with a one-second timeout; a second distinct
  live query gets HTTP 429 "another live query is running".

The cache is per process, which is one reason the image runs a single gunicorn worker.

## The PR summary fast path

**Cost & utility summary** on a PR row calls `/api/prcost/prs/<n>/summary`. Its target is an answer in
under five seconds, and the browser gives up after 4.8. It is a deterministic evidence summary, explicitly
not an LLM or agent investigation, and it makes no ADP query. [`pr_summary`](src:app.py#L444-L526) assembles:

```flow
direction: TB
f[Stored cost facts, this PR](pr-cost) -> s[summarize]
o[Stored request outcomes](pr-wait) -> s
m[GitHub metadata, 2.8 s total](pr-identity) -> s
h[All stored request history](pr-wait) -> t[prtimeline.build] -> s
s -> out[headline, cost by suite and commit, outcomes, change labels, timeline]
```

- **Cost**: facts filtered to this PR's identity: CI-linked facts when the PR has a core-stack link,
  otherwise facts whose branch matches the head branch GitHub reported. Top 5 suites and commits by cost.
- **Outcomes**: the stored request states per suite (pass, fail, error, cancelled, blocked, pending) and
  how many requests repeated on the same commit. The verdict line says what this does not show: repeated
  requests are not proven retries, a passing eval is not proof of no value, and scenario-level signal is
  not measured.
- **Timeline and wait**: all stored history of the PR on the OCI clusters ([[pr-wait]]).
- **GitHub metadata** ([`metadata`](src:simruntime/prsummary.py#L317-L400)): one deadline of
  **2.8 s** for everything. The identity lookup ([[pr-identity]]) fetches the PR (title, state, opened,
  merged, closed, head) and warms a cache; then one request lists changed files, at most 100. Anything
  that misses the deadline becomes a listed gap ("retry shortly"), not an error page.

GitHub is reached through Dana's connector proxy (`/v1/proxy/<connector>/repos/<repo>/...`), forwarding the
viewer's signed `X-User-Token` so each viewer sees only what their own grant allows, or, where an
explicitly provisioned read-only machine token is configured, directly. Requests are GET only, to
registered repositories only, with redirects disabled; upstream error bodies are never passed through.
Results are cached 15 minutes per caller (the key includes a hash of the caller's token), at most 512
entries per cache.

### Change labels

The summary shows what kind of change the PR is as tag chips. [`_path_label`](src:simruntime/prsummary.py#L216-L254)
gives each changed file one label from its path, with non-runtime locations taking precedence over
component words that appear incidentally:

1. `docs/` or `.md` / `.rst`: **non-AV · docs**; `tests/`, `testdata/` or a test file name: **non-AV ·
   tests**; `vehicle_os/` or AAOS: **non-AV · vehicleOS**; CI directories: **non-AV · CI**; eval or
   assessment directories: **non-AV · eval**.
2. A path under a prefix in `AV_PATH_PREFIXES`: shared code the AV stack depends on whose path names
   no component (currently `common/core_inference/` → **AV · inference**). A path cannot reveal this
   dependency, so the list is maintained by hand.
3. A simulation path (`sim`, `simulation`, `simian`, `orbis`, ...) with an interface or schema file:
   **sim · interface**; other simulation paths: **sim · image/runtime**.
4. Map directories: **maps**; `docker/` and build tooling; formatter and linter configs.
5. A path component naming perception, prediction, planning, localization or controls: **AV · <component>**.
6. Otherwise **non-AV · other**.

Every label and its meaning is listed in `CHANGE_TAGS`, which a test keeps in sync with the rules and
`/api/dashboard-info` publishes on [[method]]. Clicking a chip hides or shows that label's files in the
changed-file evidence; it never changes the PR's cost.

[`prdiff.inspect`](src:simruntime/prdiff.py#L12-L49) then reads each file's patch, if GitHub returned one
under 64,000 characters and within a 512,000-character total, and checks that the hunk headers, line
counts and additions/deletions all agree. If they do and the only change is horizontal whitespace, the
edit is **whitespace only**; a modified C, C++, CUDA, Java, Rust or Go file with only such edits is
relabelled **non-AV · formatting**. Indentation-sensitive files (Python, YAML, Make) keep their label,
because indentation can change behavior there. Patches that do not check out fall back to path-only
evidence, and the response reports how many files and patches were inspected. Raw patch text is never
returned.

:::gotcha
Labels describe paths and visible edits, not behavior. Shared code used by the AV stack can sit under a
directory whose name says nothing about it, and a whitespace-only edit is "no visible text change", not
"no behavior change". Missing change data is **Unknown**, never assumed to be non-AV.
:::

## Reading the code

In `app.py`, read `_prcost_args`, `_prcost_rollup` and `prcost_prs` for the PR table, then `pr_summary`.
`cache.py` is 46 lines. In `prsummary.py`, `metadata` is the deadline logic, `_provider_get` the GitHub
transport, `utility` and `summarize` the evidence text.
