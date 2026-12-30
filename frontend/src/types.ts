export type SimType = 'object_sim' | 'logsim';
export type Engine = 'csv1' | 'csv2';
export type Granularity = 'week' | 'day';
export type Source = 'stored' | 'live';

export interface Row {
  cluster: string;
  granularity: Granularity;
  bucket: string;
  population: string;
  sim_type: SimType;
  engine: Engine;
  method_version: string;
  n: number;
  ratio_p05: number | null;
  ratio_p50: number | null;
  ratio_p95: number | null;
  sim_s_p05: number | null;
  sim_s_p50: number | null;
  sim_s_p95: number | null;
  wall_s_p05: number | null;
  wall_s_p50: number | null;
  wall_s_p95: number | null;
  sampled_at?: string;
}

export interface ClusterInfo {
  key: string;
  label: string;
  host: string;
  program: string;
  populations: string[];
  predicates: Record<string, string>;
  default_population: string;
}

export interface ProgramInfo {
  key: string;
  label: string;
}

export interface ClustersResponse {
  clusters: ClusterInfo[];
  programs: ProgramInfo[];
  default: string;
  sim_types: SimType[];
  machine_credential: boolean;
  method_version: string;
}

export type InfoBlock = { p: string } | { ul: string[] } | { code: string } | { table: string[][] };

export interface InfoSection {
  title: string;
  blocks: InfoBlock[];
}

export interface Coverage {
  cluster: string;
  granularity: Granularity;
  method_version: string;
  first: string;
  last: string;
  buckets: number;
  last_sampled_at: string;
}

export interface SampleRun {
  id: string;
  kind: string;
  cluster: string;
  granularity: Granularity;
  start_bucket: string;
  end_bucket: string;
  method_version: string;
  rows_written: number;
  started_at: string;
  finished_at: string;
  error: string | null;
}

export interface TrendFilters {
  cluster: string;
  population: string;
  start: string;
  end: string;
  granularity: Granularity;
  source: Source;
  ciNameLike: string;
}

export type Metric = 'ratio_p50' | 'wall_s_p50' | 'sim_s_p50';

export const seriesLabel = (r: Row): string => `${r.engine} ${r.sim_type === 'object_sim' ? 'object sim' : 'logsim'}`;

export type PrKind = 'pr' | 'master' | 'branch';

export interface CostSlot {
  n_sims: number;
  wall_min: number;
  cost_usd: number;
}

export interface PrWaitTime {
  seconds: number | null;
  complete: boolean;
  coverage_complete: boolean;
  provisional: boolean;
  requests: number;
  batches: number;
  in_progress: number;
  missing_timestamps: number;
  sampled_at: string | null;
  clusters: string[];
}

export interface PrTimeline {
  scope: string;
  lifecycle: {
    opened_at: string | null; closed_at: string | null; merged_at: string | null;
    state: string | null; last_success_at: string | null;
  };
  range: { start: string | null; end: string | null };
  activity: { start_at: string; end_at: string; types: string[] }[];
  wait_time: PrWaitTime;
  outcome_time: { outcomes: string[]; seconds: number }[];
  active_at_close: number;
  started_after_close: number;
  post_close_seconds: number | null;
  batches: {
    cluster: string; request_id: string; batch_request_id: string | null;
    ci_name: string; request_type: string; commit_sha: string | null; branch: string | null;
    start_at: string | null; end_at: string | null; sampled_at: string | null;
    outcome: string; ongoing: boolean; timing_available: boolean;
    active_at_close: boolean; started_after_close: boolean; url: string | null;
  }[];
}

export interface PrCostRow {
  pr_key: string;
  pr_kind: PrKind;
  pr_number: number | null;
  pr_repo: string | null;
  pr_url: string | null;
  repo_source: string;
  source_pr_number: number | null;
  lookup_error: string | null;
  repo_scope?: 'included' | 'pending' | 'excluded';
  /** Set when the PR belongs to a stack of two or more PRs with stored cost. */
  stack?: { stack_id: string; source: 'github' | 'inferred'; position: number; size: number };
  branch: string;
  owner: string;
  owner_source: 'github' | 'github_pending' | 'branch_guess';
  owner_url: string | null;
  branch_owner_guess: string;
  first_day: string;
  last_day: string;
  commits: number;
  requests: number;
  n_sims: number;
  n_sims_no_wall: number;
  wall_min: number;
  cost_usd: number;
  wait_time?: PrWaitTime;
  cost_per_sim_usd: number;
  by_sim_type: Record<string, CostSlot>;
  by_cluster: Record<string, CostSlot>;
  by_ci_name: Record<string, CostSlot>;
  by_day: Record<string, CostSlot>;
  /** How the row's runs were tied to it: ci_link, commit (image commit, commits.py), master, branch. */
  by_attribution?: Partial<Record<Attribution, CostSlot>>;
}

export type Attribution = 'ci_link' | 'commit' | 'master' | 'branch' | 'baseline';

export interface AttributionTotal { n_sims: number; cost_usd: number; wall_min: number }

/** Runs outside any PR (no link, a branch with no PR) on a master commit, or on a PR's commit after that PR merged.
 * Post-merge master CI is not baseline. In no PR or stack cost. */
export interface BaselineTally {
  n_sims: number; n_sims_no_wall: number; wall_min: number; cost_usd: number; requests: number; commits: number;
  by_sim_type: Record<string, CostSlot>; by_day: Record<string, CostSlot>;
  wait_time: PrWaitTime;
}

export interface HistBucket {
  lo: number;
  hi: number | null;
  prs: number;
  cost_usd: number;
}

/** A PR stack: native GitHub stack, or PRs chained by base branch (simruntime/prstacks.py). */
export interface PrStackRow {
  stack_id: string; source: 'github' | 'inferred'; size: number; prs: number[]; prs_in_selection: number[];
  pr_urls: Record<string, string>;
  base_ref: string | null; owners: string[]; cost_usd: number; n_sims: number; wall_min: number;
  requests: number; commits: number; first_day: string; last_day: string; wait_time: PrWaitTime;
  by_pr: Record<string, { cost_usd: number; n_sims: number; wall_min: number }>;
}

export interface PrCostResponse {
  prs: PrCostRow[];
  pending_prs: PrCostRow[];
  stacks?: PrStackRow[];
  /** PRs the hourly owner check hasn't fetched stack metadata for yet: stacks may be incomplete. */
  stacks_scope?: { prs_without_meta: number; complete: boolean };
  scope: {
    repository: string;
    included_rows: number;
    excluded_rows: number;
    pending_rows: number;
    totals_partial: boolean;
    breakdown?: Record<'included' | 'excluded' | 'pending', Record<string, number>>;
  };
  summary: { prs: number; total_usd: number; median_usd: number; p90_usd: number; p99_usd: number; max_usd: number;
    total_sims: number; mean_sims: number };
  baseline?: BaselineTally;
  attribution?: Record<Attribution, AttributionTotal>;
  /** Sims whose image commit the hourly owner job has not looked up yet. */
  commit_backlog_sims?: number;
  wait_time?: {
    seconds: number | null; complete: boolean; provisional: boolean;
    prs_measured: number; prs_total: number; version: string;
    p50_seconds?: number | null; p99_seconds?: number | null;
    percentile_prs?: number; percentile_excluded_prs?: number;
    percentile_method?: string;
    coverage: { clusters: string[]; complete: boolean; sampled_at: string | null;
      sampled_days?: number; expected_days?: number };
  };
  histogram_n_sims: HistBucket[];
  histogram_cost_usd: HistBucket[];
  rates: { version: string; placeholder: boolean; source?: string; usd_per_sim?: Record<string, number>; usd_per_min: Record<string, number> };
  cost_model: {
    source: string;
    usd_per_node_hour: number;
    usd_per_pod_min: Record<string, number>;
    usd_per_finished_sim: Record<string, number>;
    not_finished_cost_share: number;
  };
  version: string;
}

export interface PrSummary {
  pr_number: number;
  pr_repo: string | null;
  pr_url: string | null;
  headline: string;
  wait_time?: PrWaitTime;
  timeline?: PrTimeline;
  changes: {
    title: string;
    head_sha?: string | null;
    author?: PrAuthor | null;
    classification: {
      labels: string[];
      complete: boolean;
      files_checked: number;
      patches_checked?: number;
      verdict?: string;
      evidence: { label: string; paths: string[]; count: number; file_kinds?: Record<string, number>;
        edits?: Record<string, number>; statuses?: Record<string, number> }[];
      method: string;
    };
    files_total: number | null;
    cached: boolean;
  };
  cost: {
    cost_usd: number;
    n_sims: number;
    commits: number;
    top_suites: { name: string; cost_usd: number; n_sims: number; commits: number }[];
    top_commits: { sha: string; cost_usd: number; n_sims: number }[];
    by_attribution?: Partial<Record<Attribution, CostSlot>>;
    caveat: string;
  };
  utility: {
    available: boolean;
    requests: number;
    outcomes: Record<string, number>;
    suites: { suite: string; requests: number; commits: number; same_commit_extra_requests: number; outcomes: Record<string, number> }[];
    by_attribution?: Partial<Record<Attribution, { requests: number; outcomes: Record<string, number> }>>;
    verdict: string;
    caveat: string;
    last_sampled_at: string | null;
  };
  selection: { start: string; end: string; clusters: string[] };
  gaps: string[];
  generated_at: string;
  elapsed_ms: number;
  mode: string;
}

export interface PrAuthor {
  pr_number?: number | null;
  pr_repo?: string | null;
  pr_url?: string | null;
  repo_source?: string;
  head_branch?: string | null;
  owner: string;
  owner_source: 'github' | 'unavailable' | 'excluded';
  owner_url: string | null;
  cached?: boolean;
  error?: string;
}

export interface RepositoryInfo {
  full_name: string;
  label: string;
  url: string;
  enabled: boolean;
}

export interface DashboardInfo {
  rates: PrCostResponse['rates'];
  cost_model: PrCostResponse['cost_model'];
  covered_repo: string;
  change_tags: { label: string; meaning: string }[];
  av_path_prefixes: Record<string, string>;
  repositories: RepositoryInfo[];
  clusters: { key: string; label: string; host: string; url: string; api_url: string; pr_cost: boolean }[];
  access: { github_connector: string; github_via_connector: boolean; github_mode: string; github_setup_url: string | null;
    app_settings_url: string; cluster_machine_credential_configured: boolean };
  metadata_cache_minutes: number;
  metadata_file_limit: number;
  summary_deadline_seconds: number;
}

/** GET /api/prcost/lookup: one core-stack PR's cost over its whole stored history. */
export interface PrLookupResult {
  pr: { repo: string; number: number; url: string; key: string;
    author: { owner: string; owner_source: string; owner_url?: string | null; head_branch?: string | null;
      source: 'materialized' | 'github'; error?: string } };
  found: boolean;
  cost: null | { first_day: string; last_day: string; commits: number; requests: number; n_sims: number;
    n_sims_no_wall: number; wall_min: number; cost_usd: number; cost_per_sim_usd: number;
    by_sim_type: Record<string, CostSlot>; by_cluster: Record<string, CostSlot>;
    by_ci_name: Record<string, CostSlot>; by_day: Record<string, CostSlot>;
    by_attribution?: Partial<Record<Attribution, CostSlot>> };
  wait_time: PrWaitTime;
  evidence: { ci_link: number; branch_match: number; commit_match?: number; excluded: number; unverified: number;
    owners_resolved: boolean };
  summary_range: { start: string; end: string };
  freshness: { last_sampled_at: string | null; refresh_window_days: number; still_changing: boolean;
    first_stored_day: string | null; may_predate_history: boolean };
  clusters: string[];
}

/** Executions with both a start and an end, including workers waiting on external results. */
export type ThroughputOutcome = 'finished' | 'error' | 'timeout' | 'cancelled' | 'external';
export type ThroughputSimType = 'object_sim' | 'logsim' | 'other';
export interface ThroughputHour {
  hour: string;
  n: number;
  /** Simulated hours of finished sims that ended in the hour. */
  sim_hours: number;
  /** The hour was still in progress when last sampled. */
  provisional: boolean;
  by_queue: Record<string, number>;
  by_outcome: Record<ThroughputOutcome, number>;
  by_sim_type: Record<ThroughputSimType, number>;
  sim_hours_by_sim_type: Record<ThroughputSimType, number>;
}
interface HourlyPeak {
  peak_per_hour: number | null; peak_hour: string | null;
}
export interface ThroughputSummary extends HourlyPeak {
  hours: number; total: number; mean_per_hour: number | null; p50_per_hour: number | null;
  p10_per_hour: number | null; finished?: number;
}
export interface Capacity extends HourlyPeak {
  max_load_level: number | null; max_load_hours: number | null;
}
export interface ThroughputResponse {
  cluster: string; start: string; end: string; version: string;
  hours: ThroughputHour[];
  summary: ThroughputSummary & Capacity;
  queue_capacity: Record<string, Capacity>;
  summary_sim_hours: ThroughputSummary;
  coverage: { sampled_days: number; expected_days: number; missing_days: string[]; sampled_at: string | null };
  definition: Record<string, unknown>;
}
export type CiTimeSet = 'commit' | 'eval' | 'scheduled';
export interface CiTimeMetrics {
  n: number;
  p50: number | null;
  p95: number | null;
  p99: number | null;
}
export interface CiTimeSeries {
  overall: CiTimeMetrics;
  daily: (CiTimeMetrics & { day: string })[];
}
export interface CiTimeSnapshot {
  start: string;
  end: string;
  sampled_at: string;
  sets: Record<CiTimeSet, { all: CiTimeSeries; tests: (CiTimeSeries & { name: string })[] }>;
}
