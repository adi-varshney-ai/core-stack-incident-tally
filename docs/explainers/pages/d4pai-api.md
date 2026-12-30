---
id: d4pai-api
title: D4PAI / Paseo Integration Contract
part: Backend
order: 90
tagline: OpenAPI 3.0.3 catalog, RS256 token verification, and flat view rows.
summary: >
  Following the patterns established in sds-sim-runtime PRs #21 and #22 to expose app APIs to agents.
key_files:
  - path: openapi.json
    note: OpenAPI schema definition with x-dana-audience.
  - path: tally/dana_user_token_utils.py
    note: RS256 JWKS user token verification.
  - path: tally/view_rows.py
    note: include_views=1 row builders.
related: [status-snapshots, architecture]
verified_commit: "000000000000"
updated: 2026-12-30
---

## D4PAI Agent Integration

Agents discover and query app endpoints via D4PAI's `/connect-app`:

- `x-dana-audience: ["agents"]`: Flags read endpoints for agent discovery.
- `?include_views=1`: Attaches pre-flattened JSON arrays for declarative D4PAI widgets (`rowsFrom`).
- Schema Budget: Every endpoint stays within the 12 KB per-operation schema limit.
