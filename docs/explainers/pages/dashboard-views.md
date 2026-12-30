---
id: dashboard-views
title: Dashboard UI & Mobile Responsiveness
part: Frontend
order: 100
tagline: Interactive React frontend, responsive SVG charts, and mobile layout design.
summary: >
  Details the frontend tabs, SVG chart math, and viewport-adaptive layout.
key_files:
  - path: frontend/src/App.tsx
    note: Tab navigation and header layout.
  - path: frontend/src/components/WeeklyTallyTab.tsx
    note: Line chart math and filter controls.
  - path: frontend/src/components/StatusSnapshotTab.tsx
    note: Unresolved incidents triage table.
related: [architecture, status-snapshots]
verified_commit: "000000000000"
updated: 2026-12-30
---

## Frontend Architecture

The frontend is built with React and Vite:

- **Status Snapshot:** Standup-ready cards grouping active issues by workflow and priority.
- **Weekly Tally & Trends:** Multi-metric SVG line charts with interactive workflow, status, and date filters.
- **Data Sources:** Stream overview showing token configuration status.
- **Reference (Explainers):** Bundled markdown docs with flow diagrams and table-of-contents navigation.
