import { useEffect, useId, useState } from 'react';
import { fetchScenarioTimeline } from '../scenarioApi';
import type { ScenarioTimeline } from '../scenarioTypes';

const OUTCOMES = [
  ['pass', '#258346'], ['fail', '#d13d36'], ['error', '#b96a08'],
] as const;

export default function ScenarioTimeOverview({ query, scenarioRef }: { query: string; scenarioRef: string }) {
  const [data, setData] = useState<ScenarioTimeline | null>(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const id = useId();
  const selectedTag = new URLSearchParams(query).get('scenario_tag');
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const timer = window.setTimeout(() => controller.abort(), 20000);
    const q = new URLSearchParams(query);
    q.set('scenario_ref', scenarioRef);
    setData(null); setError('');
    fetchScenarioTimeline(q.toString(), controller.signal)
      .then(result => { if (active) setData(result); })
      .catch(e => { if (active) setError(e.name === 'AbortError' ? 'Timeline load timed out.' : e.message); })
      .finally(() => window.clearTimeout(timer));
    return () => { active = false; controller.abort(); window.clearTimeout(timer); };
  }, [query, scenarioRef, retry]);
  if (error) return <p role="alert">{error} <button className="btn" onClick={() => setRetry(r => r + 1)}>Retry timeline</button></p>;
  if (!data) return <p role="status">Loading time overview…</p>;
  const width = Math.max(650, data.series.length * 36 + 80);
  const x = (i: number) => data.series.length === 1 ? width / 2 : 48 + i * (width - 80) / (data.series.length - 1);
  const y = (pct: number) => 152 - pct * 1.2;
  const unknownNote = (p: typeof data.series[number]) => p.tag_unknown_runs
    ? ` · ${p.tag_unknown_runs} runs with unknown tags excluded${p.covered ? ' (counts are a lower bound)' : ''}` : '';
  const tooltip = (p: typeof data.series[number]) => (!p.covered
    ? `${p.bucket}: ${p.tag_unknown_runs ? 'tag match unknown' : 'not sampled'}`
    : `${p.bucket}: ${p.runs} runs; pass ${p.pass_count}, fail ${p.fail_count}, error ${p.error_count}, other ${p.other_count}`) + unknownNote(p);
  return <section className="scenario-overview" aria-label={`Time overview: ${data.scenario_name}`}>
    <strong>Time overview — daily results</strong>
    <p className="sub">Pass / fail / error rates by UTC run-creation date, not individual run order.
      Gaps mean unsampled days or no classified results. Coverage: {data.coverage.sampled_days}/{data.coverage.expected_days} days.</p>
    {selectedTag && <p className="sub">Matching known-tag observations only. A day whose only runs have unknown tag
      metadata is a gap, not zero; on other days those runs are excluded and the counts are a lower bound.</p>}
    <div className="scenario-legend">{OUTCOMES.map(([name, color]) =>
      <span key={name}><i style={{ background: color }} />{name}</span>)}</div>
    <div className="tblwrap" tabIndex={0} role="region" aria-label="Scrollable daily outcome trend">
      <svg width={width} height={205} style={{ width, height: 205, maxWidth: 'none' }} role="img" aria-labelledby={id}>
        <title id={id}>Daily pass, fail and error percentages. Detailed counts are available in the daily results table below.</title>
        {[0, 50, 100].map(p => <g key={p}>
          <line x1={42} x2={width - 20} y1={y(p)} y2={y(p)} stroke="currentColor" opacity={0.15} />
          <text x={36} y={y(p) + 4} textAnchor="end" fill="currentColor" fontSize={11}>{p}%</text>
        </g>)}
        {OUTCOMES.map(([name, color]) => {
          let path = '', previous = false;
          data.series.forEach((p, i) => {
            const pct = p[`${name}_pct`];
            if (pct == null) { previous = false; return; }
            path += `${previous ? 'L' : 'M'}${x(i)},${y(pct)} `;
            previous = true;
          });
          return <g key={name}>
            <path d={path} fill="none" stroke={color} strokeWidth={2} />
            {data.series.map((p, i) => p[`${name}_pct`] == null ? null
              : <circle key={p.bucket} cx={x(i)} cy={y(p[`${name}_pct`]!)} r={3} fill={color}>
                <title>{tooltip(p)} · {name}: {p[`${name}_pct`]!.toFixed(1)}%</title>
              </circle>)}
          </g>;
        })}
        {data.series.map((p, i) => (i % Math.max(1, Math.ceil(data.series.length / (width / 95))) === 0
          || i === data.series.length - 1) && <text key={p.bucket} x={x(i)} y={180}
          textAnchor="middle" fill="currentColor" fontSize={11}>{p.bucket}</text>)}
      </svg>
    </div>
    <details><summary>Daily result counts</summary>
      <div className="tblwrap"><table aria-label="Daily scenario results">
        <thead><tr><th>UTC date</th><th>Runs</th><th>Pass</th><th>Fail</th><th>Error</th><th>Other</th></tr></thead>
        <tbody>{data.series.map(p => <tr key={p.bucket}><td>{p.bucket}{!p.covered && (p.tag_unknown_runs ? ' · tag match unknown' : ' · not sampled')}
          {p.covered && p.tag_unknown_runs > 0 && ` · ≥ (${p.tag_unknown_runs} unknown-tag runs excluded)`}</td>
          {[p.runs, p.pass_count, p.fail_count, p.error_count, p.other_count].map((n, i) =>
            <td key={i}>{n == null ? '—' : n.toLocaleString()}</td>)}</tr>)}</tbody>
      </table></div>
    </details>
  </section>;
}
