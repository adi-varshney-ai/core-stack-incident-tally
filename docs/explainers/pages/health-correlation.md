---
id: health-correlation
title: Cloud & CI Health Correlation
part: Data sources and queries
order: 50
tagline: Correlating monitoring metrics with incident surges to understand system health.
summary: >
  How Prometheus/Grafana error rates, Honeycomb latency percentiles, and queue depths
  are aligned with incident timestamps to provide an accurate health picture.
key_files:
  - path: tally/db.py
    note: health_snapshots table schema.
  - path: tally/status.py
    note: Health signal attachment in status payloads.
related: [source-adapters, status-snapshots]
verified_commit: "000000000000"
updated: 2026-12-30
---

## Health Signals

During outages or incident spikes, the app pulls periodic snapshots from:

- **ADP Grafana:** OCIR image upload failures and cluster API error rates.
- **CI Honeycomb:** Presubmit queue wait times and p95 build duration.
- **SDS Sim Runtime:** Stalled simulation queues and runner saturation.
- **Incident.io:** High-severity corporate incidents that impact engineering infrastructure.
