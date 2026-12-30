## Why
<!-- The problem or question this PR answers, in one or two sentences. -->

## What
<!-- What changes for a user of the dashboard or the API. Decisions and their consequences, not a file list. -->

## Test evidence
<!--
Required by the "PR test evidence" presubmit (scripts/check_pr_evidence.py). Both subsections below
must contain evidence, or a line "N/A: <reason>" (for example "N/A: CI-only change, no UI").
The check re-runs when you edit this description.
-->

### Screenshots
<!--
At least one image of the changed tab and feature, with real or clearly labelled seeded data.
The check looks for Markdown images: ![alt](url)  or  <img src="...">.

How to capture:
  1. Run the app locally with the change:
       make frontend-docker            # or: cd frontend && npm ci && npm run build
       SIM_RUNTIME_SQLITE=/tmp/pr.sqlite make run      # http://localhost:8080
     Fill /tmp/pr.sqlite with a backfill (README, "Run locally") or seed it from a test fixture.
  2. Screenshot the tab with headless Chrome, scrolled to the feature:
       node scripts/screenshot.mjs "http://localhost:8080/?stacks=1#prcost" /tmp/feature.png \
         --scroll-to "PR stacks" --click ".clickrow" --width 1400 --height 1000
     (--scroll-to takes text of a heading; --click takes a CSS selector; both optional.)
  3. Attach it: drag the PNG into this description in the GitHub UI (GitHub hosts the image), or,
     from a script, push it to the `pr-evidence` branch and link it:
       scripts/pr_evidence.sh <pr-number> /tmp/feature.png
     which prints the Markdown to paste here. Those images render on github.com, not inline in the
     GitHub mobile app.
-->

### API
<!--
For every API endpoint added or changed: the request as a command in a ```bash block, then the
relevant part of the response in a ```json block. The check needs at least one /api/ request and
one JSON response.

Locally:
```bash
curl -s "http://localhost:8080/api/prcost/prs?start=2026-11-01&end=2026-12-02&kinds=pr" \
  | jq '{stacks: .stacks[:2], stacks_scope}'
```
Deployed (signed in to Dana):
```bash
dana curl "https://sds-sim-runtime.applied.ondana.ai/api/prcost/lookup?pr=160037" | jq -r .body | jq '.cost'
```
Trim large responses with jq to the fields this PR changes, and say what was trimmed.
-->

### Checks
<!-- Tests added or changed, and what else you verified (tsc, vite build, a manual run). -->
