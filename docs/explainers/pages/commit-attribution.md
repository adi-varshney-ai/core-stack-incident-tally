---
id: commit-attribution
title: Commit-backed attribution and the baseline
part: Data sources and queries
order: 65
tagline: Unlinked runs on a branch with no PR are tied to a PR by the commit their image was built from.
summary: >
  Adhoc evals are often triggered from a branch that is not a core-stack PR head, such as a
  scenarios-workspace branch or a scratch branch, on an image built from a PR's commit. Those runs carry
  no PR link and their branch matches no PR, so before this they were excluded. The hourly owner job now
  asks GitHub which PR each such commit belongs to. Runs on a PR's commit count toward that PR as
  commit matches. Runs on a master commit, or on a PR's commit after it merged, are baseline: typically
  the "before" arm of an A/B eval, shown as their own tally and kept out of every PR and stack total.
key_files:
  - path: simruntime/commits.py
    note: The rules, the GitHub lookups, the read-time proof and the re-keying of facts.
  - path: simruntime/prcost.py
    note: commit_sha_sql reads the image tag; merge, source and attribution.
  - path: simruntime/owners.py
    note: resolve runs the commit lookups after the branch lookups, inside the owner deadline.
  - path: app.py
    note: _cost_rows applies the proof; _baseline builds the baseline tally.
  - path: frontend/src/attribution.ts
    note: Labels and meanings of the five attributions shown in the UI.
related: [pr-identity, pr-cost, pr-wait, materialization, frontend]
verified_commit: "4e7f9de218ba"
updated: 2026-12-06
---

## The idea

A run's PR is proven by its CI link or by its branch ([[pr-identity]]). Both fail for a common
pattern: an engineer builds an image from their PR's commit and runs a large adhoc A/B eval from a
scenarios-workspace branch. The CI request has no `Link to PR`, and its `branch_name` exists only in
`frontier_scenarios_workspace`, so GitHub reports no core-stack PR for it and the run is excluded as
`no_core_branch_match`. In one week of December 2026 that dropped about $35 of a single stack's
x100 evals.

The trigger command still names the image: `--image_tag trucking-<sha>` or `trucking-master-<sha>`.
That SHA is a core-stack commit, and GitHub can say which PRs contain it. That gives a third proof,
weaker than the other two and used only when they have both failed.

```flow
f[Fact or CI request] -> l[Link to PR?]
l -> ci[CI link](pr-identity) : yes
l -> b[Branch is one PR's head?] : no
b -> bm[Branch match](pr-identity) : yes
b -> c[Branch has no PR. Commit known?] : no PR
c -> cm[Commit match: PR's row] : PR
c -> bl[Baseline tally] : master / merged
c -> p[Pending or excluded, as before] : unknown
```

## Reading the commit

The cost facts and the CI-request query read the commit with
[`commit_sha_sql`](src:simruntime/prcost.py#L86-L93): the trigger's `commit_sha` if it has one, else
`'img:'` followed by the last 40 characters of the `-image_tag` value.^[The ADP gateway refuses
`regexp_extract` and reads `--` inside a string literal as the start of a comment, so the query uses
`split_part` on `'-image_tag '` (one dash) and keeps the tail. Both were found by running the query.]
[`sha`](src:simruntime/prcost.py#L96-L103) keeps that tail only if it is a full 40-character hex SHA, so
tags such as `trucking-latest` store an empty commit, as before. Because several non-SHA tags can
normalize to the same empty commit, [`merge`](src:simruntime/prcost.py#L187-L198) sums rows that end up
with the same fact key instead of letting the upsert keep only the last one.

On December 1, 2026 this filled the commit of all 11 x100 requests and left 48 of 1,447 fact rows
without one. The change keeps `PRCOST_VERSION` at `p1`; stored history gains commits when it is
re-sampled (`POST /tasks/backfill` with `prcost` and `prutility`).

## Which runs are eligible

[`eligible`](src:simruntime/commits.py#L67-L72) is deliberately narrow. A fact or request qualifies only
if all of these hold:

- it has **no `Link to PR`** at all: an explicit link, even one to another repository, is never overridden;
- it is not a post-merge, candidate or release run (branch `master...`, `main`, `trucking/candidate/...`,
  `trucking/dev/candidate/...`, `release/...`; the release prefixes are `repositories.RELEASE_BRANCH`,
  shared with PR stacks' `INTEGRATION_BRANCH`);
- its commit is a full SHA;
- its branch is empty, or the owner job has **proven the branch has no core-stack PR** (stored `null`).
  A branch matched to a PR keeps that proof, and a branch not looked up yet or shared by several PRs
  waits.

## Asking GitHub

The hourly refresh runs [`commits.resolve`](src:simruntime/commits.py#L194-L225) from
[`owners.resolve`](src:simruntime/owners.py#L148-L232), after the PR and branch lookups (eligibility
needs the branch answers) and before the stack-metadata refresh. For each eligible commit,
[`resolve_one`](src:simruntime/commits.py#L171-L183) makes at most two REST calls with the machine token:

1. `GET compare/master...<sha>`. If the commit is **behind or identical to master**, it is a master
   commit: **baseline**, reason `on_master`. core-stack allows only squash and rebase merges, so a PR's
   own commits never reach master under their SHA; only master commits do. A 404 or 422 means GitHub
   does not have the commit (a local, never-pushed build): `none`, `unknown_commit`.
2. `GET commits/<sha>/pulls`, the PRs containing the commit, open, closed or merged. Then
   [`_pick`](src:simruntime/commits.py#L157-L168):
   - exactly one PR has the commit as its **head**: that PR (`pr_head`);
   - otherwise PRs into `trucking/candidate/...`, `trucking/dev/candidate/...` or `release/...` are
     dropped as cherry-picks, and of the rest the single PR whose base branch is not another
     candidate's head is chosen (`lowest_pr_containing`). In a stack, GitHub returns the PR that
     added the commit and every PR above it; this picks the lowest one, the PR whose own commits include it;
   - several unrelated PRs, or none: `none` (`ambiguous`, `no_pr`), and the run stays unattributed.

The answer is stored in the owners map under `commits`, with the PR's number, author, head branch and
`merged_at`, the CI branches the commit was seen on, and when it was checked. PR and baseline answers
are final. A `none` is asked again once a day for 14 days from its first check, because PRs are often
opened after their first adhoc evals ([`due`](src:simruntime/commits.py#L137-L144)). Newest runs go
first, four lookups run at once, and a failed lookup (a GitHub 502, say) is skipped and retried next
hour instead of failing the refresh. The owner job returns `commit_lookups` (attempted, failed, first
error, still pending); when every attempted lookup failed, which points at the token or a GitHub outage,
the refresh records an error on the PR cost dashboard.

:::gotcha
`commits/<sha>/pulls` is slow on core-stack: about one to one and a half seconds per call, and batching
the GraphQL equivalent (`associatedPullRequests`) does not help: 10 commits per request took 9.7 seconds
and 20 or 50 returned HTTP 502. The REST calls run four at a time inside the owner deadline (minute 19
of the refresh). About 850 eligible commits appear in 30 days, and 70 at most in one day, so the first
fill takes a few hourly refreshes. A backlog is reported (`commit_backlog_sims` on the PR cost API: sims
whose commit has not been looked up yet), not treated as an incomplete owner map.
:::

## Proof at read time

[`proof`](src:simruntime/commits.py#L75-L89) turns a stored answer into a decision for one fact or
request:

| Stored answer | Run's day | Result |
| --- | --- | --- |
| `pr`, PR not merged, or merged on or after the run's day | any | the PR, attribution `commit` |
| `pr`, PR merged on an earlier UTC day | after the merge day | baseline, `pr_merged_before_run` |
| `baseline` | any | baseline, `on_master` |
| `none` or not looked up yet | any | unchanged: pending or excluded as before |

The merge time is read from the PR's own entry in the owners map (`meta.merged_at`, from GraphQL
`mergedAt`), which the owner job re-queries every hour while the PR is open. The copy stored with the
commit is only a fallback, so a commit first resolved while its PR was open still turns into baseline
for runs after the PR merges.

[`apply`](src:simruntime/commits.py#L92-L108) runs in `_cost_rows`, so every cost read (the table,
stacks, facts, a PR's summary) sees the same result. A commit-proven fact gets that PR's number,
repository and key, `pr:AppliedNeuron/core-stack:<n>`, and `attribution: "commit"`, so it joins the PR's
row and stack. Its `pr_url` stays the original, empty CI link and its stored key is kept as
`source_pr_key`: `repositories.ci_linked` is false for it, `fact_identity` and `candidate_scope` read
the attribution instead, and `/api/prcost/facts` shows it as a commit match, never as a CI link. A
baseline fact gets kind `baseline`. Wait time and outcomes use the same proof: `prwait.identity` returns the PR, and
`group_requests` collects baseline requests under their own key ([[pr-wait]]). The PR lookup counts
`commit_match` sims and reads facts on the commit's CI branches too ([[pr-cost#one-pr-s-current-cost]]).

## How it shows

- **Rows.** A row whose runs were all tied by commit has `repo_source: "commit_match"` and scope reason
  `commit_match`. Any row with commit-matched sims shows a **commit** badge, and its detail splits cost
  by attribution. `by_attribution` on every row splits sims, wall minutes and dollars into `ci_link`,
  `branch`, `commit` and `master`.
- **Baseline tally.** Post-merge CI on `master/trucking` is never eligible, so it stays in the
  post-merge row; the baseline is runs triggered outside any PR on master or merged commits.
  `/api/prcost/prs` returns `baseline`, a separate tally of sims, wall minutes,
  estimated cost, CI requests, commits and wait time. Wait is the union of the baseline requests'
  lifetimes on Trucking OCI prod and staging, so overlapping baseline runs count once. It is in no PR,
  stack, tile, histogram or percentile. `attribution` totals the included cost by attribution, with
  the baseline alongside.
- **Cost & utility summary.** The summary splits sims and cost by attribution, and the eval outcomes
  of the PR's CI requests the same way: requests tied by link, by branch and by commit
  (`cost.by_attribution`, `utility.by_attribution`).

## Reading the code

`commits.py` holds the whole feature: rules on top, then `proof` and `apply` for reads, then the lookups.
`owners.resolve` shows where the lookups run. In `app.py`, `_cost_rows` and `_baseline`, and the
`commit` branch of `pr_summary` for the outcomes.
