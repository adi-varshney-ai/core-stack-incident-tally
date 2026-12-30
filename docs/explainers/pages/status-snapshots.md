---
id: status-snapshots
title: Current & Weekly Status Snapshots
part: Backend & APIs
order: 20
tagline: Instant point-in-time active issues and week-over-week resolution trends.
summary: >
  Provides GET /api/status/current for live unresolved triage and GET /api/status/weekly
  for automated weekly digest posts and trend visualization.
key_files:
  - path: tally/status.py
    note: Snapshot aggregation logic.
  - path: tally/view_rows.py
    note: Flat row builders for ?include_views=1.
verified_commit: "000000000000"
updated: 2026-12-30
---

## Status Snapshots

Both endpoints read from materialized Postgres tables and support opt-in `?include_views=1` flat arrays (`rowsFrom`) for D4PAI declarative widgets.
