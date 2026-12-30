import { Fragment, useEffect, useId, useState } from 'react';
import { fetchScenarios, scenarioQuery } from '../scenarioApi';
import { duration } from '../prWait';
import type { ScenarioParams, ScenarioReport, ScenarioRow } from '../scenarioTypes';
import ScenarioTimeOverview from './ScenarioTimeOverview';
import './scenarios.css';

type Ranking = 'most_failing' | 'most_erroring' | 'consistent';
const RANKINGS: [Ranking, string][] = [
  ['most_failing', 'Most failing'], ['most_erroring', 'Most erroring'], ['consistent', 'Consistently failing/erroring'],
];
const number = (n: number) => n.toLocaleString();
const time = (seconds: number | null) => {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return '—';
  const rounded = Math.round(seconds * 10) / 10;
  const remainder = Math.round((rounded % 60) * 10) / 10;
  return rounded < 60 ? `${rounded}s` : `${duration(rounded)}${remainder ? ` ${remainder}s` : ''}`;
};
const outcome = (n: number, pct: number | null) => `${number(n)} (${pct == null ? '—' : pct.toFixed(1) + '%'})`;
const key = (r: ScenarioRow) => `${r.cluster}:${r.scenario_key}:${r.sim_type}`;

function Scenario({ row, labels }: { row: ScenarioRow; labels: Record<string, string> }) {
  return <><span className="mono" title={row.scenario_uri || `Scenario identity: ${row.scenario_key}`}
    style={{ display: 'block', minWidth: 220, maxWidth: 440, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
    {row.scenario_name}</span>
    <small className="sub">{labels[row.cluster] ?? row.cluster} · {row.sim_type}</small>
    {row.history_url && <a className="scenario-history" href={row.history_url} target="_blank" rel="noreferrer"
      title="Native ADP history on OCI production, matched by exact scenario name. Other clusters may have no matching production history; identical names across files may be combined.">
      History (OCI production) ↗</a>}
    {row.scenario_tags?.length > 0 && <details className="scenario-tags"><summary>{row.scenario_tags.length} observed tags</summary>
      <ul>{row.scenario_tags.map(tag => <li key={tag}>{tag}</li>)}</ul></details>}
    {row.tag_unknown_runs > 0 && <small className="sub">{number(row.tag_unknown_runs)} runs with unknown tags</small>}
    {row.tag_no_description_runs > 0 && <small className="sub">{number(row.tag_no_description_runs)} runs without a scenario description (no tags)</small>}</>;
}

function CiNames({ row }: { row: ScenarioRow }) {
  return <details><summary>{row.ci_names.length} observed CI tests</summary><ul>
    {(row.ci_tests ?? row.ci_names.map(name => ({ name, request_type: '' }))).map(test =>
      <li key={`${test.request_type}:${test.name}`}><span className="mono">{test.name || '(unnamed CI test)'}</span>
        {test.request_type && <small className="sub">{test.request_type.toLowerCase()}</small>}</li>)}
  </ul></details>;
}

type Sort = { field: string; direction: 'asc' | 'desc' };
function SortHeader({ items, sort, onSort, text = false }: {
  items: [string, string][]; sort: Sort; onSort: (field: string) => void; text?: boolean;
}) {
  const active = items.some(([field]) => field === sort.field);
  return <th className={text ? '' : 'num'} aria-sort={active ? sort.direction === 'asc' ? 'ascending' : 'descending' : 'none'}>
    {items.map(([field, label], i) => <Fragment key={field}>{i > 0 && ' / '}<button className="scenario-sort"
      aria-pressed={field === sort.field} onClick={() => onSort(field)}
      aria-label={`Sort by ${field}`}
      title={`Sort by ${label}, ${field === sort.field && sort.direction === 'desc' ? 'ascending' : 'descending'}`}>
      {label}{field === sort.field ? sort.direction === 'asc' ? ' ↑' : ' ↓' : ' ↕'}
    </button></Fragment>)}
  </th>;
}
const REQUEST_TYPES = ['COMMIT_TEST', 'SCHEDULED_ASSESSMENT', 'ADHOC_ASSESSMENT'];

export default function ScenarioAnalysis({ params, labels, refreshVersion, onTagChange }: {
  params: ScenarioParams; labels: Record<string, string>; refreshVersion: number; onTagChange: (tag: string) => void;
}) {
  const [data, setData] = useState<ScenarioReport | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [minRuns, setMinRuns] = useState(5);
  const [minDays, setMinDays] = useState(2);
  const [ranking, setRanking] = useState<Ranking>('most_failing');
  const [retry, setRetry] = useState(0);
  const [tagDraft, setTagDraft] = useState(params.scenarioTag ?? '');
  const tagListId = useId();
  useEffect(() => setTagDraft(params.scenarioTag ?? ''), [params.scenarioTag]);
  const [requestTypes, setRequestTypes] = useState(REQUEST_TYPES);
  const [outcomeSort, setOutcomeSort] = useState<Sort>({ field: 'ranking', direction: 'desc' });
  const [runtimeSort, setRuntimeSort] = useState<Sort>({ field: 'avg_wall_s', direction: 'desc' });
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const toggle = (id: string) => setExpanded(old => {
    const next = new Set(old); if (next.has(id)) next.delete(id); else next.add(id); return next;
  });
  const changeSort = (current: Sort, setter: (sort: Sort) => void, field: string) =>
    setter({ field, direction: current.field === field && current.direction === 'desc' ? 'asc' : 'desc' });
  const query = scenarioQuery(params);
  const enabled = params.clusters.length > 0 && requestTypes.length > 0;
  const filters = new URLSearchParams(query);
  filters.set('request_types', requestTypes.join(','));
  const timelineQuery = filters.toString();
  filters.set('min_runs', String(minRuns)); filters.set('min_days', String(minDays));
  filters.set('outcome_sort', outcomeSort.field); filters.set('outcome_dir', outcomeSort.direction);
  filters.set('runtime_sort', runtimeSort.field); filters.set('runtime_dir', runtimeSort.direction);
  const reportQuery = filters.toString();
  const effectiveOutcomeSort = outcomeSort.field === 'ranking' ? { ...outcomeSort,
    field: ranking === 'most_failing' ? 'fail_count' : ranking === 'most_erroring' ? 'error_count' : 'bad_count' } : outcomeSort;
  const header = (items: [string, string][], runtime = false, text = false) =>
    <SortHeader items={items} text={text} sort={runtime ? runtimeSort : effectiveOutcomeSort}
      onSort={field => changeSort(runtime ? runtimeSort : effectiveOutcomeSort, runtime ? setRuntimeSort : setOutcomeSort, field)} />;
  const detail = (row: ScenarioRow, section: string, cols: number) => expanded.has(`${section}:${key(row)}`)
    && <tr><td colSpan={cols}><ScenarioTimeOverview query={timelineQuery} scenarioRef={row.scenario_ref} /></td></tr>;
  const expandButton = (row: ScenarioRow, section: string) => <button className="btn scenario-expand"
    aria-expanded={expanded.has(`${section}:${key(row)}`)} onClick={() => toggle(`${section}:${key(row)}`)}>
    {expanded.has(`${section}:${key(row)}`) ? 'Hide time overview' : 'Time overview'}</button>;
  useEffect(() => {
    if (!enabled) { setData(null); setBusy(false); return; }
    const controller = new AbortController();
    let active = true;
    const timer = window.setTimeout(() => controller.abort(), 20000);
    setBusy(true); setError(''); setData(null);
    fetchScenarios(reportQuery, controller.signal)
      .then(value => { if (active) setData(value); })
      .catch(e => { if (active) setError(e.name === 'AbortError'
        ? 'Scenario data took too long to load. Retry.' : e.message); })
      .finally(() => { window.clearTimeout(timer); if (active) setBusy(false); });
    return () => { active = false; window.clearTimeout(timer); controller.abort(); };
  }, [reportQuery, enabled, refreshVersion, retry]);
  const rows = data?.[ranking] ?? [];
  const sampled = Boolean(data?.coverage.sampled_days);
  return (
    <section className="panel" aria-label="Scenario analysis" aria-busy={busy}>
      <h3>Scenario failures and errors</h3>
      <form className="filters" aria-label="Scenario tag filter" onSubmit={e => { e.preventDefault(); onTagChange(tagDraft); }}>
        <label>Scenario tag<input aria-label="Scenario tag" list={tagListId} maxLength={255} value={tagDraft}
          placeholder="All tags — enter an exact scenario_tag" onChange={e => setTagDraft(e.target.value)} /></label>
        <datalist id={tagListId}>{data?.tags?.available.map(tag => <option key={tag} value={tag} />)}</datalist>
        <button className="btn" type="submit">Apply tag</button>
        <button className="btn" type="button" disabled={!tagDraft && !params.scenarioTag}
          onClick={() => { setTagDraft(''); onTagChange(''); }}>Clear tag</button>
        <small className="sub">Applies to both tables and daily charts.</small>
        {data?.tags?.limited && <small className="sub">Suggestions show the 500 most frequent tags; any exact tag may be entered.</small>}
      </form>
      <div className="filters">
        <label>Minimum runs
          <select aria-label="Minimum scenario runs" value={minRuns} onChange={e => setMinRuns(Number(e.target.value))}>
            {[1, 5, 10, 25, 50].map(n => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <label>Days for consistency
          <select aria-label="Minimum days for consistent failures" value={minDays} onChange={e => setMinDays(Number(e.target.value))}>
            {[1, 2, 3, 7].map(n => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <button className="btn" disabled={busy || !enabled} onClick={() => setRetry(n => n + 1)}>Retry / reload scenarios</button>
      </div>
      <fieldset className="scenario-types"><legend>CI request types (scenario tables only)</legend>
        {REQUEST_TYPES.map(type => <label key={type}><input type="checkbox" checked={requestTypes.includes(type)}
          onChange={() => setRequestTypes(old => old.includes(type) ? old.filter(t => t !== type) : [...old, type])} />
          {type.toLowerCase()}</label>)}
      </fieldset>
      <p className="sub">Scheduled assessments include non-PR workloads on the selected clusters; they are not attributed to core-stack PRs.
        Commit/adhoc data retains core-stack attribution and the selected CI cohorts.</p>
      {busy && <p className="status" role="status">Loading scenario evidence…</p>}
      {error && <p className="status err" role="alert">{error}</p>}
      {!enabled && <p>Select at least one cluster and CI request type.</p>}
      {data && enabled && <>
        <ul className="sub">
          <li>Scenario coverage: {data.coverage.sampled_days}/{data.coverage.expected_days} cluster-days
            {data.coverage.complete ? '' : ' (partial)'} · oldest sample: {data.coverage.sampled_at ?? 'not sampled'} UTC.</li>
          {sampled && <li>{number(data.summary.scenarios)} scenarios · {number(data.summary.runs)} runs in scope
            {' '}({number(data.scope.pr_scoped_runs)} core-stack CI; {number(data.scope.scheduled_runs)} non-PR scheduled)
            {' '}· {number(data.scope.excluded_runs)} excluded by repository scope · {number(data.scope.pending_runs)} pending attribution.</li>}
          {data.tags && <li>Tag metadata before tag filtering: {number(data.tags.known_runs)} known · {number(data.tags.no_description_runs ?? 0)} without a scenario description (cannot carry tags) · {number(data.tags.unknown_runs)} unknown.
            {params.scenarioTag && <> Exact tag: <code>{params.scenarioTag}</code> · {number(data.scope.tag_filtered_runs)} runs filtered out.</>}
            {data.tags.unknown_runs > 0 && ' Unknown tags (sampled before tag metadata existed) never match a tag filter; a refresh or scenario backfill fills them in.'}</li>}
        </ul>
        {!sampled ? <p>No scenario history sampled for this selection. Refresh loads recent days;
          older dates require a scenario backfill. Missing history is not zero failures.</p> : <>
          <div role="tablist" aria-label="Scenario ranking">
            {RANKINGS.map(([value, label]) => <button key={value} className="chip" role="tab"
              aria-selected={ranking === value} onClick={() => setRanking(value)}>{label}</button>)}
          </div>
          <p className="sub">Minimum {minRuns} classified runs. Percentages exclude Other.
            Consistent: ≥{data.thresholds.bad_pct}% fail/error over ≥{minDays} UTC days;
            {' '}{number(data.summary.consistent_scenarios)} qualify. Top {data.thresholds.limit} per ranking.
            Click column headings to sort all qualifying scenarios before the top-row limit. Repeated failure is not proof a test is safe to remove.</p>
          <p className="sub">Sim runs = observed attempts including Other. Active UTC days = distinct run-creation dates
            with at least one attempt, not elapsed runtime or sampled days.</p>
          {!rows.length ? <p>No scenarios meet this ranking’s thresholds in the sampled data.</p>
            : <div className="tblwrap"><table aria-label="Scenario outcomes">
              <thead><tr>{header([['scenario_name', 'Scenario']], false, true)}
                {header([['runs', 'Sim runs']])}{header([['days', 'Active UTC days']])}
                {header([['pass_count', 'Pass'], ['pass_pct', '%']])}
                {header([['fail_count', 'Fail'], ['fail_pct', '%']])}
                {header([['error_count', 'Error'], ['error_pct', '%']])}
                {header([['other_count', 'Other']])}{header([['ci_names', 'CI tests']], false, true)}</tr></thead>
              <tbody>{rows.map(r => <Fragment key={key(r)}><tr>
                <td><Scenario row={r} labels={labels} />{expandButton(r, 'outcome')}</td>
                <td className="num">{number(r.runs)}</td>
                <td className="num" title={`Distinct UTC run-creation dates with at least one attempt; ${r.bad_days} days with fail/error. Not elapsed time or sampling coverage.`}>{r.days}</td>
                <td className="num">{outcome(r.pass_count, r.pass_pct)}</td>
                <td className="num">{outcome(r.fail_count, r.fail_pct)}</td>
                <td className="num">{outcome(r.error_count, r.error_pct)}</td>
                <td className="num" title={`${r.cancelled_count} cancelled · ${r.ongoing_count} ongoing · ${r.ignored_count} ignored · ${r.unknown_count} unknown`}>
                  {number(r.other_count)}</td><td><CiNames row={r} /></td>
              </tr>{detail(r, 'outcome', 8)}</Fragment>)}</tbody>
            </table></div>}
          <h3>Most expensive scenarios</h3>
          <p className="sub">Default sort: average simulation_run_stats.total_runtime, not dollars:
            {' '}≥{minRuns} measured completed runs, no imputation.
            Sim duration is recorded drive time, not configured YAML length. Details are in Reference.</p>
          {!data.slowest.length ? <p>No scenarios have enough measured runtime samples in this selection.</p>
            : <div className="tblwrap"><table aria-label="Most expensive scenarios">
              <thead><tr>{header([['scenario_name', 'Scenario']], true, true)}
                {header([['avg_duration_s', 'Avg sim duration']], true)}{header([['avg_wall_s', 'Avg wall']], true)}
                {header([['wall_s_min', 'Wall min'], ['wall_s_max', 'max']], true)}
                {header([['wall_samples', 'Stats'], ['finished_runs', 'completed']], true)}
                {header([['wall_s_sum', 'Total measured wall']], true)}{header([['ci_names', 'CI tests']], true, true)}</tr></thead>
              <tbody>{data.slowest.map(r => <Fragment key={key(r)}><tr>
                <td><Scenario row={r} labels={labels} />{expandButton(r, 'runtime')}</td>
                <td className="num" title={`${r.duration_samples} duration samples`}>{time(r.avg_duration_s)}</td>
                <td className="num">{time(r.avg_wall_s)}</td>
                <td className="num">{time(r.wall_s_min)}–{time(r.wall_s_max)}</td>
                <td className="num" title={`${r.wall_days} UTC days with runtime samples`}>{r.wall_samples}/{r.finished_runs}</td>
                <td className="num">{time(r.wall_s_sum)}</td><td><CiNames row={r} /></td>
              </tr>{detail(r, 'runtime', 7)}</Fragment>)}</tbody>
            </table></div>}
        </>}
      </>}
    </section>
  );
}
