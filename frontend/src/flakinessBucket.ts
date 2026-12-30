import type { FlakinessBucket, FlakinessCounts } from './scenarioTypes';

// The two flakiness cost buckets of FlakinessPanel (simruntime/flakiness.py BUCKETS). Each is a transition
// to a pass on one image: interface = a fail then a pass (the sim / scenario interface flaked), orchestration
// = an error then a pass (the service flaked). Kept pure so tests/flakinessBucket.test.cjs can check it.
export const BUCKET_TABS: { key: FlakinessBucket; title: string; flip: string }[] = [
  { key: 'interface', title: 'Sim interface flakiness cost', flip: 'fail → pass' },
  { key: 'orchestration', title: 'Sim orchestration flakiness cost', flip: 'error → pass' },
];

export interface BucketView {
  /** Sets that could flip this way: 2+ passes/fails (interface) or 2+ passes/errors (orchestration). */
  sets: number;
  /** Of those, sets where a fail (or error) came before a pass on the same image. */
  flips: number;
  /** Fails (or errors) before the set's last pass: runs the flake wasted. */
  wasted: number;
  rate: number | null;
  usd: number;
  /** Per flipped set: first fail (or error) before the last pass ended -> last pass ended, in seconds. */
  recoveryS: number;
  recoveryN: number;
  recoveryMean: number | null;
  recoveryMax: number | null;
  /** "fails" or "errors" */
  noun: string;
}

export function bucketView(c: FlakinessCounts, b: FlakinessBucket): BucketView {
  return b === 'interface'
    ? { sets: c.repeat_groups, flips: c.fail_pass_groups, wasted: c.fail_pass_runs, rate: c.interface_flip_pct, usd: c.interface_usd,
      recoveryS: c.fail_recovery_s, recoveryN: c.fail_recovery_n, recoveryMean: c.fail_recovery_mean_s,
      recoveryMax: c.fail_recovery_max_s ?? null, noun: 'fails' }
    : { sets: c.error_repeat_groups, flips: c.error_pass_groups, wasted: c.error_pass_runs, rate: c.orchestration_flip_pct, usd: c.orchestration_usd,
      recoveryS: c.error_recovery_s, recoveryN: c.error_recovery_n, recoveryMean: c.error_recovery_mean_s,
      recoveryMax: c.error_recovery_max_s ?? null, noun: 'errors' };
}

/** A duration in seconds: "45s", "12m", "3.4h", "2.1d". */
export function duration(s: number | null | undefined): string {
  if (s == null || !Number.isFinite(s)) return '—';
  if (s < 60) return `${Math.round(s)}s`;
  if (s < 3600) return `${Math.round(s / 60)}m`;
  if (s < 86400) return `${(s / 3600).toFixed(1)}h`;
  return `${(s / 86400).toFixed(1)}d`;
}

/** Summed recovery time in hours, for totals: "1,234 h", "3.4 h". */
export function hours(s: number | null | undefined): string {
  if (s == null || !Number.isFinite(s)) return '—';
  const h = s / 3600;
  return h >= 100 ? `${Math.round(h).toLocaleString('en-US')} h` : `${h.toFixed(1)} h`;
}

/** Dollars, whole above $100, cents below. */
export function usd(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return '—';
  return v >= 100 ? `$${Math.round(v).toLocaleString('en-US')}` : `$${v.toFixed(2)}`;
}

/** A scenario file for display: "scenario://workspace/a/b/c.scn.yaml" -> "a/b/c.scn.yaml"; "" when unknown. */
export function shortFile(uri: string | null | undefined): string {
  return (uri ?? '').replace(/^[a-z0-9+.-]+:\/\//i, '').replace(/^workspace\//, '');
}

/** Names that appear with more than one scenario file in `rows` (so the file has to be shown to tell them apart). */
export function sharedNames(rows: { scenario_name: string; scenario_uri: string }[]): Set<string> {
  const files = new Map<string, Set<string>>();
  for (const r of rows) files.set(r.scenario_name, (files.get(r.scenario_name) ?? new Set()).add(r.scenario_uri));
  return new Set([...files].filter(([, f]) => f.size > 1).map(([k]) => k));
}
