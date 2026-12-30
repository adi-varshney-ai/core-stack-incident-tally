---
id: frontend
title: The frontend
part: Frontend
order: 10
tagline: A small React app with hand-drawn SVG charts; most of its care goes into not overstating what is known.
summary: >
  The frontend is Vite, React 18 and TypeScript with no UI or chart library: every chart is a few dozen lines
  of SVG. Most of it is ordinary filters and tables. The parts worth reading are the PR timeline (a zoomable
  multi-lane chart of a PR's CI requests), the labels that keep unknown, partial and zero apart, the lazy
  author lookups, the refresh bar that reloads data when the hourly task lands, the first-visit tour, and this
  Reference tab.
key_files:
  - path: frontend/src/App.tsx
    note: Tabs, hash routing and the shared refresh signal.
  - path: frontend/src/components/PrTimeline.tsx
    note: The per-PR request timeline.
  - path: frontend/src/prTimelineWindow.ts
    note: Window clamping, zoom and the request-type colors.
  - path: frontend/src/prWait.ts
    note: Duration labels, the ≥ and — conventions, the wait histogram.
  - path: frontend/src/components/MaterializationBar.tsx
    note: Freshness polling and the manual refresh.
  - path: frontend/src/prCostUrl.ts
    note: The PR cost view in the query string.
  - path: frontend/src/tour.ts
    note: The first-visit tour's steps, the Slack channel for questions, and the once-only flag.
  - path: frontend/src/components/Tour.tsx
    note: Draws a tour step next to the element it describes.
related: [pr-wait, pr-identity, commit-attribution, throughput, scenario-flakiness, read-path, materialization]
verified_commit: "36008a5e86d0"
updated: 2026-12-22
---

## The ordinary parts, briefly

### CI time cost in Trends

`GET /api/ci-time` serves the latest stored Frontier prod OCI snapshot. The hourly trend
sampler reads `customer_ci_requests`, with an optional join to `batch_requests` for the
adhoc batch name. Commit uses `COMMIT_TEST`; Scheduled uses `SCHEDULED_ASSESSMENT`;
Eval uses `ADHOC_ASSESSMENT` when the CI or batch name contains `eval`, case-insensitively.
Eval CI names of the form `eval_<numeric ID>` or `eval_<UUID>` group as `eval`; named
tests such as `eval_smoke` stay distinct. Grouping otherwise uses the CI test name.

Each completed CI request counts once, without joins to simulations or PRs. Time cost is
elapsed `created_at` to `ended_at`, including queue time and regardless of outcome. Open
requests and invalid intervals are excluded. Daily buckets use the UTC completion date,
including today's partial sample. The p50, p95 and p99 use nearest rank over request
durations; the 14-day overview pools individual requests rather than daily percentiles.
Days without completed requests have no percentile, and the line does not bridge them.

Switch between Commit, Eval and Scheduled, search the sampled CI names with autocomplete,
or use the Eval-specific test picker. Suggestions are ordered by completion count. The
sampler uses a bounded gateway query, retries over smaller day windows if necessary, and
only replaces the snapshot if every query succeeds. The sample timestamp remains visible
after a failed refresh, and app reads never query the gateway directly.

- **Five tabs**, selected by the URL hash (`#queue`, `#prcost`, `#scenariocost`, `#reference`, none for Trend). The PR cost tab also
  keeps its whole view in the query string, so a copied link reproduces it: range preset or custom dates,
  clusters, row kinds, sort, histogram metric. Presets (`1d`, `7d`, `30d`) are stored by name and
  re-resolved against today on load, and values equal to the default are omitted to keep links short
  ([`prCostUrl.ts`](src:frontend/src/prCostUrl.ts)).
- **Scenario cost** is separate from PR cost, with its own URL-backed dates, clusters, CI cohorts and
  exact scenario-tag selection (`scenarioView.ts`, which reuses the range, cluster and cohort
  encoding in `prCostUrl.ts` and only adds the tag). It loads independently through `/api/scenarios`,
  retaining sortable outcomes/runtime tables and lazy daily charts. Native history links always target
  OCI production by exact run name, not local ADP IDs; see [[scenario-facts]]. Tab switches start with
  independent defaults; copied links and back-navigation restore the addressed view.
- **Scenario flakiness** is the first chart on the Scenario cost tab: an overall headline over all request
  sets (at most three bullets of 100 characters: the flakiest sim mode by mean pass/fail disagreement on one
  image), then per request set: commit suite / scheduled / adhoc chips, a CI test selector, sim mode chips,
  and two cost tabs, sim interface (fail → pass) and sim orchestration (error → pass) flakiness. The tab
  sets the rates against master and nightly baseline images, the wasted runs and their estimated cost, the
  recovery time (first bad run ended → last pass ended, per flipped set), and orders the top contributing
  scenarios by cost or recovery time (Rank by toggle). A scenario is its name and file: the table shows
  the file under the name (red when another file shares the name), and History filters ADP to that file.
  A set is one 48-hour window of the image's requests. It
  follows the tab's date range only, not its cluster or cohort filters ([[scenario-flakiness]]).
- **Queue** polls the stored snapshot and the same seven-date throughput endpoint every minute. It
  has a separate five-minute sampling clock. Select a queue for backlog, requester and batch details,
  or compare the cluster totals. Selecting a requester matches exactly. Typing searches batches and
  requester names by substring. Use the arrow keys or data tables to inspect marks. Estimated
  clearance and finish times are distinct. The last-hour rate is not a historical bucket ([[throughput]]).
- **Simulation counts** below the Trend charts has independent Frontier prod OCI controls. The default
  is 30 UTC dates, daily. The browser groups the same daily counts into Monday-start weeks or calendar
  months (monthly only for ranges of at least 30 days). A shorter range resets Monthly to Daily.
  Edge buckets stop at the selected dates. Light bars flag clipped periods, missing dates or unfinished
  sampling; shaded gaps mean no samples. Hover, arrow keys and the table expose exact counts and
  coverage. The latest queue reading is separate, even for historical ranges ([[throughput]]).
- **Refresh status** is per tab: Trend and PR cost show their :00 refresh, the Scenario cost tab its own
  :30 scenario refresh and button ([[materialization]]).
- **Find a PR** sits above the PR cost filters and ignores them: it shows one PR's current cost over its
  whole stored history, with what could still change it, and keeps the PR in the URL (`?pr=`). See
  [[pr-cost]].
- **By stack** swaps the PR table for a table of PR stacks, bottom PR first, each row expanding to its
  members' costs; see [[pr-cost]]. It is kept in the URL as `?stacks=1`.
- **Charts are hand-written SVG**: the trend panel (`Panel.tsx`, a polyline per series with a hover rule
  and tooltip), the PR histograms, the scenario daily chart. Colors are CSS variables from `styles.css`, so
  the light and dark themes need no chart code.
- **Trend** loads stored samples on every filter change, since they are free, but runs a live query only on
  an explicit **Query** click. A status line says "Chart does not yet reflect the selected filters" whenever
  the drawn data was loaded for different filters than the ones shown.
- **An error boundary** around the app replaces a blank page with the error, the current view's URL, and
  links that open the default Trend or PR cost view with a full reload (hash-only navigation would not
  remount a crashed React root).
- **Tests** are plain Node scripts in `frontend/tests/` that transpile one TypeScript module with the
  TypeScript compiler and assert on its exports; no test runner or DOM.

## Not overstating what is known

The backend separates unknown, partial and zero ([[architecture]]); the frontend's job is to keep that
visible. A few conventions run through every view:

| Shown | Means |
| --- | --- |
| `—` | not known: not sampled, not applicable, or no qualifying observation |
| `0s`, `$0.00` | known to be zero over fully sampled data |
| `≥ 1h 30m` | a lower bound: coverage incomplete, or a request still running at its last sample |
| "pending" | not yet proven to belong to core-stack; listed, not counted |
| **Unknown / Retry** | a GitHub author lookup failed or timed out; never replaced by a guess |
| "(partial)" | some cluster-days of the selection were not sampled |
| **commit** badge | some of the row's sims were tied to the PR by their image commit, not a link or branch |
| **Baseline runs** | runs outside any PR on a master or merged-PR commit, tallied apart and in no PR total |

[`waitLabel`](src:frontend/src/prWait.ts#L45-L48) is the whole rule for wait time in two lines, and the
p50/p99 tiles and the wait histogram share one cohort definition so they cannot disagree
([[pr-wait]]). Tiles show `—` when the selection has pending rows but no included PR, instead of `$0`.

Runs are tied to a PR in up to three ways, and the UI keeps them apart rather than blending them
([[commit-attribution]]). `frontend/src/attribution.ts` names and explains each one. The **Cost & utility
summary** shows a **How runs were tied to this PR** table (sims, cost, CI requests and their outcomes per
CI link, branch match and commit match) whenever anything besides a CI link is involved. The PR cost tab
puts a **Baseline runs** panel under the tiles, with the baseline's own sims, cost, wait and requests and
the included cost split by attribution.

## The PR timeline

The **Cost & utility summary** draws one PR's simulation history: a lifecycle row (opened to merged or
closed), an activity row, and one lane per CI request.

<figure data-widget="wait-union">
<figcaption>The same idea at toy scale: lanes of requests, their union, and the exclusive split by
outcome that the timeline's outcome bar shows.</figcaption>
</figure>

What makes it more than a Gantt chart:

- **Time is positioned in percent of a window**, not pixels. `percent(at)` maps a timestamp into the
  current window and clamps it to 0..100, so the chart is fluid and a lane partly outside the window is
  clipped at the edge. The window starts as the PR's full lifespan, from opening to the later of closure
  and the last observed request.
- **Window controls**: UTC start and end inputs, zoom in and out by 2x around the center, pan by half a
  window, "Last 24h" and "Full PR lifespan".
  [`fitWindow`](src:frontend/src/prTimelineWindow.ts#L4-L9) clamps every proposed window into the PR's
  lifespan while keeping its width, and never below one second, so repeated zooming or panning cannot
  leave the data.
- **The activity row** comes from a server-side sweep over request types. A segment with both commit CI
  and adhoc running is drawn with a `repeating-linear-gradient` of both colors
  ([`activityColor`](src:frontend/src/prTimelineWindow.ts#L23-L28)), so simultaneous work is visible at any
  zoom. Gaps are labelled "Idle (no sim)" only when the wait is complete, not provisional, and sampled at
  or after the end of the range; otherwise the same gray is labelled "No observed sim (coverage partial or
  stale)".
- **Paging, newest first.** More than 50 requests in the window are paged 50 at a time, starting with the
  latest; totals above the chart always cover all requests.
- **Honest labels on each lane**: the tested commit (not a push time), the cluster, the outcome, "active at
  closure" or "started after closure", and a link to the Cloud Engine results page. Running requests end
  at their sample time and are drawn with an "ongoing" style.

## Authors as you scroll

Resolving the author of every row in a 2,000-row table would mean 2,000 GitHub calls. `PrOwner` instead
waits until its row is within 240 px of the viewport (an `IntersectionObserver`), then joins a
module-level queue that runs at most **two** lookups at once, each aborted after 6 seconds. Authors
resolved by the hourly task arrive with the table and need no lookup at all ([[pr-identity]]). Resolved
authors are merged into the CSV export with their provenance.

## Data that refreshes itself

[`MaterializationBar`](src:frontend/src/components/MaterializationBar.tsx) polls `/api/materialization`
every 15 seconds. It remembers the last set of per-dashboard `refreshed_at` values; when a refresh has
finished and those values changed, it bumps a `refreshVersion` counter in `App`, and the Trend and PR cost
tabs, which list it as an effect dependency, reload their stored data. A page left open over the hourly
refresh updates itself without polling the data endpoints. The **Refresh last 7 days** button asks for
confirmation first, because it re-queries every cluster for up to 20 minutes.

## The first-visit tour and where to ask

On a person's first visit, a nine-step tour opens. It moves through the tabs in tab-bar order:
Trend, Queue, PR cost, Scenario cost, the refresh bar, then Reference. Each step switches to its tab and outlines
the element it describes. The next step, **Want to contribute?**, points at the **Contribute** link in the
top bar. It names the repo and says to ask in the channel for access. The link opens
[[architecture#contributing|Contributing]] (`#reference/architecture/contributing`), which covers setup and
the PR checks. The last step points at **Questions? #project-sds-sim-compute-strategy**. That
Slack link stays in the top bar and the footer after the tour closes, and it is where questions and
feedback about the dashboard go. The step text and the channel live in
[`tour.ts`](src:frontend/src/tour.ts). [`Tour.tsx`](src:frontend/src/components/Tour.tsx) only draws the
step. It finds the step's element by `data-tour` and falls back to a centred card when that element is
hidden or empty.

The tour shows once. Finishing or skipping it (Esc, or **Skip tour**) records `done` or `skipped` in
`localStorage` under a versioned key (`sds-sim-runtime.tour.v1`). The **Tour** button replays it, and
bumping the key shows a changed tour to everyone again. If `localStorage` is unavailable, the tour never
opens on its own, so it can't reappear on every page load. The arrow keys move between steps.
`tests/tour.test.cjs` checks that the steps visit every tab in tab-bar order, that each target exists in
`App.tsx`, that the contribute step comes just before the questions step and both links are always present, that the contribute link targets an existing section, and the once-only logic.

## This Reference tab

These pages are Markdown files in `docs/explainers/pages/`, bundled into the frontend at build time with
`import.meta.glob(..., { query: '?raw', eager: true })`, so there is no content endpoint and no runtime
fetch. The renderer follows the Trucking Stack Atlas: YAML frontmatter, sidenotes, `[[links]]`, `src:`
links pinned to the page's verified commit, asides, the flow diagram language and its layered layout
(ported to TypeScript), and interactive figures. The Markdown and YAML parsers are vendored at the same
versions the atlas vendors.

The renderer lives in `frontend/src/explainers/`, and two details differ from the atlas. Rendering is a
pure string function (`markdown.ts`), so a Node test renders every page, checks every link and path, and
fails on Markdown that leaked through unrendered. And widgets are React components, mounted into their
`<figure>` with their own React root after the page's HTML is inserted, and unmounted when the page
changes. The format and the update procedure are in `docs/explainers/README.md`.
