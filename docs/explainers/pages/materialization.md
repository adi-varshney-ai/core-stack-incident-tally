---
id: materialization
title: Storage and the hourly refresh
part: Backend
order: 10
tagline: Re-sample the trailing week every hour inside a 20-minute budget; load history once with a backfill.
summary: >
  The dashboards read stored facts and coverage. An hourly Dana task re-queries only the trailing
  seven UTC days plus today (and the ISO weeks they touch), replaces those windows atomically, and resolves
  new PR authors, all under hard time limits so a slow gateway costs one hour's freshness and never a stuck
  request. Older history is written once by a background backfill and then left alone.
key_files:
  - path: simruntime/materialization.py
    note: The refresh, its budgets, the hourly de-duplication and the lease.
  - path: simruntime/sampler.py
    note: daily (what one refresh samples, in order) and backfill.
  - path: simruntime/store.py
    note: The schema, atomic window replacement, coverage, the lease row, Postgres and SQLite.
  - path: app.py
    note: The /tasks endpoints, /api/materialization and the backfill thread.
  - path: project.toml
    note: Request timeout, memory, Postgres.
related: [architecture, adp-gateway, runtime-ratio, throughput, pr-cost, pr-wait, scenario-facts, scenario-flakiness, frontend]
verified_commit: "81398cf9e5ee"
updated: 2026-12-16
---

## The idea

Stored history does not change: a sim created last month has finished, and its row will not move. What
does change is the recent past. A sim created at 23:50 finishes after midnight and lands in the earlier
day's bucket; a CI request submitted yesterday may still be running. So each refresh re-samples a
**trailing window** and leaves everything older as it was sampled:

- the last 7 UTC days plus today, at day granularity, and as PR cost facts and request lifetimes;
- every ISO week those days touch, sampled as weeks (today's week is provisional until it closes);
- today and yesterday of hourly throughput on frontier_oci ([[throughput]]): external results can change the outcome after execution;
- in a separate refresh half an hour later, scenario days: today, yesterday and any day in the window
  that is missing or still has unsettled runs ([[materialization#scenario-facts-refresh-separately|below]]).

Anything older than the window is loaded once with a backfill and only rewritten by another backfill or a
method change.

A separate five-minute task, `POST /tasks/sample-queue`, publishes active batches and a trailing
rate under its own database lease. Its queries share a 90-second budget. Only successful observations
advance the clock. They are retained for eight days and do not replace hourly throughput facts.

## The tables

| Table | Key | Written by | Read by |
| --- | --- | --- | --- |
| `samples` | cluster, granularity, bucket, population, sim type, engine, method version | `sample_range` | Trend |
| `sample_runs` | run id | every sampler | coverage and run history on [[method]] |
| `pr_cost_facts` | cluster, day, PR key, commit, suite, request type, sim type, version | `sample_prcost` | PR cost |
| `pr_eval_requests` | cluster, request id (payload JSON) | `sample_prutility` | wait time, PR timeline, summary outcomes |
| `pr_wait_coverage` | cluster, day | `sample_prutility` (OCI clusters) | wait completeness |
| `scenario_facts` | cluster, day, version, fact key (payload JSON); indexed `scenario_ref` | `sample_scenarios` | scenario rankings and timelines |
| `scenario_coverage` | cluster, day, version | `sample_scenarios` | scenario completeness, refresh-day choice |
| `throughput_queue_facts` | cluster, UTC hour, outcome, sim type, queue, version | `sample_throughput` | Trend and Queue |
| `queue_samples` | cluster, method version, timestamp | `sample-queue` | Queue observations and latest batch details |
| `throughput_coverage` | cluster, day, version | `sample_throughput` | throughput completeness |
| `pr_owners` | kind (`pr`, `branch` or `commit`), key | the owner resolver | Owner column, branch and commit verification |
| `materialization_runs` | id | the refresh | header freshness, hourly de-duplication |
| `materialization_lease` | `id = 1` hourly, `id = 2` queue | the refresh, cost repair, queue sampler | overlap prevention |

Two tables per dataset, data and coverage, is deliberate: an empty day and an unsampled day are both "no
rows" in the data table. Only coverage can tell a reader that a zero is real ([[pr-wait]],
[[scenario-facts]]).

### Postgres and SQLite behind one surface

[`Store`](src:simruntime/store.py#L202-L256) writes SQL once with `?` placeholders and rewrites them to
`%s` for psycopg. On Dana, `PGHOST` and friends are injected; the password is an IAM access token from the
instance metadata server, and the connection uses `sslmode=require` (AlloyDB on a private IP presents no
hostname to verify, but refuses plaintext). Without `PGHOST` it uses SQLite under `data/`.

There are no migration files. `init_schema` runs at startup: `CREATE ... IF NOT EXISTS` for every table,
additive `ALTER TABLE ... ADD COLUMN` for columns added later (`pr_repo`, `pr_url`, `program`,
`scenario_ref`), and a backfill of the `program` column from the cluster registry.

### Every write replaces a window

Each sampler deletes its window and inserts the new rows in **one transaction**, only after the gateway
returned the whole window: [`replace_samples`](src:simruntime/store.py#L288-L304), `upsert_pr_cost_facts`
with `replace=`, `replace_pr_eval_requests`, `replace_scenario_facts`. Delete-then-insert, rather than an
upsert alone, makes a population or a PR that disappeared from a re-sample disappear from storage too. A
failed query raises before the transaction, so the previous rows stay.

## One refresh

[`materialization.refresh`](src:simruntime/materialization.py#L73-L107) is what `POST /tasks/materialize`
runs:

```flow
direction: TB
lease[Take the database lease] -> dedup[Skip if both dashboards succeeded this UTC hour]
dedup -> smp[sampler.daily, deadline minute 16](adp-gateway) : clusters in parallel
smp -> own[Resolve new PR owners, deadline minute 19](pr-identity)
own -> rec[Record per-dashboard result in materialization_runs]
rec -> rel[Release the lease]
```

**Budgets.** `TOTAL_BUDGET_S` is 20 minutes; sampling must finish by minute 16 and the owner lookup by
minute 19. These are deadlines passed into every gateway client, so a request in flight at minute 16 is cut
off, not merely not started. The Cloud Run request timeout in `project.toml` is 1500 s (25 minutes), so the
task request always returns before the platform kills it.^[`AGENTS.md` mentions a 10-minute budget; the
constants in `materialization.py` are 20, 16 and 19 minutes.]

**Order by value.** Within each cluster, [`sampler.daily`](src:simruntime/sampler.py#L313-L347) runs, in
this order:

1. the daily trend window (7 days plus today),
2. the current ISO week,
3. hourly throughput for today and yesterday, frontier_oci only (about 40 seconds, [[throughput]]),
4. PR cost facts for the window,
5. request lifetimes and states for the window (plus the long-running re-query, [[pr-wait]]),
6. the older ISO weeks the window touches.

If the deadline arrives, what is lost is the least valuable work, and every unit that ran out of time is
recorded as a failed run, which the next hour redoes. Clusters run in parallel threads; within one cluster
the queries are serial, because each gateway rate-limits concurrent calls.

**Hourly de-duplication.** Without `force`, the refresh returns `skipped` if the latest attempt of
**both** dashboards started in the current UTC hour, finished, and had no error. It compares against the
start of the hour, not "an hour since the last run", so a refresh that took 12 minutes does not make the
next hour's scheduled call skip. A dashboard whose last attempt failed is retried.

**The lease.** [`acquire_materialization`](src:simruntime/store.py#L796-L804) is one statement:

```sql
INSERT INTO materialization_lease (id, owner, expires_at) VALUES (1, ?, ?)
ON CONFLICT (id) DO UPDATE SET owner = excluded.owner, expires_at = excluded.expires_at
WHERE materialization_lease.expires_at <= ?
```

It succeeds only if there is no row or the existing lease expired, so a scheduled call and a manual click,
on different instances, cannot both run. The lease lasts 22 minutes, two longer than the budget, and is
deleted (by owner) when the refresh ends. A second caller gets HTTP 409.

**Two dashboards, one refresh.** Results are reported per dashboard: `trend` covers day, week and
throughput runs; `prcost` covers cost facts, request lifetimes and the owner lookup. `/api/materialization`
reports each dashboard's freshness as the newest `sampled_at` in its table, the last attempt's duration and
error, and whether a refresh is running. The UI header polls it every 15 seconds.

### Scenario facts refresh separately

A frontier_oci scenario day grew to 550-755 MB of results, over the gateway's 500 MiB message cap, and a
3-hour slice of it takes 80-135 seconds, so a dense day is 8 or more queries and 13 minutes or more.
That no longer fits beside the rest of the hourly work, and inside the shared refresh a failing scenario
day also marked PR cost stale. So scenario facts are their own refresh,
`materialization.refresh_scenarios`, run by a second scheduled task at minute 30:

- it takes the **same lease**, so it never queries the gateway at the same time as the :00 refresh (which
  now finishes in 5-10 minutes);
- on frontier_oci it first re-samples scenario flakiness (method `f2`: per request set, CI test and sim
  mode) for today and the two days before, one small query per day, about a minute ([[scenario-flakiness]]);
- it re-samples today, yesterday, and any day of the 7-day window that is missing or still has unsettled
  runs, newest first, within `SCENARIO_BUDGET_S` (18 minutes); a day not reached waits for the next hour;
- it is reported as its own dashboard, `scenarios`, with freshness from `scenario_facts.sampled_at`, and it
  is what the Scenario cost tab's status line and refresh button use.

How a day is split into slices, and what happens when a slice is still too big, is on [[scenario-facts]].

### Triggers

| Trigger | Endpoint | Forces? |
| --- | --- | --- |
| Dana scheduled task, `0 * * * *` UTC, created once in the console | `POST /tasks/materialize` | no |
| Dana scheduled task, `30 * * * *` UTC | `POST /tasks/materialize-scenarios` | no |
| **Refresh last 7 days** button (Trend, PR cost tabs) | `POST /api/materialization/refresh` | yes |
| **Refresh scenario facts** button (Scenario cost tab) | `POST /api/materialization/refresh?dashboard=scenarios` | only the hourly de-duplication; the same days as the scheduled run |

Both clear the in-process live-query cache when they finish. There is no in-process timer: a scheduled
HTTP request keeps Cloud Run's CPU allocated for exactly as long as the work runs.

## Backfill

History is loaded by `POST /tasks/backfill` with `{start, end, clusters?, granularities?}`, where
granularities are any of `day`, `week`, `prcost`, `prutility`, `scenarios`, `throughput`, `flakiness` (default day and
week; throughput goes three days per chunk and flakiness one day per query, both on frontier_oci only). The
request starts a thread and returns 202 at once; [`backfill`](src:simruntime/sampler.py#L363-L419) walks the
range one calendar week per chunk per granularity (weeks from the Monday on or before `start`), clusters in
parallel, cost-type granularities only on clusters with CI populations. Re-running a range is
idempotent: every chunk replaces its window.

```bash
curl -X POST "$APP/tasks/backfill" -H 'Content-Type: application/json' \
  -d '{"start": "2026-08-19", "end": "2026-11-21", "granularities": ["day", "week", "prcost", "prutility"]}'
```

:::gotcha
On request-based Cloud Run, CPU is throttled between requests, which would stall a background thread.
Monitor a backfill with `GET /tasks/status?wait_seconds=25`: an authenticated call that blocks until the
job finishes or 25 seconds pass, and poll again at once while it runs. The open request keeps CPU
allocated. A redeploy stops the job; run the same range again.
:::

Backfill, the sample tasks and the cost repair share a process-wide lock, so only one of them runs per
instance; a second gets 409. The hourly refresh does not take that lock (it uses the database lease), so
it can run alongside a backfill; both replace whole windows, so the later write of a window wins.

### Narrower maintenance endpoints

| Endpoint | Does | Limit |
| --- | --- | --- |
| `POST /tasks/sample` | the same `sampler.daily` without the owner lookup or the budgets | |
| `POST /tasks/sample-trends` | trend-only `daily`, default cluster `frontier_oci` | |
| `POST /tasks/refresh-prcost` | re-sample cost facts for `{start, end}` and replace them | 1 to 7 days; takes the lease |
| `POST /api/samples/refresh` | re-sample one cluster's trend window synchronously | 35 days |
| `POST /tasks/purge-cluster` | count, then delete, a removed cluster's stored rows | unregistered clusters only; takes the lease |

### Removing a cluster

Removing an entry from `clusters.py` stops every refresh, sample and backfill default from reaching it, but
leaves its stored rows in place; nothing is deleted at startup. Clearing them is a one-off, run by hand like a
backfill: [`purge_cluster`](src:app.py#L1048-L1077) refuses any cluster still in the registry, takes the task
slot and the refresh lease, and calls [`Store.purge_cluster`](src:simruntime/store.py#L872-L888), which counts
the cluster's rows in every table of `CLUSTER_TABLES` plus the `materialization_runs` errors that name it,
and deletes them in one transaction only when `dry_run` is `false`. The default is a dry run.

```bash
dana curl -X POST "$APP/tasks/purge-cluster" -H 'Content-Type: application/json' -d '{"cluster": "<key>"}'
dana curl -X POST "$APP/tasks/purge-cluster" -H 'Content-Type: application/json' \
  -d '{"cluster": "<key>", "dry_run": false}'
```

The response is `{cluster, dry_run, rows: {table: n}, total_rows, refresh_errors}`; a second run returns zeros.

Every task endpoint requires a platform-authenticated caller: Dana sets `X-User-Token` for signed-in users
and scheduled tasks. Locally, `SIM_RUNTIME_ALLOW_LOCAL_TASKS=1` lifts the check.

## When it goes wrong

- **"stale / hourly task needs attention"** in the header: the newest sample is older than two cadences
  (2 hours). Check the scheduled task exists and the machine credential secrets are set.
- **A dashboard "failed: frontier_oci prcost 2026-11-20: TimeoutError ..."**: that unit hit the deadline;
  it is redone next hour. Persistent timeouts on one cluster usually mean the gateway is slow for the whole
  window; repair a shorter range with `/tasks/refresh-prcost`.
- **Gaps older than seven days**: they were never backfilled, or a backfill chunk failed. `/tasks/status`
  lists failed runs; the coverage table on [[method]] shows the stored range per cluster.
