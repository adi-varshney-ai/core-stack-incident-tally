import { ApiError, prCostQuery } from './api';
import type { FlakinessReport, ScenarioParams, ScenarioReport, ScenarioTimeline } from './scenarioTypes';

/** The PR cost query (dates, clusters, cohorts, program) plus the exact scenario tag. */
export function scenarioQuery(params: ScenarioParams): string {
  const query = new URLSearchParams(prCostQuery(params));
  if (params.scenarioTag) query.set('scenario_tag', params.scenarioTag);
  return query.toString();
}

export async function fetchScenarios(query: string, signal: AbortSignal): Promise<ScenarioReport> {
  const response = await fetch(`/api/scenarios?${query}`, { signal });
  let data;
  try { data = await response.json(); }
  catch { throw new ApiError(response.status, 'Scenario data was not returned as JSON. Reload or retry.'); }
  if (!response.ok) throw new ApiError(response.status, data?.error ?? `HTTP ${response.status}`);
  if (!data || !data.coverage || !data.summary || !data.thresholds || !data.scope
      || !['most_failing', 'most_erroring', 'consistent', 'slowest'].every(k => Array.isArray(data[k]))) {
    throw new ApiError(response.status, 'Scenario response is incomplete. Retry after the deployment finishes.');
  }
  return data as ScenarioReport;
}

export async function fetchScenarioTimeline(query: string, signal: AbortSignal): Promise<ScenarioTimeline> {
  const response = await fetch(`/api/scenarios/timeline?${query}`, { signal });
  let data;
  try { data = await response.json(); }
  catch { throw new ApiError(response.status, 'Timeline was not returned as JSON. Retry.'); }
  if (!response.ok) throw new ApiError(response.status, data?.error ?? `HTTP ${response.status}`);
  if (!data || !Array.isArray(data.series) || !data.coverage) {
    throw new ApiError(response.status, 'Scenario timeline is incomplete. Retry.');
  }
  return data as ScenarioTimeline;
}

export async function fetchFlakiness(params: { start: string; end: string; set: string; minRuns: number; test?: string | null; mode?: string | null;
  bucket?: string; rank?: string },
  signal: AbortSignal): Promise<FlakinessReport> {
  const query = new URLSearchParams({ start: params.start, end: params.end, set: params.set, min_runs: String(params.minRuns) });
  if (params.test != null) query.set('test', params.test);
  if (params.mode) query.set('mode', params.mode);
  if (params.bucket) query.set('bucket', params.bucket);
  if (params.rank) query.set('rank', params.rank);
  const response = await fetch(`/api/scenario-flakiness?${query}`, { signal });
  let data;
  try { data = await response.json(); }
  catch { throw new ApiError(response.status, 'Flakiness data was not returned as JSON. Retry.'); }
  if (!response.ok) throw new ApiError(response.status, data?.error ?? `HTTP ${response.status}`);
  if (!data || !Array.isArray(data.scenarios) || !data.summary || !data.baseline_summary || !data.coverage || !data.headline || !data.set_headline || !Array.isArray(data.tests)
      || !data.buckets || !data.bucket) {
    throw new ApiError(response.status, 'Flakiness response is incomplete. Retry after the deployment finishes.');
  }
  return data as FlakinessReport;
}
