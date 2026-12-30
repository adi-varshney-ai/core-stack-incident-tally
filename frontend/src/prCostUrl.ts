import type { PrKind } from './types';

export type SortKey = 'cost_usd' | 'wait_seconds' | 'n_sims' | 'commits' | 'cost_per_sim_usd' | 'last_day';
export type HistMetric = 'n_sims' | 'cost_usd';

export type RangePreset = '1d' | '7d' | '30d' | 'all';
export type RangeMode = RangePreset | 'custom';
// 'all' is the server's range cap (app.MAX_RANGE_DAYS); stored history is shorter than that.
export const PRESET_DAYS: Record<RangePreset, number> = { '1d': 1, '7d': 7, '30d': 30, all: 400 };
export const PRESET_LABEL: Record<RangePreset, string> = { '1d': '1d', '7d': '7d', '30d': '30d', all: 'all stored' };

export const isoDate = (d: Date): string => d.toISOString().slice(0, 10);
export const daysAgo = (n: number): string => isoDate(new Date(Date.now() - n * 86400000));

/** The last n UTC days including today; the end date is exclusive. */
export function presetRange(p: RangePreset): { start: string; end: string } {
  return { start: daysAgo(PRESET_DAYS[p] - 1), end: daysAgo(-1) };
}

/** CI cohorts (row kinds) and their labels, shared by the PR cost and Scenario cost views. */
export const KINDS: PrKind[] = ['pr', 'master', 'branch'];
export const KIND_LABEL: Record<PrKind, string> = { pr: 'PRs', master: 'Master post-merge', branch: 'Other branches' };
export const DATE = /^\d{4}-\d{2}-\d{2}$/;

export const isPreset = (v: string | null): v is RangePreset => v != null && Object.prototype.hasOwnProperty.call(PRESET_DAYS, v);

export interface RangeView { range: RangeMode; start: string; end: string }

/** A preset is re-resolved against today; custom dates must be YYYY-MM-DD, else they take the default. */
export function readRange(q: URLSearchParams, defaults: RangeView): RangeView {
  const preset = q.get('range');
  if (isPreset(preset)) return { range: preset, ...presetRange(preset) };
  if (!q.has('start') && !q.has('end')) return { range: defaults.range, start: defaults.start, end: defaults.end };
  const date = (k: string, d: string) => { const v = q.get(k); return v && DATE.test(v) ? v : d; };
  return { range: 'custom', start: date('start', defaults.start), end: date('end', defaults.end) };
}

/** Writes only what differs from the default range, so default links stay short. */
export function writeRange(q: URLSearchParams, view: RangeView, defaultRange: RangeMode): void {
  if (view.range === 'custom') {
    q.set('start', view.start);
    q.set('end', view.end);
  } else if (view.range !== defaultRange) {
    q.set('range', view.range);
  }
}

/** A comma list; null when the parameter is absent (meaning "default"), [] when present but empty. */
export const readList = (q: URLSearchParams, k: string): string[] | null =>
  (q.has(k) ? q.get(k)!.split(',').filter(Boolean) : null);

export const readKinds = (q: URLSearchParams, defaults: PrKind[]): PrKind[] =>
  readList(q, 'kinds')?.filter((k): k is PrKind => (KINDS as string[]).includes(k)) ?? defaults;

export function writeKinds(q: URLSearchParams, kinds: PrKind[], defaults: PrKind[]): void {
  if (kinds.join(',') !== defaults.join(',')) q.set('kinds', kinds.join(','));
}

export interface PrCostView {
  /** A preset is re-resolved against today on every load; custom uses start and end as given. */
  range: RangeMode;
  start: string;
  end: string;
  kinds: PrKind[];
  /** Selected cluster keys; null means every available cluster. */
  clusters: string[] | null;
  sort: SortKey;
  histMetric: HistMetric;
  showAll: boolean;
  /** PR searched with "Find a PR" (number, #number or URL); empty when none. */
  pr: string;
  /** Show PR stacks instead of individual PRs. */
  stacks: boolean;
}

const SORTS: SortKey[] = ['cost_usd', 'wait_seconds', 'n_sims', 'commits', 'cost_per_sim_usd', 'last_day'];

/** Parse the PR cost view from the query string; anything missing or invalid takes its default. */
export function readPrCostView(search: string, defaults: PrCostView): PrCostView {
  const q = new URLSearchParams(search);
  const sort = q.get('sort');
  return {
    ...readRange(q, defaults),
    kinds: readKinds(q, defaults.kinds),
    clusters: readList(q, 'clusters'),
    sort: SORTS.includes(sort as SortKey) ? (sort as SortKey) : defaults.sort,
    histMetric: q.get('hist') === 'n_sims' ? 'n_sims' : defaults.histMetric,
    showAll: q.get('all') === '1',
    pr: q.get('pr') ?? '',
    stacks: q.get('stacks') === '1',
  };
}

/** Query string for a view, omitting values equal to their defaults so default links stay short. */
export function writePrCostView(view: PrCostView, defaults: PrCostView): string {
  const q = new URLSearchParams();
  writeRange(q, view, defaults.range);
  writeKinds(q, view.kinds, defaults.kinds);
  if (view.clusters) q.set('clusters', view.clusters.join(','));
  if (view.sort !== defaults.sort) q.set('sort', view.sort);
  if (view.histMetric !== defaults.histMetric) q.set('hist', view.histMetric);
  if (view.showAll) q.set('all', '1');
  if (view.pr) q.set('pr', view.pr);
  if (view.stacks) q.set('stacks', '1');
  return q.toString();
}
