import { useEffect, useState } from 'react';
import { fetchQueue, fetchThroughput } from '../api';
import { daysAgo } from '../prCostUrl';
import { eta, fmt, label, matches, pace, peakRunning, queueCapacity, queueNames, staleAt, totals, waiting } from '../queue';
import type { Lane, QueueData, QueueLine } from '../queue';
import type { ThroughputResponse } from '../types';
import { Burndown, Insights } from './QueueCharts';
import './queue.css';

function duration(seconds: number) {
  if (seconds < 60) return '<1 min';
  return seconds < 3600 ? `${Math.round(seconds / 60)} min` : `${Math.floor(seconds / 3600)}h ${Math.floor(seconds % 3600 / 60)}m`;
}

function Requesters({ lines, choose }: { lines: QueueLine[]; choose: (name: string) => void }) {
  const users = new Map<string, { pending: number; running: number; batches: Set<number> }>();
  for (const line of lines) {
    const name = line.requester || 'Unknown';
    const row = users.get(name) ?? { pending: 0, running: 0, batches: new Set<number>() };
    row.pending += waiting(line);
    row.running += line.running;
    if (line.batch_id != null) row.batches.add(line.batch_id);
    users.set(name, row);
  }
  const ordered = [...users.entries()].sort((a, b) => b[1].pending - a[1].pending || b[1].running - a[1].running);
  const total = ordered.reduce((n, [, r]) => n + r.pending, 0);
  return <section className="panel"><h3>Requesters</h3><div className="sub">Select a requester to filter serve order.</div>
    <div className="tblwrap queue-people"><table className="mini"><thead><tr><th>Requester</th><th>Waiting</th><th>Share</th><th>Running</th><th>Batches</th></tr></thead>
      <tbody>{ordered.map(([name, row]) => <tr key={name}>
        <td><button className="sortbtn" onClick={() => choose(name)}>{name}</button></td>
        <td className="num">{fmt(row.pending)}</td><td className="num">{total ? `${(100 * row.pending / total).toFixed(1)}%` : '—'}</td>
        <td className="num">{fmt(row.running)}</td><td className="num">{row.batches.size}</td>
      </tr>)}</tbody></table></div></section>;
}

function ServeOrder({ lines, host, at, stale }: { lines: QueueLine[]; host: string; at: number; stale: boolean }) {
  const [filter, setFilter] = useState('');
  const [requester, setRequester] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const visible = lines.filter(row => (!pending || waiting(row) + row.stalled > 0) &&
    matches(row, filter, requester));
  return <div className="queue-order">
    <Requesters lines={lines} choose={name => { setRequester(name); setFilter(name); }} />
    <section className="panel"><div className="queue-row"><h3>Serve order</h3>
      <input type="search" aria-label="Filter serve order" value={filter} placeholder="Batch or requester" onChange={e => { setFilter(e.target.value); setRequester(null); }} />
      {requester != null && <button className="chip" aria-pressed="true" onClick={() => { setRequester(null); setFilter(''); }}>Exact requester ×</button>}
      <label><input type="checkbox" checked={pending} onChange={e => setPending(e.target.checked)} /> Hide running only</label>
      <span>{visible.length} of {lines.length} rows</span></div>
      <div className="sub">One row per batch run, queue and priority. Ahead counts sims in that queue before its first waiting sim. Estimates are UTC, not reservations.</div>
      {!visible.length ? <p>No matching work.</p> : <div className="tblwrap queue-lines"><table><thead><tr>
        <th>Batch · requester</th><th>Est. finish</th><th>Queue</th><th>Priority</th><th>Ahead</th><th>Not started</th><th>Running</th><th>Stalled</th><th>Wait</th><th>Next start</th>
      </tr></thead><tbody>{visible.map(r => <tr key={JSON.stringify([r.queue_name, r.batch_run_id, r.priority])}>
        <td>{r.batch_id == null ? 'Unlinked' : <a href={`https://${host}/cloud_engine/results/test/${r.batch_id}`} target="_blank" rel="noreferrer">#{r.batch_id}</a>}
          {' · '}{r.requester || 'Unknown'}<div className="trunc sub" title={r.name ?? ''}>{r.name || `Run ${r.batch_run_id ?? '—'}`}</div></td>
        <td>{stale ? '—' : r.stalled ? 'Stalled' : eta(at, r.finish_s)}</td>
        <td>{label(r.queue_name)}</td><td className="num">{fmt(r.priority)}</td><td className="num">{r.first_place == null ? '—' : fmt(r.first_place - 1)}</td>
        <td className="num" title={`${r.enqueued} enqueued · ${r.starting} starting`}>{fmt(waiting(r))}</td><td className="num">{fmt(r.running)}</td>
        <td className="num">{fmt(r.stalled)}</td><td>{r.oldest ? duration(Math.max(0, at - Date.parse(r.oldest)) / 1000) : '—'}</td>
        <td>{stale ? '—' : r.enqueued ? eta(at, r.start_s) : r.starting ? 'Starting' : r.running ? 'Running' : '—'}</td>
      </tr>)}</tbody></table></div>}
    </section>
  </div>;
}

function Queues({ lanes, data, history, stale, at, select }: {
  lanes: Lane[]; data: QueueData; history: ThroughputResponse | null; stale: boolean; at: number; select: (q: string) => void;
}) {
  return <section className="panel"><h3>Queues</h3>
    <div className="tblwrap"><table><thead><tr><th>Queue</th><th>Enqueued</th><th>Starting</th><th>Running</th><th>Stalled</th>
      <th>Ended · 60m</th><th>Peak UTC hour · 7d</th><th>Pace</th><th>Backlog clears</th><th>Est. finish</th></tr></thead>
      <tbody>{lanes.map(q => {
        const peakRate = queueCapacity(history, q.queue_name).peak_per_hour;
        const peakConcurrency = peakRunning(history, data.hourly, q.queue_name);
        return <tr key={q.queue_name}><td><button className="sortbtn" onClick={() => select(q.queue_name)}>{label(q.queue_name)}</button></td>
          {[q.enqueued, q.starting, q.running, q.stalled, q.rate, peakRate].map((value, i) => <td key={i} className="num">{fmt(value)}</td>)}
          <td>{stale ? 'Stale' : pace(q, peakRate, peakConcurrency)}</td>
          <td>{stale ? '—' : !waiting(q) ? 'Clear' : q.rate ? eta(at, q.drain_s) : 'No rate'}</td>
          <td>{stale ? '—' : q.stalled ? 'Stalled' : !waiting(q) && !q.running ? 'Idle' : q.rate ? eta(at, q.finish_s) : 'No rate'}</td></tr>;
      })}</tbody></table></div>
    <details className="sub"><summary>How pace, stalled claims and estimates work</summary>
      Not started includes enqueued and recently claimed sims. Claims older than two hours or missing a dequeue time are stalled and excluded from drain estimates.
      Each queue runs in parallel at its last 60 minutes of exits, with no new arrivals. Clearance covers waiting work. Finish includes running work.
      Batches use priority, enqueue time and run ID. Running-only rows use the time to turn over the running pool, not individual runtimes.
      Keeping up means the backlog enqueued is no larger than the queue’s busiest complete UTC hour in the last seven UTC days.
      Above that, full pace means at least 70% of peak throughput or 70% of peak concurrency.
      No movement means no starts in progress, running sims or recent exits. <a href="#reference/throughput">Full method</a>
    </details>
  </section>;
}

export default function QueueTab() {
  const [queue, setQueue] = useState<QueueData | null>(null);
  const [history, setHistory] = useState<ThroughputResponse | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [historyError, setHistoryError] = useState('');
  const [now, setNow] = useState(Date.now);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    const poll = () => {
      setNow(Date.now());
      fetchQueue().then(q => { if (active) { setQueue(q); setError(''); } })
        .catch(e => { if (active) setError(String(e)); });
      fetchThroughput(daysAgo(6), daysAgo(-1)).then(h => { if (active) { setHistory(h); setHistoryError(''); } })
        .catch(e => { if (active) setHistoryError(String(e)); });
    };
    poll();
    const timer = window.setInterval(poll, 60000);
    return () => { active = false; window.clearInterval(timer); };
  }, [revision]);
  const snap = queue?.snapshot;
  const at = snap ? Date.parse(snap.taken_at) : 0;
  const stale = !!error || !!queue?.stale || !snap || staleAt(snap.taken_at, now);
  const lanes = snap?.queues.filter(q => selected == null || q.queue_name === selected) ?? [];
  const lines = snap?.lines.filter(r => selected == null || r.queue_name === selected) ?? [];
  const total = totals(lanes);
  const moving = lanes.filter(q => q.rate && (waiting(q) || q.running));
  const movingFinish = Math.max(0, ...moving.map(q => q.moving_finish_s ?? 0));
  const unknown = total.stalled + lanes.filter(q => !q.rate).reduce((n, q) => n + waiting(q) + q.running, 0);
  const names = queueNames(queue, history, selected);
  return <div className="queue-tab">
    <div className="queue-row"><h2>Frontier prod · OCI</h2>
      <label>Queue <select value={selected == null ? '' : `q:${selected}`} onChange={e => setSelected(e.target.value ? e.target.value.slice(2) : null)}>
        <option value="">All queues</option>{names.map(name => <option key={name} value={`q:${name}`}>{label(name)}</option>)}
      </select></label>
      <span>{snap ? `As of ${snap.taken_at.slice(0, 19).replace('T', ' ')} UTC` : 'Five-minute samples'} · estimates in UTC</span>
      <button className="btn" onClick={() => setRevision(r => r + 1)}>Reload</button>
    </div>
    {error && <div className="err" role="alert">Queue refresh failed: {error}</div>}
    {!queue && !error && <div role="status">Loading queue…</div>}
    {queue && !snap && <div className="panel">No recent queue sample. The five-minute sampler has not reported yet.</div>}
    {queue && snap && <>
      {stale && <div className="banner" role="alert">Last known state only. Estimates are paused until the next fresh sample.</div>}
      <div className="tiles throughput-tiles">
        <div className="tile"><div className="tilek">Not started</div><div className="tilev">{fmt(waiting(total))}</div>{fmt(total.enqueued)} enqueued · {fmt(total.starting)} starting</div>
        <div className="tile"><div className="tilek">Running</div><div className="tilev">{fmt(total.running)}</div>{fmt(total.stalled)} stalled claims, separate</div>
        <div className="tile"><div className="tilek">Ended · last 60 min</div><div className="tilev">{fmt(total.rate)}</div>Rolling rate at sample time</div>
        <div className="tile"><div className="tilek">{unknown ? 'Est. finish · moving work' : 'Estimated finish'}</div>
          <div className="tilev">{stale ? '—' : movingFinish ? eta(at, total.finish_s ?? movingFinish) : unknown ? 'Unknown' : 'Idle'}</div>
          {stale ? 'Stale sample' : unknown ? `${fmt(unknown)} without an estimate` : 'No new arrivals assumed'}</div>
      </div>
      <Burndown data={queue} lanes={lanes} selected={selected} stale={stale} now={now} />
      {!!lanes.length && <Queues lanes={lanes} data={queue} history={history} stale={stale} at={at} select={setSelected} />}
      {lines.length ? <ServeOrder key={JSON.stringify(selected)} lines={lines} host={queue.host} at={at} stale={stale} /> : <div className="panel">No active work in this selection at sample time.</div>}
    </>}
    {historyError && <div role="alert">Throughput refresh failed: {historyError}</div>}
    {history && <Insights data={history} queue={queue} selected={selected} now={now} />}
  </div>;
}
