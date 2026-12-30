# Queue and throughput implementation plan

> **For agentic workers:** Use superpowers:executing-plans. Work locally without publishing.

**Goal:** Show the current queue, estimated starts and finishes, and comparable hourly history in SDS Sim Runtime.

**Architecture:** Sample Frontier OCI with a single grouped execution query for hourly history, backfills and the last 60 minutes. Keep point-in-time queue observations separate. Serve stored data only. Use the deployed Queue and Insights views as the visual reference.

**Tech Stack:** Flask, SQLite/Postgres, Trino, React, TypeScript, SVG.

**Spec:** The Queue and throughput request and `docs/explainers/pages/throughput.md` for the existing contract.

## Global Constraints

- UTC half-open intervals. Never invent history or mix method versions. No new runtime dependencies or production writes.
- Match the reference's six-hour burndown and seven-day insights. Distinguish rates, estimates, maxima and outcomes.

## Review Focus

- Empty sampled hours are zero; gaps are not.
- Ignore incomplete hours in capacity statistics.
- Never count a run that did not start or count an external wait twice.
- No completion promise for stale, stuck or zero-rate work.
- Don't sum queue peaks or assume independent queues share capacity.

### Task 1: One execution measure

- [x] Test `tests/test_throughput.py` for queue splits, started evidence, sample cutoff and absolute peak across complete UTC hours. Expect red on t2.
- [x] Extend `simruntime/throughput.py` facts_sql(start,end), series and summary. Persist t3 per queue in `simruntime/store.py` through `simruntime/sampler.py`, bounded at query start, and expose in `app.py`.
- [x] Run `python3 -m pytest -q tests/test_throughput.py`. Expect green. Replay production aggregates locally.

### Task 2: Queue observations and forecasts

- [x] Test `tests/test_queue.py` for unsampled, stale, empty, stalled, active and mixed queues, hourly state and task failure. Expect red without the endpoint.
- [x] Implement `simruntime/queue.py`, store observations and wire `/tasks/sample-queue` and `/api/queue` in `app.py`. Use Task 1's facts_sql for trailing rates. Rank within queue. Retain aggregates, not a history of requester names.
- [x] Run `python3 -m pytest -q tests/test_queue.py tests/test_throughput.py`. Expect green. Verify against read-only Frontier results.

### Task 3: Dashboard and explanation

- [x] Test navigation, stale estimates, gaps and chart inputs in `frontend/tests/queue.test.cjs` and `tour.test.cjs`. Expect red before integration.
- [x] Add QueueTab and charts under `frontend/src/components`, `queue.ts`, API and tour wiring. Use Task 2's endpoint and share the Task 1 throughput response with Trend. Update the README and explainers with scope, schedule, migration and findings.
- [x] Run all frontend tests, `npm run build` in frontend, `make test` and inspect both themes in Chrome. Expect green and no layout overflow.
