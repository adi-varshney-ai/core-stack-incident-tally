import { useEffect, useState } from 'react';
import { fetchWeeklyStatus, fetchWorkflows } from '../api';

interface SeriesDef {
  key: string;
  label: string;
  color: string;
}

function LineChart({
  title,
  rows,
  series,
  unit = '',
  emptyMessage = 'No data points in the selected range.',
}: {
  title: string;
  rows: any[];
  series: SeriesDef[];
  unit?: string;
  emptyMessage?: string;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (!rows.length) {
    return (
      <div style={{ background: '#fff', border: '1px solid #e1e4e8', borderRadius: 6, padding: 24, marginBottom: 24, color: '#666' }}>
        <h3 style={{ margin: '0 0 8px 0', fontSize: 16, fontWeight: 600, color: '#24292e' }}>{title}</h3>
        <div>{emptyMessage}</div>
      </div>
    );
  }

  const allValues = rows.flatMap((row) => series.map((s) => Number(row[s.key] ?? 0)));
  const rawMax = Math.max(1, ...allValues);
  const maxVal = rawMax <= 5 ? Math.ceil(rawMax) : Math.ceil(rawMax * 1.15);

  const chartHeight = 230;
  const chartWidth = 760;
  const padLeft = 46;
  const padRight = 28;
  const padTop = 24;
  const padBottom = 38;
  const usableWidth = chartWidth - padLeft - padRight;
  const usableHeight = chartHeight - padTop - padBottom;

  const getX = (index: number) =>
    rows.length === 1 ? padLeft + usableWidth / 2 : padLeft + (index / (rows.length - 1)) * usableWidth;
  const getY = (val: number) => padTop + usableHeight - (val / maxVal) * usableHeight;

  return (
    <div style={{ background: '#fff', border: '1px solid #e1e4e8', borderRadius: 6, padding: 20, marginBottom: 24 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 12 }}>
        <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>{title}</h3>
        <div style={{ display: 'flex', gap: 16, fontSize: 12 }}>
          {series.map((s) => (
            <span key={s.key} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ width: 12, height: 3, background: s.color, display: 'inline-block', borderRadius: 2 }} />
              {s.label}
            </span>
          ))}
        </div>
      </div>

      <div style={{ overflowX: 'auto' }}>
        <svg viewBox={`0 0 ${chartWidth} ${chartHeight}`} style={{ width: '100%', maxWidth: chartWidth, height: 'auto', overflow: 'visible' }}>
          {[0, 0.25, 0.5, 0.75, 1.0].map((ratio, idx) => {
            const y = padTop + usableHeight * (1 - ratio);
            const labelVal = unit === 'h' ? (maxVal * ratio).toFixed(1) : Math.round(maxVal * ratio);
            return (
              <g key={idx}>
                <line x1={padLeft} y1={y} x2={chartWidth - padRight} y2={y} stroke="#eaecef" strokeDasharray="4 4" />
                <text x={padLeft - 8} y={y + 4} fontSize={11} fill="#586069" textAnchor="end">
                  {labelVal}{unit}
                </text>
              </g>
            );
          })}

          {series.map((s) => {
            const pts = rows.map((r, i) => `${getX(i)},${getY(Number(r[s.key] ?? 0))}`).join(' ');
            return (
              <g key={s.key}>
                <polyline fill="none" stroke={s.color} strokeWidth="2.5" points={pts} />
                {rows.map((r, i) => {
                  const val = Number(r[s.key] ?? 0);
                  const cx = getX(i);
                  const cy = getY(val);
                  return (
                    <g key={`${s.key}-${i}`}>
                      <circle
                        cx={cx}
                        cy={cy}
                        r={hoveredIdx === i ? 5.5 : 4}
                        fill={s.color}
                        stroke="#fff"
                        strokeWidth="1.5"
                        style={{ cursor: 'pointer' }}
                        onMouseEnter={() => setHoveredIdx(i)}
                        onMouseLeave={() => setHoveredIdx(null)}
                      >
                        <title>{`${r.week_start} – ${r.week_end} | ${s.label}: ${val}${unit}`}</title>
                      </circle>
                      {hoveredIdx === i && (
                        <text x={cx} y={cy - 10} fontSize={11} fontWeight={600} fill={s.color} textAnchor="middle">
                          {val}{unit}
                        </text>
                      )}
                    </g>
                  );
                })}
              </g>
            );
          })}

          {rows.map((r, i) => (
            <text key={`x-${i}`} x={getX(i)} y={chartHeight - 12} fontSize={11} fill="#586069" textAnchor="middle">
              {String(r.week_end).slice(5)}
            </text>
          ))}
        </svg>
      </div>
    </div>
  );
}

export default function WeeklyTallyTab() {
  const [data, setData] = useState<any>(null);
  const [workflows, setWorkflows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [selectedWorkflow, setSelectedWorkflow] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  useEffect(() => {
    fetchWorkflows()
      .then((wfRes) => setWorkflows(wfRes.rows || []))
      .catch(() => setWorkflows([]));
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    fetchWeeklyStatus({
      workflow_type: selectedWorkflow,
      status: statusFilter,
      start: startDate || undefined,
      end: endDate || undefined,
    })
      .then((weeklyRes) => {
        if (!cancelled) setData(weeklyRes);
      })
      .catch((e) => {
        if (!cancelled) setError(e.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedWorkflow, statusFilter, startDate, endDate]);

  const summary = data?.summary || {};
  const trend = data?.weekly_trend_rows || [];
  const matchingIncidents = data?.matching_incidents || [];

  const volumeSeries: SeriesDef[] =
    statusFilter === 'resolved'
      ? [{ key: 'resolved', label: 'Resolved', color: '#28a745' }]
      : statusFilter === 'open' || statusFilter === 'waiting' || statusFilter === 'needs_check'
        ? [
            { key: 'opened', label: 'Unresolved Opened', color: '#e06c75' },
            { key: 'open_eow', label: 'Open Backlog (EOW)', color: '#d97706' },
          ]
        : [
            { key: 'opened', label: 'Opened', color: '#e06c75' },
            { key: 'resolved', label: 'Resolved', color: '#28a745' },
            { key: 'open_eow', label: 'Open EOW', color: '#d97706' },
          ];

  return (
    <div style={{ padding: 24, maxWidth: 1200, margin: '0 auto', fontFamily: 'var(--font-sans, sans-serif)' }}>
      <h2 style={{ margin: '0 0 4px 0', fontSize: 22, fontWeight: 600 }}>Weekly Incident Tally & Trends</h2>
      <div style={{ fontSize: 13, color: '#666', marginBottom: 16 }}>
        Filter by Slack workflow type, resolution status, and date range to inspect weekly volume and MTTR trends.
      </div>

      {data?.data_mode === 'sample' && (
        <div style={{ marginBottom: 16, padding: '10px 14px', background: '#fff8c5', border: '1px solid #d4a72c', borderRadius: 6, fontSize: 13, color: '#6a5300' }}>
          <strong>Sample dataset active:</strong> Showing seeded `#core-stack-incident-reports` incidents because <code>SLACK_BOT_TOKEN</code> is not yet configured in Dana secrets. All filters and charts query the live SQL backend.
        </div>
      )}

      {/* Filter Controls Bar */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, background: '#f8f9fa', border: '1px solid #e1e4e8', borderRadius: 6, padding: 16, marginBottom: 24, alignItems: 'flex-end' }}>
        <div style={{ minWidth: 260 }}>
          <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#586069', marginBottom: 4 }}>Slack Workflow Type</label>
          <select
            value={selectedWorkflow}
            onChange={(e) => setSelectedWorkflow(e.target.value)}
            style={{ width: '100%', padding: '6px 10px', borderRadius: 4, border: '1px solid #ccc', fontSize: 13, background: '#fff' }}
          >
            <option value="all">All Workflows ({workflows.reduce((acc, w) => acc + (w.total || 0), 0)})</option>
            {workflows.map((w: any) => (
              <option key={w.workflow_type} value={w.workflow_type}>
                {w.workflow_type} ({w.active} active · {w.count_30d} / 30d)
              </option>
            ))}
          </select>
        </div>

        <div style={{ minWidth: 180 }}>
          <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#586069', marginBottom: 4 }}>Resolution Status</label>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            style={{ width: '100%', padding: '6px 10px', borderRadius: 4, border: '1px solid #ccc', fontSize: 13, background: '#fff' }}
          >
            <option value="all">All Statuses</option>
            <option value="open">Open / Active (All Unresolved)</option>
            <option value="waiting">Waiting (e.g. Garage)</option>
            <option value="needs_check">Needs Check (No ✅)</option>
            <option value="resolved">Resolved</option>
          </select>
        </div>

        <div>
          <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#586069', marginBottom: 4 }}>Start Date</label>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            style={{ padding: '5px 10px', borderRadius: 4, border: '1px solid #ccc', fontSize: 13, background: '#fff' }}
          />
        </div>

        <div>
          <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#586069', marginBottom: 4 }}>End Date</label>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            style={{ padding: '5px 10px', borderRadius: 4, border: '1px solid #ccc', fontSize: 13, background: '#fff' }}
          />
        </div>

        <div style={{ marginLeft: 'auto' }}>
          <button
            onClick={() => {
              setSelectedWorkflow('all');
              setStatusFilter('all');
              setStartDate('');
              setEndDate('');
            }}
            style={{ padding: '6px 12px', background: '#eaecef', border: '1px solid #d1d5da', borderRadius: 4, cursor: 'pointer', fontSize: 13 }}
          >
            Reset Filters
          </button>
        </div>
      </div>

      {error && <div style={{ padding: 16, marginBottom: 16, color: '#d73a49', background: '#ffeef0', borderRadius: 6 }}>Error: {error}</div>}

      {/* Summary KPI Row */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 16, marginBottom: 24, opacity: loading ? 0.6 : 1 }}>
        <div style={{ background: '#f8f9fa', border: '1px solid #e1e4e8', borderRadius: 6, padding: 16 }}>
          <div style={{ fontSize: 12, color: '#586069', textTransform: 'uppercase' }}>Matching Opened</div>
          <div style={{ fontSize: 28, fontWeight: 600, marginTop: 6 }}>{summary.opened ?? 0}</div>
        </div>
        <div style={{ background: '#f8f9fa', border: '1px solid #e1e4e8', borderRadius: 6, padding: 16 }}>
          <div style={{ fontSize: 12, color: '#586069', textTransform: 'uppercase' }}>Matching Resolved</div>
          <div style={{ fontSize: 28, fontWeight: 600, marginTop: 6, color: '#28a745' }}>{summary.resolved ?? 0}</div>
        </div>
        <div style={{ background: '#f8f9fa', border: '1px solid #e1e4e8', borderRadius: 6, padding: 16 }}>
          <div style={{ fontSize: 12, color: '#586069', textTransform: 'uppercase' }}>Open EOW</div>
          <div style={{ fontSize: 28, fontWeight: 600, marginTop: 6, color: '#d97706' }}>{summary.open_eow ?? 0}</div>
        </div>
        <div style={{ background: '#f8f9fa', border: '1px solid #e1e4e8', borderRadius: 6, padding: 16 }}>
          <div style={{ fontSize: 12, color: '#586069', textTransform: 'uppercase' }}>Resolution Rate</div>
          <div style={{ fontSize: 28, fontWeight: 600, marginTop: 6 }}>{summary.resolution_rate_pct ?? 0}%</div>
        </div>
        <div style={{ background: '#f8f9fa', border: '1px solid #e1e4e8', borderRadius: 6, padding: 16 }}>
          <div style={{ fontSize: 12, color: '#586069', textTransform: 'uppercase' }}>Median MTTR</div>
          <div style={{ fontSize: 28, fontWeight: 600, marginTop: 6 }}>{summary.mttr_p50_hours ?? 0}h</div>
        </div>
      </div>

      {/* Line Charts */}
      <div style={{ opacity: loading ? 0.6 : 1 }}>
        <LineChart
          title={`Weekly Incident Volume — ${selectedWorkflow === 'all' ? 'All Workflows' : selectedWorkflow} (${statusFilter})`}
          rows={trend}
          series={volumeSeries}
        />

        {statusFilter !== 'open' && statusFilter !== 'waiting' && statusFilter !== 'needs_check' && (
          <LineChart
            title="Median Resolution Time (MTTR p50)"
            rows={trend}
            series={[{ key: 'mttr_p50_hours', label: 'MTTR p50 (hours)', color: '#0366d6' }]}
            unit="h"
          />
        )}
      </div>

      {/* Matching Incidents Breakdown */}
      <div>
        <h3 style={{ fontSize: 17, marginBottom: 10 }}>
          Matching Incidents ({matchingIncidents.length})
        </h3>
        {matchingIncidents.length === 0 ? (
          <div style={{ padding: 20, background: '#f8f9fa', border: '1px solid #e1e4e8', borderRadius: 6, color: '#666', fontSize: 13 }}>
            No incidents match the selected workflow, status, and date filters.
          </div>
        ) : (
          <div style={{ overflowX: 'auto', border: '1px solid #e1e4e8', borderRadius: 6 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 13 }}>
              <thead>
                <tr style={{ background: '#f1f8ff', borderBottom: '1px solid #c8e1ff' }}>
                  <th style={{ padding: 10 }}>Date</th>
                  <th style={{ padding: 10 }}>Workflow</th>
                  <th style={{ padding: 10 }}>Status</th>
                  <th style={{ padding: 10 }}>Pri</th>
                  <th style={{ padding: 10 }}>Title</th>
                  <th style={{ padding: 10 }}>Jira</th>
                  <th style={{ padding: 10 }}>MTTR</th>
                </tr>
              </thead>
              <tbody>
                {matchingIncidents.map((inc: any) => (
                  <tr key={inc.id} style={{ borderBottom: '1px solid #eaecef' }}>
                    <td style={{ padding: 10, whiteSpace: 'nowrap', color: '#586069' }}>{inc.created_at}</td>
                    <td style={{ padding: 10, fontWeight: 500 }}>{inc.workflow_type}</td>
                    <td style={{ padding: 10 }}>
                      <span
                        style={{
                          padding: '2px 6px',
                          borderRadius: 4,
                          fontSize: 11,
                          background: inc.status === 'resolved' ? '#dafbe1' : inc.status === 'waiting' ? '#fff8c5' : '#ffeef0',
                          color: inc.status === 'resolved' ? '#1a7f37' : inc.status === 'waiting' ? '#9a6700' : '#cf222e',
                        }}
                      >
                        {inc.status}
                      </span>
                    </td>
                    <td style={{ padding: 10 }}>{inc.priority}</td>
                    <td style={{ padding: 10 }}>
                      <a href={inc.permalink} target="_blank" rel="noreferrer" style={{ color: '#0366d6', textDecoration: 'none' }}>
                        {inc.title}
                      </a>
                    </td>
                    <td style={{ padding: 10 }}>
                      {inc.jira_keys?.map((key: string) => (
                        <a key={key} href={`https://appliedintuition.atlassian.net/browse/${key}`} target="_blank" rel="noreferrer" style={{ marginRight: 6, color: '#0366d6' }}>
                          {key}
                        </a>
                      ))}
                    </td>
                    <td style={{ padding: 10, color: '#586069' }}>{inc.resolution_hours != null ? `${inc.resolution_hours}h` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
