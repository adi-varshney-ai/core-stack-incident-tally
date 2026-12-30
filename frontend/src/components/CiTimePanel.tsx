import { useEffect, useId, useState } from 'react';
import { fetchCiTime } from '../api';
import { niceMax } from '../chartScale';
import type { CiTimeSeries, CiTimeSet, CiTimeSnapshot } from '../types';

const sets = { commit: 'Commit', eval: 'Eval', scheduled: 'Scheduled' } as const;
const percentiles = [
  { key: 'p50', color: 'var(--s1)' },
  { key: 'p95', color: 'var(--s3)' },
  { key: 'p99', color: 'var(--s4)' },
] as const;

function duration(seconds: number | null) {
  if (seconds === null) return '—';
  if (seconds >= 3600) return `${(seconds / 3600).toFixed(1)} h`;
  if (seconds >= 60) return `${(seconds / 60).toFixed(1)} min`;
  return `${seconds.toFixed(1)} s`;
}

function DailyChart({ daily }: Pick<CiTimeSeries, 'daily'>) {
  const max = niceMax(Math.max(1, ...daily.map(day => day.p99 ?? 0)));
  const xAt = (index: number) => 72 + index * 790 / Math.max(1, daily.length - 1);
  const yAt = (seconds: number) => 180 - seconds / max * 160;
  return <>
    <svg viewBox="0 0 900 215" role="img" aria-label="Daily CI duration percentiles in UTC" style={{ width: '100%' }}>
      {[0, 0.25, 0.5, 0.75, 1].map(fraction => <g key={fraction}>
        <line x1={72} x2={862} y1={yAt(fraction * max)} y2={yAt(fraction * max)} stroke="var(--rule)" />
        <text x={65} y={yAt(fraction * max) + 4} textAnchor="end" fontSize={11} fill="var(--muted)">{duration(fraction * max)}</text>
      </g>)}
      {daily.map((day, index) => <text key={day.day} x={xAt(index)} y={201} textAnchor="middle"
        fontSize={11} fill="var(--muted)">{day.day.slice(5)}</text>)}
      {percentiles.map(({ key, color }, percentileIndex) => <g key={key}>
        {daily.map((day, index) => {
          const value = day[key];
          const previous = daily[index - 1]?.[key];
          if (value === null) return null;
          return <g key={day.day}>
            {previous != null && <line x1={xAt(index - 1)} y1={yAt(previous)} x2={xAt(index)} y2={yAt(value)}
              stroke={color} strokeWidth={2} strokeDasharray={percentileIndex ? `${percentileIndex * 3} 2` : undefined} />}
            <circle cx={xAt(index)} cy={yAt(value)} r={3} fill={color}>
              <title>{day.day} · {key} {duration(value)} · {day.n.toLocaleString()} requests</title>
            </circle>
          </g>;
        })}
      </g>)}
    </svg>
    <details className="tbldetails">
      <summary>Daily percentile data</summary>
      <div className="tblwrap"><table>
        <thead><tr><th>UTC date</th><th>Requests</th>{percentiles.map(({ key }) => <th key={key}>{key}</th>)}</tr></thead>
        <tbody>{daily.map(day => <tr key={day.day}><td>{day.day}</td><td>{day.n.toLocaleString()}</td>
          {percentiles.map(({ key }) => <td key={key}>{duration(day[key])}</td>)}</tr>)}</tbody>
      </table></div>
    </details>
  </>;
}

export default function CiTimePanel({ refreshVersion }: { refreshVersion: number }) {
  const [snapshot, setSnapshot] = useState<CiTimeSnapshot | null>();
  const [error, setError] = useState('');
  const [kind, setKind] = useState<CiTimeSet>('commit');
  const [name, setName] = useState('');
  const suggestions = useId();
  useEffect(() => {
    let active = true;
    setError('');
    fetchCiTime().then(result => { if (active) setSnapshot(result.snapshot); })
      .catch(reason => { if (active) setError(String(reason)); });
    return () => { active = false; };
  }, [refreshVersion]);

  const group = snapshot?.sets[kind];
  const selected = name.trim() ? group?.tests.find(test => test.name === name) : group?.all;
  return <section className="panel throughput">
    <p className="sub">Frontier prod OCI · CI request creation to completion, including queue time · Last 14 UTC dates</p>
    <div className="throughput-controls" role="group" aria-label="CI request set">
      {(Object.keys(sets) as CiTimeSet[]).map(option => <button key={option} className="chip" type="button"
        aria-pressed={kind === option} onClick={() => { setKind(option); setName(''); }}>{sets[option]}</button>)}
    </div>
    {error && <p role="alert">{error}</p>}
    {!error && snapshot === undefined && <p>Loading CI timing…</p>}
    {snapshot === null && <p>No CI timing snapshot yet. The next successful scheduled refresh populates this chart.</p>}
    {snapshot && group && <>
      <div className="throughput-controls">
        <label>CI test name <input type="search" list={suggestions} value={name} placeholder="All test names"
          onChange={event => setName(event.target.value)} /></label>
        <datalist id={suggestions}>{group.tests.map(test => <option key={test.name} value={test.name}
          label={`${test.overall.n.toLocaleString()} requests`} />)}</datalist>
        {kind === 'eval' && <label>Eval test <select value={selected === group.all || !selected ? '' : name}
          onChange={event => setName(event.target.value)}>
          <option value="">All eval tests</option>
          {group.tests.map(test => <option key={test.name} value={test.name}>{test.name}</option>)}
        </select></label>}
      </div>
      <p className="sub">Sampled {snapshot.sampled_at} UTC · Dates grouped by completion · The sampling day is partial.</p>
      {!selected ? <p>Choose a known CI test name from the suggestions.</p> : <>
        <div className="tiles throughput-tiles">
          {percentiles.map(({ key, color }) => <div className="tile" key={key}>
            <div className="tilek" style={{ color }}>{key}</div><div className="tilev">{duration(selected.overall[key])}</div>
          </div>)}
          <div className="tile"><div className="tilek">Completed requests</div>
            <div className="tilev">{selected.overall.n.toLocaleString()}</div></div>
        </div>
        {selected.overall.n ? <DailyChart daily={selected.daily} /> : <p>No completed requests for this selection.</p>}
      </>}
    </>}
  </section>;
}
