---
id: scenario-facts
title: Scenario outcomes and runtime
part: Data sources and queries
order: 50
tagline: Every sim attempt classified once, aggregated per scenario per day, with the CI evidence that ran it.
summary: >
  In the separate Scenario cost tab, two rankings show which scenarios fail or error repeatedly and which take the longest
  to run. They come from a daily query that classifies every object-sim and logsim attempt (pass, fail,
  error, cancelled, still running, ignored, unknown), gives each scenario a stable identity across
  re-imports, and keeps the set of CI suites and request types that ran it. The rankings are evidence for
  investigation; the code is explicit that repeated failure is not proof a test is useless.
key_files:
  - path: simruntime/scenarios.py
    note: The outcome mapping, facts_sql, validation, cohort selection, rankings and the daily timeline.
  - path: simruntime/sampler.py
    note: sample_scenarios, one day per query with memory released between days.
  - path: simruntime/store.py
    note: replace_scenario_facts, iter_scenario_facts, scenario_coverage, scenario_refresh_days.
  - path: frontend/src/components/ScenarioAnalysis.tsx
    note: The two tables, thresholds, tag and request-type filters.
  - path: frontend/src/components/ScenarioCostTab.tsx
    note: Independent date, cluster and CI cohort controls at #scenariocost.
  - path: frontend/src/components/ScenarioTimeOverview.tsx
    note: The lazy per-scenario daily chart.
related: [adp-gateway, pr-cost, pr-identity, materialization, method, scenario-flakiness]
verified_commit: "1b031448d447"
updated: 2026-12-11
---

## The idea

The cost and ratio queries want completed sims and ignore outcomes. This one wants every attempt and its
outcome, because the questions are "which scenarios keep failing?" and "which scenarios are slow?". Two
things make that harder than a `GROUP BY scenario_name`:

- **A scenario has no single ID.** The same YAML file is imported again and gets a new description ID; two
  variations of one file share a file but not a name. The query builds its own key.
- **A run can belong to several CI requests.** Several `customer_ci_requests` rows can point at the same
  batch. Counting per request would count the run several times; picking one request would invent an
  attribution. The query aggregates the CI side per batch first, then joins it once.

## Classifying an attempt

[`OUTCOME_SQL`](src:simruntime/scenarios.py#L61-L68) turns run status and observer verdict into one of
seven outcomes. Execution status wins over the observer:

| `simulation_runs.status` | `observer_summary` | Outcome |
| --- | --- | --- |
| 6, 9 | any | cancelled |
| 7, 8, 10, 13 | any | error (execution, compile, timeout, user errors) |
| 4 (finished) | 1 | pass |
| 4 | 2 | fail |
| 4 | 3 | error (observer error) |
| 4 | 4 | ignored |
| 4 | other | unknown |
| 0, 1, 2, 3, 5, 11, 12 | any | ongoing |
| anything else | any | unknown |

Rates are computed over **classified** attempts only, pass + fail + error. Cancelled, ongoing, ignored and
unknown are reported as **Other**, never as failures.

## The query

[`facts_sql`](src:simruntime/scenarios.py#L81-L159) runs for one UTC day at a time and is built from six
CTEs (tags are aggregated separately before joining runs):

```flow
direction: TB
r[selected_runs] -> b[selected_batches] : distinct batches of those runs
b -> c[ci_source] : their CI rows, 3 request types
c -> cb[ci_batches] : one row per batch
cb -> runs[runs] : each sim joined to its batch row once
r -> tags[description_tags] : selected description IDs
tags -> runs : one tag array per description
runs -> out[final aggregate] : per day, CI identity, scenario
```

`selected_runs` takes object sims and logsims created that day, in every status. The join to `ci_batches`
is an inner join, so runs whose batch has no commit-test, scheduled or adhoc CI request drop out there.

**`ci_batches`** collapses each batch's CI rows into one:

```sql
SELECT batch_request_id,
  CASE WHEN count(DISTINCT pr_url) = 1 AND count(DISTINCT branch) = 1
    THEN max(pr_url) ELSE 'ambiguous-ci-identity' END AS pr_url,
  CASE WHEN count(DISTINCT branch) = 1 THEN max(branch) ELSE '' END AS branch,
  json_format(CAST(array_sort(array_distinct(array_agg(ci_name))) AS JSON)) AS ci_names_json,
  json_format(CAST(array_sort(array_distinct(
    array_agg(ARRAY[request_type, ci_name]))) AS JSON)) AS ci_memberships_json
FROM ci_source GROUP BY 1
```

A batch whose CI rows disagree about the PR or branch gets the literal URL `ambiguous-ci-identity`, which
never parses as a PR, so it is excluded later instead of being assigned to one of the candidates. The
suite names and the exact `(request_type, name)` pairs are kept as sorted JSON arrays: a record of which
suites were observed running this scenario, not a configuration inventory.

**`runs`** joins each sim to its batch's single CI row and derives the scenario key:

| First available | Key |
| --- | --- |
| `scenario_descriptions.yaml_file_name` | `path:["<yaml file>", "<scenario_name>"]` |
| `scenario_description_id` | `id:<id>` |
| `scenario_name` | `name:<name>` |
| nothing | `unknown-run:<sim id>`, so unnamed runs are never merged |

The file plus the exact variation name identifies a scenario across re-imports without merging different
files or variations; repeated imports of an edited file are combined, which is noted in the UI as
"combines file revisions, not proven identical behavior". The `runs` CTE groups by the sim's `id`, so a run
with several `simulation_run_stats` rows still appears once, with `max(total_runtime)` as its wall time
when the run finished and the value is finite and non-negative.

The final `SELECT` groups by day, CI identity (PR URL, branch, suite names, memberships), scenario key,
name, sim type and file, and returns the run count, one count per outcome, finished runs, wall-time sample
count, sum, min and max, and the count and sum of recorded simulated duration.

:::aside
Wall time here is `simulation_run_stats.total_runtime` only, with no csv2 fallback and no fill-in.
"Most expensive" means slowest measured runtime, which is different from the dollar estimate on
[[pr-cost]] and the request-level wait on [[pr-wait]]. Simulated duration (`simulation_runs.duration`) is
shown next to it, and is what the run recorded, not necessarily the length configured in the YAML.
:::

## Sampling one day at a time

`sample_scenarios` (`simruntime/sampler.py`) queries days, newest first, each as `INITIAL_SLICES` (8)
three-hour slices of run creation time, `SLICE_PARALLELISM` (2) at a time, one page of up to 50,000 rows
each with a 240-second read timeout. Two at a time roughly halves a dense day (8 queries of 80-135 s); more
would hold several 70-95 MB responses in the app's 2 GiB at once (a Sunday, 2026-12-06: 222 s, 476 MB peak). A dense Frontier OCI day is now about 150,000 facts and 550-755 MB of JSON, over the gateway's
500 MiB message cap; whole-day queries were refused after running for minutes, and a 6-hour slice of
2026-12-07 timed out and then hit the cap, so slices start at 3 hours (80-135 s each). A slice is split in
half by run creation time and each half queried, recursively down to 15-minute slices, when it fills a
page (it may be truncated, and a second page would re-execute the whole aggregate), when the gateway
refuses it as too big (`QueryTooBig`: message cap or 5-minute limit), or when it does not answer within
the read timeout. The slices are then merged: a scenario that ran in two slices gives two rows with the same fact key,
whose counts and sums add and whose wall-time minimum and maximum combine exactly, because each run falls
in one slice. Only a 15-minute slice that is still too big fails the day, and nothing is published for
it. A failed day doesn't stop the others; each failure is listed in the run's error. Between days it
deletes the normalized list before decoding the next response; with the 2 GiB Cloud Run limit, a cold
import cannot hold two days of JSON at once.

Every row goes through [`normalize`](src:simruntime/scenarios.py#L236-L280), which **raises** instead of
storing doubtful data: request-type provenance missing or malformed, suite names that disagree with the
memberships, negative counts, outcome counts that do not add up to the run count, or a non-finite runtime.
Any of those fails the day and stops the run there; days already published by the run stay. Each fact gets two hashes: `fact_key` (its full identity, the primary key) and
`scenario_ref`, a SHA-256 of `(cluster, scenario_key, sim_type)` that is indexed so one scenario's daily
history can be read without scanning the range.

[`replace_scenario_facts`](src:simruntime/store.py#L469-L496) deletes and rewrites the day and its coverage
row in one transaction, inserting in chunks of 500 to bound the Postgres pipeline buffers.

### Which days the hourly refresh redoes

Re-querying a week of days every hour would not fit the refresh budget, and old days rarely change.
[`scenario_refresh_days`](src:simruntime/store.py#L645-L667) picks, newest first:

- today and yesterday,
- any day in the window without a coverage row,
- any day whose stored facts still have ongoing or unknown outcomes, or lack sampled tag metadata
  (outside-scope facts ignored).

Older days whose outcomes are terminal and whose tag metadata has been sampled are reused. A manual refresh or a backfill forces every day of
its range. Scenario sampling runs last in each cluster's refresh, after the trend, cost and wait work.

## Reading: cohorts and rankings

`/api/scenarios` (also available at the legacy `/api/prcost/scenarios` alias) streams stored facts through a server-side cursor in batches of 500 and filters
each one with [`select_fact`](src:simruntime/scenarios.py#L283-L308):

1. Drop it if none of its request types is selected.
2. Drop it if its CI link points outside core-stack or is ambiguous.
3. A fact whose only selected type is `SCHEDULED_ASSESSMENT` and that has no PR link joins the
   **scheduled** cohort: cluster-wide nightly work, explicitly not PR activity.
4. Otherwise, if its kind (pr, master, branch) is selected and its identity is included in core-stack scope
   ([[pr-identity]]), it is **PR-scoped**. Unresolved commit or adhoc branches stay pending.
5. A fact that is both, say scheduled and adhoc in one batch, is narrowed to the selected memberships, so a
   run is still counted once.

[`report`](src:simruntime/scenarios.py#L323-L394) then merges facts per `(cluster, scenario_key, sim_type)`
across days and CI identities and computes:

| Ranking | Qualifies when | Sorted by default by |
| --- | --- | --- |
| Most failing | classified attempts ≥ `min_runs` (5) and fails > 0 | fail count |
| Most erroring | classified ≥ 5 and errors > 0 | error count |
| Consistently failing or erroring | classified ≥ 5, fail + error ≥ 80% of classified, bad outcomes on ≥ `min_days` (2) distinct UTC days | fail + error count |
| Most expensive | wall-time samples ≥ 5 | mean measured wall runtime |

Sorting happens over every qualifying scenario before the 50-row cap, and unknown values sort last in both
directions. The response also counts runs per cohort and per exclusion reason, so the UI can say how much
was filtered out and why.

### The daily time overview

Each ranked row can expand a **time overview** that loads lazily from
`/api/scenarios/timeline?scenario_ref=...`. [`timeline`](src:simruntime/scenarios.py#L397-L433)
returns one point per day of the range: `null` for a day without coverage, zero runs for a sampled day
with no attempts, and pass, fail and error percentages only when the day has classified attempts. The
chart breaks its lines on `null`, so an unsampled day never reads as 100% pass. It is a daily aggregate
by run-creation date, not a sequence of individual attempts.

## Scenario tags and production history

The **Scenario cost** tab (`#scenariocost`) is independent of PR cost. Its URL preserves its dates,
clusters, CI cohorts and applied `scenario_tag`; the default includes all three cohorts (PR-linked,
post-merge and other matched core-stack branches), plus the separately labeled non-PR scheduled
cohort. It never needs the PR table to load first. Switching tabs does not inherit another tab's filters.

The query rolls `scenario_description_tags` + `tags` up to one sorted tag array per selected
scenario description before the run join. That array is an aggregate dimension and part of fact
identity: re-imports with different tags remain distinct observations without double-counting runs.
The filter is **exact and case-sensitive**, applied before ranking and to the daily chart. These are
labels observed at sampling, not guaranteed labels at run creation or the scenario's current labels.

Every fact is in one of three tag states (`tag_state` in `simruntime/scenarios.py`, counted per request by
`TagStats`):

| State | Means | Matches a tag filter? | Fixed by resampling? |
| --- | --- | --- | --- |
| known | tags were sampled; the list may be empty | if the tag is in the list | n/a |
| no description | sampled, but the run has no scenario description, so it can carry no tags | never | no |
| unknown | sampled before tag metadata existed (old s2 history) | never | yes: refresh or backfill |

The response reports runs in each state for the base scope before tag filtering, separately from
sampled-day coverage, and the UI only suggests a refresh or backfill for the unknown ones. Hourly refresh
revisits recent facts sampled before tags existed; history outside the rolling window needs backfill.
Runs without a description are terminal in this respect and never keep a day unsettled. Suggestions are
the 500 most frequent scoped tags; a literal tag outside suggestions still filters correctly.

With a tag filter, the daily chart treats unknown-tag runs as "could have matched". A day whose only
dropped runs are unknown and that has no match is reported **uncovered** (a gap with "tag match
unknown"), not as zero runs; a day with matches and unknown runs keeps its counts, flagged as a lower
bound (`tag_unknown_runs` on each point). A plotted zero therefore means a sampled day with no match
among runs whose tags are known.

Named rows link to `/cloud_engine/history/scenario/<encoded exact name>` on **frontier.prod.oci.applied.dev**,
the main production cluster, regardless of the observed cluster. This follows ADP's native link helper,
including its deliberate first-newline double escape. It never reuses a staging description ID.
Production may not contain the name, and native name-based history may combine different files with the
same name. Our table still uses the file/variation identity above. Unnamed rows have no made-up link.
The `/api/prcost/scenarios` and `/api/prcost/scenarios/timeline` endpoints remain compatibility aliases.

## Versions

`VERSION = "s2"`. Tag metadata is additive: pre-tag s2 facts remain valid outcomes with unknown tags until resampled. The previous version, `s1`, did not record request-type provenance, so its rows are
kept but never read as typed coverage. Ranges sampled under `s1` need a resample or backfill with
`granularities: ["scenarios"]`.

## When it goes wrong

- **"No scenario history sampled for this selection"**: no coverage rows for the range; backfill it. The UI
  does not show zero failures for days that were never sampled, and marks partly sampled ranges
  "(partial)" with the cluster-day count.
- **A day missing from coverage after a refresh**: a 15-minute slice of it still filled a page, it timed
  out under the shared deadline, or it failed validation; the run's error is in `sample_runs` and the next hourly refresh retries
  it because uncovered days are always redone.
- **The same scenario twice in a ranking**: different file, variation name, sim type or cluster, or a
  description without a file, which falls back to its ID.
