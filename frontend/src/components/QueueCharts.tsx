import { useLayoutEffect, useRef, useState } from 'react';
import { niceMax } from '../chartScale';
import { backlog, clock, fmt, forecast, HOUR, insightSlots, label, peakRunning, queueCapacity, waiting } from '../queue';
import type { Lane, QueueData } from '../queue';
import type { ThroughputResponse } from '../types';

const W = 960, left = 53, right = 18, width = W - left - right;
const colors = ['var(--s1)', 'var(--s3)', 'var(--s2)'];
const names = ['Object sim', 'Log sim', 'Other queues'];
const stamp = (time: number) => new Date(time).toISOString().slice(5, 16).replace('T', ' ');
interface Mark { at: number; values: number[] | null; detail: string; high?: boolean; partial?: boolean }
interface Guide { value: number; text: string; dashed: boolean }

/** Shared time domain, separate vertical scales. A missing observation is never a zero bar. */
function Bars({ title, marks, from, to, step, guides = [], projected = [], small, split, hourly }: {
  title: string; marks: Mark[]; from: number; to: number; step: number; guides?: Guide[];
  projected?: { at: number; value: number }[]; small?: boolean; split?: boolean; hourly?: boolean;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = el.scrollWidth; // Narrow screens open on the newest observations.
  }, []);
  const [hover, setHover] = useState<number | null>(null);
  const y0 = small ? 80 : 146, top = 12;
  const x = (t: number) => left + (t - from) * width / (to - from);
  const bar = Math.min(24, Math.max(1, x(from + step) - left - 2));
  const sum = (m: Mark) => m.values?.reduce((n, v) => n + v, 0) ?? 0;
  const max = niceMax(Math.max(1, ...marks.map(sum), ...guides.map(g => g.value), ...projected.map(p => p.value)));
  const y = (n: number) => y0 - n / max * (y0 - top);
  const selected = hover == null ? null : marks[hover];
  const interval = hourly ? 24 * HOUR : HOUR;
  const firstTick = Math.ceil(from / interval) * interval;
  const ticks = Array.from({ length: Math.ceil((to - firstTick) / interval) }, (_, i) => firstTick + i * interval);
  const readout = (m: Mark) => `${stamp(m.at)} UTC · ${m.detail}${m.partial ? ' · partial' : m.high ? ' · high load' : ''}`;
  return <div className="queue-bars">
    <div className="queue-row"><b>{title}</b>{guides.map(g => <span key={g.text} className="queue-guide">
      <i style={{ borderTopStyle: g.dashed ? 'dashed' : 'solid' }} />{g.text} {fmt(g.value)}</span>)}</div>
    <div className="queue-scroll" ref={scroller}><svg role="img" aria-label={title} viewBox={`0 0 ${W} ${y0 + 24}`}
      tabIndex={0} onFocus={() => setHover(marks.length - 1)} onBlur={() => setHover(null)}
      onKeyDown={e => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault();
          setHover(Math.max(0, Math.min(marks.length - 1, (hover ?? marks.length) + (e.key === 'ArrowLeft' ? -1 : 1))));
        }
      }} onPointerLeave={() => setHover(null)}>
      {[0, 0.5, 1].map(f => <g key={f}>
        <line x1={left} x2={W - right} y1={y(f * max)} y2={y(f * max)} stroke="var(--rule)" />
        <text x={left - 8} y={y(f * max) + 4} textAnchor="end">{fmt(f * max)}</text>
      </g>)}
      {ticks.map((t, i) => <text key={i} x={x(t)} y={y0 + 17} textAnchor={!i ? 'start' : i === ticks.length - 1 ? 'end' : 'middle'}>
        {hourly ? stamp(t) : clock(t)}</text>)}
      {marks.map((m, i) => {
        const cx = x(m.at + (hourly ? step / 2 : 0));
        let base = 0;
        return <g key={m.at} onPointerEnter={() => setHover(i)} onPointerDown={() => setHover(i)}>
          <rect x={cx - (bar + 2) / 2} width={bar + 2} y={top} height={y0 - top}
            fill={i === hover ? 'var(--accent-soft)' : 'transparent'} />
          {m.values?.map((v, j) => {
            const height = y(base) - y(base + v);
            base += v;
            if (!v) return null;
            return <rect key={j} x={cx - bar / 2} y={y(base)} width={bar} height={Math.max(0.7, height - (base > v ? 2 : 0))}
              fill={split ? colors[j] : small ? 'var(--fg2)' : 'var(--s1)'} opacity={m.partial ? 0.35 : guides.length && !m.high ? 0.62 : 1} />;
          })}
          {m.high && <rect x={cx - bar / 2} y={y(base)} width={bar} height={3} fill="var(--fg)" />}
          {m.values && !base && <circle cx={cx} cy={y0} r="1.6" fill="var(--fg2)" />}
        </g>;
      })}
      {guides.map(g => <line key={g.text} x1={left} x2={W - right} y1={y(g.value)} y2={y(g.value)}
        stroke="var(--fg2)" strokeWidth="1.5" strokeDasharray={g.dashed ? '6 4' : undefined} pointerEvents="none" />)}
      {projected.length > 1 && <polyline points={projected.map(p => `${x(p.at)},${y(p.value)}`).join(' ')}
        fill="none" stroke="var(--fg)" strokeWidth="2" strokeDasharray="5 3"><title>Projected not started at the last hour’s rate</title></polyline>}
    </svg></div>
    <div className="queue-row sub"><span aria-live="polite">{selected ? readout(selected) : 'UTC · Hover or use ← / → for values. Gaps are unsampled.'}</span>
      <details><summary>Data table</summary><div className="tblwrap"><table className="mini"><thead><tr><th>UTC</th><th>{title}</th></tr></thead>
        <tbody>{marks.map(m => <tr key={m.at}><td>{stamp(m.at)}</td><td>{m.detail}{m.partial ? ' · partial' : m.high ? ' · high load' : ''}</td></tr>)}</tbody>
      </table></div></details>
    </div>
  </div>;
}

export function Burndown({ data, lanes, selected, stale, now }: {
  data: QueueData; lanes: Lane[]; selected: string | null; stale: boolean; now: number;
}) {
  const [split, setSplit] = useState(true);
  const points = data.points;
  if (!points.length) return <div className="panel">No backlog observations in the last six hours.</div>;
  const at = Date.parse(points[points.length - 1].taken_at);
  const step = HOUR / 12;
  const moving = stale ? [] : lanes.filter(q => waiting(q) && q.rate > 0);
  const stopped = lanes.filter(q => waiting(q) && !q.rate).reduce((n, q) => n + waiting(q), 0);
  const seconds = [...new Set(moving.map(q => q.drain_s ?? 0))].sort((a, b) => a - b);
  const end = seconds[seconds.length - 1] ?? 0;
  const to = Math.max(now + step, at + Math.min(2 * HOUR, Math.max(HOUR / 2, end * 1000 + step)));
  const times = [0, ...seconds.filter(s => at + s * 1000 <= to)];
  if (at + end * 1000 > to) times.push((to - at) / 1000);
  const projected = times.map(s => ({ at: at + s * 1000, value: stopped + (forecast(moving, s) ?? 0) }));
  const axis = { from: now - 6 * HOUR, to, step };
  const stacked = selected === null && split;
  const due = end > 0 && at + end * 1000 < now;
  const pending = points.map(p => {
    const parts = backlog(p, selected), total = parts.reduce((a, b) => a + b, 0);
    return { at: Date.parse(p.taken_at), values: stacked || selected != null ? parts : [total],
      detail: `${fmt(total)} not started` + (stacked ? ' · ' + parts.map((v, i) => `${names[i]} ${fmt(v)}`).join(' · ') : '') };
  });
  const running = points.map(p => {
    const n = Object.entries(p.queues).reduce((a, [k, q]) => a + (selected == null || k === selected ? q.running : 0), 0);
    return { at: Date.parse(p.taken_at), values: [n], detail: `${fmt(n)} running` };
  });
  return <section className="panel">
    <div className="queue-row"><h3>Backlog · last 6 hours</h3>
      {selected == null && <button className="chip" aria-pressed={split} onClick={() => setSplit(!split)}>Split by queue</button>}
      {stacked && <div className="legend">{names.map((name, i) => <span key={name}><i style={{ background: colors[i] }} />{name} {fmt(backlog(points[points.length - 1], null)[i])}</span>)}</div>}
    </div>
    <div className="sub">{stale ? 'Stale sample. Projection paused.' : due ? 'Projected clearance has passed. Awaiting the next observation.' : end ? `Dashed line: moving queues clear by ${stamp(at + end * 1000)} UTC at their last-hour rates, assuming no arrivals.` : 'No moving backlog to project.'}
      {!stale && stopped > 0 && ` ${fmt(stopped)} waiting without a measured rate.`} Stalled claims excluded.</div>
    <Bars {...axis} title={selected == null ? "Not started" : `Not started · ${label(selected)}`} marks={pending} projected={due ? [] : projected} split={stacked || selected != null} />
    <Bars {...axis} title="Running" marks={running} small />
  </section>;
}

export function Insights({ data, queue, selected, now }: {
  data: ThroughputResponse; queue: QueueData | null; selected: string | null; now: number;
}) {
  const slots = insightSlots(data, queue?.hourly ?? {}, selected, now);
  const stats = queueCapacity(data, selected);
  const { max_load_level: level, peak_per_hour: peak, peak_hour: peakHour } = stats;
  const running = peakRunning(data, queue?.hourly ?? {}, selected);
  const axis = { from: Date.parse(`${data.start}T00:00Z`), to: Date.parse(`${data.end}T00:00Z`), step: HOUR, hourly: true };
  const guides = peak && level ? [{ text: 'Peak', value: peak, dashed: true }, { text: 'High load ≥', value: level, dashed: false }] : [];
  return <section className="panel">
    <h3>Throughput · last 7 UTC days · {selected == null ? 'All queues' : label(selected)}</h3>
    {!data.hours.length && <p className="banner">No hourly execution samples yet. Queue observations are independent of the throughput backfill.</p>}
    <div className="queue-row"><span>Peak hour <b>{fmt(peak)}</b>{peak && peakHour ? ` · ${peakHour.slice(5).replace('T', ' ')} UTC` : ''}</span>
      <span>Most running · complete hours <b>{fmt(running)}</b></span>
      {level ? <span>High load in <b>{stats.max_load_hours} of {data.summary.hours}</b> complete hours</span>
        : data.hours.length > 0 && <span>{peak === 0 ? 'No executions in complete hours.' : 'No complete UTC hours yet.'}</span>}
    </div>
    <p className="sub">Peak is the largest count in a complete UTC hour. Marked bars reached at least 80% of peak. Lighter partial hours are excluded.
      {' '}Same execution definition as Trend · {data.version} · sampled {data.coverage.sampled_at ? `${data.coverage.sampled_at} UTC` : 'never'}.</p>
    <Bars {...axis} title="Executions ended per UTC hour" guides={guides} marks={slots.map(s => ({ at: s.at,
      values: s.count == null ? null : [s.count], high: !s.partial && s.count != null && !!level && s.count >= level,
      partial: s.partial, detail: `${fmt(s.count)} ended · ${fmt(s.running)} max running` }))} />
    <Bars {...axis} title="Still enqueued near hour end" small marks={slots.map(s => ({ at: s.at,
      values: s.enqueued == null ? null : [s.enqueued], detail: s.enqueued == null ? 'No closing sample' : `${fmt(s.enqueued)} enqueued` }))} />
    <div className="sub">Queue depth requires a sample in the last five minutes of the hour. Running is the highest observed concurrency, not a sum of peaks.</div>
  </section>;
}
