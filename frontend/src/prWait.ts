import type { PrCostRow, PrWaitTime } from './types';

/** Same cohort as the p50/p99 tiles: one complete, non-ongoing observation per PR. */
export function waitHistogram(rows: PrCostRow[]) {
  const edges = [0, 900, 1800, 3600, 7200, 21600, 43200, 86400, 172800];
  const buckets = edges.map((lo, i) => ({
    lo, hi: edges[i + 1] ?? null, prs: 0, cost_usd: 0, wait_seconds: 0,
  }));
  const byPr = new Map<number, PrWaitTime | undefined>();
  for (const row of rows) {
    if (row.pr_kind === 'pr' && row.pr_repo === 'AppliedNeuron/core-stack'
        && row.repo_scope === 'included' && row.pr_number) {
      byPr.set(row.pr_number, row.wait_time);
    }
  }
  const excluded = { unknown: 0, incomplete: 0, ongoing: 0, no_requests: 0 };
  let included = 0;
  for (const wait of byPr.values()) {
    if (!wait || wait.seconds == null || !Number.isFinite(wait.seconds) || wait.seconds < 0) {
      excluded.unknown += 1;
    } else if (!wait.requests) {
      excluded.no_requests += 1;
    } else if (!wait.complete) {
      excluded.incomplete += 1;
    } else if (wait.provisional) {
      excluded.ongoing += 1;
    } else {
      const seconds = wait.seconds;
      const bucket = buckets.find((b) => b.hi == null || seconds < b.hi)!;
      bucket.prs += 1;
      bucket.wait_seconds += seconds;
      included += 1;
    }
  }
  return { buckets, included, excluded, total: byPr.size };
}

export function duration(seconds: number): string {
  const s = Math.floor(seconds);
  if (s < 60) return `${s}s`;
  const days = Math.floor(s / 86400), hours = Math.floor(s / 3600) % 24, mins = Math.floor(s / 60) % 60;
  return [days ? `${days}d` : '', hours ? `${hours}h` : '', mins ? `${mins}m` : ''].filter(Boolean).join(' ');
}

export function waitLabel(wait?: Pick<PrWaitTime, 'seconds' | 'complete' | 'provisional'>): string {
  if (wait?.seconds == null) return '—';
  return `${!wait.complete || wait.provisional ? '≥ ' : ''}${duration(wait.seconds)}`;
}

export const percentileLabel = (seconds?: number | null): string => seconds == null ? '—' : duration(seconds);

export function waitDescription(wait?: PrWaitTime): string {
  if (!wait) return 'Not sampled yet. Refresh or backfill ADP request timing.';
  if (!wait.clusters.length) return 'Wait time only covers Trucking OCI prod/staging. No OCI cluster selected.';
  return [
    'Union of ADP request submission-to-end intervals; overlaps count once across selected OCI clusters.',
    `${wait.requests} requests · ${wait.batches} batches · ${wait.in_progress} ongoing · ${wait.missing_timestamps} missing timestamps.`,
    !wait.coverage_complete ? 'Historical timing coverage is incomplete; known time is a lower bound.' : '',
    wait.sampled_at ? `As of ${wait.sampled_at} UTC.` : 'No timing sample yet.',
  ].filter(Boolean).join(' ');
}
