---
id: incident-lifecycle
title: Incident Lifecycle & Resolution Signals
part: Overview
order: 20
tagline: How incidents transition from open/waiting to resolved, and how MTTR is calculated.
summary: >
  Tracks state transitions across open, waiting, contained, needs_check, and resolved states,
  using white_check_mark reactions, Dispatch attachment states, and Jira issue links.
key_files:
  - path: tally/sources/slack_incidents.py
    note: Slack message parsing and resolution reaction detection.
  - path: tally/status.py
    note: State transition calculation and MTTR aggregation.
related: [architecture, slack-scraper, status-snapshots]
verified_commit: "000000000000"
updated: 2026-12-30
---

## Incident Lifecycle

Incidents are tracked through distinct states from creation to final resolution:

```flow
created[New Incident Post] -> open[Open / Active] : Parsed priority & workflow
open -> waiting[Waiting on Garage/Vendor] : Dispatch status or thread note
open -> needs_check[Needs Check] : Fix PR merged or passed on retry
needs_check -> resolved[Resolved] : white_check_mark added or Jira closed
waiting -> resolved : white_check_mark added
```

### Resolution Detection Rules

1. **Reaction Signal:** Any `:white_check_mark:` reaction placed on the parent thread marks the incident `resolved`.
2. **Dispatch Attachments:** Dispatch bot messages update their attachment status (`Waiting` vs `Resolved`).
3. **Thread Reply Cues:** Mentions such as "fix merged" without a checkmark place the item in `needs_check` so it is highlighted during standup.
4. **MTTR Calculation:** `resolution_hours = (resolved_at - created_at) / 3600`. The p50 median MTTR is reported weekly.
