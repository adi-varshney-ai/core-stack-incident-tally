---
id: architecture
title: Core Stack Incident Tally Architecture
part: Overview
order: 10
tagline: End-to-end data flow from Slack incident reports to D4PAI agent queries and weekly charts.
summary: >
  Core Stack Incident Tally sweeps #core-stack-incident-reports every 10 minutes,
  catalogs incidents and statuses into Postgres, correlates cloud and CI health signals,
  and serves agent-accessible read APIs for D4PAI and Paseo.
key_files:
  - path: app.py
    note: Flask entry point and API route definitions.
  - path: tally/status.py
    note: Current status and weekly rollup builders.
  - path: openapi.json
    note: D4PAI agent catalog contract.
verified_commit: "000000000000"
updated: 2026-12-30
---

## Overview

The app maintains a centralized catalog of core stack incident report threads and extensible monitoring streams.

```flow
slack[Slack Channel] -> sweep[10-min Sweep] : #core-stack-incident-reports
grafana[ADP Grafana] -> sweep : metrics & alerts
sweep -> db[Postgres DB] : upsert incidents & snapshots
db -> api[GET /api/status/*] : materialize reads
api -> d4pai[D4PAI / Paseo Agents] : X-User-Token (RS256)
```
