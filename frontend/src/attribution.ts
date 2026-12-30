import type { Attribution } from './types';

/** How a run was tied to a PR (prcost.attribution / commits.py); order is display order. */
export const ATTRIBUTION_LABELS: Record<Attribution, { label: string; meaning: string }> = {
  ci_link: { label: 'CI link', meaning: 'The CI request carried a Link to PR naming this PR.' },
  branch: { label: 'Branch match', meaning: 'No link; the CI branch is this PR\'s head branch (hourly owner job).' },
  commit: { label: 'Commit match', meaning: 'No link and the branch has no PR; the image was built from a commit of this PR.' },
  master: { label: 'Post-merge', meaning: 'master/trucking runs after merge.' },
  baseline: { label: 'Baseline', meaning: 'Runs outside any PR (no link, a branch with no PR) on a master commit, or on a PR commit after that PR merged; post-merge master CI is not baseline. Not PR cost.' },
};

/** repo_source values whose PR number is proven without a branch lookup (repositories.NUMBER_PROVEN_SOURCES):
 * the row's branch names no PR, so it must not be sent as a branch to resolve. */
export const numberProven = (repoSource?: string): boolean => repoSource === 'ci_link' || repoSource === 'commit_match';

export const ATTRIBUTION_ORDER: Attribution[] = ['ci_link', 'branch', 'commit', 'master', 'baseline'];
