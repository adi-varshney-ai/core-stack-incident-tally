# sds-sim-runtime design (2026-10-19)

## Intent

Owner: Stack Tooling team (DRI: adiv). Access: everyone in the organization.

One place where anyone at Applied can see how fast cloud simulation runs relative to real time, per cluster, per sim type and engine, over time, with the history kept so a
merge shows up as a step and a method change can be re-applied to the past. The first users
are the trucking team on Frontier; the same app covers Neuron OCI and Offroad because the
clusters share the gateway and schema.

## Goals

- Fleet trend line per cluster: p05/p50/p95 of per-run ratio by UTC day and ISO week, split by
  engine (csv1, csv2) and sim type (object sim, logsim), for a chosen population.
- Daily sampling stored durably; backfill over any range under the current method version.
- The method and its gaps stated in the app, against the Simulation Performance Profiling and
  Tracing Cookbook.

## Non-goals (v1)

- Per-component attribution (stack tick, plugin RPCs, drawings). That comes from profiling
  batches, not the run tables.
- A pareto of slowness causes. The schema leaves room: a later table keyed on the same
  (cluster, bucket, population, sim_type, engine) can carry component shares.
- Hardware normalisation. Queue and instance type are not reliably in the run tables.

## Decisions

- Own repo (`AppliedNeuron/sds-sim-runtime`), deployed to Dana as app `sds-sim-runtime` in the
  `default` environment, where the other trucking tooling apps live.
- Viewer credential: none stored; a pasted token enables live queries. Sampler credential: the
  ADP machine credential as Dana secrets, minted per call at accounts.applied.co. Without it the
  scheduled task cannot run, so this is the one stored credential.
- Storage: Dana managed Postgres (AlloyDB) via `[databases] enable_postgres`. SQLite fallback for
  local runs and as a degraded mode if the environment has Postgres off.
- Sampling trigger: a Dana scheduled task (console-managed) calling `POST /tasks/sample` daily.
  Backfill is `POST /tasks/backfill` with a time budget and `next_start` continuation so a long
  range fits in Dana's 29-minute task window across several runs.
- Weekly rows are sampled directly. Percentiles of daily percentiles are not the week's.
- Rows carry `method_version`; reads return the newest version per key unless pinned.
- Populations are per-cluster predicates over `customer_ci_requests`; every cluster has `all`
  (every completed run) and, where predicates exist, `other`.

## Open items

- Postgres must be enabled on the `default` environment by an environment owner.
- Scheduled task creation is manual in the console (no CLI command).
- Frontier OCI reports `core_sim_wall_time_in_seconds` on only a subset of runs; the ratio on
  OCI csv2 is therefore over a subset. Documented as a gap; a fallback to total_runtime for csv2
  would be a method change (v2).
