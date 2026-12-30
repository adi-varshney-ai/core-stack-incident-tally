import { useEffect, useState } from 'react';
import { fetchWeeklyStatus, fetchWorkflows } from '../api';

export default function WeeklyTallyTab() {
  const [data, setData] = useState<any>(null);
  const [workflows, setWorkflows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Filters
  const [selectedWorkflow, setSelectedWorkflow] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  useEffect(() => {
    Promise.all([fetchWeeklyStatus(), fetchWorkflows()])
      .then(([weeklyRes, wfRes]) => {
        setData(weeklyRes);
        setWorkflows(wfRes.rows || []);
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div style={{ padding: 24, color: '#888' }}>Loading weekly trends & filters...</div>;
  if (error) return <div style={{ padding: 24, color: '#e06c75' }}>Error: {error}</div>;

  const summary = data?.summary || {};
  let trend = data?.weekly_trend_rows || [];

  // Apply filters
  if (selectedWorkflow !== 'all') {
    trend = trend.filter((t: any) => t.workflow_type === selectedWorkflow || t.workflow_type === 'all');
  }
  if (startDate) {
    trend = trend.filter((t: any) => t.week_end >= startDate);
  }
  if (endDate) {
    trend = trend.filter((t: any) => t.week_end <= endDate);
  }

  // SVG Line Chart calculations
  const maxVal = Math.max(10, ...trend.map((t: any) => Math.max(t.opened || 0, t.resolved || 0)));
  const chartHeight = 220;
  const chartWidth = 700;
  const padding = 40;
  const usableWidth = chartWidth - padding * 2;
  const usableHeight = chartHeight - padding * 2;

  const getX = (index: number) => padding + (index / Math.max(1, trend.length - 1)) * usableWidth;
  const getY = (val: number) => chartHeight - padding - (val / maxVal) * usableHeight;

  const openedPoints = trend.map((t: any, i: number) => `${getX(i)},${getY(t.opened || 0)}`).join(' ');
  const resolvedPoints = trend.map((t: any, i: number) => `${getX(i)},${getY(t.resolved || 0)}`).join(' ');

  return (
    <div style={{ padding: 24, maxWidth: 1200, margin: '0 auto', fontFamily: 'var(--font-sans, sans-serif)' }}>
      <h2 style={{ margin: '0 0 4px 0', fontSize: 22, fontWeight: 600 }}>Weekly Incident Tally & Line Trends</h2>
      <div style={{ fontSize: 13, color: '#666', marginBottom: 20 }}>
        Interactive weekly performance analytics with multi-metric filtering.
      </div>

      {/* Filter Controls Bar */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, background: '#f8f9fa', border: '1px solid #e1e4e8', borderRadius: 6, padding: 16, marginBottom: 24, alignItems: 'center' }}>
        <div>
          <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#586069', marginBottom: 4 }}>Workflow Type</label>
          <select
            value={selectedWorkflow}
            onChange={(e) => setSelectedWorkflow(e.target.value)}
            style={{ padding: '6px 10px', borderRadius: 4, border: '1px solid #ccc', fontSize: 13, background: '#fff' }}
          >
            <option value="all">All Workflows</option>
            {workflows.map((w: any) => (
              <option key={w.workflow_type} value={w.workflow_type}>{w.workflow_type} ({w.active} active)</option>
            ))}
          </select>
        </div>

        <div>
          <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#586069', marginBottom: 4 }}>Resolution Status</label>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            style={{ padding: '6px 10px', borderRadius: 4, border: '1px solid #ccc', fontSize: 13, background: '#fff' }}
          >
            <option value="all">All Statuses</option>
            <option value="open">Open / Waiting</option>
            <option value="resolved">Resolved</option>
          </select>
        </div>

        <div>
          <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#586069', marginBottom: 4 }}>Start Date</label>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            style={{ padding: '5px 10px', borderRadius: 4, border: '1px solid #ccc', fontSize: 13 }}
          />
        </div>

        <div>
          <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#586069', marginBottom: 4 }}>End Date</label>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            style={{ padding: '5px 10px', borderRadius: 4, border: '1px solid #ccc', fontSize: 13 }}
          />
        </div>

        <div style={{ marginLeft: 'auto' }}>
          <button
            onClick={() => { setSelectedWorkflow('all'); setStatusFilter('all'); setStartDate(''); setEndDate(''); }}
            style={{ padding: '6px 12px', background: '#eaecef', border: '1px solid #d1d5da', borderRadius: 4, cursor: 'pointer', fontSize: 13 }}
          >
            Reset Filters
          </button>
        </div>
      </div>

      {/* Summary KPI row */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16, marginBottom: 28 }}>
        <div style={{ background: '#f8f9fa', border: '1px solid #e1e4e8', borderRadius: 6, padding: 16 }}>
          <div style={{ fontSize: 12, color: '#586069', textTransform: 'uppercase' }}>Filtered Opened</div>
          <div style={{ fontSize: 28, fontWeight: 600, marginTop: 6 }}>
            {trend.reduce((acc: number, t: any) => acc + (t.opened || 0), 0)}
          </div>
        </div>
        <div style={{ background: '#f8f9fa', border: '1px solid #e1e4e8', borderRadius: 6, padding: 16 }}>
          <div style={{ fontSize: 12, color: '#586069', textTransform: 'uppercase' }}>Filtered Resolved</div>
          <div style={{ fontSize: 28, fontWeight: 600, marginTop: 6, color: '#28a745' }}>
            {trend.reduce((acc: number, t: any) => acc + (t.resolved || 0), 0)}
          </div>
        </div>
        <div style={{ background: '#f8f9fa', border: '1px solid #e1e4e8', borderRadius: 6, padding: 16 }}>
          <div style={{ fontSize: 12, color: '#586069', textTransform: 'uppercase' }}>Median MTTR</div>
          <div style={{ fontSize: 28, fontWeight: 600, marginTop: 6 }}>{summary.mttr_p50_hours}h</div>
        </div>
      </div>

      {/* SVG Line Chart */}
      <div style={{ background: '#fff', border: '1px solid #e1e4e8', borderRadius: 6, padding: 20, marginBottom: 28 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>Weekly Volume Trend (Opened vs Resolved)</h3>
          <div style={{ display: 'flex', gap: 16, fontSize: 12 }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span style={{ width: 12, height: 3, background: '#e06c75', display: 'inline-block' }}></span> Opened</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span style={{ width: 12, height: 3, background: '#98c379', display: 'inline-block' }}></span> Resolved</span>
          </div>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <svg width={chartWidth} height={chartHeight} style={{ overflow: 'visible' }}>
            {/* Grid lines */}
            {[0, 0.25, 0.5, 0.75, 1.0].map((ratio, idx) => {
              const y = padding + usableHeight * (1 - ratio);
              const val = Math.round(maxVal * ratio);
              return (
                <g key={idx}>
                  <line x1={padding} y1={y} x2={chartWidth - padding} y2={y} stroke="#eaecef" strokeDasharray="4 4" />
                  <text x={padding - 8} y={y + 4} fontSize={10} fill="#666" textAnchor="end">{val}</text>
                </g>
              );
            })}

            {/* Opened Line */}
            <polyline fill="none" stroke="#e06c75" strokeWidth="3" points={openedPoints} />
            {trend.map((t: any, i: number) => (
              <circle key={`open-${i}`} cx={getX(i)} cy={getY(t.opened || 0)} r="4" fill="#e06c75" />
            ))}

            {/* Resolved Line */}
            <polyline fill="none" stroke="#98c379" strokeWidth="3" points={resolvedPoints} />
            {trend.map((t: any, i: number) => (
              <circle key={`res-${i}`} cx={getX(i)} cy={getY(t.resolved || 0)} r="4" fill="#98c379" />
            ))}

            {/* X axis labels */}
            {trend.map((t: any, i: number) => (
              <text key={`lbl-${i}`} x={getX(i)} y={chartHeight - 15} fontSize={10} fill="#666" textAnchor="middle">
                {t.week_end}
              </text>
            ))}
          </svg>
        </div>
      </div>
    </div>
  );
}
