---
id: slack-scraper
title: Slack Scraper & Workflow Parsing
part: Data sources and queries
order: 30
tagline: Automated ingestion and template parsing of #core-stack-incident-reports.
summary: >
  Scrapes parent messages and thread replies in #core-stack-incident-reports, classifying them
  into canonical workflow categories and extracting linked Jira tickets.
key_files:
  - path: tally/sources/slack_incidents.py
    note: Template matchers and metadata extraction.
  - path: tally/workflows.py
    note: Canonical workflow definitions and parser mappings.
related: [incident-lifecycle, source-adapters]
verified_commit: "000000000000"
updated: 2026-12-30
---

## Workflow Categorization

Messages in `#core-stack-incident-reports` follow recognizable workflow bots and formats:

- **Dispatch:** Vehicle deployment and test rig lock status (`U0ALU4LSZEU`).
- **Buildkite or PMT Dev Tooling Breakage:** CI presubmit pipelines and compiler issues (`B09LSKJ7SEL`).
- **ADP or Stack Tooling Issues v2:** Simulation engine and cluster availability (`B0BJY3J0P3R`).
- **Data Engine Breakage v2:** Data offload and sensor log ingest pipelines (`B0BLH611G1E`).
- **Vehicle Deployment Breakage:** Embedded target flash and deployment failures.
- **HMI CI or Tooling Breakage:** Frontend and UI build errors.
- **FW HIL Breakage:** Firmware hardware-in-the-loop test rack issues.
- **Eval Breakage:** Open-loop road evaluation and alignment job failures.
