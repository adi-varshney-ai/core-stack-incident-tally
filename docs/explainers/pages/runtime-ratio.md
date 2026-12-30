---
id: runtime-ratio
title: The sim-to-real ratio query
part: Data sources and queries
order: 20
tagline: Simulated seconds over wall seconds per completed run, reduced to p05/p50/p95 inside Trino.
summary: >
  The Trend tab plots one number per run, simulated seconds divided by wall-clock seconds, summarized as
  percentiles per UTC day or ISO week, per CI population, engine (csv1, csv2) and sim type (object sim,
  logsim). All of the reduction happens in one SQL statement per calendar week; the app stores the
  percentile rows, tagged with the method version that produced them.
key_files:
  - path: simruntime/walltime.py
    note: stats_sql (the query) and stats (chunking and normalization).
  - path: simruntime/sampler.py
    note: sample_range runs the grouped and the pooled query and replaces the stored window.
  - path: simruntime/method.py
    note: The user-facing method, its gaps and the changelog.
  - path: frontend/src/components/TrendTab.tsx
    note: Stored and live modes, the headline chart and the small multiples.
docs:
  - title: Simulation Performance Profiling and Tracing Cookbook
    url: https://docs.google.com/document/d/1Dbk6pa5Nq4suuf5PzGXJe2qfNcPlU9li4uxulhSAC9I/edit
    kind: gdrive
related: [adp-gateway, materialization, throughput, method, frontend]
verified_commit: "2985f9f6a6b2"
updated: 2026-12-10
---

## The idea

A sim of 120 simulated seconds that takes 600 s of wall clock has a ratio of 0.2: it runs at a fifth of
real time. 1.0 is real time; higher is faster. The trend shows how that ratio is distributed over every
completed run in a bucket, so a simulator speed-up shows as the whole distribution moving, and a single
pathological scenario does not move the median.

The definition matches the CI Test Health dashboard's wall-time convention, so numbers are comparable
with it. Its gaps against the profiling cookbook (upload inside wall time, mixed hardware, scenario mix)
are listed on [[method]]; this page is about how the number is computed.

## The query

[`stats_sql`](src:simruntime/walltime.py#L205-L262) builds one statement per (cluster, chunk). With the
population `CASE` collapsed, it reads:

```sql
WITH runs AS (
  SELECT
    date_trunc('day', sr.created_at) AS bucket,          -- or 'week'
    CASE WHEN <commit_ci predicate> THEN 'commit_ci' ... ELSE 'other' END AS population,
    CASE sr.run_type WHEN 0 THEN 'object_sim' WHEN 2 THEN 'logsim' END AS sim_type,
    COALESCE(sr.is_core_sim_v_2_run, false) AS csv2,
    CAST(sr.duration AS double) AS sim_s,
    CASE
      WHEN COALESCE(sr.is_core_sim_v_2_run, false) THEN p.core_sim_wall_time_in_seconds
      ELSE COALESCE(s.total_runtime, p.core_sim_wall_time_in_seconds)
    END AS wall_s
  FROM simulation_runs sr
  LEFT JOIN batch_runs br ON br.id = sr.batch_run_id
  LEFT JOIN customer_ci_requests ci ON ci.batch_request_id = br.batch_request_id
  LEFT JOIN simulation_run_performance p ON p.simulation_run_id = sr.id
  LEFT JOIN simulation_run_stats s ON s.simulation_run_id = sr.id
  WHERE sr.status = 4 AND sr.run_type IN (0, 2)
    AND sr.created_at >= TIMESTAMP '<start> 00:00:00'
    AND sr.created_at <  TIMESTAMP '<end> 00:00:00'
)
SELECT CAST(bucket AS date) AS bucket, population, sim_type, csv2, count(*) AS n,
  approx_percentile(sim_s / wall_s, 0.05) AS ratio_p05,   -- and 0.5, 0.95
  approx_percentile(sim_s, 0.05) AS sim_s_p05,            -- and 0.5, 0.95
  approx_percentile(wall_s, 0.05) AS wall_s_p05           -- and 0.5, 0.95
FROM runs
WHERE sim_s > 0 AND wall_s > 0
GROUP BY bucket, population, sim_type, csv2
```

Reading it top to bottom:

- **Which runs.** Completed (`status = 4`) object sims and logsims, by **creation** time. A run that
  starts at 23:50 UTC and finishes after midnight belongs to the earlier day. All joins are `LEFT`, so a
  run with no CI request still counts, in population `other`.
- **Wall time depends on the engine.** For csv2 runs it is
  `simulation_run_performance.core_sim_wall_time_in_seconds`. For csv1 runs it is
  `simulation_run_stats.total_runtime`, falling back to the csv2 field. Both include stack bring-up and
  teardown, not only the simulator loop.
- **Runs without both numbers drop out.** `sim_s > 0 AND wall_s > 0` removes runs with a missing or zero
  wall time before the percentiles, so `n` is the number of runs that have a ratio, not every completed
  run.^[On Frontier OCI, `core_sim_wall_time_in_seconds` was present on about 37% of runs in the October 12
  week, so csv2 OCI percentiles are over a subset. [[method]] lists this as a
  gap.]
- **Percentiles of the ratio, not ratios of percentiles.** `ratio_p50` is the median of per-run ratios.
  It is generally not `sim_s_p50 / wall_s_p50`. The sim and wall percentiles are stored next to it so a
  step in the ratio can be read as a runtime change (wall moves, sim does not) or a scenario-mix change
  (sim moves).
- **`approx_percentile`** is Trino's sketch-based estimate, called with its default accuracy (an error of
  about 1% of rank). That is small next to run-to-run noise, but it means the stored percentiles are not
  exact order statistics.

## Two queries per bucket: grouped and pooled

For a cluster with populations, [`sample_range`](src:simruntime/sampler.py#L52-L91) runs the statement
twice over the same range:

1. **Grouped** (`GROUP BY bucket, population, sim_type, csv2`): one row per named population and `other`.
2. **Pooled** (`pooled=True`): the population column becomes a constant and the grouping drops it. These
   rows are stored as population **`all`**.

`all` has to be its own query. The median of all runs is not any combination of the per-population
medians, and runs of every population (and of none) are in it.

## Weeks are sampled, not derived

The same reasoning applies to time: a week's p50 is not the median of its seven daily p50s, so weekly
rows come from their own query with `date_trunc('week', ...)`, which in Trino starts on Monday. The
sampler always asks for whole ISO weeks, Monday to Monday.

Either granularity is queried **one calendar week per statement** ([`stats`](src:simruntime/walltime.py#L304-L336)):
on Frontier OCI the cost of a query grows with its range, and one week answers in seconds to a minute on
every cluster.

## Normalization and storage

Each gateway row is made self-describing before it is stored: `csv2` arrives as a boolean or the string
`"true"` and becomes `engine: csv1|csv2`; the bucket is cut to a `YYYY-MM-DD` string; the cluster,
granularity and `method_version` are attached. The key of a `samples` row is

```text
(cluster, granularity, bucket, population, sim_type, engine, method_version)
```

and its values are `n` and the nine percentile columns, plus `sampled_at` and the cluster's `program`.

## Method versions

`METHOD_VERSION` (currently `v1`) names the definition above. Every stored row carries it, and reads
without an explicit `method_version=` keep, per key, the row with the **newest** version. Changing the
definition is therefore:

1. edit `stats_sql` (and its twin, `trucking/tools/scripts/sim2real_walltime.py` in core-stack),
2. bump `METHOD_VERSION` and add a line to `METHOD_CHANGELOG` in `simruntime/method.py`,
3. deploy, then backfill the history you care about.

Old rows stay under their version, so a chart never mixes two definitions in one bucket, and an old
version can still be pinned for comparison.

## Live mode

The Trend tab's **Live query** source runs the same builder on demand through `/api/live`, with an
optional ad hoc population: a `ci.name LIKE` pattern of up to 120 letters, digits and `_ % . -` or
spaces, quoted into a one-population `CASE`. Results are cached in process for 6 hours, and only one live
query runs per instance at a time ([[read-path]]). Live mode is for today, for a CI name that is not a
population, or for checking a stored point; it never writes to storage.

:::try
Pick **Population: all**, **Metric: wall s p50** and **sim s p50** in turn around a step in the ratio. If
only wall moved, the runtime changed. If sim moved, the scenarios did.
:::

## When it goes wrong

- **A gap in a line** is a bucket with no completed run that has both sim and wall time, or a bucket not
  sampled yet. The status line shows the newest stored bucket and when it was sampled, and flags samples
  older than 36 hours.
- **A provisional last point**: today and the current week are re-sampled every hour until they close.
- **A step after a queue or hardware move**: the run tables do not record the instance type reliably, so the
  ratio cannot be normalized for it ([[method]]).
