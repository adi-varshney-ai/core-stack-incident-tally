---
id: status-snapshots
title: Current vs. Weekly Status Snapshots
part: Backend
order: 60
tagline: Live unresolved standup views vs. weekly historical resolution rollups.
summary: >
  Details the query patterns and data contracts behind /api/status/current and /api/status/weekly.
key_files:
  - path: tally/status.py
    note: get_current_status_payload and get_weekly_status_payload.
  - path: tally/view_rows.py
    note: D4PAI flat row transformations.
related: [weekly-digest, d4pai-api]
verified_commit: "000000000000"
updated: 2026-12-30
---

## Two Core Views

1. **Current Status (`GET /api/status/current`):**
   - Real-time snapshot of active, waiting, and unresolved incidents.
   - Enriched with source freshness timestamps and active health alerts.
2. **Weekly Status (`GET /api/status/weekly`):**
   - Multi-week resolution history (opened, resolved, open end-of-week).
   - Median MTTR calculations and week-over-week deltas.
   - Powers the interactive line charts and weekly digest generator.
