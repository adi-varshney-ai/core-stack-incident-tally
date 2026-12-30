import type { QueueData } from './queue';
import type { ClustersResponse, Coverage, DashboardInfo, Granularity, InfoSection, PrAuthor, PrCostResponse, PrCostRow, PrLookupResult, PrSummary, RepositoryInfo, Row, SampleRun, ThroughputResponse } from './types';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function get<T>(path: string): Promise<T> {
  const resp = await fetch(path);
  const body = (await resp.json().catch(() => ({}))) as { error?: string } & T;
  if (!resp.ok) throw new ApiError(resp.status, body.error ?? `HTTP ${resp.status}`);
  return body;
}

export const fetchGitSha = (): Promise<{ git_sha: string }> => get('/api/health');
export const fetchCiTime = () => get<{ snapshot: import('./types').CiTimeSnapshot | null }>('/api/ci-time');
export const fetchClusters = (): Promise<ClustersResponse> => get('/api/clusters');
export const fetchMethod = (): Promise<{ sections: InfoSection[]; version: string }> => get('/api/method');
export const fetchCoverage = (): Promise<{ coverage: Coverage[]; runs: SampleRun[] }> => get('/api/samples/coverage');
export async function fetchThroughput(start: string, end: string): Promise<ThroughputResponse> {
  const data = await get<ThroughputResponse>(`/api/throughput?cluster=frontier_oci&start=${start}&end=${end}`);
  if (!Array.isArray(data.hours) || !data.summary || !data.queue_capacity) throw new Error('Throughput data unavailable. Reload to retry.');
  return data;
}
export async function fetchQueue(): Promise<QueueData> {
  const data = await get<QueueData>('/api/queue');
  if (!Array.isArray(data.points) || !data.hourly || data.snapshot === undefined) throw new Error('Queue data unavailable. Reload to retry.');
  return data;
}

export interface RangeParams {
  start: string;
  end: string;
  granularity: Granularity;
}

export function fetchSamples(clusters: string[], p: RangeParams, populations?: string[]): Promise<{ rows: Row[] }> {
  const q = new URLSearchParams({ clusters: clusters.join(','), ...p });
  if (populations?.length) q.set('populations', populations.join(','));
  return get(`/api/samples?${q}`);
}

export async function refreshSamples(cluster: string, p: RangeParams, token: string): Promise<{ rows: Row[] }> {
  const headers: Record<string, string> = {};
  if (token) headers['X-Cluster-Token'] = token;
  const response = await fetch(`/api/samples/refresh?${new URLSearchParams({ cluster, ...p })}`, { method: 'POST', headers });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(response.status, body.error ?? `HTTP ${response.status}`);
  return body;
}

export interface LiveParams extends RangeParams {
  cluster: string;
  populations?: string[];
  pooled?: boolean;
  ciNameLike?: string;
  refresh?: boolean;
}

export function fetchLive(p: LiveParams): Promise<{ rows: Row[]; fetched_at: number }> {
  const q = new URLSearchParams({ cluster: p.cluster, start: p.start, end: p.end, granularity: p.granularity });
  if (p.populations?.length) q.set('populations', p.populations.join(','));
  if (p.pooled) q.set('pooled', '1');
  if (p.ciNameLike) q.set('ci_name_like', p.ciNameLike);
  if (p.refresh) q.set('refresh', '1');
  return get(`/api/live?${q}`);
}

export function toCsv(rows: Row[]): string {
  if (!rows.length) return '';
  const cols = Object.keys(rows[0]);
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  return [cols.join(','), ...rows.map((r) => cols.map((c) => esc((r as unknown as Record<string, unknown>)[c])).join(','))].join('\n');
}

export interface PrCostParams {
  start: string;
  end: string;
  clusters: string[];
  kinds: string[];
  program?: string;
}

export function prCostQuery(p: PrCostParams): string {
  const q = new URLSearchParams({ start: p.start, end: p.end, clusters: p.clusters.join(','), kinds: p.kinds.join(',') });
  if (p.program && p.program !== 'all') q.set('program', p.program);
  return q.toString();
}

export const fetchPrCost = (p: PrCostParams): Promise<PrCostResponse> => get(`/api/prcost/prs?${prCostQuery(p)}`);

/** Current cost of one core-stack PR (number, #number or URL) over its whole stored history. */
export async function fetchPrLookup(pr: string, program: string, signal: AbortSignal): Promise<PrLookupResult> {
  const q = new URLSearchParams({ pr });
  if (program !== 'all') q.set('program', program);
  const response = await fetch(`/api/prcost/lookup?${q}`, { signal });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(response.status, body.error ?? `HTTP ${response.status}`);
  return body as PrLookupResult;
}

export async function fetchPrSummary(number: number, query: string, signal: AbortSignal): Promise<PrSummary> {
  const response = await fetch(`/api/prcost/prs/${number}/summary?${query}`, { signal });
  const body = await response.json();
  if (!response.ok) throw new ApiError(response.status, body.error ?? `HTTP ${response.status}`);
  return body as PrSummary;
}

export async function fetchPrAuthor(row: Pick<PrCostRow, 'pr_number' | 'pr_repo' | 'branch'>, signal: AbortSignal): Promise<PrAuthor> {
  const query = new URLSearchParams();
  if (row.pr_number) query.set('number', String(row.pr_number));
  if (row.pr_repo) query.set('repo', row.pr_repo);
  if (row.branch) query.set('branch', row.branch);
  const response = await fetch(`/api/prcost/resolve?${query}`, { signal });
  const body = await response.json();
  if (!response.ok) throw new ApiError(response.status, body.error ?? `HTTP ${response.status}`);
  return body as PrAuthor;
}

export const fetchRepositories = (): Promise<{ repositories: RepositoryInfo[] }> => get('/api/repositories');

export async function fetchDashboardInfo(signal: AbortSignal): Promise<DashboardInfo> {
  const response = await fetch('/api/dashboard-info', { signal });
  if (!response.ok) throw new ApiError(response.status, 'Could not load dashboard configuration.');
  return response.json() as Promise<DashboardInfo>;
}

export interface MaterializationStatus {
  cadence_seconds: number;
  running: boolean;
  window: { start: string; end: string };
  dashboards: {
    dashboard: string;
    refreshed_at?: string | null;
    last_run: { elapsed_ms: number | null; error: string | null; finished_at: string | null } | null;
  }[];
}

export const fetchMaterialization = (): Promise<MaterializationStatus> => get('/api/materialization');

/** Re-sample trend and PR cost, or (dashboard "scenarios") the scenario facts, which refresh separately. */
export async function refreshDashboards(dashboard?: 'scenarios'): Promise<void> {
  const response = await fetch(`/api/materialization/refresh${dashboard ? `?dashboard=${dashboard}` : ''}`, { method: 'POST' });
  const body = await response.json();
  if (!response.ok) throw new ApiError(response.status, body.error ??
    'Some dashboards failed to refresh. Stored data is unchanged for the failed parts; see status below.');
}

export const fetchSimulationCounts = (range: string) =>
  get<import('./simulationCounts').CountsResponse>(`/api/simulation-counts?range=${encodeURIComponent(range)}`);
