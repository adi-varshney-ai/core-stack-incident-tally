---
id: adp-gateway
title: ADP's query gateway and run tables
part: Data sources and queries
order: 10
tagline: One Trino endpoint per cluster, legacy Postgres, and a client that never outlives its time budget.
summary: >
  Every number in the app starts as a SQL string posted to a cluster's `query_sql` endpoint. Both
  Frontier clusters expose the same gateway and the same `"postgresql-legacy".public` schema, so one SQL
  builder serves both. This page covers the client (paging, retries, deadlines, credentials), the
  tables and status codes the queries rely on, and how CI requests are sorted into populations.
key_files:
  - path: simruntime/walltime.py
    note: TokenClient, run_sql, and the first query builder.
  - path: simruntime/clusters.py
    note: Hosts, programs and the population predicates.
  - path: simruntime/auth.py
    note: Where a gateway token comes from.
related: [runtime-ratio, pr-cost, pr-wait, scenario-facts, materialization]
verified_commit: "81398cf9e5ee"
updated: 2026-12-16
---

## The idea

ADP keeps its run bookkeeping in Postgres and exposes it read-only through a Trino query engine. The
app talks to it through one HTTP call, `POST https://api.<host>/api/v2/query_sql`, with a bearer token and
a body naming the SQL, the data source and a page.^[The body is `{"sql_query": ..., "sql_query_options":
{"data_source": "ADP_QUERY_ENGINE", "limit": 10000, "page": 0}}`; rows come back as a JSON string in
`resultJson`, and errors in `errorMessage`.] There is no ADP SDK in the image and no connection pool;
everything the app knows about simulations comes through this one endpoint.

| Cluster key | Label | Host | Program |
| --- | --- | --- | --- |
| `frontier_oci` | Frontier (OCI) | `frontier.prod.oci.applied.dev` | trucking |
| `frontier_staging` | Frontier staging (OCI) | `frontier.staging.oci.applied.dev` | trucking |

Order matters: the UI lists clusters in registry order. This list is every cluster the app samples or shows;
its stored rows stay until `POST /tasks/purge-cluster` clears them ([[materialization]]).
`frontier_oci` is the default.^[`frontier.oci.prod.applied.dev`, the spelling people tend to guess, did not
resolve on November 19, 2026. The code keeps the verified host and says so in a comment.] Staging mirrors
production CI requests, so its sims count toward PR cost at production rates.

## The client

[`TokenClient`](src:simruntime/walltime.py#L89-L155) posts one request with three guarantees:

- **Retries for transient failures.** HTTP 429, 502, 503 and 504, and network exceptions, are retried up to
  3 attempts in total. A 429 waits 20 s, then 40 s, because the gateway rate-limits the machine user after a
  handful of concurrent calls; other failures back off 2 s, then 4 s.
- **No retries for a query that is too big.** The gateway also answers 429 (gRPC code 8) when a result is
  over its 500 MiB message cap ("received message larger than max") or a query ran past its 5-minute limit
  ("exceeded the maximum execution time"). Retrying re-runs the same minutes-long query for the same
  answer, so the client raises `QueryTooBig` at once. Callers then ask for smaller windows:
  [`by_day_if_too_big`](src:simruntime/walltime.py#L65-L82) re-queries the window one day at a time, three
  days at once, and stitches the rows (daily trend percentiles, PR cost facts, request lifetimes,
  throughput: their rows are per day, so the days' rows are the window's rows); scenario facts halve their
  time slice ([[scenario-facts]]), which also treats a read timeout as "too big" rather than retrying it.
  Weekly trend percentiles cannot be split; they still fail.

:::aside
Why not always query single days? Measured on frontier_oci, one cold 7-day PR cost query took 130 s; the
same week as seven day queries three at a time took 118 s of wall time but 304 s of gateway time, and the
rows were identical. Days barely save time and cost the shared gateway more than twice as much, so the
whole window is tried first and days are the fallback, one level deep.
:::
- **A hard deadline.** A caller can pass a `time.monotonic()` deadline. Every connect and read timeout is
  clipped to the time remaining, every backoff sleep leaves at least a second, and once less than one
  second remains the client raises `TimeoutError` instead of starting another attempt. This is what lets the
  hourly refresh promise to finish in 20 minutes ([[materialization]]).
- **Token rejection is distinct.** 401 and 403 raise `PermissionError`, which the Flask app turns into an
  HTTP 401 with "cluster rejected the token", so an expired credential is not mistaken for a broken query.

The default timeout is 15 s to connect and 120 s to read. The scenario query, a heavier join, uses
240 s.

[`run_sql`](src:simruntime/walltime.py#L158-L176) pages through results: it asks for page 0, 1, 2 ... up to
a caller-chosen number of pages, and stops as soon as a page comes back shorter than the limit. Each page
is a separate request carrying the same SQL, so paging a large aggregate re-runs it. Callers therefore
choose limits that make one page the normal case, and treat a full last page as a failure rather than
silently truncating:

| Query | Rows per page x pages | On hitting the cap |
| --- | --- | --- |
| Trend percentiles | 10,000 x 3 | not checked; the result is a few hundred aggregate rows |
| PR cost facts, per week | 10,000 x 3 | the run fails: "retry a smaller window" |
| Request lifetimes, per week | 10,000 x 10 | the run fails |
| Scenario facts, per day | 50,000 x 1 | the day is split in time and re-queried; a 15-minute slice that still fills the page fails the day |

The queue sampler issues two serial queries independently of the hourly refresh ([[throughput]]). Different clusters are separate gateways, so the sampler
runs clusters in parallel threads and the queries within each cluster serially.

## Where the token comes from

[`auth.resolve`](src:simruntime/auth.py#L67-L80) picks the first of:

1. an `X-Cluster-Token` header (for scripts; on Dana the `Authorization` header carries the platform
   login, not an ADP token),
2. a bearer `Authorization` header (local runs),
3. a token in `ADP_AUTH_TOKEN`, `URSA_SDK_GRPC_AUTH_TOKEN` or `ADP_CLI_TOKEN`,
4. the app's machine credential: `ADP_MACHINE_CLIENT_ID` / `ADP_MACHINE_CLIENT_SECRET` (Dana injects them
   as `SECRET_...`), exchanged at `accounts.applied.co/api/machineCredential/get` for a token that lives
   about 25 minutes. The app re-mints after 18.

One token works on every cluster. Viewers never need one: stored dashboards need no token at all, and
live queries use the machine credential.

## The tables

Queries use tables in `"postgresql-legacy".public`:

```flow
sr[simulation_runs] -> br[batch_runs] : batch_run_id = id
br -> ci[customer_ci_requests] : batch_request_id
sr -.-> p[simulation_run_performance] : simulation_run_id
sr -.-> st[simulation_run_stats] : simulation_run_id
sr -.-> sd[scenario_descriptions] : scenario_description_id = id
```

| Table | Columns used | For |
| --- | --- | --- |
| `simulation_runs` | `id`, `batch_run_id`, `created_at`, `status`, `priority`, `queue_name`, `enqueued_at`, `dequeued_at`, `started_at`, `ended_at`, `canceled_at`, `run_type`, `duration`, `is_core_sim_v_2_run`, `observer_summary`, `scenario_name`, `scenario_description_id` | one row per sim attempt; `duration` is simulated seconds |
| `batch_requests`, `users` | batch name, user ID and requester handle | current queue labels only, never a throughput join |
| `batch_runs` | `id`, `batch_request_id` | the bridge from a run to the request that started its batch |
| `customer_ci_requests` | `id`, `batch_request_id`, `name`, `request_type`, `state`, `created_at`, `ended_at`, `custom_fields` | the CI request: its suite name, type, lifecycle and PR link |
| `simulation_run_performance` | `core_sim_wall_time_in_seconds` | wall time of csv2 runs |
| `simulation_run_stats` | `total_runtime` | wall time of csv1 runs, and of every run in the scenario tables |
| `scenario_descriptions` | `yaml_file_name` | the scenario's file, for a stable scenario identity |

Two JSON fields in `customer_ci_requests.custom_fields` carry the PR identity:

- `"Link to PR"`: the GitHub PR URL, set by the Buildkite and GitHub Actions triggers.
- `"Trigger command from frontier_scenarios_workspace"`: the command line that triggered the run. The
  queries cut the commit and branch out of it with
  `split_part(split_part(cmd, 'commit_sha ', 2), ' ', 1)`, and the same for `branch_name `.

### Codes the queries depend on

| Field | Values |
| --- | --- |
| `simulation_runs.run_type` | 0 object sim, 2 logsim; throughput also includes other run types |
| `simulation_runs.status` | 4 finished. In the scenario query: 6, 9 cancelled; 7, 8, 10, 13 error; 0, 1, 2, 3, 5, 11, 12 still running |
| `simulation_runs.observer_summary` | 1 success, 2 failure, 3 error, 4 ignored (meaningful when status is 4) |
| `simulation_runs.is_core_sim_v_2_run` | true for the csv2 engine; null is read as false (csv1) |
| `customer_ci_requests.state` | 0 received, 1 downloading, 2 pending, 3 running, 4 pass, 5 fail, 6 error, 7 cancelled, 8 blocked, 9 queued. Terminal: 4 to 7 |
| `customer_ci_requests.request_type` | `COMMIT_TEST`, `ADHOC_ASSESSMENT`, `SCHEDULED_ASSESSMENT` |

:::gotcha
"Finished" is not "passed". Status 4 means the run completed; whether it passed is
`observer_summary`. The ratio and cost queries want completed runs (status 4) and ignore outcome; only
the scenario query reads outcomes ([[scenario-facts]]).
:::

## Populations

Trend lines are split by **population**, a named predicate over the run's CI request. They live in
[`TRUCKING_POPULATIONS`](src:simruntime/clusters.py#L21-L39) and become one SQL `CASE` in which the first
match wins:

| Population | Predicate |
| --- | --- |
| `commit_ci` | `request_type = 'COMMIT_TEST' AND name LIKE 'commit%'` |
| `adhoc_eval` | `request_type = 'ADHOC_ASSESSMENT' AND name LIKE 'run_trucking_eval%'` |
| `nightly_regression` | `SCHEDULED_ASSESSMENT`, `run_trucking_eval_regression_set_tests%` |
| `nightly_verification` | `SCHEDULED_ASSESSMENT`, `run_trucking_eval_verification_tests%` (the default view) |
| `nightly_validation` | `SCHEDULED_ASSESSMENT`, `run_trucking_eval_validation_tests%` |
| `route_validation` | `name LIKE 'trucking_route_validation%'` |
| `other` | anything else, including runs with no CI request |

`all` is not a predicate: it is a separate pooled query over every completed run ([[runtime-ratio]]).

:::gotcha
The scenario query is written so that a run counts once even when its batch has several CI request rows
or the run has several stats rows (it aggregates CI names per batch and takes `max(total_runtime)` per
run). The trend and cost queries join `customer_ci_requests` and `simulation_run_stats` directly, so they
assume those joins are one-to-one.
:::

## When it goes wrong

- **"cluster rejected the token"**: the machine credential secrets are missing or revoked, or a pasted token
  expired. `GET /api/token/check?cluster=...` runs `SELECT 1` with the resolved token.
- **"time budget exhausted before the query could complete"**: the caller's deadline ran out; for the
  hourly refresh the unit is recorded as failed and redone next hour.
- **"query_sql error: ..."**: the gateway answered 200 without `resultJson`, usually a SQL error; the first
  600 characters of its body are kept in the run record.
