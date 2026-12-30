import { useEffect, useState } from 'react';
import { fetchSimulationCounts } from '../api';
import { niceMax } from '../chartScale';
import { buckets, dayCount, type Bucket, type CountsResponse, type Group } from '../simulationCounts';
import type { ThroughputOutcome, ThroughputSimType } from '../types';

const RANGES = { '7d': 'Past 7 days', '30d': 'Past 30 days', '1m': 'Past 1 month', '3m': 'Past 3 months',
  '6m': 'Past 6 months', '12m': 'Past 12 months' };
type Split = 'outcome' | 'sim_type';
interface Part<K extends string> { key: K; label: string; color: string }
const OUTCOMES: Part<ThroughputOutcome>[] = [
  { key: 'finished', label: 'finished', color: 'var(--s1)' },
  { key: 'error', label: 'error / user error', color: 'var(--s4)' },
  { key: 'timeout', label: 'timeout', color: 'var(--s6)' },
  { key: 'cancelled', label: 'cancelled (after start)', color: 'var(--s7)' },
  { key: 'external', label: 'awaiting external results', color: 'var(--s2)' },
];
const SIM_TYPES: Part<ThroughputSimType>[] = [
  { key: 'object_sim', label: 'object sim', color: 'var(--s1)' },
  { key: 'logsim', label: 'logsim', color: 'var(--s3)' },
  { key: 'other', label: 'other run types', color: 'var(--s7)' },
];

const W = 960;
const H = 260;
const ML = 70;
const MR = 38;
const MT = 12;
const MB = 34;

const fmtInt = (v: number) => Math.round(v).toLocaleString();
const period = (b: Bucket) => b.start === b.last ? b.start : `${b.start} – ${b.last}`;

function CountChart({ slots, split }: { slots: Bucket[]; split: Split }) {
  const parts: Part<string>[] = split === 'outcome' ? OUTCOMES : SIM_TYPES;
  const value = (b: Bucket, k: string) => split === 'outcome' ? b.by_outcome[k as ThroughputOutcome] : b.by_sim_type[k as ThroughputSimType];
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const n = slots.length;
  const bw = (W - ML - MR) / n;
  const ymax = niceMax(Math.max(4, ...slots.map(b => b.n)) * 1.05);
  const y = (v: number) => MT + (H - MT - MB) * (1 - v / ymax);
  const every = Math.max(1, Math.ceil(n / 10));
  const hovered = hover != null ? slots[hover] : null;
  return <div className="throughput-chart">
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Simulation counts by UTC period" onMouseLeave={() => setHover(null)}
      tabIndex={0} onFocus={() => setHover(n - 1)} onBlur={() => setHover(null)} onKeyDown={e => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault();
          setHover(Math.max(0, Math.min(n - 1, (hover ?? n) + (e.key === 'ArrowLeft' ? -1 : 1))));
        }
      }}>
      {[0, 0.25, 0.5, 0.75, 1].map((f) => <g key={f}>
        <line x1={ML} x2={W - MR} y1={y(f * ymax)} y2={y(f * ymax)} stroke="var(--rule)" />
        <text x={ML - 6} y={y(f * ymax) + 4} textAnchor="end" fontSize={10} fill="var(--muted)" fontFamily="var(--font-mono)">{fmtInt(f * ymax)}</text>
      </g>)}
      {slots.map((b, i) => i % every === 0 &&
        <text key={b.start} x={ML + (i + 0.5) * bw} y={H - MB + 16} textAnchor="middle" fontSize={10}
          fill="var(--muted)" fontFamily="var(--font-mono)">{b.start}</text>)}
      {slots.map((h, i) => {
        if (!h.sampled) return <rect key={h.start} x={ML + i * bw} width={bw} y={MT} height={H - MT - MB} fill="var(--rule)" opacity={0.45} />;
        let base = 0;
        return <g key={h.start} opacity={h.partial ? 0.45 : 1}>
          {parts.map((p) => {
            const v = value(h, p.key);
            if (v <= 0) return null;
            const r = <rect key={p.key} x={ML + i * bw + bw * 0.07} width={bw * 0.86} y={y(base + v)} height={y(base) - y(base + v)} fill={p.color} />;
            base += v;
            return r;
          })}
        </g>;
      })}
      {hover != null && <rect x={ML + hover * bw} width={Math.max(bw, 1)} y={MT} height={H - MT - MB} fill="var(--fg2)" opacity={0.12} />}
      <text x={ML} y={H - 4} fontSize={10} fill="var(--muted)">UTC</text>
      <rect x={ML} y={MT} width={W - ML - MR} height={H - MT - MB} fill="transparent"
        onMouseMove={(e) => {
          const r = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
          setHover(Math.max(0, Math.min(n - 1, Math.floor((((e.clientX - r.left) * W) / r.width - ML) / bw))));
        }} />
    </svg>
    <div className="legend">{parts.map((p) => <span key={p.key}><i style={{ background: p.color }} />{p.label}</span>)}</div>
    <div className="throughput-readout" aria-live="polite">
      {hovered ? <><b>{period(hovered)} UTC</b> · {hovered.sampled}/{hovered.expected} days sampled · {' '}
        {hovered.sampled ? `${fmtInt(hovered.n)} ended${hovered.partial ? ' (partial)' : ''} · ` +
          parts.map(p => `${fmtInt(value(hovered, p.key))} ${p.label}`).join(' · ') : 'No samples'}</>
        : 'Hover or use the arrow keys for counts and coverage.'}
    </div>
    <details className="tbldetails" onToggle={e => setTable(e.currentTarget.open)}>
      <summary>Data table</summary>
      {table && <div className="tblwrap" style={{ maxHeight: 320 }}><table><thead><tr><th>UTC dates</th><th>Days sampled</th>
        {parts.map(p => <th key={p.key} className="num">{p.label}</th>)}<th className="num">Total</th></tr></thead>
        <tbody>{slots.map(h => <tr key={h.start}><td>{period(h)}{h.partial && h.sampled > 0 ? ' · partial' : ''}</td>
          <td>{h.sampled}/{h.expected}</td>
          {parts.map(p => <td key={p.key} className="num">{h.sampled ? fmtInt(value(h, p.key)) : '—'}</td>)}
          <td className="num">{h.sampled ? fmtInt(h.n) : '—'}</td></tr>)}</tbody></table></div>}
    </details>
  </div>;
}

export default function SimulationCounts({ refreshVersion }: { refreshVersion: number }) {
  const [range, setRange] = useState('30d');
  const [group, setGroup] = useState<Group>('Daily');
  const [split, setSplit] = useState<Split>('outcome');
  const [data, setData] = useState<CountsResponse | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setError('');
    setData(null);
    fetchSimulationCounts(range).then(r => {
      if (!active) return;
      if (dayCount(r) < 30) setGroup(g => g === 'Monthly' ? 'Daily' : g);
      setData(r);
    }).catch(e => { if (active) setError(String(e)); });
    return () => { active = false; };
  }, [range, refreshVersion]);

  const slots = data ? buckets(data, group) : [];
  const sampled = data ? Object.keys(data.days).length : 0;
  const snapshot = data?.snapshot;
  const total = slots.reduce((sum, b) => sum + b.n, 0);
  return <section className="throughput panel">
    <div className="throughput-controls">
      <select aria-label="Simulation count range" value={range} onChange={e => setRange(e.target.value)}>
        {Object.entries(RANGES).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
      </select>
      <span role="group" aria-label="Group simulations by">
        {(['Daily', 'Weekly', 'Monthly'] as const).map(g => <button key={g} className="chip" aria-pressed={group === g}
          disabled={g === 'Monthly' && (!data || dayCount(data) < 30)} onClick={() => setGroup(g)}>{g}</button>)}
      </span>
      <span className="sub">Frontier prod OCI · UTC · {range.endsWith('m') ? 'full calendar months' : 'through today'}
        {group === 'Weekly' && ' · weeks start Monday'}</span>
    </div>
    {error && <div role="alert" className="status err">{error}</div>}
    {!error && !data && <div className="status">Loading simulation counts…</div>}
    {data && <>
      <div className="tiles throughput-tiles">
        <div className="tile"><div className="tilek">Executions ended{sampled < dayCount(data) ? ' · incomplete' : ''}</div>
          <div className="tilev">{sampled ? fmtInt(total) : '—'}</div>
          <div className="sub">{data.start} – {slots[slots.length - 1].last} · {sampled}/{dayCount(data)} days sampled</div></div>
        <div className="tile"><div className="tilek">Latest queue snapshot · excluded from total</div>
          {snapshot ? <><div className="tilev">{fmtInt(snapshot.enqueued)} queued · {fmtInt(snapshot.running)} running</div>
            <div className="sub">{fmtInt(snapshot.starting)} starting · {fmtInt(snapshot.stalled)} stalled · {snapshot.stale && 'Stale · '}
              {snapshot.taken_at.slice(0, 16).replace('T', ' ')} UTC · <a href="#queue">Queue</a></div></>
            : <div className="sub">No queue sample available</div>}</div>
      </div>
      <p className="sub">One count per simulation that started and ended, by end date. Excludes compile errors and pre-start cancellations.
        {' '}Lighter bars are partial periods. Shaded gaps have no samples. <a href="#reference/throughput">Method</a></p>
      {sampled ? <>
        <div className="throughput-controls"><span>
          <button className="chip" aria-pressed={split === 'outcome'} onClick={() => setSplit('outcome')}>By outcome</button>
          <button className="chip" aria-pressed={split === 'sim_type'} onClick={() => setSplit('sim_type')}>By sim type</button>
        </span></div>
        <CountChart key={group} slots={slots} split={split} />
      </> : <div className="empty">No execution samples in this range. Older dates require a throughput backfill.</div>}
    </>}
  </section>;
}
