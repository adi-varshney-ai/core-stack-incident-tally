import { useState } from 'react';
import type { PrTimeline as Timeline } from '../types';
import { duration, waitLabel } from '../prWait';
import { activityColor, fitWindow, requestColor, zoomWindow } from '../prTimelineWindow';
import type { TimeWindow } from '../prTimelineWindow';

const COLORS: Record<string, string> = {
  pass: '#25816a', fail: '#b83d42', error: '#a56400', cancelled: '#777c85',
  running: '#2f70c6', queued: '#7864af', pending: '#7864af',
  received: '#7864af', downloading: '#7864af', blocked: '#955f9f',
};
const color = (outcomes: string[]) => outcomes.length === 1 ? COLORS[outcomes[0]] ?? '#536472' : '#536472';
const parseUtc = (at: string) => Date.parse(at.replace(' ', 'T') + (/[zZ]$|[+-]\d{2}:?\d{2}$/.test(at) ? '' : 'Z'));
const utc = (at: string | null) => at ? new Date(parseUtc(at)).toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : 'unknown';
const PAGE_SIZE = 50;

export default function PrTimeline({ data }: { data: Timeline }) {
  const [page, setPage] = useState(0);
  const [window, setWindow] = useState<TimeWindow | null>(null);
  const valid = data.batches.filter((batch) => batch.timing_available && batch.start_at && batch.end_at);
  const missing = data.batches.filter((batch) => !batch.timing_available);
  const full = { from: data.range.start ? Date.parse(data.range.start) : NaN,
    to: data.range.end ? Date.parse(data.range.end) : NaN };
  const positioned = Number.isFinite(full.from) && Number.isFinite(full.to);
  const idleKnown = data.wait_time.complete && !data.wait_time.provisional
    && !!data.wait_time.sampled_at && parseUtc(data.wait_time.sampled_at) >= full.to;
  const { from, to } = window ? fitWindow(full, window) : full;
  const inWindow = valid.filter((batch) => Date.parse(batch.start_at!) <= to && Date.parse(batch.end_at!) >= from);
  const percent = (at: string) => Math.max(0, Math.min(100, 100 * (Date.parse(at) - from) / Math.max(1, to - from)));
  const close = data.lifecycle.closed_at;
  const pages = Math.max(1, Math.ceil(inWindow.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const first = Math.max(0, inWindow.length - (current + 1) * PAGE_SIZE);
  const last = inWindow.length - current * PAGE_SIZE;
  const shown = inWindow.slice(first, last);
  const updateWindow = (next: TimeWindow) => { setWindow(fitWindow(full, next)); setPage(0); };
  const pan = (direction: number) => {
    const step = direction * (to - from) / 2;
    updateWindow({ from: from + step, to: to + step });
  };
  const visible = (at: string | null) => !!at && Date.parse(at) >= from && Date.parse(at) <= to;
  const markers = () => <>
    {visible(data.lifecycle.opened_at) && <span className="pr-timeline-open-marker" style={{ left: `${percent(data.lifecycle.opened_at!)}%` }} />}
    {visible(close) && <span className="pr-timeline-close-marker" style={{ left: `${percent(close!)}%` }} />}
  </>;
  return <section className="pr-timeline" aria-label="PR simulation timeline">
    <h4>Simulation time cost &amp; PR timeline</h4>
    <p><b>{waitLabel(data.wait_time)}</b> non-overlapping sim wait across stored PR history.
      {' '}Opened: {utc(data.lifecycle.opened_at)} · {close
        ? `${data.lifecycle.merged_at ? 'Merged' : 'Closed'}: ${utc(close)}`
        : data.lifecycle.state === 'open' ? 'Still open' : 'Closure unknown'}
      {' '}· Last successful sim: {utc(data.lifecycle.last_success_at)}.</p>
    <p className="sub">{data.scope} This differs from the date-filtered wait total in the PR table.
      {' '}Orange/red bars are commit CI; blue bars are adhoc assessments/evals.
      Bars span ADP submission through finish/cancellation, including queue/setup.
      Each row is a separate request, so concurrent requests stack vertically.
      Commit labels identify the tested commit; they are not commit push timestamps.
      {' '}GitHub lifecycle metadata may be cached for up to 15 minutes.</p>
    {!data.lifecycle.opened_at && <p className="summary-error">GitHub lifecycle dates are unavailable. No PR opening time is inferred from its batches.</p>}
    {!data.wait_time.complete && <p className="summary-error">Partial history: some PR-lifetime dates or batch timestamps have not been sampled. Known wait time is a lower bound.</p>}
    <p className="sub">Requests sampled as of {utc(data.wait_time.sampled_at)}.
      {data.wait_time.provisional && ' Running intervals end at their sample time, not the current clock.'}</p>
    {close && <p>
      <b>{data.active_at_close}</b> requests observed active at {data.lifecycle.merged_at ? 'merge' : 'closure'}
      {' · '}<b>{data.started_after_close}</b> started afterward
      {' · '}<b>{duration(data.post_close_seconds ?? 0)}</b> observed sim time after closure (overlaps counted once).
      {' '}This is a follow-up signal, not proof of misuse.
    </p>}
    {positioned && <>
      <div className="pr-timeline-controls" role="group" aria-label="Timeline window">
        <label>Window start (UTC)<input aria-label="Timeline window start (UTC)" type="datetime-local" step="1"
          value={new Date(from).toISOString().slice(0, 19)}
          min={new Date(full.from).toISOString().slice(0, 19)} max={new Date(to).toISOString().slice(0, 19)}
          onChange={(event) => {
            const value = Date.parse(event.target.value + 'Z');
            if (Number.isFinite(value)) updateWindow({ from: Math.min(value, to - 1000), to });
          }} /></label>
        <label>Window end (UTC)<input aria-label="Timeline window end (UTC)" type="datetime-local" step="1"
          value={new Date(to).toISOString().slice(0, 19)}
          min={new Date(from).toISOString().slice(0, 19)} max={new Date(full.to).toISOString().slice(0, 19)}
          onChange={(event) => {
            const value = Date.parse(event.target.value + 'Z');
            if (Number.isFinite(value)) updateWindow({ from, to: Math.max(from + 1000, value) });
          }} /></label>
        <button className="chip" onClick={() => { setWindow(null); setPage(0); }}>Full PR lifespan</button>
        <button className="chip" onClick={() => updateWindow({ from: Math.max(full.from, full.to - 86400_000), to: full.to })}>Last 24h</button>
        <button className="chip" onClick={() => updateWindow(zoomWindow(full, { from, to }, 0.5))}>Zoom in</button>
        <button className="chip" onClick={() => updateWindow(zoomWindow(full, { from, to }, 2))}>Zoom out</button>
        <button className="chip" disabled={from <= full.from} onClick={() => pan(-1)}>← Earlier</button>
        <button className="chip" disabled={to >= full.to} onClick={() => pan(1)}>Later →</button>
      </div>
      <ul className="pr-timeline-legend">
        <li><span style={{ background: '#a6a8ad' }} />{idleKnown ? 'Idle (no sim)' : 'No observed sim (coverage partial or stale)'}</li>
        <li><span style={{ background: requestColor('COMMIT_TEST') }} />Commit CI</li>
        <li><span style={{ background: requestColor('ADHOC_ASSESSMENT') }} />Adhoc assessment / eval</li>
        <li><span style={{ background: activityColor(['commit_ci', 'adhoc']) }} />Both running</li>
        {valid.some((b) => !['COMMIT_TEST', 'ADHOC_ASSESSMENT'].includes(b.request_type)) &&
          <li><span style={{ background: requestColor('OTHER') }} />Other request type</li>}
        <li>Red dashed line: PR merged/closed</li>
      </ul>
      <p className="sub">Scroll the chart horizontally/vertically, or use the UTC window and zoom controls to focus. Summary totals always include the full stored PR history.</p>
      <div className="pr-timeline-scroll" tabIndex={0} aria-label="Batch timeline; scroll to inspect">
      <div className="pr-timeline-lanes">
        <div className="pr-timeline-row pr-timeline-axis">
          <span>Time (UTC)</span>
          <div>{[0, 0.25, 0.5, 0.75, 1].map((fraction) =>
            <span key={fraction} style={{ left: `${fraction * 100}%`, transform: `translateX(-${fraction * 100}%)` }}>
              {utc(new Date(from + fraction * (to - from)).toISOString()).replace(' UTC', '')}
            </span>)}</div>
        </div>
        <div className="pr-timeline-row">
          <span>PR activity (idle is gray)</span>
          <div className="pr-timeline-track pr-timeline-activity" aria-label="PR activity and idle time">
            {data.activity.filter((segment) => Date.parse(segment.start_at) < to && Date.parse(segment.end_at) > from).map((segment) => {
              const description = `${segment.types.length ? segment.types.join(' + ') : idleKnown ? 'Idle' : 'No observed batch'} · ${utc(segment.start_at)} → ${utc(segment.end_at)}`;
              return <span className="pr-timeline-batch" key={segment.start_at} role="img" aria-label={description} title={description}
                style={{ left: `${percent(segment.start_at)}%`, width: `${percent(segment.end_at) - percent(segment.start_at)}%`,
                  background: activityColor(segment.types) }} />;
            })}
            {markers()}
          </div>
        </div>
        <div className="pr-timeline-row">
          <span>PR lifecycle</span>
          <div className="pr-timeline-track" aria-label="PR lifecycle markers">
            {data.lifecycle.opened_at && <span className="pr-timeline-pr-span" style={{
              left: `${percent(data.lifecycle.opened_at)}%`,
              width: `${Math.max(0, percent(close ?? data.range.end!) - percent(data.lifecycle.opened_at))}%`,
            }} />}
            {markers()}
            <span className="sub">{close ? 'Open → merged/closed' : 'Open → last observed batch'}</span>
          </div>
        </div>
        {shown.map((batch) => {
          const left = percent(batch.start_at!);
          const width = Math.max(0, percent(batch.end_at!) - left);
          const description = `${batch.ci_name} · ${batch.request_type} · ${batch.cluster} · request ${batch.request_id} · commit ${batch.commit_sha ?? 'unknown'} · ${batch.outcome} · ${utc(batch.start_at)} → ${utc(batch.end_at)}${batch.ongoing ? ' (sampled, still active)' : ''}`;
          return <div className="pr-timeline-row" key={`${batch.cluster}:${batch.request_id}`}>
            <span className="pr-timeline-label" title={description}>
              {batch.url ? <a href={batch.url} target="_blank" rel="noreferrer">{batch.ci_name}</a> : batch.ci_name}
              <small>{batch.request_type} · {batch.commit_sha?.slice(0, 8) ?? 'unknown commit'}</small>
              <small>{batch.cluster === 'frontier_oci' ? 'OCI prod' : 'OCI staging'} · #{batch.request_id}
                {' · '}{batch.outcome}{batch.active_at_close ? ' · active at closure' : batch.started_after_close ? ' · started after closure' : ''}</small>
            </span>
            <div className="pr-timeline-track">
              {markers()}
              <span className={`pr-timeline-batch${batch.ongoing ? ' ongoing' : ''}`} role="img" tabIndex={0} aria-label={description} title={description}
                style={{ left: `${left}%`, width: `${Math.max(width, 0.15)}%`, background: requestColor(batch.request_type) }} />
            </div>
          </div>;
        })}
      </div>
      </div>
    </>}
    {!valid.length && <p className="sub">No batches with usable timing are stored for this PR and the selected OCI clusters.</p>}
    {!!valid.length && !inWindow.length && <p className="sub">No batches overlap this time window.</p>}
    {inWindow.length > PAGE_SIZE && <p>
      Showing batches {first + 1}–{last} of {inWindow.length} in this window, {valid.length} total (latest page first). Totals include all batches.
      {' '}<button className="chip" disabled={current === pages - 1} onClick={() => setPage(current + 1)}>Older batches</button>
      {' '}<button className="chip" disabled={!current} onClick={() => setPage(current - 1)}>Newer batches</button>
    </p>}
    <h4>Non-overlapping wait by final/current outcome</h4>
    <p className="sub">Overlapping different outcomes have their own combined segment, so these durations add up to the union total.</p>
    <div className="pr-timeline-outcome-bar" role="img" aria-label="Wait time split into non-overlapping outcome combinations">
      {data.outcome_time.map((part) => <span key={part.outcomes.join(',')} title={`${part.outcomes.join(' + ')}: ${duration(part.seconds)}`}
        style={{ flexGrow: part.seconds, background: color(part.outcomes) }} />)}
    </div>
    <ul className="pr-timeline-legend">{data.outcome_time.map((part) =>
      <li key={part.outcomes.join(',')}><span style={{ background: color(part.outcomes) }} />
        {part.outcomes.join(' + ')}: <b>{duration(part.seconds)}</b></li>)}</ul>
    {missing.length > 0 && <details>
      <summary>{missing.length} requests with unavailable/incomplete timing</summary>
      <ul>{missing.map((batch) => <li key={`${batch.cluster}:${batch.request_id}`}>{batch.ci_name} · {batch.request_type} · {batch.cluster} #{batch.request_id}
        {' · '}{batch.outcome} · commit {batch.commit_sha?.slice(0, 8) ?? 'unknown'}</li>)}</ul>
    </details>}
  </section>;
}
