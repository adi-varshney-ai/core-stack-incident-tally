# App explainer: agent guide

The **Reference** tab of the app publishes a set of explainer pages about how SDS Sim Runtime
works: the ADP queries it runs, how cost and time data are gathered, stored and refreshed,
and the unusual parts of the frontend. The format follows the Trucking Stack Atlas
(`core-stack/trucking/offboard/explainers/stack`): one Markdown file per page with YAML
frontmatter, Tufte-style sidenotes, flow diagrams, asides and interactive figures.

- Pages: `docs/explainers/pages/<id>.md`. They are bundled into the frontend at build time
  (`frontend/src/explainers/content.ts`, `import.meta.glob`), so the Docker frontend stage
  copies this directory too. There is no runtime fetch and no backend endpoint.
- Renderer: `frontend/src/explainers/` (`markdown.ts`, `flow.ts`, `ExplainerPage.tsx`,
  `ReferenceTab.tsx`, `widgets/`). Markdown and YAML parsers are vendored in
  `frontend/src/vendor/`, the same versions the atlas vendors.
- Routes: `#reference` (contents), `#reference/<id>` (a page), `#reference/<id>/<section>`
  (a heading), and `#reference/method`, the live method and configuration reference
  rendered from `/api/method` and `/api/dashboard-info` (unchanged by these pages).
- Checks: `node frontend/tests/explainers.test.cjs` parses every page, renders it, and fails
  on a bad frontmatter field, an unknown `[[link]]`, `related` id or widget, a `src:` or
  `key_files` path that does not exist, a malformed flow diagram, or Markdown that leaked
  through unrendered. CI runs it with the other frontend tests.

## Keeping it current

1. When behavior changes, edit the prose of every page that describes it. Facts are copied
   from source: SQL, constants, budgets, thresholds. If unsure, leave it out.
2. Bump `verified_commit` (12-character sha of a commit on `main`) and `updated` to the commit
   you checked the page against. `src:` links and key files pin that commit, so line anchors
   (`#L10-L40`) must match it.
3. Run the frontend tests and `npm run build`; look at the page in `make run`.
4. `simruntime/method.py` (the **Method, configuration and access** page) stays the
   authoritative, user-facing statement of the ratio method and its gaps. These pages explain
   the machinery; when a fact appears in both, update both.

## Presubmit: every commit updates the pages

`.github/workflows/explainers.yml` runs `scripts/check_explainers.py` on every pull request to
`main`. Each non-merge commit that touches app code (`app.py`, `simruntime/`, `frontend/src/`
except `frontend/src/explainers/` and `frontend/src/vendor/`, `Dockerfile`, `project.toml`) must also
touch `docs/explainers/`, or carry a trailer in its message saying why the pages are unaffected:

```text
Explainers-Skip: refactor, no behavior change
```

The reason is required; an empty trailer fails. Run it locally before pushing:
`scripts/check_explainers.py origin/main HEAD`.

## Page file format

```yaml
---
id: pr-wait                 # kebab-case, equal to the file name
title: Simulation wait time per PR
part: Data sources and queries   # Overview | Data sources and queries | Backend | Frontend
order: 40                   # order within the part
tagline: One line, under ~110 characters, shown under the title and in the contents.
summary: >                  # 2-4 sentences; the page lede
  ...
key_files:                  # paths relative to the repo root; a trailing / is a directory
  - path: simruntime/prwait.py
    note: Where the union and the percentiles live.
docs:                       # optional internal or external documents
  - title: Simulation Performance Profiling and Tracing Cookbook
    url: https://docs.google.com/...
    kind: gdrive            # confluence | gdrive | repo | jira | slack | web
related: [pr-cost, frontend]   # other page ids (or "method")
verified_commit: "2960c6aed9ce"
updated: 2026-11-27
---
```

## Markdown extensions

Standard GitHub-flavored Markdown plus:

| Syntax | Renders as |
| --- | --- |
| `^[text]` | A numbered sidenote in the right margin (inline on narrow screens). |
| `[[page-id]]`, `[[page-id\|label]]`, `[[page-id#section-slug]]` | Link to another page (or `method`). |
| `[label](src:simruntime/prwait.py#L36-L47)` | Link to the file on GitHub at the page's `verified_commit`. |
| ```` ```flow ```` fenced block | A data-flow diagram (DSL below). |
| `<figure data-widget="name"></figure>` | Mounts `frontend/src/explainers/widgets` `WIDGETS[name]`. Optional `<figcaption>` inside. |
| `:::aside` ... `:::` | A quiet aside with a left rule. Variants: `:::gotcha`, `:::try`. |

### Flow DSL

```flow
# Left-to-right by default; "direction: TB" for top-to-bottom.
gw[query_sql gateway] -> s[Sampler](materialization) : weekly SQL chunks
s -.-> t[samples] : replace window
group Postgres: t
```

- Node: `id[Label]` or `id[Label](page-id)` to make it a link. Declared on first use.
- Edge: `a -> b` (solid) or `a -.-> b` (dashed), optional `: label`.
- `group name: a, b, c` draws a labeled hull. Keep diagrams under about 12 nodes.

## Page style

Write for an engineer who knows SQL and the ADP basics but not this app. Intuition first, then
the mechanism in the order data flows, then one `##` per subtle decision, then failure modes
and a guided path through the code. Precise, plain, present tense; a concrete number over a
vague qualifier; no marketing adjectives. Explain what a figure means and what it does not
(this app is careful to separate unknown from zero, and estimates from invoices).
