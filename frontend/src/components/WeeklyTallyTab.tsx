import { useEffect, useState } from 'react';
import { fetchWeeklyStatus } from '../api';

export default function WeeklyTallyTab() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchWeeklyStatus()
      .then(setData)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div style={{ padding: 24, color: '#888' }}>Loading weekly status rollup...</div>;
  if (error) return <div style={{ padding: 24, color: '#e06c75' }}>Error: {error}</div>;

  const summary = data?.summary || {};
  const trend = data?.weekly_trend_rows || [];
  const deltas = data?.workflow_delta_rows || [];

  return (
    <div style={{ padding: 24, maxWidth: 1200, margin: '0 auto', fontFamily: 'var(--font-sans, sans-serif)' }}>
      <h2 style={{ margin: '0 0 4px 0', fontSize: 22, fontWeight: 600 }}>Weekly Incident Tally & Trends</h2>
      <div style={{ fontSize: 13, color: '#666', marginBottom: 20 }}>
        Week of {data?.week_start} – {data?.week_end} · Generated at {data?.generated_at}
      </div>

      {/* Summary KPI row */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16, marginBottom: 28 }}>
        <div style={{ background: '#f8f9fa', border: '1px solid #e1e4e8', borderRadius: 6, padding: 16 }}>
          <div style={{ fontSize: 12, color: '#586069', textTransform: 'uppercase' }}>Opened (7D)</div>
          <div style={{ fontSize: 28, fontWeight: 600, marginTop: 6 }}>
            {summary.opened} <span style={{ fontSize: 13, color: summary.opened_wow_delta < 0 ? '#28a745' : '#d73a49', fontWeight: 400 }}>({summary.opened_wow_delta} WoW)</span>
          </div>
        </div>
        <div style={{ background: '#f8f9fa', border: '1px solid #e1e4e8', borderRadius: 6, padding: 16 }}>
          <div style={{ fontSize: 12, color: '#586069', textTransform: 'uppercase' }}>Resolved (7D)</div>
          <div style={{ fontSize: 28, fontWeight: 600, marginTop: 6, color: '#28a745' }}>
            {summary.resolved} <span style={{ fontSize: 13, color: '#28a745', fontWeight: 400 }}>(+{summary.resolved_wow_delta} WoW)</span>
          </div>
        </div>
        <div style={{ background: '#f8f9fa', border: '1px solid #e1e4e8', borderRadius: 6, padding: 16 }}>
          <div style={{ fontSize: 12, color: '#586069', textTransform: 'uppercase' }}>Open EOW</div>
          <div style={{ fontSize: 28, fontWeight: 600, marginTop: 6 }}>{summary.open_eow}</div>
        </div>
        <div style={{ background: '#f8f9fa', border: '1px solid #e1e4e8', borderRadius: 6, padding: 16 }}>
          <div style={{ fontSize: 12, color: '#586069', textTransform: 'uppercase' }}>Median MTTR</div>
          <div style={{ fontSize: 28, fontWeight: 600, marginTop: 6 }}>{summary.mttr_p50_hours}h</div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 24 }}>
        {/* Weekly Trend Table */}
        <div>
          <h3 style={{ fontSize: 18, marginBottom: 12 }}>Multi-Week Resolution Trend</h3>
          <div style={{ overflowX: 'auto', border: '1px solid #e1e4e8', borderRadius: 6 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 13 }}>
              <thead>
                <tr style={{ background: '#f1f8ff', borderBottom: '1px solid #c8e1ff' }}>
                  <th style={{ padding: 10 }}>Week End</th>
                  <th style={{ padding: 10 }}>Opened</th>
                  <th style={{ padding: 10 }}>Resolved</th>
                  <th style={{ padding: 10 }}>Open EOW</th>
                  <th style={{ padding: 10 }}>MTTR (p50)</th>
                </tr>
              </thead>
              <tbody>
                {trend.map((row: any, idx: number) => (
                  <tr key={idx} style={{ borderBottom: '1px solid #eaecef' }}>
                    <td style={{ padding: 10, fontWeight: 500 }}>{row.week_end}</td>
                    <td style={{ padding: 10, color: '#d73a49' }}>{row.opened}</td>
                    <td style={{ padding: 10, color: '#28a745' }}>{row.resolved}</td>
                    <td style={{ padding: 10 }}>{row.open_eow}</td>
                    <td style={{ padding: 10 }}>{row.mttr_p50_hours}h</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Workflow Deltas */}
        <div>
          <h3 style={{ fontSize: 18, marginBottom: 12 }}>Workflows (30D / WoW)</h3>
          <div style={{ border: '1px solid #e1e4e8', borderRadius: 6, padding: 16, background: '#fafbfc' }}>
            {deltas.map((d: any, idx: number) => (
              <div key={idx} style={{ marginBottom: 14, borderBottom: idx < deltas.length - 1 ? '1px solid #eaecef' : 'none', paddingBottom: idx < deltas.length - 1 ? 10 : 0 }}>
                <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 4 }}>{d.workflow_type}</div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#586069' }}>
                  <span>7D Opened: <strong>{d.opened_7d}</strong></span>
                  <span>WoW Delta: <strong style={{ color: d.wow_delta <= 0 ? '#28a745' : '#d73a49' }}>{d.wow_delta > 0 ? `+${d.wow_delta}` : d.wow_delta}</strong></span>
                  <span>30D: <strong>{d.count_30d}</strong></span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
