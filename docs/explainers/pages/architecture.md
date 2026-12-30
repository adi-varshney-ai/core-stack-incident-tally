---
id: architecture
title: System Architecture & End-to-End Flow
part: Overview
order: 10
tagline: How Core Stack Incident Tally connects Slack, monitoring feeds, Postgres, and D4PAI Paseo.
summary: >
  Core Stack Incident Tally continuously ingests incident reports from Slack and cloud/CI health
  metrics, normalizes incident states, and serves fast agent queries and responsive dashboards.
key_files:
  - path: app.py
    note: Flask entry point and HTTP route registration.
  - path: tally/db.py
    note: Postgres and SQLite database schema and connection lifecycle.
  - path: openapi.json
    note: Agent-facing OpenAPI 3.0.3 catalog for D4PAI.
related: [incident-lifecycle, slack-scraper, d4pai-api]
verified_commit: "000000000000"
updated: 2026-12-30
---

## System Architecture

Core Stack Incident Tally acts as the centralized source of truth for platform and CI health across the core-stack ecosystem.

```flow
slack[Slack Channel #core-stack-incident-reports] -> sweep[10-Minute Sweep Runner] : Ingest & normalize threads
mon[Monitoring Streams Grafana / Honeycomb] -> sweep : Health signals
sweep -> db[(Postgres Database)] : Upsert incidents & snapshots
db -> api[Flask REST API /api/status/*] : Materialized queries
api -> ui[React Web Dashboard] : Interactive line trends & filters
api -> agent[D4PAI / Paseo Agents] : OpenAPI catalog (x-dana-audience: agents)
```

### Key Components

- **Sweep Orchestrator:** Runs every 10 minutes to ingest new threads and check existing unresolved incidents for resolution updates.
- **REST-Configurable Data Sources:** Pluggable adapters configure query definitions over REST while tokens remain secured in Dana secrets.
- **D4PAI Agent Catalog:** Exposes lightweight read endpoints adhering to the 12 KB per-operation OpenAPI budget with RS256 token verification.
- **Responsive Dashboard:** Provides instant current status snapshots, multi-week line trends with interactive filters, and in-app documentation.
