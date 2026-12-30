import type { PrKind } from './types';

export interface ScenarioParams {
  start: string; end: string; clusters: string[]; kinds: PrKind[]; program?: string; scenarioTag?: string;
}

export interface ScenarioRow {
  scenario_tags: string[]; tag_known_runs: number; tag_no_description_runs: number; tag_unknown_runs: number; history_url: string | null;
  scenario_ref: string; request_types: string[];
  ci_tests: { request_type: string; name: string }[];
  cluster: string; scenario_key: string; scenario_name: string; scenario_uri: string; sim_type: string;
  runs: number; days: number; classified_days: number; bad_days: number; classified_runs: number; other_count: number;
  pass_count: number; fail_count: number; error_count: number;
  cancelled_count: number; ongoing_count: number; ignored_count: number; unknown_count: number;
  pass_pct: number | null; fail_pct: number | null; error_pct: number | null; bad_pct: number | null;
  ci_names: string[]; consistently_bad: boolean;
  finished_runs: number; wall_samples: number; wall_days: number; wall_s_sum: number;
  wall_s_min: number | null; wall_s_max: number | null;
  avg_wall_s: number | null; avg_duration_s: number | null; duration_samples: number;
}

export interface ScenarioReport {
  most_failing: ScenarioRow[]; most_erroring: ScenarioRow[]; consistent: ScenarioRow[]; slowest: ScenarioRow[];
  summary: { scenarios: number; runs: number; classified_runs: number; other_runs: number;
    wall_samples: number; consistent_scenarios: number };
  coverage: { clusters: string[]; complete: boolean; sampled_at: string | null;
    sampled_days: number; expected_days: number };
  scope: { included_runs: number; excluded_runs: number; pending_runs: number;
    pr_scoped_runs: number; scheduled_runs: number; tag_filtered_runs: number };
  tags: { selected: string | null; available: string[]; available_count: number; limited: boolean;
    known_runs: number; no_description_runs: number; unknown_runs: number };
  thresholds: { min_runs: number; min_days: number; bad_pct: number; limit: number };
}

export interface ScenarioTimeline {
  scenario_ref: string; scenario_name: string; cluster: string;
  series: { bucket: string; covered: boolean; tag_unknown_runs: number; runs: number | null; classified_runs: number | null;
    other_count: number | null; pass_count: number | null; fail_count: number | null; error_count: number | null;
    pass_pct: number | null; fail_pct: number | null; error_pct: number | null }[];
  coverage: { complete: boolean; sampled_days: number; expected_days: number };
}

export type FlakinessSet = 'COMMIT_TEST' | 'SCHEDULED_ASSESSMENT' | 'ADHOC_ASSESSMENT';
export type SimMode = 'logsim_nondet' | 'logsim_det' | 'object_nondet' | 'object_det';
/** interface: fail -> pass flips on one image; orchestration: error -> pass flips. */
export type FlakinessBucket = 'interface' | 'orchestration';
/** How scenarios are ordered within a bucket: estimated wasted-run cost or summed recovery time. */
export type FlakinessRank = 'cost' | 'time';
/** Counts and rates of one scenario (or a total) in /api/scenario-flakiness (simruntime/flakiness.py). */
export interface FlakinessCounts {
  runs: number; classified_runs: number; pass_count: number; fail_count: number; error_count: number;
  pass_pct: number | null; fail_pct: number | null; error_pct: number | null;
  images: number; repeat_groups: number; repeat_runs: number; flaky_groups: number; flip_pct: number | null;
  disagree_sum: number; disagree_pct: number | null; verdicts_per_repeat: number | null;
  retry_groups: number; retry_pct: number | null;
  csv2_runs: number; csv2_pct: number | null; duration_n: number; mean_duration_s: number | null;
  tag_count?: number | null; capability_count?: number | null;
  fail_pass_groups: number; fail_pass_runs: number; interface_flip_pct: number | null; interface_usd: number;
  error_repeat_groups: number; error_pass_groups: number; error_pass_runs: number; orchestration_flip_pct: number | null;
  orchestration_usd: number;
  fail_recovery_n: number; fail_recovery_s: number; fail_recovery_mean_s: number | null; fail_recovery_max_s?: number | null;
  error_recovery_n: number; error_recovery_s: number; error_recovery_mean_s: number | null; error_recovery_max_s?: number | null;
}
export interface FlakinessRow extends FlakinessCounts {
  test_name: string; sim_mode: SimMode; scenario_name: string; scenario_uri: string; history_url: string | null; baseline: FlakinessCounts | null;
}
export interface FlakinessModeStats extends FlakinessCounts {
  scenario_count: number; rated_scenarios: number; flipping_scenarios: number;
  mean_disagree_pct: number | null; median_disagree_pct: number | null; mean_flip_pct: number | null;
}
export interface FlakinessHeadline {
  top_mode: SimMode | null; modes: Record<SimMode, FlakinessModeStats>; min_repeats: number;
  top_scenarios: { scenario_name: string; scenario_uri: string; disagree_pct: number; flip_pct: number; repeat_groups: number; flaky_groups: number; runs: number }[];
}
export interface FlakinessReport {
  cluster: string; start: string; end: string; set: FlakinessSet; test: string | null; mode: SimMode | null;
  min_runs: number; limit: number; version: string;
  bucket: FlakinessBucket; rank: FlakinessRank; buckets: Record<FlakinessBucket, string>; usd_per_sim: Record<SimMode, number>;
  set_labels: Record<string, string>; mode_labels: Record<SimMode, string>; sets: Record<FlakinessSet, number>;
  tests: { test_name: string; scenarios: number; runs: number }[];
  headline: FlakinessHeadline; set_headline: FlakinessHeadline;
  modes: Partial<Record<SimMode, { set: FlakinessCounts & { scenario_count: number }; baseline: FlakinessCounts & { scenario_count: number } }>>;
  summary: FlakinessCounts & { scenario_count: number; row_count: number; scenarios_with_repeats: number; flaky_scenarios: number;
    interface_scenarios: number; orchestration_scenarios: number };
  baseline_summary: FlakinessCounts & { scenario_count: number };
  scenarios: FlakinessRow[]; truncated: boolean;
  coverage: { sampled_days: number; expected_days: number; complete: boolean; missing_days: string[]; sampled_at: string | null };
  definition: Record<string, string>;
}
