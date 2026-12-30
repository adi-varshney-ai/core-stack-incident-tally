---
id: pr-identity
title: Attributing work to core-stack PRs
part: Data sources and queries
order: 60
tagline: A cost counts toward a PR only with an original CI link, a branch proven to be its head, or its commit.
summary: >
  CI requests identify their PR in different ways: a full GitHub URL, a branch name, a post-merge branch,
  or, in older samples, a bare number whose repository was discarded, and the commit their image was built
  from. The app never guesses. Each cost row
  is included, excluded or left pending, totals use included rows only, and PR authors come from GitHub,
  resolved in bulk each hour with a machine token and, for anything newer, per viewer through a Dana
  connector under a strict time budget.
key_files:
  - path: simruntime/repositories.py
    note: The allowlist, strict URL parsing, branch matching, fact identity and scope.
  - path: app.py
    note: _cost_scope turns a rollup row into included / excluded / pending with a reason.
  - path: simruntime/owners.py
    note: Bulk author resolution over GitHub GraphQL, stored in pr_owners.
  - path: simruntime/prsummary.py
    note: Per-viewer author and branch resolution through the Dana connector.
  - path: simruntime/commits.py
    note: The third proof, by commit, for runs whose branch has no PR; and the baseline.
  - path: frontend/src/components/PrOwner.tsx
    note: Lazy author lookups for rows near the viewport.
related: [commit-attribution, pr-cost, pr-wait, scenario-facts, read-path, frontend]
verified_commit: "4e7f9de218ba"
updated: 2026-12-06
---

## The idea

A wrong attribution is worse than a missing one: it moves dollars onto someone else's PR. So identity is
always `(repository, PR number)`, never a bare number, and there are only three kinds of proof:

1. **An original CI link.** The request's `Link to PR` is a GitHub PR URL in core-stack. CI wrote it at
   trigger time, so it needs no further check and no GitHub call.
2. **A verified branch.** The request has no link, but its CI branch equals the head branch of exactly one
   core-stack PR, as reported by GitHub.
3. **A verified commit.** The request has no link and GitHub reports no PR for its branch, but the commit
   its image was built from belongs to exactly one core-stack PR ([[commit-attribution]]). The fact keeps
   its empty CI link; the proof is recorded as `attribution: "commit"`. Such runs on a master commit, or on
   a PR's commit after that PR merged, are **baseline** instead: a separate tally, in no PR.

Everything else is **pending** (not yet proven either way) or **excluded** (proven to be outside
core-stack). Pending rows are listed but never enter totals, histograms, percentiles or the CSV.

## Parsing a link

[`parse_pr_url`](src:simruntime/repositories.py#L66-L74) accepts only `https://github.com/<owner>/<repo>/pull/<n>`,
optionally followed by `/files` or `/commits`, and only for repositories in the registry:

| Repository | Enabled |
| --- | --- |
| `AppliedNeuron/core-stack` | yes |
| `Ext-Applied-Frontier/frontier_scenarios_workspace` | no: kept so its links are recognized and excluded, not advertised |

A link to any other repository is **outside_repository**; anything that is not a GitHub PR URL is
**unsupported_ci_link**. Both are excluded without a GitHub request, and neither is ever reassigned to
core-stack.

## Branch matching

CI appends a synthetic `/trucking` to branch names. [`branches`](src:simruntime/repositories.py#L97-L101)
strips a leading `refs/heads/` and returns the branch with and without a terminal `/trucking`;
`branch_matches` is true when the two sides share any variant. `master/trucking` is special: it is the
post-merge master pipeline, kind `master`, included in scope but never counted as a PR.

## Legacy rows

Cost facts sampled before the repository was recorded (`p1` rows without `pr_repo`) hold a PR number and a
branch but no repository. [`fact_identity`](src:simruntime/repositories.py#L129-L146) gives them the key
`pr:unresolved:<number>:<first 16 hex of sha256(branch)>`, so two unrelated branches that happen to carry
the same number are not merged, and nothing is assumed about the repository. They stay pending until a
resample restores the original URL or the branch is verified.

## The scope decision

[`candidate_scope`](src:simruntime/repositories.py#L169-L184) decides what can be decided offline;
[`_cost_scope`](src:app.py#L270-L293) adds the GitHub evidence the app already has:

The decision, in order:

| Evidence | State | Reason shown in the breakdown |
| --- | --- | --- |
| CI link outside the registry, or unparseable, or a known repository other than core-stack | excluded | `outside_repository`, `unsupported_ci_link` |
| original core-stack CI link | included | `core_ci_link` |
| branch `master/trucking` | included (not a PR) | `post_merge` |
| GitHub says no core-stack PR has this head branch | excluded | `no_core_branch_match` |
| GitHub resolved the branch to exactly one core-stack PR | included, re-keyed to that PR | `verified_core_branch` |
| no link, branch has no PR, image commit belongs to one PR (re-keyed before the rollup) | included in that PR's row | `commit_match` |
| no link, branch has no PR, image commit is on master or its PR merged before the run | baseline tally, no row | none |
| anything else | pending | `branch_unresolved`, `missing_identity` |

The "GitHub says" rows use only answers already stored or cached: the materialized owners table first,
then the caller's own 15-minute cache. Listing thousands of cost rows never fans out to GitHub. The
response returns `prs` and `pending_prs` separately, a `totals_partial` flag, and the per-reason counts
the **Included, excluded, and pending breakdown** shows.

:::gotcha
The scope decision runs on rollup rows, after facts with the same identity key are merged. A PR whose
commit CI carried the link and whose adhoc runs did not has two keys, `pr:AppliedNeuron/core-stack:<n>`
and `branch:<branch>`, and so two rows: the linked one included at once, the branch-only one pending until
its branch is verified. Once verified, the branch row carries the PR's number, link and author, but it
stays a separate row. Wait time is measured per PR from the requests themselves, so both rows show the
same wait, and the p50/p99 tiles count the PR once ([[pr-wait]]).
:::

## Authors, in bulk

The **Owner** column is the GitHub PR author (`user.login`), never an assignee, committer or branch
prefix.^[`branch_owner_guess`, the part of the branch before the first `/`, is kept as a separate,
labelled field. CSV exports leave the owner blank rather than substituting it.] Asking GitHub once per
row per viewer would be slow and rate-limited, so the hourly refresh resolves authors for every stored
PR identity at once ([`owners.resolve`](src:simruntime/owners.py#L148-L232)):

- It collects core-stack PR numbers from CI-linked facts, and head branches of facts with no link.
- It builds GraphQL queries of at most **40 aliased fields** each:
  `p0: pullRequest(number: $p0) { number headRefName author { login } }` per number and
  `b0: pullRequests(first: 5, headRefName: $b0) { nodes { ... } }` per head ref. GitHub's
  `headRefName` filter is an exact match and CI's branch carries the synthetic `/trucking` suffix, so each
  CI branch is asked for both with and without it (`owners.head_refs`), in the same request. A branch is
  matched when its variants name exactly one PR; variants naming different PRs are ambiguous.^[Before
  this, only the CI name was asked, so every suffixed branch read as "no PR" and its unlinked runs were
  excluded from cost and wait as `no_core_branch_match`. Branches stored as "no PR" are re-asked every
  refresh, so the first refresh after the fix repairs them without a backfill.]
- A PR's author never changes, so resolved PRs are carried forward and not asked again. A branch that
  matched exactly one PR is carried forward too. A branch with no PR yet is stored as `null` and a branch
  with several matching PRs is left out; both are asked again every hour, because a PR may be opened later.
- It stops at its deadline (minute 19 of the refresh), keeps what it has, and reports itself incomplete so
  the next refresh continues.
- After the branches, it looks up the commits of runs whose branch it just proved has no PR, over REST,
  and stores the answers under `commits` ([[commit-attribution]]). A commit backlog does not make the map
  incomplete.

Each PR entry also stores what PR stacks are built from: state, base branch, the base it was opened
against and its native GitHub stack ([[pr-cost]]). Merged and closed PRs are carried forward; open PRs are
queried again every refresh.

The map replaces the `pr_owners` table in one transaction. This path needs a read-only GitHub machine
token (`SECRET_PR_SUMMARY_GITHUB_TOKEN`, `PR_SUMMARY_GITHUB_TOKEN`, or the org secret
`SECRET_GITHUB_NEURON_OPS_CORE_STACK`): GraphQL is not reachable through the per-viewer connector.
Without a token it does nothing, and only the per-viewer path below runs.

## Authors, per viewer

PRs newer than the last refresh are resolved as the viewer scrolls. `PrOwner` watches each row with an
`IntersectionObserver` (240 px margin), and a module-level queue keeps **two** lookups in flight in the
browser. Each calls `/api/prcost/resolve` or `/api/prcost/prs/<n>/author`, which calls GitHub through
Dana's connector proxy, forwarding the viewer's signed `X-User-Token`, so a viewer only sees what their
own GitHub grant can read.

On the server, [`author`](src:simruntime/prsummary.py#L173-L208) runs at most two lookups at once (a
semaphore; a third gets "busy, retry shortly"), and waits at most 2.8 seconds. For a branch-only row it
searches `pulls?state=all&head=<owner>:<branch>` for each branch variant and accepts the result only if
exactly one PR matches; a capped, partial or ambiguous search is an error, never a pick. Results are
cached for 15 minutes per caller (the cache key includes a hash of the viewer's token), and "no PR for this
branch" for 60 seconds. A failure shows as **Unknown / Retry**.

## Reading the code

`repositories.py` is short and pure: read it top to bottom. Then `_cost_scope` in `app.py` for how stored
and cached GitHub evidence upgrades a pending row. `owners.py` is the bulk path; `prsummary._resolve` and
`author` the per-viewer path.
