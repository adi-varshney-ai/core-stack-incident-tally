# Core Stack Incident Tally

Core stack incident tally and cloud/CI health monitoring agent app built for D4PAI Paseo.

## Features
- **Automated Incident Tally:** Sweeps `#core-stack-incident-reports` (`C08Q4AHG81F`) every 10 minutes to catalog open/waiting/resolved incidents and track MTTR.
- **Current & Weekly Status APIs (`/api/status/*`):** Exposes live unresolved issue snapshots (`/api/status/current`) and multi-week trend summaries (`/api/status/weekly`) for agents and UI dashboards.
- **Extensible Monitoring Streams:** REST-configured queries for Slack, ADP Grafana, CI Honeycomb, `incident.io`, and sibling Dana apps (`sds-sim-runtime`).
- **D4PAI / Paseo Integration:** OpenAPI 3.0.3 catalog with `x-dana-audience: ["agents"]`, RS256 `X-User-Token` JWKS verification, and `?include_views=1` flat row arrays.
- **Automated Weekly Digest:** Replaces manual summary posts with rendered week-over-week resolution charts and Slack Block Kit posts.

## API Documentation
See `openapi.json` and `docs/design.md`.
