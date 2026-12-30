import { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiError, fetchLive, fetchSamples, toCsv } from '../api';
import { recentRange, trendFreshness } from '../trendFreshness';
import type { ClusterInfo, Coverage, Metric, Row, TrendFilters } from '../types';
import { seriesLabel } from '../types';
import DataTable from './DataTable';
import Panel from './Panel';
import SimulationCounts from './SimulationCounts';
import CiTimePanel from './CiTimePanel';

interface Props {
  clusters: ClusterInfo[];
  coverage: Coverage[];
  filters: TrendFilters;
  onChange: (f: TrendFilters) => void;
  refreshVersion: number;
}

// Fixed colors per engine x sim type so a series keeps its hue whatever else is on the chart.
const SERIES_COLORS: Record<string, string> = {
  'csv2 object sim': 'var(--s1)',
  'csv1 object sim': 'var(--s3)',
  'csv1 logsim': 'var(--s4)',
  'csv2 logsim': 'var(--s5)',
};
const POP_COLORS = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)', 'var(--s6)', 'var(--s7)', 'var(--s8)'];

const PANELS = [
  { sim: 'object_sim', engine: 'csv1', title: 'Object sim · csv1' },
  { sim: 'object_sim', engine: 'csv2', title: 'Object sim · csv2' },
  { sim: 'logsim', engine: 'csv1', title: 'Logsim · csv1' },
  { sim: 'logsim', engine: 'csv2', title: 'Logsim · csv2' },
] as const;

export default function TrendTab({ clusters, coverage, filters, onChange, refreshVersion }: Props) {
  const cluster = clusters.find((c) => c.key === filters.cluster) ?? clusters[0];
  const [rows, setRows] = useState<Row[]>([]);
  const [pooledRows, setPooledRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fetchedAt, setFetchedAt] = useState<number | null>(null);
  const [metric, setMetric] = useState<Metric>('ratio_p50');
  const [loadedKey, setLoadedKey] = useState('');
  const [attemptedKey, setAttemptedKey] = useState('');
  useEffect(() => { setAttemptedKey(''); }, [refreshVersion]);

  const live = filters.source === 'live';
  const custom = live && filters.ciNameLike.trim().length > 0;

  const run = useCallback(
    async (refresh: boolean) => {
      setBusy(true);
      setError('');
      setAttemptedKey(JSON.stringify(filters));
      try {
        const range = { start: filters.start, end: filters.end, granularity: filters.granularity };
        if (live) {
          if (custom) {
            const r = await fetchLive({ cluster: cluster.key, ...range, ciNameLike: filters.ciNameLike.trim(), refresh });
            setRows(r.rows);
            setPooledRows(r.rows);
            setFetchedAt(r.fetched_at);
          } else {
            const grouped = await fetchLive({ cluster: cluster.key, ...range, refresh });
            const pooled =
              filters.population === 'all' || !cluster.predicates[filters.population]
                ? await fetchLive({ cluster: cluster.key, ...range, pooled: true, refresh })
                : null;
            setRows(grouped.rows);
            setPooledRows(pooled ? pooled.rows : grouped.rows.filter((r) => r.population === filters.population));
            setFetchedAt(grouped.fetched_at);
          }
        } else {
          const r = await fetchSamples([cluster.key], range, undefined);
          setRows(r.rows);
          setPooledRows(r.rows.filter((x) => x.population === filters.population));
          setFetchedAt(null);
        }
        setLoadedKey(JSON.stringify(filters));
      } catch (e) {
        setError(e instanceof ApiError ? e.message : String(e));
      } finally {
        setBusy(false);
      }
    },
    [filters, live, custom, cluster],
  );

  // Stored samples are free to read, so load them on open and whenever the stored filters change.
  useEffect(() => {
    if (live) return;
    const key = JSON.stringify(filters);
    if (key === attemptedKey) return;
    void run(false);
  }, [filters, live, attemptedKey, run]);

  // Selecting another population in stored mode needs no refetch.
  useEffect(() => {
    if (!live) setPooledRows(rows.filter((x) => x.population === filters.population));
  }, [filters.population, rows, live]);

  const populations = useMemo(() => [...new Set(rows.map((r) => r.population))].sort(), [rows]);
  const popColor = useCallback((name: string) => POP_COLORS[Math.max(0, populations.indexOf(name)) % POP_COLORS.length], [populations]);
  const seriesColor = useCallback((name: string) => SERIES_COLORS[name] ?? 'var(--s2)', []);
  const popKey = useCallback((r: Row) => r.population, []);

  const cov = coverage.filter((c) => c.cluster === cluster.key && c.granularity === filters.granularity);
  const visibleRows = loadedKey === JSON.stringify(filters) ? rows : [];
  const freshness = trendFreshness(visibleRows, filters.end);
  const sub = { ratio_p50: 'p50 of per-run simulated seconds / wall seconds; higher is faster', wall_s_p50: 'median wall seconds per run', sim_s_p50: 'median simulated seconds per run' }[metric];

  const download = () => {
    const blob = new Blob([toCsv(rows)], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `sds_sim_runtime_${cluster.key}_${filters.start}_${filters.end}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <>
      <form
        className="filters"
        onSubmit={(e) => {
          e.preventDefault();
          void run(false);
        }}
      >
        <label>
          Cluster
          <select id="cluster" value={cluster.key} onChange={(e) => onChange({ ...filters, cluster: e.target.value, population: clusters.find((c) => c.key === e.target.value)?.default_population ?? 'all' })}>
            {clusters.map((c) => (
              <option key={c.key} value={c.key}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Population
          <select id="population" value={filters.population} onChange={(e) => onChange({ ...filters, population: e.target.value })} disabled={custom}>
            {cluster.populations.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </label>
        <label>
          Source
          <select id="source" value={filters.source} onChange={(e) => onChange({ ...filters, source: e.target.value as TrendFilters['source'] })}>
            <option value="stored">stored samples</option>
            <option value="live">live query</option>
          </select>
        </label>
        {live && (
          <label>
            CI name LIKE (live only)
            <input id="ci-name-like" placeholder="e.g. run_trucking_eval_verification%" value={filters.ciNameLike} onChange={(e) => onChange({ ...filters, ciNameLike: e.target.value })} />
          </label>
        )}
        <label>
          Start
          <input id="start" type="date" value={filters.start} onChange={(e) => onChange({ ...filters, start: e.target.value })} />
        </label>
        <label>
          End (exclusive)
          <input id="end" type="date" value={filters.end} onChange={(e) => onChange({ ...filters, end: e.target.value })} />
        </label>
        <label>
          Bucket
          <select id="granularity" value={filters.granularity} onChange={(e) => onChange({ ...filters, granularity: e.target.value as TrendFilters['granularity'] })}>
            <option value="week">week</option>
            <option value="day">day</option>
          </select>
        </label>
        <label>
          Metric
          <select id="metric" value={metric} onChange={(e) => setMetric(e.target.value as Metric)}>
            <option value="ratio_p50">ratio p50</option>
            <option value="wall_s_p50">wall s p50</option>
            <option value="sim_s_p50">sim s p50</option>
          </select>
        </label>
        <div className="actions">
          <button type="button" className="btn" disabled={busy} onClick={() => onChange({ ...filters, ...recentRange(), granularity: 'day' })}>
            Last 30 days
          </button>
          <button type="submit" className="btn primary" disabled={busy}>
            {busy ? 'Loading…' : live ? 'Query' : 'Reload'}
          </button>
          {live && <button type="button" className="btn" disabled={busy} onClick={() => void run(true)} title="Bypass the live-query cache; does not change stored samples">
            Refresh live query
          </button>}
        </div>
      </form>

      <div className="status">
        <span>Query target: <strong>{cluster.host}</strong> · Dates and buckets are UTC.</span>
        {error && <span className="err">{error}</span>}
        {loadedKey !== JSON.stringify(filters) && <span>Chart does not yet reflect the selected filters.</span>}
        {!live && visibleRows.length > 0 && (
          <span className={freshness.stale ? 'err' : ''}>
            Latest run bucket: {freshness.newestBucket} · Sampled: {freshness.sampledAt || 'unknown'} UTC.
            {freshness.stale && ' Samples are stale. Use Refresh all dashboards for current stats.'}
            {' '}Current day/week is provisional.
          </span>
        )}
        {!live && cov.length > 0 && (
          <span>
            Coverage at page load: {cov.map((c) => `${c.first} to ${c.last} (${c.buckets} ${filters.granularity} buckets, ${c.method_version})`).join('; ')}.
          </span>
        )}
        {!live && !visibleRows.length && !busy && !error && <span>No stored samples in this range. Load older history with a backfill, or use Refresh last 7 days for recent data.</span>}
        {live && fetchedAt && <span>Queried {new Date(fetchedAt * 1000).toLocaleString()} · {rows.length} rows</span>}
        {rows.length > 0 && (
          <button type="button" className="btn" onClick={download}>
            Download CSV
          </button>
        )}
      </div>

      <Panel
        title={`${cluster.label} · ${custom ? `ci.name LIKE ${filters.ciNameLike.trim()}` : filters.population} · by engine and sim type`}
        sub={sub}
        rows={loadedKey === JSON.stringify(filters) ? pooledRows : []}
        seriesKey={seriesLabel}
        colorOf={seriesColor}
        metric={metric}
        tall
      />

      {!custom && visibleRows.length > 0 && populations.length > 1 && (
        <>
          <h2 className="h2">By population</h2>
          <div className="grid">
            {PANELS.map((p) => (
              <Panel key={p.title} title={p.title} sub={sub} rows={rows.filter((r) => r.sim_type === p.sim && r.engine === p.engine)} seriesKey={popKey} colorOf={popColor} metric={metric} />
            ))}
          </div>
        </>
      )}
      <DataTable rows={visibleRows} />
      <h2 className="h2">Simulation counts</h2>
      <SimulationCounts refreshVersion={refreshVersion} />
      <h2 className="h2">CI time cost</h2>
      <CiTimePanel refreshVersion={refreshVersion} />
    </>
  );
}
