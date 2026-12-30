---
id: weekly-digest
title: Automated Weekly Digest & Charts
part: Backend
order: 80
tagline: Replacing manual scheduled text summaries with rendered chart cards in Slack.
summary: >
  How the weekly digest renders a Matplotlib PNG chart and posts a clean Block Kit summary.
key_files:
  - path: tally/digest.py
    note: generate_weekly_chart_png and post_weekly_summary_to_slack.
related: [status-snapshots, d4pai-api]
verified_commit: "000000000000"
updated: 2026-12-30
---

## Weekly Slack Digest

Replaces manual Claude text posts:

- Generates an opened-vs-resolved bar/line chart.
- Posts a Block Kit card with week-over-week improvements and MTTR.
- Provides a prompt hint for D4PAI / Paseo agents to query live status.
