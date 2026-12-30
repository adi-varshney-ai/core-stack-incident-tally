import { KINDS, presetRange, readKinds, readList, readRange, writeKinds, writeRange, type RangeMode } from './prCostUrl';
import type { PrKind } from './types';

// The Scenario cost tab's view in the query string. Range, cluster and cohort encoding is shared
// with the PR cost view (prCostUrl.ts); this view adds the exact scenario tag and flakiness lookup.
export interface ScenarioView {
  range: RangeMode; start: string; end: string; clusters: string[] | null; kinds: PrKind[]; scenarioTag: string; lookup: string;
}
export function defaultScenarioView(): ScenarioView {
  return { range: '7d', ...presetRange('7d'), clusters: null, kinds: [...KINDS], scenarioTag: '', lookup: '' };
}
export function readScenarioView(search: string): ScenarioView {
  const defaults = defaultScenarioView(), q = new URLSearchParams(search);
  return { ...readRange(q, defaults), clusters: readList(q, 'clusters'),
    kinds: readKinds(q, defaults.kinds), lookup: q.get('lookup')?.trim() ?? '', scenarioTag: q.get('scenario_tag') ?? '' };
}
export function writeScenarioView(view: ScenarioView): string {
  const defaults = defaultScenarioView(), q = new URLSearchParams();
  writeRange(q, view, defaults.range);
  if (view.clusters !== null) q.set('clusters', view.clusters.join(','));
  writeKinds(q, view.kinds, defaults.kinds);
  if (view.scenarioTag) q.set('scenario_tag', view.scenarioTag);
  if (view.lookup) q.set('lookup', view.lookup);
  return q.toString();
}
