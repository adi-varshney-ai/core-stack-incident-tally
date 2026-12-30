---
id: pr-cost
title: Per-PR cost facts and the cost estimate
part: Data sources and queries
order: 30
tagline: Completed sims summed per day, PR, commit, suite and sim type; dollars applied only when read.
summary: >
  The PR cost tab estimates what each core-stack pull request spent on cloud simulation. The sampler stores
  one fact row per (cluster, UTC day, PR, commit, CI suite, request type, sim type) holding counts and summed
  wall and simulated seconds. Dollars are computed at read time from a $/wall-minute rate per sim type,
  derived from billed cost, after filling in runs that have no wall time. Nothing is billed from this table;
  it is an estimate of completed sims, not an invoice.
key_files:
  - path: simruntime/prcost.py
    note: facts_sql, attribution, rates, the wall-time fill-in, the rollup and the headline numbers.
  - path: simruntime/sampler.py
    note: sample_prcost queries one week at a time and replaces the stored window.
  - path: app.py
    note: /api/prcost/prs and /api/prcost/facts assemble the report from stored facts.
  - path: frontend/src/components/PrCostTab.tsx
    note: Filters, tiles, histograms, the PR table and the CSV export.
related: [pr-identity, commit-attribution, pr-wait, scenario-facts, adp-gateway, materialization, method]
verified_commit: "bc0a8227acdd"
updated: 2026-12-08
---

## The idea

There is no per-PR bill for simulation. There is a per-day, per-modality cost from the shared compute
cost attribution, and there is ADP, which knows which sims each CI request ran and for how long. The
app joins the two by a rate: billed dollars per wall-minute of simulation, per sim type. A PR's cost is
the wall-minutes of the completed sims its CI requests ran, times that rate.

Two design choices follow:

- **Facts hold minutes, not dollars.** The rate changes when the cost attribution is re-derived; facts do
  not. Keeping dollars out of storage means a new rate applies to all history at once with no resample.
- **Facts are small aggregates.** One row per (cluster, day, PR, commit, suite, request type, sim type)
  instead of one row per sim keeps a three-month window to tens of thousands of rows.

```flow
direction: TB
q[facts_sql per week] -> f[pr_cost_facts] : counts, wall_s_sum, sim_s_sum
f -> w[wall_minutes] : fill runs without wall time
w -> r[x usd_per_min by sim type] : rate applied at read
r -> roll[rollup per PR identity] : by_sim_type, by_cluster, by_ci_name, by_day
roll -> sc[scope: included / pending / excluded](pr-identity)
sc -> out[tiles, histograms, PR table, CSV]
```

## The query

[`facts_sql`](src:simruntime/prcost.py#L106-L148) runs once per calendar week per cost cluster:

```sql
WITH runs AS (
  SELECT
    CAST(date_trunc('day', sr.created_at) AS date) AS bucket,
    json_extract_scalar(ci.custom_fields, '$["Link to PR"]') AS pr_url,
    coalesce(json_extract_scalar(ci.custom_fields,
      '$["Trigger command from frontier_scenarios_workspace"]'), '') AS cmd,
    ci.request_type, coalesce(ci.name, '') AS ci_name, ci.batch_request_id,
    CASE sr.run_type WHEN 0 THEN 'object_sim' WHEN 2 THEN 'logsim' END AS sim_type,
    CAST(sr.duration AS double) AS sim_s,
    <wall_s exactly as in the ratio query> AS wall_s
  FROM simulation_runs sr
  JOIN batch_runs br ON br.id = sr.batch_run_id
  JOIN customer_ci_requests ci ON ci.batch_request_id = br.batch_request_id
  LEFT JOIN simulation_run_performance p ON p.simulation_run_id = sr.id
  LEFT JOIN simulation_run_stats s ON s.simulation_run_id = sr.id
  WHERE sr.status = 4 AND sr.run_type IN (0, 2)
    AND ci.request_type IN ('COMMIT_TEST', 'ADHOC_ASSESSMENT')
    AND sr.created_at >= TIMESTAMP '<start> 00:00:00' AND sr.created_at < TIMESTAMP '<end> 00:00:00'
)
SELECT bucket, pr_url,
  <commit_sql: the trigger's commit_sha, else 'img:' || last 40 chars of its -image_tag> AS commit_sha,
  split_part(split_part(cmd, 'branch_name ', 2), ' ', 1) AS branch,
  ci_name, request_type, sim_type,
  count(DISTINCT batch_request_id) AS requests,
  count(*) AS n_sims,
  count_if(wall_s IS NULL) AS n_no_wall,
  sum(wall_s) AS wall_s_sum,
  sum(sim_s) AS sim_s_sum
FROM runs
GROUP BY 1, 2, 3, 4, 5, 6, 7
```

What it counts and what it leaves out:

- **Inner joins to the CI request.** Unlike the ratio query, a sim without a CI request cannot belong to a
  PR, so it is dropped.
- **Two request types.** `COMMIT_TEST` (PR CI) and `ADHOC_ASSESSMENT` (an engineer's eval run).
  Nightly `SCHEDULED_ASSESSMENT` work is not PR cost.
- **Completed sims only.** Failed-to-start, cancelled, errored and still-running sims are not in the
  facts. The billed-cost export behind the rates puts the cost of sims that did not finish at about 4.8%
  of the total.^[`COST_MODEL["not_finished_cost_share"]` in `prcost.py`. It is reference data; nothing
  applies it.]
- **Sum and count of wall time separately.** `sum` skips nulls and `count_if(wall_s IS NULL)` counts them,
  so the reader can fill in the missing ones (below).
- **A commit for adhoc runs.** Adhoc triggers often pass only `--image_tag trucking-<sha>`. The commit
  then comes from the tag; `normalize` keeps it only if it is a full SHA, and `merge` sums rows that
  normalize to the same key. This is what lets runs on a branch with no PR be tied to a PR by commit
  ([[commit-attribution]]).
- **Simulation day, not request day.** `bucket` is the sim's creation day. The date filter on the PR cost
  tab therefore selects sims created in the range, while the wait-time and outcome evidence select CI
  requests submitted in the range ([[pr-wait]]).

A week's result has to fit in 30,000 rows (3 pages of 10,000). If it does not, the run fails with
"cost facts hit the row cap; retry a smaller window" and the previously stored week stays as it was.

## From gateway row to fact

[`attribute`](src:simruntime/prcost.py#L151-L159) gives every row a provisional key:

1. A `Link to PR` URL that parses as a GitHub PR in a registered repository becomes
   `pr:<owner>/<repo>:<number>`, kind `pr`.
2. Else branch `master/trucking` (post-merge master runs) becomes `master`, kind `master`.
3. Else `branch:<branch>`, kind `branch` (adhoc runs, or commit tests whose trigger carried no PR link).

`normalize` keeps the original URL and repository on the fact (`pr_url`, `pr_repo`) so later identity
checks can be strict. The stored key is

```text
(cluster, bucket, pr_key, commit_sha, ci_name, request_type, sim_type, method_version)
```

with `method_version` = `PRCOST_VERSION` (`p1`). Whether a key is actually counted as a core-stack PR is
decided at read time, on [[pr-identity]].

## Filling in missing wall time

About a quarter of completed runs on OCI have no wall time in either source.^[The module docstring of
`prcost.py`. The same sparsity drops csv2 OCI runs out of the ratio ([[runtime-ratio]]).] Dropping them
would undercount cost; [`wall_minutes`](src:simruntime/prcost.py#L201-L209) instead scales the known wall
time of the same fact row up to all of its sims:

| Wall time in the fact row | Estimated wall minutes |
| --- | --- |
| every sim has it (`n_no_wall = 0`) | `wall_s_sum / 60` |
| some sims have it | `wall_s_sum * n_sims / (n_sims - n_no_wall) / 60` |
| no sim has it | `sim_s_sum / 60` |

A fact row is one suite on one commit on one day for one sim type, so its sims are as alike as the data
allows; the mean of its known runs is a reasonable stand-in for the unknown ones. The last case, a row
with no wall time at all, uses simulated seconds, which is the same as assuming those sims ran at real
time.

:::gotcha
The fill-in is per fact row, not per PR or per day. A suite whose sims all lack wall time on a given day
falls into the third case even if the same suite has wall times on other days. `n_sims_no_wall` is kept
on every PR row so the share of estimated minutes is visible.
:::

## The rate

[`DEFAULT_RATES`](src:simruntime/prcost.py#L40-L52) comes from the Superset dashboard "Shared Compute Cost
Attribution", chart 5803, for the two cloud-engine trucking modalities, over 2026-11-03 to 2026-11-18:

| Sim type | Median billed $ per sim | App's mean wall minutes per sim | $ per wall-minute |
| --- | --- | --- | --- |
| object sim | 0.01941 | 3.9787 | 0.004879 |
| logsim | 0.04808 | 4.4989 | 0.010687 |

Dividing the per-sim price by the app's own mean wall minutes per sim over the same days makes the two
consistent: summed over many sims, the estimate equals the billed cost on average, while a sim that runs
twice as long costs twice as much. An environment can override the whole table with
`PRCOST_RATES_JSON`; a rate table marked `placeholder` makes the tab show a warning that dollar amounts
are not real.

`COST_MODEL`, next to it, records why a per-minute rate is the right shape: in the per-scenario billed
export, cost is node-hours at $9.12, cost per sim tracks average pod lifetime with correlation 0.998
(logsim) and 0.976 (object sim), and a flat per-sim price misses individual scenarios by about 30 to 35%
cost-weighted where a per-pod-minute rate misses by 0.3 to 6%. Pod lifetime includes startup and teardown,
so its per-pod-minute rates are not interchangeable with the per-wall-minute rates applied here.

## The rollup

[`rollup`](src:simruntime/prcost.py#L233-L286) groups facts by their final identity (see [[pr-identity]])
and accumulates, per PR: first and last day, distinct commits, requests, sims, sims without wall time,
wall-minutes and dollars, each also split by sim type, cluster, CI suite, day and attribution (`ci_link`,
`branch`, `commit`, `master`). It sorts by cost, highest first.

Before the rollup, `_cost_rows` re-keys runs proven by commit to their PR and sets baseline runs aside
([[commit-attribution]]). Baseline runs (runs outside any PR on a master commit, or on a PR's commit after it
merged; post-merge master CI stays in the post-merge row) are reported
as their own tally, `baseline` in `/api/prcost/prs` and the **Baseline runs** panel, and never enter a
PR, stack, tile or histogram.

The headline tiles ([`summary`](src:simruntime/prcost.py#L289-L299)) count kind `pr` rows that are **included** in core-stack scope only:

| Tile | Computation |
| --- | --- |
| Attributed PR total | sum of PR costs |
| Avg sims / PR | completed sims summed over those PRs (`total_sims`) divided by the PR count (`mean_sims`) |
| Median PR | `statistics.median` |
| p90 PR (p99 in the API only) | `costs[min(n - 1, int(f * n))]` over sorted costs |
| Most expensive | the maximum |

The two histograms bucket PRs by completed sims (edges 0, 50, 100, 250, 500, 1000, 2500, 5000, 10000) or
by dollars (0, 1, 5, 10, 25, 50, 100, 250, 500), each bucket also carrying its summed cost.

One more source feeds the rollup: [`seed_facts`](src:simruntime/prwait.py#L80-L104) adds zero-dollar
rows, at read time only, for PRs that have CI-request evidence but no completed sim in the range, so a PR
whose every request was cancelled still appears with its wait time ([[pr-wait]]).

## One PR's current cost

**Find a PR**, at the top of the PR cost tab, answers a different question from the table. The table
asks what PRs cost in a date range; the lookup asks what one PR has cost so far. `GET /api/prcost/lookup?pr=`
takes a number, `#number` or core-stack PR URL (any other repository is rejected) and, in
`simruntime/prlookup.py`:

1. reads every stored fact of the PR on **any day**, on all cost clusters of the selected program,
   ignoring the date and cluster filters: facts that carry the PR number or ran on a branch tied to it;
2. keeps a fact only with the proof the table and wait time use ([[pr-identity]]): its original CI link
   names the PR, or it has no link and the hourly owner resolver matched its branch to exactly this PR,
   or its branch has no PR and its image commit belongs to this PR (`commit_match`, [[commit-attribution]]).
   The resolver drops branch names shared by several PRs, so a reused branch can't pull another PR's
   runs in. A link to another PR or repository is never reassigned; anything else is reported as
   **unverified** sims and left out of the cost;
3. re-keys the kept facts to the PR and prices them with the same `rollup`, wall-time fill-in and current
   rates as the table, so the number agrees with the table for any date range that covers the PR.

Cost and wait time use the same stored branch proof. GitHub is asked (once, 2.8 seconds, the viewer's
own access) only to show the author of a PR the hourly refresh has not seen yet; until it does, runs
without a PR link, such as adhoc evals on the PR branch, are unverified and the response says so.

The result is stored data only, so it is as current as the last hourly refresh, and it says what could
still move it: **still changing** when the PR has sims in the trailing re-sampled week or requests still
running; **lower bound** when the PR's first stored day is the first day of stored history (for the current
fact version), so earlier
CI may not have been sampled. Wait time is the union over the PR's whole stored request history
([[pr-wait]]). The searched PR is kept in the URL (`?pr=`), and its full Cost & utility summary opens
from the result.

## PR stacks

**By stack** on the PR cost tab groups PRs into stacks and ranks the stacks by cost
(`simruntime/prstacks.py`). A stack has two possible sources:

1. **A GitHub stack.** GitHub's native stacked PRs expose `PullRequest.stack` and `stackEntry.position`;
   members and order come from GitHub.
2. **A base-branch chain**, for PRs stacked the classic way: a PR whose base branch is another PR's head
   branch sits on top of it. When the parent merges, GitHub retargets the child to `master`, so the base a
   PR was opened against (its first `BaseRefChangedEvent`) links it too, and merged stacks keep their shape.
   An edge is drawn only when exactly one known PR has that head branch, and never to a PR whose head
   is an integration branch (`trucking/candidate/...`, `trucking/dev/candidate/...`, `release/...`,
   master, main): cherry-picks targeting a release candidate are not a stack, even when the candidate
   branch is itself the head of an open PR.

The data comes from the hourly owner check, which already queries every PR with stored cost. It also
records each PR's state, base, original base and native stack. Merged and closed PRs are final; open
PRs are queried again every hour because their base and stack can still change. Owner lookups for new
PRs and branches run first and the metadata refresh last, so a slow refresh delays stack data, not
authors. If GitHub rejects the native-stack fields, owners and base-branch stacks resolve without them.
Only PRs with stored cost can be members, and a stack needs at least two of them. A native stack with a
member missing its position is left to base-branch inference rather than given a made-up order. Until
every PR's metadata has been fetched (for example right after this was deployed), the report says the
stack list is partial.

A stack row sums its members' rows in the selected dates and clusters, including runs proven to a member
through its branch (rows of kind "branch") even when the table shows only PRs. Its wait time is the
union of all members' CI requests submitted in the selected dates, the same request cohort as per-PR
wait, so a member with requests but no completed sims in the range still adds wait, and CI running on
two PRs of the stack at once counts once. The **all stored** range preset (the server's 400-day cap)
ranks stacks over all stored history.

## What a number means

- **"$12.40 for PR 1234"**: the completed object sims and logsims of that PR's commit CI and adhoc eval
  requests, created in the selected UTC dates on the selected clusters, times the rates, with missing wall
  time filled in. Not failed or cancelled compute, not image builds, not storage.
- **A $0 row with a wait time**: CI requests were observed but none produced a completed sim in the range.
- **Per-cluster split**: staging sims are costed at the production rates.

## Reading the code

`prcost.py` is the whole calculation and has no I/O: `facts_sql` and `normalize` on the way in,
`wall_minutes`, `rollup`, `summary` and `histogram` on the way out; `prlookup.py` reuses them for one PR. `sampler.sample_prcost` is the only
writer. In `app.py`, `_prcost_rollup` and `prcost_prs` show the read path; `/api/prcost/facts` returns the
raw facts of included PRs with `wall_min_est` attached, for anyone who wants to redo the arithmetic.
