import { useEffect, useState } from 'react';
import type { ClusterInfo } from '../types';
import { defaultScenarioView, readScenarioView, writeScenarioView } from '../scenarioView';
import { DATE, KIND_LABEL, KINDS, presetRange, type RangePreset } from '../prCostUrl';
import ScenarioLookup from './ScenarioLookup';
import FlakinessPanel from './FlakinessPanel';
import ScenarioAnalysis from './ScenarioAnalysis';

export default function ScenarioCostTab({ clusters: allClusters, program, refreshVersion }: {
  clusters: ClusterInfo[]; program: string; refreshVersion: number;
}) {
  // Do not inherit PR-cost query parameters while switching tabs.
  const [view, setView] = useState(() => location.hash.split('/')[0] === '#scenariocost'
    ? readScenarioView(location.search) : defaultScenarioView());
  const clusters = allClusters.filter(c => program === 'all' || c.program === program);
  const selected = clusters.filter(c => view.clusters === null || view.clusters.includes(c.key)).map(c => c.key);
  const labels = Object.fromEntries(clusters.map(c => [c.key, c.label]));
  // Shape and order only; the server enforces the range cap and its error is shown below.
  const validDates = DATE.test(view.start) && DATE.test(view.end)
    && Number.isFinite(Date.parse(view.start)) && Number.isFinite(Date.parse(view.end)) && view.start < view.end;
  useEffect(() => {
    if (location.hash.split('/')[0] !== '#scenariocost') return;
    const qs = writeScenarioView(view);
    history.replaceState(null, '', `${location.pathname}${qs ? `?${qs}` : ''}${location.hash}`);
  }, [view]);
  return <>
    <h2>Scenario cost</h2>
    <p className="sub">Scenario / V&amp;V review: repeated outcomes and measured simulation runtime.
      “Most expensive” means wall runtime, not estimated dollars. These filters are independent of PR cost.</p>
    <section className="filters" aria-label="Scenario selection">
      <label>UTC date range<select aria-label="Scenario date range" value={view.range}
        onChange={e => { const range = e.target.value as typeof view.range;
          setView(v => ({ ...v, range, ...(range === 'custom' ? {} : presetRange(range as RangePreset)) })); }}>
        <option value="1d">Today</option><option value="7d">Last 7 days</option>
        <option value="30d">Last 30 days</option><option value="all">All stored</option><option value="custom">Custom</option>
      </select></label>
      <label>Start (UTC)<input type="date" aria-label="Scenario start date" value={view.start}
        onChange={e => setView(v => ({ ...v, range: 'custom', start: e.target.value }))} /></label>
      <label>End (UTC, exclusive)<input type="date" aria-label="Scenario end date" value={view.end}
        onChange={e => setView(v => ({ ...v, range: 'custom', end: e.target.value }))} /></label>
      <fieldset className="scenario-types"><legend>Clusters</legend>{clusters.map(c => <label key={c.key}>
        <input type="checkbox" checked={selected.includes(c.key)} onChange={() => setView(v => ({ ...v,
          clusters: selected.includes(c.key) ? selected.filter(k => k !== c.key) : [...selected, c.key] }))} />{c.label}
      </label>)}</fieldset>
      <fieldset className="scenario-types"><legend>Core-stack CI cohorts</legend>{KINDS.map(kind =>
        <label key={kind}><input type="checkbox" checked={view.kinds.includes(kind)}
          onChange={() => setView(v => ({ ...v, kinds: v.kinds.includes(kind)
            ? v.kinds.filter(k => k !== kind) : [...v.kinds, kind] }))} />{KIND_LABEL[kind]}</label>)}</fieldset>
    </section>
    {!validDates ? <p className="status err" role="alert">Choose valid dates with start before end.</p>
      : <><ScenarioLookup start={view.start} end={view.end} refreshVersion={refreshVersion} lookup={view.lookup}
          onLookup={lookup => setView(v => ({ ...v, lookup }))} />
        <FlakinessPanel start={view.start} end={view.end} refreshVersion={refreshVersion} />
        <ScenarioAnalysis params={{ start: view.start, end: view.end, clusters: selected, kinds: view.kinds,
        program, scenarioTag: view.scenarioTag }} labels={labels} refreshVersion={refreshVersion}
        onTagChange={scenarioTag => setView(v => ({ ...v, scenarioTag }))} /></>}
  </>;
}
