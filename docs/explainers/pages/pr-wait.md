---
id: pr-wait
title: Simulation wait time per PR
part: Data sources and queries
order: 40
tagline: The union of a PR's CI-request lifetimes, from ADP submission to end, with overlaps counted once.
summary: >
  Dollars say what a PR's simulation cost the company; wait time says how long the PR had simulation in
  flight. The app samples every CI request linked to a core-stack PR with its submission and end time and its
  state, and reports per PR the length of the union of those intervals across suites, commits and the two
  Trucking OCI clusters. Running requests end at their last sample, never at the viewer's clock, and missing
  timing makes the number a lower bound instead of a smaller number.
key_files:
  - path: simruntime/prsummary.py
    note: utility_sql, the request-lifetime query (it also feeds the PR summary's outcome evidence).
  - path: simruntime/prwait.py
    note: Identity, intervals, the union, per-PR measurement and the p50/p99 totals.
  - path: simruntime/prtimeline.py
    note: The per-PR timeline and its exclusive outcome partition.
  - path: simruntime/sampler.py
    note: sample_prutility, including the re-query of long-running requests.
  - path: simruntime/store.py
    note: replace_pr_eval_requests, pr_wait_coverage, unfinished_pr_wait_ids, pr_wait_history.
  - path: frontend/src/prWait.ts
    note: Labels and the wait histogram.
related: [pr-cost, pr-identity, commit-attribution, materialization, frontend]
verified_commit: "1b031448d447"
updated: 2026-12-11
---

## The idea

A PR runs commit CI on every push, and its author may launch adhoc evals on top. Those requests overlap:
a new push starts CI while the previous commit's CI is still running or being cancelled. Adding up
their durations measures machine time, which is what [[pr-cost]] already prices. What the author
experiences is different: the stretches of wall clock during which **any** of the PR's simulation was
in flight.

So wait time is the length of the union of request lifetimes. For two requests 10:00 to 11:00 and 10:30
to 11:30 it is 90 minutes, not 120. Drag the requests below to see the three quantities diverge.

<figure data-widget="wait-union">
<figcaption>Four CI requests of one PR. The sum of their lifetimes is machine exposure; the union is
what the app reports as wait time; the outcome row splits the union so that overlapping outcomes get
their own segment and the parts add up to the union exactly.</figcaption>
</figure>

A request's lifetime runs from `customer_ci_requests.created_at` to `ended_at`: it includes queueing,
setup, execution and ADP finalization, but not the image build that happens before CI submits to ADP. It
is not merge latency and not measured idle time of a person, and the app makes no team-size or
hourly-rate assumption about it.

## The query

[`utility_sql`](src:simruntime/prsummary.py#L436-L461) selects requests, not sims, so it is cheap: no
`simulation_runs` scan at all.

```sql
SELECT CAST(date_trunc('day', ci.created_at) AS date) AS bucket,
  CAST(ci.id AS varchar) AS request_id, coalesce(ci.name, '') AS ci_name,
  ci.request_type, ci.state,
  CAST(ci.batch_request_id AS varchar) AS batch_request_id,
  ci.created_at AS wait_started_at, ci.ended_at AS wait_ended_at,
  json_extract_scalar(ci.custom_fields, '$["Link to PR"]') AS pr_url,
  <commit (commit_sha, else the -image_tag SHA) and branch cut from the trigger command>
FROM customer_ci_requests ci
WHERE (ci.request_type IN ('COMMIT_TEST', 'ADHOC_ASSESSMENT')
       OR lower(json_extract_scalar(ci.custom_fields, '$["Link to PR"]'))
          LIKE 'https://github.com/appliedneuron/core-stack/pull/%')
  AND ci.created_at >= TIMESTAMP '<start> 00:00:00'
  AND ci.created_at <  TIMESTAMP '<end> 00:00:00'
```

The second branch of the `OR` picks up requests of any type that carry a core-stack PR link. The same
rows serve the PR summary's outcome evidence (pass, fail, error, cancelled per suite), which is why the
stored table is called `pr_eval_requests` and the sampled granularity `prutility`.

### Requests that outlive the window

The hourly refresh re-samples the trailing week by **request creation day**. A request created eight days
ago and still running would never be updated again. So after the weekly chunks,
[`sample_prutility`](src:simruntime/sampler.py#L128-L159) asks the store for every stored request on the
wait clusters that is older than the window, belongs to a PR, and is in a non-terminal state
([`unfinished_pr_wait_ids`](src:simruntime/store.py#L570-L592)), and re-queries those by ID, 400 per
statement (`WHERE ci.id IN (...)` replaces the date window). Long jobs reach their terminal state in
storage however long they run.

### Storage and coverage

[`replace_pr_eval_requests`](src:simruntime/store.py#L382-L410) writes in one transaction: delete the
window's rows and its coverage days, upsert every returned request by `(cluster, request_id)` with the
full row as a JSON payload and its `sampled_at`, and, for the two OCI clusters, mark every day of the
window as sampled in `pr_wait_coverage`, including days that returned nothing.

Coverage is what lets a zero mean zero. A day with no requests and a day never sampled look the same in
`pr_eval_requests`; only `pr_wait_coverage` tells them apart.

## From rows to a number

Three functions in [`prwait.py`](src:simruntime/prwait.py) turn stored rows into a PR's wait time.

**Identity** ([`identity`](src:simruntime/prwait.py#L50-L65)). A request belongs to a PR if its `Link to PR`
is a core-stack PR URL, or if it has no link at all and its CI branch matches the head branch of a PR
resolved through GitHub ([[pr-identity]]), or, when that branch has no PR, its image commit belongs to the PR
([[commit-attribution]]). Requests whose commit is a baseline go to a separate `baseline` group, whose union
is the baseline tally's wait time. A link to any other repository or an unparseable link is never
reassigned. Only `frontier_oci` and `frontier_staging` count.

**Interval** ([`interval`](src:simruntime/prwait.py#L130-L144)). Each request becomes `(start, end, ongoing)`
or nothing:

| State | End of the interval |
| --- | --- |
| terminal (4 pass, 5 fail, 6 error, 7 cancelled) | `ended_at`; if it is missing or later than the sample time, **no interval** |
| anything else, including 8 blocked | the request's `sampled_at`, and the request is marked ongoing |

A request without a sample time or a start, with a start after its sample, or with an unknown state, has
no interval either. Missing end times are never filled from another column such as `updated_at`; they are
counted as `missing_timestamps`.

**Union** ([`union_seconds`](src:simruntime/prwait.py#L36-L47)). Sort by start, merge overlapping and
touching intervals, sum the merged lengths. The merge runs across every suite, commit and cluster of the
PR at once. Prod and staging can reuse numeric request IDs, so de-duplication is by
`(cluster, request_id)`.

[`measure`](src:simruntime/prwait.py#L147-L180) wraps the union with the facts the UI needs to label it:

| Field | Meaning |
| --- | --- |
| `seconds` | the union; `null` when there is no interval and either coverage is incomplete or every request lacked timing. `0` only for a fully sampled range with no requests |
| `complete` | every day of the range was sampled on every selected wait cluster, and no request lacked timing |
| `provisional` | at least one request is still running at its sample time |
| `requests`, `batches`, `in_progress`, `missing_timestamps` | counts behind the number |
| `sampled_at` | the oldest sample among the requests, so the reader knows how stale "ongoing" is |

The UI prints `seconds` as `—` when null and prefixes it with `≥` when it is incomplete or provisional,
because then it can only grow.

## The tiles: p50 and p99 per PR

Summing every PR's wait into "fleet days" says little; the tiles show the distribution instead.
[`totals`](src:simruntime/prwait.py#L107-L127) takes one observation per core-stack PR and keeps only
those that are complete, not provisional and have at least one request. It reports the median
(`statistics.median`) and the nearest-rank p99, `sorted[ceil(0.99 n) - 1]`, together with how many PRs
qualified and how many were excluded. With no qualifying PR the tile shows `—`, not `0s`. The wait
histogram below the cost histogram uses the same cohort, with edges at 15 and 30 minutes, 1, 2, 6 and 12
hours, 1 and 2 days.

:::gotcha
The two date filters on the PR cost tab mean different things. Cost selects **sims created** in the
range; wait time selects **requests submitted** in the range and then counts their full lifetimes, even
past midnight or past the end date. A request submitted on the last day can therefore contribute hours
after the selected end.
:::

## The PR timeline

The **Cost & utility summary** of one PR draws its requests on a time axis. Unlike the table, it uses
**all stored history** for the PR ([`pr_wait_history`](src:simruntime/store.py#L544-L568)), not the cost
date filter, plus the PR's opening and merge or close times from GitHub. Its coverage runs from the
earlier of PR opening and the first stored request to tomorrow; without an opening time, coverage is
marked incomplete because the PR's whole life cannot be shown to be sampled.

[`prtimeline.build`](src:simruntime/prtimeline.py#L14-L113) computes three things:

1. **One lane per request**, with suite, type, cluster, tested commit, outcome and a link to the Cloud
   Engine results page. Overlapping requests on old and new commits stay visible even if the old one was
   cancelled.
2. **An exclusive outcome partition.** A sweep line walks every interval start and end in time order and
   charges each gap to the **set** of outcomes active during it
   ([`L63-L72`](src:simruntime/prtimeline.py#L63-L72)). Overlapping pass and cancelled time goes to a
   `cancelled + pass` segment instead of to both. The parts sum to the union exactly, which a per-outcome
   sum would not.
3. **An activity overview**: a second sweep over request types (commit CI, adhoc, other) between the PR's
   first and last instant. Gaps with nothing running are gray. Under incomplete coverage gray means "no
   observed request", not proven idle time.

It also reports how many requests were running at merge or close, how many started afterwards, and the
union of simulation time after closure. These are follow-up signals; the code does not treat them as
proof of waste.

## Reading the code

Read `prwait.interval`, then `union_seconds`, then `measure`: that is the whole definition. `totals` is the
tiles. `app.prcost_prs` attaches `measure(...)` to each row; `app.pr_summary` builds the timeline. The
sampler side is `sample_prutility` and `Store.replace_pr_eval_requests`. `frontend/src/prWait.ts` holds
the `≥` and `—` labels and the histogram.
