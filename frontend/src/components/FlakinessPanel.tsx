import { useEffect, useState } from 'react';
import { niceMax } from '../chartScale';
import { fetchFlakiness } from '../scenarioApi';
import { headlineBullets } from '../flakinessHeadline';
import { BUCKET_TABS, bucketView, duration, hours, sharedNames, shortFile, usd } from '../flakinessBucket';
import type { FlakinessBucket, FlakinessCounts, FlakinessHeadline, FlakinessRank, FlakinessReport, FlakinessRow, FlakinessSet, SimMode } from '../scenarioTypes';

// Scenario flakiness (simruntime/flakiness.py): a scenario re-run on one image that both passed and failed
// ("flipped"). Grouped by request set, CI test and sim mode (logsim / object sim, deterministic sim bridge
// or not); each compared with the same scenario and mode on master / nightly baseline images. Below the
// overall headline, two cost tabs split flips into sim interface (fail -> pass) and sim orchestration
// (error -> pass): their rates, the runs each wasted, those runs' estimated cost and the recovery time (first
// fail / error ended -> last pass ended, per flipped set; flakinessBucket.ts). Scenarios rank by cost or time.
const SETS: [FlakinessSet, string][] = [
  ['COMMIT_TEST', 'Commit suite'], ['SCHEDULED_ASSESSMENT', 'Scheduled assessments'], ['ADHOC_ASSESSMENT', 'Adhoc assessments'],
];
const MODES: [SimMode, string, string][] = [
  ['logsim_nondet', 'Logsim · nondeterministic', 'var(--flk-m1)'], ['logsim_det', 'Logsim · deterministic', 'var(--flk-m2)'],
  ['object_nondet', 'Object sim · nondeterministic', 'var(--flk-m3)'], ['object_det', 'Object sim · deterministic', 'var(--flk-m4)'],
];
const modeLabel = (m: SimMode) => MODES.find(([k]) => k === m)?.[1] ?? m;
const modeColor = (m: SimMode) => MODES.find(([k]) => k === m)?.[2] ?? 'var(--muted)';
const OUTCOME_PARTS = [['pass', 'var(--flk-pass)'], ['fail', 'var(--flk-fail)'], ['error', 'var(--flk-error)']] as const;
const CHART_ROWS = 20;
const TABLE_ROWS = 50;
const pct = (v: number | null | undefined, digits = 1) => (v == null ? '—' : `${v.toFixed(digits)}%`);
const n = (v: number) => v.toLocaleString();
const testLabel = (t: string) => t || 'All adhoc requests';
const RANKS: [FlakinessRank, string][] = [['cost', 'Est. cost'], ['time', 'Recovery time']];

function ModeBadge({ m }: { m: SimMode }) {
  return <span className="flk-mode" style={{ borderColor: modeColor(m), color: modeColor(m) }}>{modeLabel(m)}</span>;
}

/** The overall headline: every request set together, as short bullets (flakinessHeadline.ts caps each at 100 characters). */
function Headline({ h }: { h: FlakinessHeadline }) {
  return <div className="flk-head" aria-label="Overall flakiness headline">
    <div className="flk-head-scope">All sets · commit suite, scheduled and adhoc assessments</div>
    <ul className="flk-head-list">{headlineBullets(h).map(t => <li key={t}>{t}</li>)}</ul>
    <details className="flk-details"><summary>How this is scored</summary>
      <p className="sub">Disagreement: per repeat set with p passes and f fails, 2pf / (n(n−1)), the chance two of its runs differ,
        averaged over the scenario's repeat sets; unlike "flipped at all" it does not grow with more re-runs. Each scenario and
        sim mode, over all three sets, is one unit; a mode's figure is the mean over its scenarios with {h.min_repeats}+ repeat sets.
        It does not follow the set, test or sim mode selected below.</p>
    </details>
  </div>;
}

function OutcomeBar({ c, label, bucket }: { c: FlakinessCounts; label: string; bucket: FlakinessBucket }) {
  const v = bucketView(c, bucket);
  const flip = BUCKET_TABS.find(t => t.key === bucket)!.flip;
  return <div className="flk-compare-row">
    <div className="flk-compare-label">{label}<small className="sub">{n(c.runs)} runs · {n(c.classified_runs)} pass/fail/error</small></div>
    <div className="flk-stack" role="img" aria-label={`${label}: pass ${pct(c.pass_pct)}, fail ${pct(c.fail_pct)}, error ${pct(c.error_pct)}`}>
      {c.classified_runs ? OUTCOME_PARTS.map(([o, color]) => {
        const v = c[`${o}_pct`] ?? 0;
        return v > 0 && <span key={o} style={{ width: `${v}%`, background: color }} title={`${o}: ${n(c[`${o}_count`])} (${pct(v)})`}>
          {v >= 4 ? `${o[0].toUpperCase()} ${pct(v, v >= 10 ? 0 : 1)}` : ''}</span>;
      }) : <span className="flk-none">no classified runs</span>}
    </div>
    <div className="flk-compare-flake" title={`Sets (same scenario, mode and image) where ${v.noun.slice(0, -1)} came before a pass`}>
      <b>{pct(v.rate)}</b> {flip}
      <small className="sub">{n(v.flips)} of {n(v.sets)} sets · {usd(v.usd)} · {hours(v.recoveryS)}</small>
    </div>
  </div>;
}

function ModeChart({ data, bucket }: { data: FlakinessReport; bucket: FlakinessBucket }) {
  const rows = MODES.filter(([m]) => data.modes[m]);
  if (!rows.length) return null;
  const view = (m: SimMode) => ({ s: bucketView(data.modes[m]!.set, bucket), b: bucketView(data.modes[m]!.baseline, bucket) });
  const max = niceMax(Math.max(1, ...rows.flatMap(([m]) => [view(m).s.rate ?? 0, view(m).b.rate ?? 0])));
  const dis = (m: SimMode) => { const v = data.set_headline.modes[m]?.mean_disagree_pct; return v == null || bucket !== 'interface' ? '' : ` · disagree ${pct(v)}`; };
  const retried = bucket === 'interface' ? rows.filter(([m]) => (data.modes[m]!.set.retry_pct ?? 0) >= 25) : [];
  return <div className="flk-modes" role="list" aria-label="Flip rate and cost by sim mode in this selection">
    {rows.map(([m, l, color]) => {
      const { set: c } = data.modes[m]!;
      const { s, b } = view(m);
      return <div className="flk-mode-row" role="listitem" key={m}>
        <div className="flk-compare-label">{l}<small className="sub">{n(c.scenario_count)} scenarios · {n(c.runs)} runs · error {pct(c.error_pct)}
          {bucket === 'interface' && ` · ${pct(c.retry_pct, 0)} of repeat sets are reruns`}</small></div>
        <div className="flk-bar"><span style={{ width: `${Math.min(100, (100 * (s.rate ?? 0)) / max)}%`, background: color }} />
          {b.rate != null && <i style={{ left: `${Math.min(100, (100 * b.rate) / max)}%` }} title={`baseline ${pct(b.rate)}`} />}</div>
        <div className="flk-mode-stat"><b>{usd(s.usd)}</b> · <b>{hours(s.recoveryS)}</b> recovery · {n(s.wasted)} {s.noun} wasted
          <small className="sub">{n(s.flips)}/{n(s.sets)} sets · {pct(s.rate)} · base {pct(b.rate)} · mean {duration(s.recoveryMean)}{dis(m)}</small></div>
      </div>;
    })}
    {retried.map(([m, l]) => <p className="sub" key={m}>{pct(data.modes[m]!.set.retry_pct, 0)} of {l} repeat sets
      here include a CI auto-retry (after a fail or a system error), so their flip rate is mostly "did the retry pass".</p>)}
  </div>;
}

function FlakeChart({ rows, bucket, rank }: { rows: FlakinessRow[]; bucket: FlakinessBucket; rank: FlakinessRank }) {
  // The server orders rows by this bucket's cost (or recovery time), then flips.
  const shown = rows.filter(r => bucketView(r, bucket).flips > 0).slice(0, CHART_ROWS);
  const flip = BUCKET_TABS.find(t => t.key === bucket)!.flip;
  if (!shown.length) return <p className="empty">No scenario here went {flip} on one image.</p>;
  const metric = (r: FlakinessRow) => { const v = bucketView(r, bucket); return rank === 'time' ? v.recoveryS / 3600 : v.usd; };
  const shared = sharedNames(rows);
  const max = niceMax(Math.max(...shown.map(metric)));
  const x = (v: number) => `${max > 0 ? Math.min(100, (100 * v) / max) : 0}%`;
  return <>
    <div className="legend">
      {MODES.map(([m, l, c]) => <span key={m}><i style={{ background: c, height: 8 }} />{l}</span>)}
      <span className="sub">axis {rank === 'time' ? `0–${hours(max * 3600)} of recovery` : `$0–${usd(max)} of wasted runs`} · label: cost · recovery · flipped / sets · rate (baseline rate)</span>
    </div>
    <div className="flk-chart" role="list" aria-label={`Top ${flip} scenarios by ${rank === 'time' ? 'recovery time' : 'cost'}`}>
      {shown.map(r => { const v = bucketView(r, bucket); const b = r.baseline && bucketView(r.baseline, bucket);
        return <div className="flk-chart-row" role="listitem" key={`${r.test_name}|${r.sim_mode}|${r.scenario_name}|${r.scenario_uri}`}>
          <div className="flk-name mono" title={`${r.scenario_name}\n${shortFile(r.scenario_uri) || 'unknown file'}\n${testLabel(r.test_name)} · ${modeLabel(r.sim_mode)}`}>
            {r.scenario_name}{shared.has(r.scenario_name) && <small className="flk-file">{shortFile(r.scenario_uri) || 'unknown file'}</small>}</div>
          <div className="flk-bar"><span style={{ width: x(metric(r)), background: modeColor(r.sim_mode) }} />
            <em><b>{usd(v.usd)}</b> · <b>{hours(v.recoveryS)}</b> · {n(v.wasted)} {v.noun} · {n(v.flips)}/{n(v.sets)} · {pct(v.rate)} ({pct(b?.rate)})</em></div>
        </div>; })}
    </div>
  </>;
}

function FlakeTable({ rows, bucket }: { rows: FlakinessRow[]; bucket: FlakinessBucket }) {
  const flip = BUCKET_TABS.find(t => t.key === bucket)!.flip;
  const setsTitle = bucket === 'interface' ? 'Repeat sets: 2+ passes/fails on one image' : 'Sets with 2+ passes/errors on one image';
  const [all, setAll] = useState(false);
  const shown = all ? rows : rows.slice(0, TABLE_ROWS);
  const shared = sharedNames(rows);
  const pfe = (c: FlakinessCounts | null) => c
    ? <span title={`pass ${n(c.pass_count)} · fail ${n(c.fail_count)} · error ${n(c.error_count)} of ${n(c.runs)} runs`}>
      {pct(c.pass_pct, 0)} / {pct(c.fail_pct, 0)} / {pct(c.error_pct, 0)}</span> : '—';
  return <>
    <div className="tblwrap"><table aria-label="Scenario flakiness counts">
      <thead><tr><th>Scenario</th><th>Test</th><th>Sim mode</th><th className="num">Runs</th><th className="num">Pass / fail / error</th>
        <th className="num">Baseline P / F / E</th><th className="num">Images</th><th className="num" title={setsTitle}>Sets</th>
        <th className="num" title="Repeat sets that include a CI rerun (rerun after a fail or error)">With rerun</th>
        <th className="num">{flip}</th><th className="num">Rate</th><th className="num">Baseline rate</th>
        <th className="num" title={`${bucket === 'interface' ? 'Fails' : 'Errors'} before the set's last pass`}>Wasted runs</th>
        <th className="num" title="Wasted runs × median cost per sim of the mode">Est. cost</th>
        <th className="num" title="Summed over flipped sets: first fail/error before the last pass ended -> last pass ended">Recovery</th>
        <th className="num" title="Mean / max recovery time per flipped set">Mean / max</th>
        <th className="num" title="Chance two runs on one image disagree, averaged over repeat sets">Disagreement</th>
        <th className="num">Mean duration</th><th className="num">Capabilities / tags</th></tr></thead>
      <tbody>{shown.map(r => { const v = bucketView(r, bucket); return <tr key={`${r.test_name}|${r.sim_mode}|${r.scenario_name}|${r.scenario_uri}`}>
        <td><span className="mono flk-cell-name" title={shortFile(r.scenario_uri)}>{r.scenario_name}</span>
          {r.scenario_uri && <small className={`mono flk-file${shared.has(r.scenario_name) ? ' flk-file-dup' : ''}`}
            title={shared.has(r.scenario_name) ? 'Another scenario file has the same name' : r.scenario_uri}>{shortFile(r.scenario_uri)}</small>}
          {r.history_url && <a className="scenario-history" href={r.history_url} target="_blank" rel="noreferrer">History ↗</a>}</td>
        <td className="flk-cell-test">{testLabel(r.test_name)}</td><td><ModeBadge m={r.sim_mode} /></td>
        <td className="num">{n(r.runs)}</td><td className="num">{pfe(r)}</td><td className="num">{pfe(r.baseline)}</td>
        <td className="num">{n(r.images)}</td><td className="num">{n(v.sets)}</td><td className="num">{n(r.retry_groups)}</td>
        <td className="num">{n(v.flips)}</td><td className="num">{pct(v.rate)}</td>
        <td className="num">{pct(r.baseline && bucketView(r.baseline, bucket).rate)}</td>
        <td className="num">{n(v.wasted)}</td><td className="num">{usd(v.usd)}</td>
        <td className="num">{hours(v.recoveryS)}</td><td className="num">{duration(v.recoveryMean)} / {duration(v.recoveryMax)}</td>
        <td className="num">{pct(r.disagree_pct)}</td>
        <td className="num">{r.mean_duration_s == null ? '—' : `${Math.round(r.mean_duration_s)} s`}</td>
        <td className="num">{r.capability_count ?? '—'} / {r.tag_count ?? '—'}</td>
      </tr>; })}</tbody>
    </table></div>
    {rows.length > TABLE_ROWS && <button className="btn" onClick={() => setAll(v => !v)}>
      {all ? `Show top ${TABLE_ROWS}` : `Show all ${n(rows.length)}`}</button>}
  </>;
}

export default function FlakinessPanel({ start, end, refreshVersion }: { start: string; end: string; refreshVersion: number }) {
  const [set, setSet] = useState<FlakinessSet>('COMMIT_TEST');
  const [test, setTest] = useState<string | null>(null);
  const [mode, setMode] = useState<SimMode | null>(null);
  const [bucket, setBucket] = useState<FlakinessBucket>('interface');
  const [rank, setRank] = useState<FlakinessRank>('cost');
  const [minRuns, setMinRuns] = useState(100);
  const [data, setData] = useState<FlakinessReport | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const ctl = new AbortController();
    setError('');
    fetchFlakiness({ start, end, set, minRuns, test, mode, bucket, rank }, ctl.signal).then(setData)
      .catch(e => { if (!ctl.signal.aborted) { setData(null); setError(String(e.message ?? e)); } });
    return () => ctl.abort();
  }, [start, end, set, test, mode, bucket, rank, minRuns, refreshVersion]);
  const s = data?.summary;
  const b = data?.baseline_summary;
  const tab = BUCKET_TABS.find(t => t.key === bucket)!;
  const sv = s && bucketView(s, bucket);
  const bv = b && bucketView(b, bucket);
  const label = [SETS.find(([k]) => k === set)?.[1] ?? set, test != null ? testLabel(test) : '', mode ? modeLabel(mode) : '']
    .filter(Boolean).join(' · ');
  return <section className="panel flk" aria-label="Scenario flakiness">
    <h3>Scenario flakiness: same scenario, same image, pass and fail</h3>
    <p className="sub">A <b>repeat set</b> is a scenario's (name and file) passes and fails in one sim mode on one image, in
      one request set and CI test, across batches, in one 48 h window of the image's requests. It <b>flipped</b> when it both passed and failed. Below, the cost tabs split flips
      into <b>sim interface</b> (a fail, then a pass) and <b>sim orchestration</b> (an error, then a pass) and price the runs
      each wasted. Baseline is the same scenario and mode on master or nightly images. Uses the date range above;
      Frontier OCI production only.</p>
    {error && <p className="status err" role="alert">{error}</p>}
    {!data && !error && <p className="status">Loading…</p>}
    {data && <Headline h={data.headline} />}
    <h3>By request set</h3>
    <div className="flk-controls">
      <span className="sets" role="group" aria-label="Request set">{SETS.map(([k, l]) =>
        <button key={k} className="chip" aria-pressed={set === k} onClick={() => { setSet(k); setTest(null); }}>
          {l}</button>)}</span>
      {data && data.set === set && data.tests.length > 1 && <label className="flk-min">Test
        <select value={test == null ? '' : `=${test}`} onChange={e => setTest(e.target.value === '' ? null : e.target.value.slice(1))}>
          <option value="">All {n(data.tests.length)} tests ({n(data.sets[set] ?? 0)} distinct scenarios)</option>
          {data.tests.map(t => <option key={t.test_name} value={`=${t.test_name}`}>{testLabel(t.test_name)} ({n(t.scenarios)})</option>)}
        </select></label>}
      <label className="flk-min">Min runs<input type="number" min={1} step={10} value={minRuns}
        onChange={e => { const v = Number(e.target.value); if (Number.isInteger(v) && v >= 1) setMinRuns(v); }} /></label>
    </div>
    <div className="flk-controls"><span className="sets" role="group" aria-label="Sim mode">
      <button className="chip" aria-pressed={mode == null} onClick={() => setMode(null)}>All sim modes</button>
      {MODES.map(([k, l]) => <button key={k} className="chip" aria-pressed={mode === k} onClick={() => setMode(k)}>
        {l}{data?.modes[k] ? ` (${n(data.modes[k]!.set.scenario_count)})` : ''}</button>)}</span></div>
    <div className="flk-buckets" role="tablist" aria-label="Flakiness cost bucket">
      {BUCKET_TABS.map(t => { const v = data ? bucketView(data.summary, t.key) : null;
        return <button key={t.key} role="tab" aria-selected={bucket === t.key} onClick={() => setBucket(t.key)}>
          <span className="flk-bucket-title">{t.title}</span>
          <span className="flk-bucket-sub">{t.flip}{v && ` · ${usd(v.usd)} · ${hours(v.recoveryS)} recovery · ${n(v.wasted)} ${v.noun} wasted`}</span>
        </button>; })}
    </div>
    {data && s && b && sv && bv && <>
      <p className="status">{data.coverage.complete ? `All ${data.coverage.expected_days} days sampled`
        : `${data.coverage.sampled_days}/${data.coverage.expected_days} days sampled (missing ${data.coverage.missing_days.slice(0, 4).join(', ')}${data.coverage.missing_days.length > 4 ? ', …' : ''})`}
        {data.coverage.sampled_at && ` · last sampled ${data.coverage.sampled_at} UTC`}</p>
      {!s.scenario_count ? <p className="empty">No scenario ran {minRuns}+ times in {label.toLowerCase()} in this range.</p> : <>
        <div className="flk-compare">
          <OutcomeBar c={s} bucket={bucket} label={`${label} · ${n(s.scenario_count)} scenarios`} />
          <OutcomeBar c={b} bucket={bucket} label={`Baseline images · ${n(b.scenario_count)} of them`} />
        </div>
        <h3>{label}: {tab.flip} rate and cost by sim mode</h3>
        <ModeChart data={data} bucket={bucket} />
        <div className="tiles flk-tiles">
          {([['Scenarios', n(s.scenario_count), `${n(s.runs)} runs`],
            ['Sets', n(sv.sets), bucket === 'interface' ? `2+ passes/fails on one image · ${pct(s.retry_pct, 0)} include a CI rerun`
              : '2+ passes/errors on one image'],
            ['Flipped sets', n(sv.flips), `${pct(sv.rate)} ${tab.flip} · baseline ${pct(bv.rate)}`],
            ['Wasted runs', n(sv.wasted), `${sv.noun} before the last pass · ${n(bucket === 'interface' ? s.interface_scenarios : s.orchestration_scenarios)} scenarios`],
            ['Est. cost', usd(sv.usd), bucket === 'interface' ? 'wasted runs × median $ per sim' : 'upper bound: errored runs often end early'],
            ['Recovery time', hours(sv.recoveryS), `first ${sv.noun.slice(0, -1)} ended → last pass ended · mean ${duration(sv.recoveryMean)} · max ${duration(sv.recoveryMax)} per flipped set`],
          ] as const).map(([k, v, sub]) => <div className="tile" key={k}><div className="tilek">{k}</div>
            <div className="tilev">{v}</div><div className="sub">{sub}</div></div>)}
        </div>
        <div className="flk-controls"><h3>Top contributing scenarios ({tab.flip}, by {rank === 'time' ? 'recovery time' : 'estimated cost'})</h3>
          <span className="sets" role="group" aria-label="Rank by">{RANKS.map(([k, l]) =>
            <button key={k} className="chip" aria-pressed={rank === k} onClick={() => setRank(k)}>{l}</button>)}</span></div>
        <FlakeChart rows={data.scenarios} bucket={bucket} rank={rank} />
        <details className="flk-details" open><summary>Counts per scenario ({n(data.scenarios.length)}{data.truncated ? `, top ${data.limit}` : ''})</summary>
          <FlakeTable rows={data.scenarios} bucket={bucket} /></details>
      </>}
    </>}
  </section>;
}
