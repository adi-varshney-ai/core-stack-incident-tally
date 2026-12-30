---
id: scenario-flakiness
title: Scenario flakiness
part: Data sources and queries
order: 55
tagline: The same scenario, run more than once on the same image, with a different outcome.
summary: >
  The first chart on the Scenario cost tab. It counts how often repeated runs of one scenario on one image
  both passed and failed, per request set (commit suite, scheduled or adhoc assessments), CI test and sim
  mode (logsim or object sim, deterministic or not), against the same scenario and mode on master and
  nightly baseline images. A scenario is its name and its file, so same-named scenarios in different
  files stay apart. An overall headline (all three sets) ranks the sim modes by how often two runs on one
  image disagree. Two cost tabs split flips into sim interface flakiness (a fail, then a pass) and sim
  orchestration flakiness (an error, then a pass), and report the runs each wasted, their cost and the
  time to recover. Sets span 48-hour windows of each image's requests. Per UTC day of window
  starts on Frontier prod OCI: find the windows' batch runs, then per part of their images the scenario descriptions and the runs, read by id, stored per
  scenario so any range is a sum of days.
key_files:
  - path: simruntime/flakiness.py
    note: The definitions, facts_sql, the two cost buckets and their pricing, validation, rates, the headline and the per-set report.
  - path: simruntime/sampler.py
    note: sample_flakiness, windows then per-part descriptions and facts, one day at a time, newest first; refresh_scenarios runs it first.
  - path: simruntime/store.py
    note: flakiness_facts and flakiness_coverage; sums per scenario are done in SQL.
  - path: app.py
    note: GET /api/scenario-flakiness serves one request set (optionally one test and mode), its baseline and the headline.
  - path: frontend/src/flakinessHeadline.ts
    note: The overall headline as at most three bullets of at most 100 characters each.
  - path: frontend/src/flakinessBucket.ts
    note: The two cost tabs and which response fields each reads.
  - path: frontend/src/components/FlakinessPanel.tsx
    note: Overall headline, set / test / mode filters, cost tabs, outcome bars, rate and cost by mode, the top-20 chart and the counts table.
related: [scenario-facts, materialization, adp-gateway, frontend]
verified_commit: "69ddfe24a7ee"
updated: 2026-12-17
---

## The idea

A scenario that fails on a broken image is doing its job. A scenario that passes and fails on the **same
image** is not telling anyone anything about the code: the input did not change, the verdict did. That is
what this chart counts.

| Term | Definition |
| --- | --- |
| Scenario | A scenario name **and** its file, `scenario_descriptions.yaml_file_name` (see [Same name, different file](#same-name-different-file)) |
| Occurrence | One object sim or logsim run of the scenario |
| Outcome | pass / fail / error, exactly as the scenario tables classify it ([[scenario-facts]]); cancelled, still running and ignored runs are not classified |
| Sim mode | Per run: logsim (`run_type` 2) or object sim (0); **deterministic** when the run's `sim_flags` load the deterministic sim bridge (`simulation/bridge`), else nondeterministic. Modes are never compared with each other |
| Set | The runs of one scenario in one sim mode on one image (`batch_requests.customer_docker_image_id`), in one request set and CI test, across any number of batches, in one 48-hour window of the image's requests ([48-hour windows](#48-hour-windows)) |
| Repeat set | A set with two or more passes and fails |
| Flipped | A repeat set with both a pass and a fail: simulation nondeterminism or a buggy sim / observer |
| Flip rate | Flipped repeat sets / repeat sets |
| Disagreement | Per repeat set with p passes and f fails, 2pf / (n(n−1)): the chance two of its verdicts differ. Averaged over repeat sets. Unlike "flipped at all" it does not grow with the number of re-runs |

**Errors in the headline.** The headline's flip rate and disagreement count verdicts only: an error is
the service's (pods, timeouts, infrastructure), not the scenario's, so errors neither form nor flip a
repeat set there. Errors that a pass followed are measured separately, as the sim orchestration bucket
below. A scenario never re-run on one image has no flip rate, not 0%: the table shows a dash.

## Finding one scenario

In **Scenario cost → Find a scenario’s flakiness**, paste the exact scenario name from ADP, not the
sim URL or run ID. Choose **Look up** and share the resulting URL. The lookup uses the selected UTC
dates (end exclusive) on Frontier OCI production, not the cluster, cohort or ranking filters. A scenario
can be absent from the default commit suite, below 100 runs, or outside the first 200 ranked rows and
still have flips. Looking it up does not change the rankings or overall headline.

`GET /api/scenario-flakiness?start=2026-12-01&end=2026-12-08&lookup=cut_in` binds the name as an
exact SQL equality on stored facts before aggregation. It skips the minimum-run subquery and ranking
cap. Each YAML file, request set, test and mode stays separate. Master/nightly rows can overlap the
other sets; do not sum across them. No match means no stored evidence for that name on sampled days.
Check missing dates before drawing conclusions. No comparable repeats means no denominator for that
measure. Zero flips with repeats means none observed, not proof of determinism. Mixed pass/fail counts
either order; the two recovery columns require the pass to come later. These are historical rates, not
a verdict on a particular A/B pair.

### File summaries and flipped batches

The `files` response groups by exact name **and** `scenario_descriptions.yaml_file_name` (stored as
`scenario_uri`). Unknown paths are a separate, unresolved group. **Full Cloud Engine history** opens
ADP’s scenario history with the YAML path filter, not just the selected days. Expand a file for the
breakdown by request set, test and mode, including the overlapping master/nightly comparison.

- **Pass / fail / error** percentages use the sum of those three counts, not all runs. For a batch in
  several request sets, `facts_sql` marks one membership (the first request type alphabetically) with
  `primary_set`. The file summary subtracts the other copies. It never adds the baseline comparison.
- **Fail → pass** and **error → pass** sum flip counts and comparable repeat counts separately, then
  divide, rather than averaging rates. Repeat sets retain their request set, test, mode, image and 48 h
  window boundaries. A fail in one test and a pass only in a different test cannot create a flip.
- Select either rate to see **all participating batch requests** for that transition. Within a repeat
  set, the sampler keeps failures (or errors) created before the last pass and passes created after the
  first failure (or error). For pass A, fail B, pass C, error D, pass E, fail F, the first list is B/C/E
  and the second is D/E. Each `batch_request_id` appears once per list even for a same-batch retry.
  The link opens `/cloud_engine/results/test/<batch_request_id>`, not a batch run or sim ID.

The sampler merges IDs across whole-image query parts and writes them with the overlap corrections in
`flakiness_facts.lookup_detail` in the same transaction as the counts. Only exact lookups read these
fields; toggling is local. An empty string marks pre-change samples, distinct from a sampled empty JSON
object. `legacy_days` lists matching dates without this evidence. Until those days are resampled with a
flakiness backfill, links can be incomplete and P/F/E may include duplicate request memberships. This
is separate from missing-day coverage. No live ADP queries run when searching or toggling.

## Glossary: the three measures

Three different questions are asked of the same sets. Keep them apart when reading a number:

| Measure | Question | Counts | Where |
| --- | --- | --- | --- |
| Pass / fail flip and disagreement | Does this scenario give different verdicts on the same image? | Repeat sets with both a pass and a fail (order ignored); disagreement 2pf / (n(n−1)) | Overall headline, *disagree x%* per sim mode |
| Sim interface flakiness (fail → pass) | How often did a fail have to be re-run into a pass, and what did that cost? | Sets where a fail was created before the set's last pass | First cost tab |
| Sim orchestration flakiness (error → pass) | How often did an error have to be re-run into a pass, and what did that cost? | Sets with 2+ passes/errors where an error was created before the last pass | Second cost tab |

And the terms the cost tabs use:

| Term | Definition |
| --- | --- |
| Flipped set (bucket) | A set where a fail (interface) or an error (orchestration) was created before the set's last pass |
| Wasted runs | The fails (or errors) created before the set's last pass: runs that had to be repeated to get the pass |
| Est. cost | Wasted runs × the median cost of one sim of that mode |
| Discovery | When the first wasted run **ended** (`ended_at`): the earliest moment anyone could see the bad verdict |
| Recovery | When the set's last pass **ended** |
| Recovery time | Recovery − discovery, per flipped set; summed, averaged and maxed over flipped sets |

## Two cost buckets

Most re-runs on one image follow an error, not a fail (see the auto-retry note below), so "flipped" alone
mixes two different problems. The cost tabs, below the sim mode chips, split them by the **transition to a
pass** on one image, ordered by run creation time:

| Tab | Transition | Sets it rates | Flipped when | Wasted runs |
| --- | --- | --- | --- | --- |
| Sim interface flakiness cost | fail → pass | repeat sets (2+ passes/fails) | a fail came before a pass | fails before the set's last pass |
| Sim orchestration flakiness cost | error → pass | sets with 2+ passes/errors | an error came before a pass | errors before the set's last pass |

Pass → fail and pass → error are in neither bucket: the image already proved it can pass, and the later
verdict did not cost a re-run to get there. One set can be in both buckets (fail, error, pass); its wasted
runs are split by outcome, so they never overlap.

**Cost** is wasted runs × the median cost of one sim of that type from the PR cost rates
(`prcost.rates()["usd_per_sim"]`: $0.048 per logsim, $0.0194 per object sim by default), priced per
stored row (one sim mode each) before any sum. Errored runs often end early, so the orchestration cost is
an upper bound.

## Recovery time

Dollars miss the wait. Each tab also reports **recovery time**, per flipped set on one image:

- **Discovery**: the `ended_at` of the earliest fail (interface) or error (orchestration) created before
  the set's last pass, i.e. when someone could first see the bad verdict;
- **Recovery**: the `ended_at` of the set's last pass (the pass whose `created_at` is latest);
- recovery time = recovery − discovery in seconds, clamped at 0 (a re-run created before the bad run ended
  can finish first).

Rows store `*_recovery_n` (flipped sets with both end times), `*_recovery_s` (their seconds summed) and
`*_recovery_max_s`; the API adds `*_recovery_mean_s`. Totals are summed hours of waiting, not wall-clock
hours: parallel sets overlap. A set is one 48-hour window of the image's requests
([48-hour windows](#48-hour-windows)); a pass from a request in the image's next window starts a new set,
so it is not counted as a recovery.

## 48-hour windows

A set is not tied to a calendar day: CI retries a commit's failures after midnight, and assessments are
re-run the next day. Instead, each image's requests (`batch_requests`) are cut into **48-hour windows
counted from the image's first request ever**: window k covers requests created in
[first + 48k h, first + 48(k+1) h). A set is one scenario's runs (in one sim mode, request set and test) in
the requests of one window, **whenever those runs were created**, so in-request reruns days later still
count. A request without an image is its own window.

The day query for day D runs in three steps ([The query](#the-query)):

1. [`windows_sql`](src:simruntime/flakiness.py#L124-L168) reads the requests created from D to D + 3 days
   (`LOOKAHEAD_DAYS`: a window starting on D ends by then), looks up each image's first request, and keeps
   the CI requests whose window starts on D. It returns their batch run ids (~6,000 on a busy day) and
   images, which [`parts`](src:simruntime/flakiness.py#L171-L184) packs into parts of at most 3,000 batch runs
   (`PART_BATCH_RUNS`), never splitting an image. Steps 2 and 3 run once per part.
2. [`descriptions_sql`](src:simruntime/flakiness.py#L229-L243) lists the scenario descriptions the part's runs
   used (~22,000 per part).
3. [`facts_sql`](src:simruntime/flakiness.py#L246-L369) reads the runs of exactly those batch runs, joins
   their descriptions (for the scenario file) and groups them into sets. [`merge`](src:simruntime/flakiness.py#L187-L202)
   adds the parts' rows back up: a set is one image, so it is in exactly one part, and counts and sums add
   while maxima take the max (Dec 7 in three parts matched the single-statement result row for row).

So every request, and every run, belongs to exactly one window and one day: each set is stored once, on
the UTC day its window starts, a range is still a sum of days, and each run is read by one day's query. A
window that started in the last three days may still be filling: the :30 refresh re-samples them
([Storing and refreshing](#storing-and-refreshing)).

Windows are counted from the image's first request rather than from each scenario's first run so that the
boundaries are the same in every day's query (a fixed point, no look-back needed). The edge case: an image
re-used more than 48 hours after its first request (adhoc, usually) gets a window that starts at a
multiple of 48 h, so a re-run just across that boundary is a new set.

**Why 48 hours.** Until `f4` a set was one UTC day of `created_at`, so a retry created after midnight
started a new set and its recovery was lost. A 7-day audit (cohorts Nov 27–Dec 4, each set followed for 7+
days) measured how much each horizon keeps:

Share of all the flips (fail → pass / error → pass) and of their recovery hours that each horizon keeps,
summed over the eight cohorts:

| Set | Same UTC day | 24 h | **48 h** | 7 days | Longest set |
| --- | --- | --- | --- | --- | --- |
| Commit suite: flips | 97% / 97% | 100% / 100% | **100% / 100%** | 100% / 100% | 168 h |
| Commit suite: recovery hours | 93% / 96% | 100% / 98% | **100% / 100%** | 100% / 100% | |
| Scheduled: flips | 82% / 89% | 91% / 95% | **100% / 100%** | 100% / 100% | 27 h |
| Scheduled: recovery hours | 19% / 20% | 40% / 53% | **100% / 100%** | 100% / 100% | |
| Adhoc: flips | 64% / 43% | 79% / 69% | **84% / 81%** | 98% / 96% | 207 h |
| Adhoc: recovery hours | 6% / 4% | 13% / 13% | **21% / 26%** | 91% / 100% | |

Same-day sets were fine for the commit suite and badly wrong for assessments, which are re-run the next
day. 48 hours keeps every commit and scheduled flip. The adhoc tail (re-runs days later, usually by hand)
is few flips but most of adhoc's recovery hours, so adhoc recovery time is a lower bound. On one day
(Dec 8) 12.6% of re-runs (2,053 of 16,313) re-ran a run created on an earlier day.

The audit measured 48 hours from each scenario's first run; the stored windows are 48 hours of requests
from the image's first request, but take every run of those requests whenever it ran. A rerun inside the
same request (CI's automatic retries) is therefore never cut off, however late; only a *new* request more
than 48 hours on starts a new set.

## Same name, different file

Scenario names are not unique. `lane_change-low_speed-lane_change` is two files:

- `scenario://workspace/csv2_scenarios/closed_course/object_sim/capability_lane_change/…scn.yaml`
- `scenario://workspace/csv2_scenarios/public_road/object_sim/capability_lane_change/…scn.yaml`

Keyed by name alone, one image running both (one passes, the other fails) looked like a flip. Since `f5`
the key is name **and** `scenario_descriptions.yaml_file_name` (`scenario_uri`): every set, row,
baseline match, headline unit and scenario count uses both. The panel shows the file under the name in the
table, and in the chart when two files share a name (in red). The **History** link filters the ADP
history page to the file: `…/cloud_engine/history/scenario/<name>?searchTerm=scenarioYamlFileNameLike:<path>`,
where `<path>` is the file without `scenario://workspace/`. The page's plain search box would not do: it
matches a `tmp-customer-ci/…` form of the path, not `scenario://workspace/…`.

**Groups.** The set toggle picks the request set (`customer_ci_requests.request_type`): `COMMIT_TEST`,
`SCHEDULED_ASSESSMENT`, `ADHOC_ASSESSMENT`. Within a set, rows are split by CI test,
`customer_ci_requests.name`. The commit suite is several tests, and "the commit suite" usually means the
first:

| Commit-suite test (Dec 3–9) | Scenarios (100+ runs) | Runs |
| --- | --- | --- |
| `commit_tests cmas_must_pass` | 64 | 218,415 |
| `cmas_must_pass` | 108 | 14,922 |
| `trucking_map_validation` | 171 names, few runs each | 1,830 |

Adhoc request names are one-off, so adhoc is one test, `''`. A scenario name qualifies with 100+ runs in
the set over the range, all tests and modes together (`min_runs` in the API, an input on the panel).

**Baseline.** Runs on master or nightly images: `docker_images.tag` containing `-master-` or `-scheduled-`
(`trucking-master-<sha>`, `trucking-scheduled-day-…`, `trucking-scheduled-night-…`), in any of the three
sets, each run counted once even when its batch belongs to several sets. Each scenario is compared with its
own baseline in the same sim mode. `docker_images.branch_name` was not used: it is empty or stale on many
images, while the tag families are unambiguous.

:::gotcha
**CI auto-retries bias the commit suite.** Every commit-suite scenario gets automatic retries
(`batch_request_scenarios.remaining_auto_retries` starts at 2, for a fail; `remaining_system_error_retries`
at 3, for a system error; each retry is a new run with `rerun_from_id`). One image normally runs a scenario
once, so a second verdict on that image almost always comes from a retry: 76% of nondeterministic-logsim
repeat sets in the commit suite include one. On 2026-12-08, of 2,302 retries of nondeterministic logsims
in `commit_tests cmas_must_pass`, 2,146 (93%) followed a system error (status 7) and 99% of those errored
again; 156 followed a fail and 114 of those (73%) passed. Those fail-then-pass retries are the flips, so the
commit suite's flip rate reads as "how often an auto-retry after a failure passed". The share is shown per
mode, per row (With rerun) and as a note under the mode chart when it is 25% or more.
:::


## The query

A day is **two statements**, both in `flakiness.py`.

**Step 1, [`windows_sql`](src:simruntime/flakiness.py#L124-L168)**, touches only the request tables:

```sql
WITH recent AS (          -- requests created D .. D+3: every window starting on D ends by then
  SELECT brq.id AS batch_request_id, brq.created_at AS requested_at, brq.customer_docker_image_id AS image_id
  FROM batch_requests brq WHERE brq.created_at >= '<D>' AND brq.created_at < '<D+3>'
), first_seen AS (        -- each image's first request ever
  SELECT b.customer_docker_image_id AS image_id, min(b.created_at) AS first_at
  FROM batch_requests b JOIN (SELECT DISTINCT image_id FROM recent ...) i ON ... GROUP BY 1
), windows AS (           -- the 48 h window each request falls in, counted from first_at
  SELECT batch_request_id, image_id,
    date_add('second', 172800 * CAST(floor(greatest(0, date_diff('second', t, requested_at)) / 172800.0) AS bigint), t) AS window_start
  FROM (SELECT r.*, coalesce(f.first_at, r.requested_at) AS t FROM recent r LEFT JOIN first_seen f ...) w
), sets AS (...)          -- CI requests (the three request types) whose window starts on D
, requests AS (...)
SELECT DISTINCT br.id AS batch_run_id, q.image_key FROM batch_runs br JOIN requests q ON q.batch_request_id = br.batch_request_id
```

**Step 2, [`descriptions_sql`](src:simruntime/flakiness.py#L229-L243)**, returns the distinct
`scenario_description_id` of the runs of step 1's batch runs (literal id lists, only ids leave Postgres):

```sql
SELECT DISTINCT scenario_description_id FROM (
  SELECT sr.scenario_description_id FROM simulation_runs sr
  WHERE sr.run_type IN (0, 2) AND sr.scenario_description_id IS NOT NULL AND sr.batch_run_id IN (<ids>)
) d ORDER BY 1
```

**Step 3, [`facts_sql`](src:simruntime/flakiness.py#L246-L369)**, gets step 1's batch run ids as literal
lists and step 2's description ids as id ranges, and returns one row per (request set or `BASELINE`, test, sim mode, scenario name, scenario file):

```sql
WITH batches AS (         -- batch_runs by literal id list
  SELECT br.id AS batch_run_id, br.batch_request_id FROM batch_runs br WHERE br.id IN (<ids>)
), sets AS (              -- request set and test name per batch request (adhoc: test '')
  SELECT batch_request_id, request_set,
    CASE WHEN request_set = 'ADHOC_ASSESSMENT' THEN ''
      ELSE array_join(array_sort(array_distinct(array_agg(ci_name))), ' + ') END AS test_name
  FROM (SELECT ci.batch_request_id, CAST(ci.request_type AS varchar) AS request_set, coalesce(ci.name, '') AS ci_name
        FROM customer_ci_requests ci JOIN ...) q GROUP BY 1, 2
), requests AS (...)      -- image key (or -request id without an image) and docker_images.tag
, selected_runs AS (      -- every object sim and logsim of those batch runs, by literal id list
  SELECT sr.batch_run_id, sr.id, sr.scenario_description_id, <scenario_name>, <OUTCOME_SQL> AS outcome,
    CASE WHEN sr.run_type = 2 THEN 'logsim' ELSE 'object' END
      || CASE WHEN d.id IS NOT NULL THEN '_det' ELSE '_nondet' END AS sim_mode,
    coalesce(sr.is_core_sim_v_2_run, false) AS csv2, sr.rerun_from_id IS NOT NULL AS rerun, sr.created_at, sr.ended_at, ...
  FROM (SELECT ... FROM simulation_runs sr WHERE sr.run_type IN (0, 2) AND sr.batch_run_id IN (<ids>)) sr
  LEFT JOIN deterministic d ON d.id = sr.id   -- deterministic: the same scan, AND sr.sim_flags LIKE '%simulation/bridge%'
), descriptions AS (      -- the scenario file of each description, by id ranges
  SELECT sd.id AS scenario_description_id, coalesce(sd.yaml_file_name, '') AS scenario_uri
  FROM scenario_descriptions sd WHERE (sd.id BETWEEN <a1> AND <b1> OR sd.id BETWEEN <a2> AND <b2> ...)
), description_tags AS (...)  -- tag and capability_* tag counts per description, by the same ranges
, labelled AS (           -- each set's runs, plus baseline runs once each
  SELECT id, request_set, test_name, sim_mode, scenario_name, scenario_uri, image_key, ... FROM tagged
  UNION ALL
  SELECT DISTINCT id, 'BASELINE', '', sim_mode, ... FROM tagged WHERE baseline
), timed AS (             -- when each set last passed
  SELECT *, max(CASE WHEN outcome = 'pass' THEN created_at END) OVER (PARTITION BY <set key>) AS last_pass,
    max(CASE WHEN outcome = 'pass' THEN ended_at END) OVER (PARTITION BY <set key>) AS last_pass_end
  FROM labelled
), groups AS (            -- one row per set: (request set, test, mode, name, file, image)
  SELECT <set key>, count(*) AS n,
    count_if(outcome = 'pass') AS p, count_if(outcome = 'fail') AS f, count_if(outcome = 'error') AS e, ...,
    count_if(outcome = 'fail' AND created_at < last_pass) AS fb,   -- fails before a pass
    count_if(outcome = 'error' AND created_at < last_pass) AS eb,  -- errors before a pass
    min(CASE WHEN outcome = 'fail' AND created_at < last_pass THEN ended_at END) AS fb_end,  -- discovery
    min(CASE WHEN outcome = 'error' AND created_at < last_pass THEN ended_at END) AS eb_end,
    max(last_pass_end) AS lp_end                                                            -- recovery
  FROM timed GROUP BY 1, 2, 3, 4, 5, 6
)
SELECT request_set, test_name, sim_mode, scenario_name, scenario_uri, sum(n) AS runs, sum(p), sum(f), sum(e),
  count_if(p + f >= 2) AS repeat_groups, count_if(p > 0 AND f > 0) AS flaky_groups,
  count_if(p + f >= 2 AND rr > 0) AS retry_groups,
  sum(CASE WHEN p + f >= 2 THEN 2 * CAST(p AS double) * f / ((p + f) * (p + f - 1)) END) AS disagree_sum,
  count_if(fb > 0) AS fail_pass_groups, sum(fb) AS fail_pass_runs,          -- sim interface bucket
  count_if(p + e >= 2) AS error_repeat_groups,
  count_if(eb > 0) AS error_pass_groups, sum(eb) AS error_pass_runs,        -- sim orchestration bucket
  count(fr) AS fail_recovery_n, sum(fr) AS fail_recovery_s, max(fr) AS fail_recovery_max_s,
  count(er) AS error_recovery_n, sum(er) AS error_recovery_s, max(er) AS error_recovery_max_s, ...
FROM (SELECT *,   -- seconds from discovery to recovery per flipped set
    CASE WHEN fb > 0 THEN greatest(0, date_diff('second', fb_end, lp_end)) END AS fr,
    CASE WHEN eb > 0 THEN greatest(0, date_diff('second', eb_end, lp_end)) END AS er
  FROM groups) g GROUP BY 1, 2, 3, 4, 5
```

**Why three steps, literal ids and id ranges.** `simulation_runs` is the expensive table. Reading a day of it by a
`created_at` range costs one to two and a half minutes even through the `created_at` index (Postgres
fetches every row of the day from the heap), and an earlier version that read five days per query to follow
sets across midnight ran past the gateway's 5-minute limit when the database was busy. Read by
`batch_run_id IN (<literal ids>)` instead, Postgres answers from `ix_simulation_runs_batch_run_id`: a
busy day's 135,000 runs (ids and statuses) in about 7 seconds (measured Dec 11 on Dec 7's ~6,000 batch
runs). The ids have to be literals in the SQL text: a join to the batch runs inside one statement leaves
the pushdown to Trino's dynamic filters, which arrive too late, and the table is scanned (that variant hit
the 5-minute limit). The same held for the description and tag tables: joined to the runs inside the
statement, their lookups alone ran past 5 minutes on Dec 7, which is why step 2 lists the descriptions
first. A busy day's ~44,000 description ids as literals would pass the gateway's 1 MB limit on query text,
so step 3 reads them as at most 200 `BETWEEN` ranges (`MAX_RANGES`, merging the closest neighbours): a
day's descriptions are created together and dense, so on Dec 7, 143 ranges cover 1.27 times the ids
asked for, and the exact join on the id drops the rest. Batch run ids go in lists of up to `ID_CHUNK`
(10,000), one scan per list, because the gateway also caps a statement at 150 stages and every reference
to a CTE repeats its scans. A whole busy day in one statement worked but came within seconds of the 5-minute
cap (Dec 3: 283 s), so steps 2 and 3 run per part of at most 3,000 batch runs: on Dec 7 the three parts'
step 3 took 95, 53 and 42 seconds.

Measured Dec 11 (one day at a time; the gateway is shared, so timings vary):

| Day | Batch runs | Descriptions | Step 1 | Step 2 | Step 3 (rows) |
| --- | --- | --- | --- | --- | --- |
| Dec 7, one statement | 6,125 | 44,122 | 24 s | 55 s | 77 s (47,102) |
| Dec 8, one statement | 25,221 | 38,277 | under 40 s | 28 s | 160 s (33,968) |
| Dec 3, one statement | | | | | 283 s |
| Dec 7, three parts (2,765 / 2,680 / 680) | 6,125 | 22,535 / 23,466 / 3,011 | 27 s | 23 / 6 / 3 s | 95 / 53 / 42 s (47,102 merged) |

Each statement gets the gateway's full 5 minutes (`flakiness.REQUEST_TIMEOUT_S`) and `sample_flakiness`
runs one day at a time and one part at a time (`flakiness.PARALLELISM`): two days' step 3 together ran past 5 minutes.

**Why `sim_flags` per run.** `batch_requests.sim_flags` is unreliable for determinism, and one batch can
mix modes. Only the `*_deterministic` builds pass the sim bridge flag, so a `LIKE` on the run's own
flags is exact. It is its own scan (`deterministic`), which Postgres evaluates: selecting `sim_flags` to
test it in Trino ships every run's large flags text and made the run scan take minutes instead of
seconds. Gateway rules shaped the text: `regexp_*` is rejected, `--` inside a string literal is
read as a comment, and the enum column needs `CAST(... AS varchar)` ([[adp-gateway]]).

A busy frontier_oci day returns about 45,000 rows.

## Storing and refreshing

[`sample_flakiness`](src:simruntime/sampler.py#L239-L290) runs the queries of each day (windows, then
descriptions and facts per part, merged), one day at a time, newest first, and validates every row with [`normalize`](src:simruntime/flakiness.py#L376-L403) (known
set and mode; flipped and rerun sets never more than repeat sets; disagreement never more than flipped
sets; fail → pass sets never more than flipped sets or their wasted fails, which never exceed the fails;
the same for error → pass; recovery counts never more than flipped sets, seconds never negative). Each day is published on its own by [`replace_flakiness`](src:simruntime/store.py#L597-L622):
delete the day, insert its rows, and write one `flakiness_coverage` row, empty days included.

| Table | Key | Holds |
| --- | --- | --- |
| `flakiness_facts` | cluster, day (the sets' window start), method version (`f5`), request set or `BASELINE`, hash of (test, mode, name, file) | test, mode, name, file (`scenario_uri`), counts (bucket and recovery counts included), duration and disagreement sums, tag counts |
| `flakiness_coverage` | cluster, day, method version | when the day was sampled |

The :30 scenario refresh ([[materialization]]) samples flakiness first, through
[`refresh_scenarios`](src:simruntime/sampler.py#L368-L378): today and the three days before
(`TRAILING_DAYS`, since a window that started three days ago can still be taking runs today), frontier_oci
only. It skips a day already sampled after its last window closed
([`settled`](src:simruntime/flakiness.py#L81-L85): sampled after day + 3, UTC), so in steady state it
re-samples today and the two days before, a few minutes an hour. Older history is loaded with `POST /tasks/backfill` and
`granularities: ["flakiness"]`. `f3` added the five bucket columns, `f4` the six recovery columns and `f5`
`scenario_uri` (`init_schema` adds them to an existing table: counts
`INTEGER NOT NULL DEFAULT 0`, seconds `DOUBLE PRECISION NOT NULL DEFAULT 0`, maxima nullable `INTEGER`,
`scenario_uri TEXT NOT NULL DEFAULT ''`); each is a new method version, so older rows are ignored, not
migrated, and the range has to be backfilled. `f5` also changed what a stored day means: the day the
sets' 48-hour window starts, not the day each run was created.

## Reading it back

`GET /api/scenario-flakiness?start&end&set[&test&mode&bucket=interface&rank=cost&min_runs=100&limit=200]`
(frontier_oci, 62 days max; `bucket` is `interface` or `orchestration`, `rank` is `cost` or `time`):

1. [`flakiness_totals`](src:simruntime/store.py#L624-L648) sums each (set, test, mode, scenario name, file)
   over the days in SQL, keeping scenarios (name and file) with `min_runs`+ runs in their set; once for all three sets and once
   for `BASELINE`; [`priced`](src:simruntime/flakiness.py#L410-L413) adds `interface_usd` and
   `orchestration_usd` to each row;
2. the set's rows give the test list (`tests`, with scenario and run counts) and, filtered to `test`, go to
   [`report`](src:simruntime/flakiness.py#L485-L521): rates per row with its baseline, per-mode totals
   (`modes`), and the summary for `mode` (or all modes) against the same scenarios' baseline. Every row and
   total carries both buckets (`fail_pass_*`, `error_pass_*`, `error_repeat_groups`, `*_flip_pct`,
   `*_usd`, `*_recovery_*`) and its `scenario_uri`, and `history_url` filters ADP history to that
   file; `bucket` and `rank` only order the rows, by that bucket's cost (`rank=cost`)
   or summed recovery time (`rank=time`) and then its flipped sets, so `limit` keeps the top of that order;
3. [`headline`](src:simruntime/flakiness.py#L464-L482) runs twice: over every qualifying row of all three
   sets (`headline`) and over the report's rows before the mode filter (`set_headline`).

## The headline

The headline is always over **all three sets**. [`headline`](src:simruntime/flakiness.py#L464-L482)
treats each scenario (name and file) per sim mode, summed over sets and tests, as one unit, scored by its disagreement.
A unit needs 5 repeat sets to be scored and a mode 3 scored units to be ranked; the mode with the highest
mean score leads. The API returns it as `headline`, and the same function over the selected set and test
as `set_headline`, which the panel shows per sim mode in the set section (`disagree x%`).

[`headlineBullets`](src:frontend/src/flakinessHeadline.ts#L18-L29) renders it as at most three bullets,
each cut to 100 characters (`tests/flakinessHeadline.test.cjs` holds that cap):

- Nondeterministic logsims flip most: two runs on one image disagree 4.8% of the time
- Others: det. logsims 0.0% · nondet. object sims 1.1% · det. object sims 0.1%
- Mean of 256 scenarios with 5+ repeat sets; median 2.1%

## The panel

The Scenario cost tab's date range drives it; its cluster and cohort filters do not. Top to bottom: the
overall headline bullets (all sets; they do not change with the toggles); then **By request set**: set
chips, test selector and min-runs input, sim mode chips with scenario counts, and the two **cost tabs**
(each labelled with its cost, recovery hours and wasted runs for the selection). Everything below follows the selected tab
through [`bucketView`](src:frontend/src/flakinessBucket.ts#L29-L37): coverage, P / F / E bars for the
selection and its baseline with the tab's rate, cost and recovery hours, rate, cost and recovery (total and
mean per flipped set) by sim mode (baseline tick, error
share, and on the interface tab the rerun share, mean disagreement and a rerun note when 25%+ of a mode's
repeat sets are CI auto-retries), six tiles (scenarios, sets, flipped sets, wasted runs, estimated cost,
recovery time with mean and max per flipped set), the **top contributing scenarios** with a **Rank by**
toggle (Est. cost or Recovery time; bars scale to the chosen metric, labels show both; colored by mode), and
the counts table (scenario name with its file underneath, in red when another file shares the name; test,
mode, sets, flips, rate, baseline rate, wasted runs, cost, recovery total and mean / max,
disagreement, mean duration, capability / tag counts, History). The chart shows the file only for names
that more than one file uses. [`shortFile` and `sharedNames`](src:frontend/src/flakinessBucket.ts#L61-L71)
do the trimming and the duplicate check. The tab is sent as `bucket` and the
toggle as `rank`, so the table's top rows are the top of that kind and order.

## Example: Dec 3–9, 2026

Measured on `f5` (scenarios keyed by name and file, 48-hour request windows), default 100+ runs per
scenario. Overall headline: nondeterministic logsims lead, two runs on one image disagree 5.1% of the time
on average (256 scored scenarios); deterministic object sims 0.0% (695), nondeterministic object sims 0.5%
(41).

| Set | Mode | Scenarios | Flipped / repeat sets (rate) | With a rerun | Baseline flip |
| --- | --- | --- | --- | --- | --- |
| Commit suite, `commit_tests cmas_must_pass` | Logsim nondeterministic | 14 | 246 / 446 (55.2%) | 75% | 31.8% |
| Commit suite, `commit_tests cmas_must_pass` | Logsim deterministic | 6 | 0 / 54 | 13% | — |
| Commit suite, `commit_tests cmas_must_pass` | Object sim deterministic | 39 | 0 / 328 | 18% | 0% |
| Commit suite, `commit_tests cmas_must_pass` | Object sim nondeterministic | 7 | 2 / 72 (2.8%) | 22% | 1.6% |
| Adhoc | Logsim nondeterministic | 248 | 748 / 16,315 (4.6%) | 8% | 4.1% |
| Adhoc | Object sim deterministic | 710 | 1 / 27,155 (0.0%) | 2% | 0.0% |
| Adhoc | Object sim nondeterministic | 44 | 2 / 1,389 (0.1%) | 1% | 0.1% |

**What keying by file changed.** Before `f5`, runs were matched by name only, and 349 scheduled names
(1,501 adhoc) are used by more than one file (`construction_zone-highway-same_speed_adjacent_actor…` by 8).
Those runs were pooled into one set per image, so different scenarios "disagreed": scheduled deterministic
object sims showed 36 flips in 3,382 repeat sets by name, and 0 in 797 by name and file. The flip of a
deterministic sim is the tell; deterministic object sims are now flat in every set. The split also thins
scheduled assessments: a file runs about once per scheduled image, so only 6 of its scenarios (49 by name)
reach the default 100 runs a week. Lower **Min runs** to see the rest.

### Cost buckets, Dec 3–9, 2026

| Set | Fail → pass sets / repeat sets | Wasted fails | Interface cost | Error → pass sets / sets with 2+ passes or errors | Wasted errors | Orchestration cost (upper bound) |
| --- | --- | --- | --- | --- | --- | --- |
| Commit suite, `cmas_must_pass` | 248 / 900 | 255 | $12.20 | 2,107 / 5,238 | 2,323 | $78.41 |
| Scheduled (100+ runs) | 1 / 6 | 1 | $0.05 | 3 / 95 | 4 | $0.19 |
| Adhoc | 507 / 44,860 | 564 | $27.06 | 3,729 / 48,897 | 4,889 | $142.23 |

### Recovery time, Dec 3–9, 2026

Summed hours from the first bad run ending to the last pass ending, with mean and max per flipped set:

| Set | Interface (fail → pass) | Orchestration (error → pass) |
| --- | --- | --- |
| Commit suite, `cmas_must_pass` | 218 h · mean 53m · max 11.8h | 4,326 h · mean 2.1h · max 39.3h |
| Scheduled (100+ runs) | 3 h · one set | 8 h · mean 2.8h · max 7.4h |
| Adhoc | 8,902 h · mean 17.6h · max 107h | 41,289 h · mean 11.1h · max 107h |

With 48-hour windows, recoveries that came from a later request on the same image (CI retries after
midnight, assessments re-run the next day) now count, so recovery hours are several times the UTC-day
figures (adhoc interface mean was 4.3 h on day sets). A recovery can run past 48 hours: the window bounds
when the requests were made, not when their runs, including in-request reruns, finish.

## Questions that come up

**Why does the commit suite show ~170 scenarios when the suite has 68?** The commit-suite set holds several
CI tests (`customer_ci_requests.name`), and the chips count every scenario in all of them. Pick the test
(`commit_tests cmas_must_pass` is "the commit suite"); since `f5` a name in two files is also two scenarios.

**Does the headline follow the toggles?** No. The bullets at the top are always all three sets. The set,
test and mode toggles change everything under **By request set**, including the per-mode `disagree x%`.

**Most flips are errors. Is the orchestration tab the flakiness that matters?** It is most of the wasted
runs, but it measures the service, not the scenario: an error then a pass says the run did not finish, not
that the sim disagreed with itself. The interface tab and the headline are the sim's own nondeterminism.

**Why are commit-suite flip rates so high for nondeterministic logsims?** CI auto-retries. A second
verdict on a commit image almost always comes from a retry after a fail or an error (see the auto-retry
note), so the flip rate reads as "how often the retry passed". The With rerun column shows the share.

**Is the dollar figure what flakiness cost?** It is wasted runs × the median per-sim cost of the mode.
For errors it is an upper bound (errored runs often end early); for both it leaves out the time people and
pipelines waited, which is what recovery time measures.

**Why are recovery hours larger than the date range?** They are summed over flipped sets, which overlap.
Read them as total waiting, not wall-clock time.

**Why is adhoc recovery time a lower bound?** Adhoc re-runs often come days later, as new requests; one
created after the image's 48-hour window starts a new set, so that recovery is not counted (the audit above:
48 h holds 81–84% of adhoc flips but about a quarter of their recovery hours).

**Why did scheduled assessments lose most of their scenarios?** Many scheduled names are shared by several
files, and each file runs far less than the name did. They were never one scenario; see "What keying by
file changed" above and lower **Min runs**.

**Why do the last days of a range move after the fact?** Their windows are still open, and their requests
can still be running. The refresh re-samples them until they close.

## Reading the code

`flakiness.py` is pure apart from the SQL string and has its own tests (`tests/test_flakiness.py`).
`sampler.sample_flakiness` is the only writer, `app.scenario_flakiness` the only reader, and
`FlakinessPanel.tsx` renders the response as is: it computes nothing beyond bar widths and labels.
