import type { HistBucket, PrAuthor, PrCostResponse, PrCostRow } from './types';

export const CORE_REPO = 'AppliedNeuron/core-stack';

export function scopedCostRows(data: PrCostResponse, authors: Record<string, PrAuthor>) {
  const included = new Map<string, PrCostRow>();
  let excluded = data.scope?.excluded_rows ?? 0;
  let pending = 0;
  const serverVerified = new Set(data.prs.filter((r) => r.repo_scope === 'included'
    && (r.pr_repo === CORE_REPO || (r.pr_kind === 'master' && r.branch === 'master/trucking'))).map((r) => r.pr_key));
  for (const row of [...data.prs, ...(data.pending_prs ?? [])]) {
    const proof = authors[row.pr_key];
    if ((row.pr_repo && row.pr_repo !== CORE_REPO)
        || (proof?.owner_source === 'github' && proof.pr_repo !== CORE_REPO)) { excluded += 1; continue; }
    if (proof?.owner_source === 'excluded') { excluded += 1; continue; }
    if (proof?.owner_source === 'github' && proof.pr_repo === CORE_REPO && proof.pr_number) {
      included.set(row.pr_key, { ...row, owner: proof.owner, owner_source: 'github', owner_url: proof.owner_url,
        pr_repo: proof.pr_repo, pr_number: proof.pr_number, pr_url: proof.pr_url ?? null,
        repo_source: proof.repo_source ?? 'branch_match', repo_scope: 'included' });
    } else if (serverVerified.has(row.pr_key)) {
      included.set(row.pr_key, row);
    } else pending += 1;
  }
  return { rows: [...included.values()], pending, excluded };
}

export function costSummary(rows: PrCostRow[]): PrCostResponse['summary'] {
  const prs = rows.filter((r) => r.pr_kind === 'pr');
  const costs = prs.map((r) => r.cost_usd).sort((a, b) => a - b);
  const n = costs.length;
  const sims = prs.reduce((a, r) => a + r.n_sims, 0);
  const q = (p: number) => n ? costs[Math.min(n - 1, Math.floor(p * n))] : 0;
  return { prs: n, total_usd: costs.reduce((a, b) => a + b, 0),
    median_usd: n ? (costs[Math.floor((n - 1) / 2)] + costs[Math.floor(n / 2)]) / 2 : 0,
    p90_usd: q(0.9), p99_usd: q(0.99), max_usd: n ? costs[n - 1] : 0,
    total_sims: sims, mean_sims: n ? sims / n : 0 };
}

export function scopedHistogram(rows: PrCostRow[], template: HistBucket[], field: 'cost_usd' | 'n_sims'): HistBucket[] {
  const result = template.map((bucket) => ({ ...bucket, prs: 0, cost_usd: 0 }));
  for (const row of rows) {
    if (row.pr_kind !== 'pr') continue;
    const bucket = [...result].reverse().find((b) => row[field] >= b.lo);
    if (bucket) { bucket.prs += 1; bucket.cost_usd += row.cost_usd; }
  }
  return result;
}
