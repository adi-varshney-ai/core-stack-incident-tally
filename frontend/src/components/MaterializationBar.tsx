import { useEffect, useRef, useState } from 'react';
import { fetchMaterialization, refreshDashboards } from '../api';
import type { MaterializationStatus } from '../api';

export default function MaterializationBar({ tab, onUpdated }: { tab: string; onUpdated: () => void }) {
  const [status, setStatus] = useState<MaterializationStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const revision = useRef('');
  const callback = useRef(onUpdated);
  callback.current = onUpdated;

  useEffect(() => {
    let active = true;
    const poll = async () => {
      try {
        const value = await fetchMaterialization();
        if (!active) return;
        setStatus(value);
        const next = JSON.stringify(value.dashboards.map((d) => d.refreshed_at));
        if (!value.running) {
          if (revision.current && revision.current !== next) callback.current();
          revision.current = next;
        }
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : String(e));
      }
    };
    void poll();
    const timer = window.setInterval(() => void poll(), 15000);
    return () => { active = false; window.clearInterval(timer); };
  }, []);

  const scenarios = tab === 'scenariocost';
  const refresh = async () => {
    if (!window.confirm(scenarios
      ? 'Re-sample scenario facts for today, yesterday and any missing day? This takes up to 20 minutes. Settled days are not touched.'
      : 'Re-sample the last 7 days of the Trend and PR cost dashboards and refresh PR owners? This takes up to 20 minutes. Older data is not touched.')) return;
    setBusy(true);
    setError('');
    try { await refreshDashboards(scenarios ? 'scenarios' : undefined); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally {
      try {
        const value = await fetchMaterialization();
        setStatus(value);
        if (!value.running) {
          revision.current = JSON.stringify(value.dashboards.map((d) => d.refreshed_at));
          callback.current();
        }
      } catch { /* polling retries */ }
      setBusy(false);
    }
  };

  return <section className="status" aria-label="Dashboard materialization" aria-live="polite">
    <span>Stored samples, refreshed hourly: recent data is re-sampled and older data is kept as sampled.
      {' '}{tab === 'scenariocost' ? 'Scenario dates and clusters are selected below.'
        : <>Default view: last 3 calendar months{status ? ` (${status.window.start} → ${status.window.end}, UTC, end exclusive)` : ''}.</>}
      {' '}Load older history with a backfill.</span>
    <button type="button" className="btn" disabled={!status || busy || status.running} onClick={() => void refresh()}>
      {busy || status?.running ? 'Refreshing…' : scenarios ? 'Refresh scenario facts' : 'Refresh last 7 days'}
    </button>
    <span>{scenarios
      ? 'Scenario facts refresh hourly at :30, separately from Trend and PR cost (:00); a dense day takes 8+ queries.'
      : 'Refresh re-samples the last 7 days of Trend and PR cost; it takes up to 20 minutes.'}</span>
    {error && <span className="err" role="alert">{error}</span>}
    {status?.dashboards.filter((d) => d.dashboard === (scenarios ? 'scenarios' : tab)).map((d) => {
      const stale = !d.refreshed_at || Date.now() - Date.parse(`${d.refreshed_at.replace(' ', 'T')}Z`) > 2 * status.cadence_seconds * 1000;
      return <span key={d.dashboard} className={stale || d.last_run?.error ? 'err' : ''}>
        <strong>{scenarios ? 'scenario facts' : d.dashboard}</strong>: {d.refreshed_at ? `${d.refreshed_at} UTC` : 'never sampled'}
        {stale && ' · stale / hourly task needs attention'}
        {d.last_run?.elapsed_ms != null && ` · last attempt ${(d.last_run.elapsed_ms / 1000).toFixed(1)}s`}
        {d.last_run?.error && ` · failed: ${d.last_run.error}`}
      </span>;
    })}
  </section>;
}
