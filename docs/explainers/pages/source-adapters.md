---
id: source-adapters
title: Extensible Monitoring Adapters
part: Data sources and queries
order: 40
tagline: Pluggable monitoring streams configured via REST with secure secret references.
summary: >
  Explains how adapters for Slack, Grafana, Honeycomb, incident.io, and sibling Dana apps
  are registered, tested, and executed without exposing credentials over HTTP.
key_files:
  - path: tally/sources/base.py
    note: SourceAdapter protocol and resolve_credential implementation.
  - path: tally/sources_api.py
    note: Default source registration and REST endpoints.
related: [health-correlation, sweep-scheduler]
verified_commit: "000000000000"
updated: 2026-12-30
---

## Data Source Adapters

Each external monitoring stream implements the `SourceAdapter` interface:

- `test_query(query_spec, credential_ref)`: Executes a dry-run test without persisting.
- `sweep(source_id, query_specs, credential_ref)`: Ingests recent data and updates state.

### Secret Resolution

Credentials never travel over the network via REST:
- Query registrations point to symbolic `credential_ref` names (e.g. `SLACK_BOT_TOKEN`, `GRAFANA_API_TOKEN`).
- At runtime, `resolve_credential` checks environment variables, Dana `SECRET_*` prefixed variables, and `/secrets/` mounts.
