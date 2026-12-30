---
id: throughput
title: Simulation counts, Queue and hourly throughput
part: Data sources and queries
order: 25
tagline: What is waiting, when it might finish and how many executions actually ended on Frontier prod OCI.
summary: >
  Trend and Queue use the same hourly execution counts. The live forecast uses the same query over
  the preceding 60 minutes. A separate observation tells us which batches are still waiting or running.
  All timestamps are UTC. Queue depth is observed, not reconstructed from completed runs.
key_files:
  - path: simruntime/throughput.py
    note: Execution eligibility, one grouped query, hourly series and capacity.
  - path: simruntime/queue.py
    note: Calendar windows and the independent active snapshot.
  - path: simruntime/sampler.py
    note: Hourly refresh and throughput backfill.
  - path: simruntime/store.py
    note: Atomic fact replacement, observation retention and coverage.
  - path: app.py
    note: Stored reads and scheduled sampling.
related: [runtime-ratio, materialization, adp-gateway, frontend]
verified_commit: "97419d62015d"
updated: 2026-12-18
---

## One execution measure

Throughput is the number of simulation executions that ended, not successful evaluations or every
change to a batch's status. A ten-minute logsim and a short object sim each count once. The hourly
API also sums positive `duration` only for finished runs, in seconds divided by 3,600.

`simruntime/throughput.py` builds one query against `simulation_runs`, with no membership joins.
It requires `started_at IS NOT NULL` and `ended_at` in the half-open UTC interval `[start, end)`.
The result groups by the UTC hour of `ended_at`, outcome, sim type and actual `queue_name`. Queue and
sim type are different: a logsim can run on a hybrid queue. Missing queue names are **Unassigned**.

| Status | Execution outcome |
| --- | --- |
| 4 | finished, not necessarily passed |
| 7, 13 | error or user error after start |
| 10 | timeout |
| 6, 9 | cancelled after start |
| 12 with both timestamps | worker execution ended, still awaiting external results |
| 8, other statuses or either timestamp missing | excluded |

An external result can turn a waiting outcome into a finished one without another execution. The
hourly sampler replaces today and yesterday together so the count is not added twice. Later outcome
changes outside this window require resampling. This measures execution exits, not final evaluation
throughput. A timestamp is evidence: a missing start is not proof a worker ran.

## Simulation counts in Trend

`GET /api/simulation-counts?range=30d` uses stored Frontier prod OCI data across all request types.
`7d` and `30d` (default) include today up to the latest sample. `1m`, `3m`, `6m` and `12m` cover
complete calendar months before this month. For example, on December 18, 30 days starts November 19,
while one month means November 1–30. The API returns an exclusive end date.

The store filters `throughput_queue_facts` by cluster, method `t3` and the bounded hour range,
then sums `n` across hours and queues by UTC end date, outcome and sim type. A left join from
`throughput_coverage` preserves sampled dates with no executions. Dates absent from coverage are
unknown, not zero. Each breakdown partitions the same runs; never add the two breakdowns together.
No live ADP scan is triggered by switching ranges. Extend missing history with a `throughput` backfill.

The queue tile is independent of the date selector. It sums each active state across lanes in **one**
latest retained observation, not across time. Queued sims may not have started yet. Starting and
stalled claims are separate from queued and running. The timestamp, stale flag and missing-snapshot
state distinguish old or absent evidence from an empty queue. Never add this snapshot to ended runs:
a simulation may appear in an earlier snapshot and later exit.

## Backfilling completed UTC months

Run `python3 scripts/backfill_monthly.py --months 24 --end 2026-12-01 > daily.csv` from an
already authenticated Dana CLI to audit December 2024 through November 2026. Add `--apply` to
fill gaps. Without `--end`, the exclusive end is the first of the current UTC month.

The runner verifies the production OCI host and checks each first-to-first window newest first.
It sends only contiguous missing dates to `/tasks/backfill` with granularity `throughput`.
The server still queries at most three days at once. Keep the runner connected: it long-polls
one job at a time, checks coverage again and retries outstanding gaps once. Job status is local to
one worker. If its job ID disappears, the runner checks persisted coverage every minute. It waits
for ten minutes of idle status without coverage progress before allowing a gap retry. After interruption,
check that the last job has stopped before rerunning the same command. The CSV leaves a count
blank unless all 24 hours are complete. A sampled zero means the query found no executions;
check source retention before interpreting an entirely empty month as no usage.

## Clock hours and rates

`GET /api/throughput` reads version `t3` facts and coverage. The default is seven UTC dates through
today, not a rolling 168 hours. History has one count per fixed UTC hour. Scheduled sampling clips the
SQL upper bound to the sampling start time and writes that **same cutoff** to coverage. Repeating the
same tomorrow-midnight bound could otherwise reuse an older gateway result. A query crossing the
hour cannot turn its partial last hour into a complete one. Missing dates stay gaps, sampled quiet
hours are zero, and incomplete hours do not enter summaries. Closed hours can still receive late data.

- **Peak hour** is the largest execution count in any complete, fixed UTC hour in the range.
  The timestamp is the start of that hour. For example, 05:00 includes runs ending at or after
  05:00 and before 06:00 UTC. Ties show the earliest hour. Compute each queue independently.
  The cluster peak is the largest hourly total, never the sum of individual queue peaks.
- **High load** starts at `ceil(0.8 × peak)` for a positive peak. One complete hour is enough.
  A sampled zero is a valid peak but does not set a high-load threshold. No coverage means no peak.
- **Ended in the last 60 minutes** is the count from the same SQL between sample time minus an hour
  and sample time. Sum both pieces when this crosses a clock hour. Never sum these overlapping windows
  into a historical series or use them to set the peak.

## Queue observations and estimates

`POST /tasks/sample-queue` runs every five minutes when scheduled. `simruntime/queue.py` reads the
current state separately because a completion scan cannot tell us what is still pending. It selects
uncancelled, unended enqueued (1), dequeued (2) and running (3) rows. Claims older than two hours or
without a dequeue timestamp are **stalled**, not silently deleted or included in a projection. Other
claims are **starting**. Not started means enqueued plus starting. Paused and uncompiled work is not
in the dispatch queue. Batch names and requester handles come from the batch request and its user,
not GitHub ownership. Missing attribution stays unknown.

The estimate assumes unchanged throughput, no arrivals and no priority changes. It is not a scheduled
reservation. Each lane uses its own rate. Within a queue the first and last enqueued ranks use descending
priority, then enqueue time and run ID, before grouping into batch run and priority rows. Scheduling
constraints, mixed sim lengths, new jobs and shared capacity can all change the order or finish time.

- Time until the backlog has started is not-started count divided by hourly exits. A running pool can
  remain after that. A lane's finish includes the running count as well.
- The next start uses claimed work plus the sims before the row's first rank. The last exit uses
  running plus starting plus the row's last rank. Running-only rows use one turnover of the running
  pool. These are estimates for a row, not individual sim durations or a cross-queue batch guarantee.
- Queues drain in parallel. A zero rate with work outstanding has no estimate. The headline reports
  the slowest **moving** work and names how many sims cannot be timed. Stalled claims have no finish
  estimate. Elapsed predictions say **Due · recheck**, not completed. Samples older than 15 minutes suppress forecasts.
- The pace label compares enqueued work to the queue’s peak hourly count. Above that threshold,
  full pace means at least 70% of peak throughput or 70% of peak concurrency in complete hours. No activity with enqueued work is
  **Not moving**. A missing or zero baseline cannot establish pace.

`GET /api/queue` reads stored observations: six hours for burndown and up to eight days for the
seven-date chart. Peak running is the maximum simultaneous observation, not the sum of individual
queue maxima. The concurrency baseline excludes incomplete throughput hours. Hour-end depth is the last enqueued count sampled in minutes 55–59, otherwise unknown.
Neither the peak nor the queue depth can be inferred from historical end times. Failed or truncated
queries keep the previous observation. Only the latest sample retains batch details.

## Comparing the dashboards on 16 December 2026

The [reference dashboard](https://sds-sim-queue.applied.ondana.ai/) displayed a seven-day frame but
had 43 complete hours, from Dec 15 00:00 through Dec 16 18:00 UTC. Runtime's two-day selection had
the same 43 closed hours. Comparing exactly those hours, not the later full seven-day backfill:

| Source | Maximum | Comparison only: 90th percentile |
| --- | ---: | ---: |
| Queue published hourly samples | 14,345 | 13,376 |
| Runtime t2, re-read after refresh | 14,052 | 13,089 |
| Runtime t3 replay | 14,046 | 13,089 |

Runtime uses the maximum of 14,046 for this window. High load starts at 11,237. The percentile
is shown only to explain the reference chart's label, which was not its highest bar. Its current bar also followed the live
rolling rate: 14,438 at 21:05, then 13,807 at 21:10. The latter matched all end timestamps in that
rolling window, including 515 never-started cancellations. All 43 historical bars differed from
Runtime's fixed-hour t2 counts. These are observations of the deployed API, not a claim about its
private SQL. At 05:00 UTC on Dec 16, t2 included six errors without starts. The execution count was
9,113 on object-sim and 4,933 on log-sim.

For Nov 8 through Dec 14 inclusive, all 888 stored t2 hours matched a fresh status-level recount,
including finished duration. The change in definition removes 34,763 runs without start evidence
from 3,805,542, leaving 3,770,779. The new query matched the independent execution recount hour by
hour. Across all 933 closed hours through Dec 16 20:00 UTC, the t3 replay also agreed with the
independent recount. In contrast, a 21:00 read of t2 differed from a fresh t2 count for 19:00 and
20:00. The 20:00 bar had only 102 runs. Recent statuses can settle after execution, and gateway reuse
is possible. Neither the timestamp nor a successful refresh alone proves the last hour is final.
Older versions have no queue dimension;
resample t3 rather than relabelling them. The README has the rollout procedure.
