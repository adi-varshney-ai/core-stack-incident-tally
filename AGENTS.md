# sds-sim-runtime: agent notes

- Backend: Flask `app.py` + `simruntime/` (clusters, walltime SQL, store, sampler, auth, method).
  Frontend: Vite + React under `frontend/`, built into the image by the Dockerfile.
- `simruntime/walltime.py` holds the ratio SQL. It started as core-stack
  `trucking/tools/scripts/sim2real_walltime.py`; a definition change goes in both places and
  bumps `METHOD_VERSION` here plus a `METHOD_CHANGELOG` entry in `simruntime/method.py`.
- Storage is `simruntime/store.py`: Dana Postgres when `PGHOST` is injected (IAM token password
  from the metadata server), SQLite otherwise. Queries use `?` placeholders rewritten for psycopg;
  keep SQL portable between the two.
- Samples are per (cluster, granularity, bucket, population, sim_type, engine, method_version).
  Weekly rows are sampled, never derived from daily rows.
- No credentials in the repo. The UI has no token input; live queries and the sampler use the
  `ADP_MACHINE_CLIENT_ID` / `ADP_MACHINE_CLIENT_SECRET` Dana secrets.
- Tests: `make test` (pytest, gateway stubbed, SQLite). Frontend build needs node 18+; the host
  here has node 12, so use `make frontend-docker` or the Docker image.
- Deploy with `make deploy` (`dana app deploy`, environment from `project.toml`). Scheduled
  tasks are created in the Dana console, not in this repo.
- `prcost.COST_MODEL` records the billed-cost heuristic (pod-minutes x rate per sim type) derived from a one-off
  Superset per-scenario export. It is reference only; the rollup applies `DEFAULT_RATES`.
- `prsummary.py` is a fast deterministic evidence summary, not an LLM/agent investigation.
  Keep live cluster queries off the summary path. GitHub waits are bounded; missing/partial
  metadata must remain Unknown/incomplete. Do not grant a broad connector or copy local credentials.
  Inspect patch hunks from the same changed-file request in `prdiff.py`. Bound patch work,
  report file-list and patch coverage separately, and never return raw patch text or infer
  unchanged behavior from whitespace-only edits.
- Utility request states are sampled as `prutility` into `pr_eval_requests`; do not equate
  trigger success, identical aggregate outcomes, or repeated requests with demonstrated utility/waste.
- PR `owner` means GitHub `user.login`, never a branch prefix. `branch_owner_guess` is separate.
  Author enrichment is lazy/bounded and cached per signed caller; keep the base cost-list endpoint
  free of external calls. Preserve provenance in CSV and show Unknown/Retry on lookup failure.
- Repository allowlist: `repositories.py` includes core-stack and the canonical
  `Ext-Applied-Frontier/frontier_scenarios_workspace` (currently disabled). Only core-stack
  may be queried. Never use a bare PR number as identity.
  Preserve CI URLs; resolve legacy rows by branch, reject ambiguous matches, and include repo
  in cache keys, PR links, summaries and CSV. Registry entries do not grant credentials.
- PR cost figures, rows and CSV count original repository-qualified core-stack CI links
  without waiting for GitHub author metadata. Legacy rows without a CI link need branch
  proof; return them separately, exclude outside repos, and label partial totals.
  Never verify pending branches automatically on page load.
- `/api/dashboard-info` provides configuration-derived help (no credentials). Keep the top-right
  Info dialog consistent with actual rates, cloud hosts, per-user GitHub access and repo coverage.
- All pages advertise only current access: ADP clusters and core-stack. Public repository
  metadata lists enabled entries only; disabled provenance entries are internal, not UI integrations.
- Dashboards read stored tables directly (`samples`, `pr_cost_facts`, `pr_eval_requests`,
  `pr_owners`); there are no snapshots and no live-range fallback. `materialization.py` runs the
  hourly refresh (Dana console schedule: `POST /tasks/materialize`): re-sample the trailing
  7 days and upsert, then resolve PR owners for new PRs. Stored history is not re-queried;
  extend it with `/tasks/backfill`. The refresh must finish in 10 minutes
  (`TOTAL_BUDGET_S`): pass the deadline into `walltime.TokenClient` so retries cannot overrun it.
  Use the database lease across workers and persist per-dashboard timings/failures.
- PR simulation wait (`prwait.py`, w1) is the union of ADP CI-created→CI-ended
  intervals per repository-qualified PR across selected Trucking OCI prod/staging
  clusters, suites and commits. Do not sum worker time, per-day unions or per-cluster
  unions. Running requests stop at sample time; terminal missing ends stay unknown.
  Timing coverage is persisted separately so unsampled history never looks like zero.
  The selected dates are a request-submission cohort; full observed lifetimes count.
  TODO expand discovery to every applied/cloud_engine/... status linked from the PR.
- Scenario analysis (`scenarios.py`, s2) reads daily `scenario_facts` with separately persisted
  `scenario_coverage`; refresh/backfill granularity is `scenarios`. Deduplicate physical runs
  before aggregating, keep observed CI memberships, and preserve core-stack/kind filtering.
  Finished is not pass: use observer summary for completed evaluation results and execution
  statuses for errors; cancellations/ongoing/ignored/unknown stay separate. P/F/E rates use
  classified attempts only. Repeated failure is not proof of useless coverage. Slowest
  scenarios use measured `simulation_run_stats.total_runtime` only, never imputed wall time;
  show sample coverage and recorded sim duration, not a fabricated nominal YAML length.
  Group repeated imports by canonical scenario URI + exact variation name, within cluster
  and run type; ADP description IDs alone fragment the same scenario across imports.
  Hourly scenario sampling prioritizes today/yesterday and missing/unsettled days, reusing
  older terminal days to stay inside the shared deadline. Manual refresh/backfill force
  resampling. Existing trend/cost/utility refresh work takes priority over scenario sampling.
  s2 records exact (request_type, CI name) memberships. Never infer these from s1 history;
  resample/backfill s2. Scenario-only type filters include scheduled non-PR workloads as a labeled
  separate cohort, never fabricated core-stack PR attribution; explicit outside/ambiguous links stay
  excluded. Sort all qualifying rows before the cap. Lazy time overviews query indexed scenario_ref,
  use the same scope/type filters, and show daily creation-cohort P/F/E rates, not per-run order.
  Unsampled and unclassified dates break lines; sampled empty days have zero attempts, not passes.
  Monitor manual backfills with authenticated `/tasks/status?wait_seconds=25` and immediately
  repeat while running; idle request-based CPU throttling otherwise stalls background writes.
  Ordinary status reads stay immediate. Batched fact writes still replace each day atomically.
  Bound scenario write pipelines to 500 facts and release each day's gateway/normalized lists
  before loading the next. Cold imports need the configured 2 GiB memory headroom.
- Scenario tables live in their own `#scenariocost` tab, not PR cost. Independent URL-backed date,
  cluster, cohort (all three by default) and exact `scenario_tag` filters use `/api/scenarios`;
  legacy `/api/prcost/scenarios` routes remain aliases. Apply identical tag filtering before rankings
  and timelines. Aggregate `scenario_description_tags` + `tags` by description before joining runs;
  tag arrays are part of fact identity, never an UNNEST that duplicates attempts. Additive s2 tag
  metadata distinguishes unknown (`None`, including old facts) from known empty (`[]`). Keep old
  outcome coverage, show separate tag coverage, and revisit recent missing metadata in the sampler.
  Tag suggestions are bounded to the 500 most frequent scoped tags, not a whitelist. History URLs
  use native ADP exact-name encoding (first-newline escape) on the main OCI production host for ALL
  row clusters; never use a staging description ID or invent a link for an unnamed scenario.
- Trend defaults: Frontier OCI, all populations, daily last 30 UTC days. The verified host is
  frontier.prod.oci.applied.dev (frontier.oci.prod.applied.dev did not resolve on Nov 19, 2026).
  `/tasks/sample-trends` is a separate synchronous trend-only sampler; don't block it on
  PR enrichment. `/api/samples/refresh` is authenticated and bounded to 35 days.
  Sample replacement must be atomic; failed queries keep the previous good window.
- Reference tab explainers: `docs/explainers/pages/*.md` (format and update procedure in
  `docs/explainers/README.md`), rendered by `frontend/src/explainers/` and bundled at build time.
  When a change alters a query, budget, threshold or identity rule a page describes, update the page,
  its `verified_commit` and `updated`, and run `node frontend/tests/explainers.test.cjs`.
  CI enforces this per commit (`scripts/check_explainers.py`, workflow `explainers.yml`): a commit
  touching app code must touch `docs/explainers/` or carry `Explainers-Skip: <reason>`.
- Every PR description follows `.github/pull_request_template.md`: "## Test evidence" with screenshots of
  the changed tab/feature (`scripts/screenshot.mjs`; publish with `scripts/pr_evidence.sh <pr> png...`
  or drag into the GitHub UI) and, for changed APIs, the request in a fenced command plus the response
  in a ```json block. `scripts/check_pr_evidence.py` enforces it (workflow `pr-evidence.yml`, re-runs
  on description edits); a subsection may instead say "N/A: <reason>".
