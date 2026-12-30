---
id: sweep-scheduler
title: 10-Minute Sweep Orchestrator
part: Backend
order: 70
tagline: Automated polling schedule, incremental cursors, and error isolation.
summary: >
  How the background sweep runs every 10 minutes without blocking API requests or failing silently.
key_files:
  - path: tally/sweep.py
    note: run_sweep implementation and audit logging.
  - path: tally/db.py
    note: sweep_runs audit table.
related: [architecture, source-adapters]
verified_commit: "000000000000"
updated: 2026-12-30
---

## Sweep Execution

The sweep is triggered via Cloud Scheduler:

- Dispatches to each enabled data source with individual error handling.
- Records started and finished timestamps in `sweep_runs`.
- Never allows a single failing source to crash the overall sweep.
