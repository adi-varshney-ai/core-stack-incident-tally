import { useEffect, useState } from 'react';
import { fetchCurrentStatus } from '../api';

export default function StatusSnapshotTab() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadData = () => {
    setLoading(true);
    fetchCurrentStatus()
      .then(setData)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
  }, []);

  if (loading) return <div style={{ padding: 20, color: '#888' }}>Loading current status snapshot...</div>;
  if (error) return <div style={{ padding: 20, color: '#e06c75' }}>Error: {error}</div>;

  const summary = data?.summary || {};
  const activeIncidents = data?.active_incidents || [];
  const healthSignals = data?.health_signals || [];
  const freshness = data?.freshness || {};

  return (
    <div style={{ padding: '16px 12px', maxWidth: 1200, margin: '0 auto', width: '100%', boxSizing: 'border-box' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 20, fontWeight: 600 }}>Current Status Snapshot</h2>
          <div style={{ fontSize: 12, color: '#586069', marginTop: 4 }}>
            Generated: {String(data?.generated_at).slice(0, 19).replace('T', ' ')} · Overall Status:{' '}
            <strong style={{ color: data?.overall_status === 'ok' ? '#28a745' : '#d73a49' }}>
              {String(data?.overall_status).toUpperCase()}
            </strong>
          </div>
        </div>
        <button
          onClick={loadData}
          style={{ padding: '6px 14px', background: '#0366d6', color: '#fff', border: 'none', borderRadius: 4, cursor: 'pointer', fontSize: 13, fontWeight: 500 }}
        >
          Refresh
        </button>
      </div>

      {data?.data_mode === 'sample' && (
        <div style={{ marginBottom: 16, padding: '10px 12px', background: '#fff8c5', border: '1px solid #d4a72c', borderRadius: 6, fontSize: 12, color: '#6a5300' }}>
          <strong>Sample dataset active:</strong> Showing seeded active items because <code>SLACK_BOT_TOKEN</code> is not yet configured in Dana secrets.
        </div>
      )}

      {/* KPI Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 12, marginBottom: 20 }}>
        <div style={{ background: '#fff', border: '1px solid #e1e4e8', borderRadius: 6, padding: 14 }}>
          <div style={{ fontSize: 11, color: '#586069', textTransform: 'uppercase', fontWeight: 600 }}>Active Incidents</div>
          <div style={{ fontSize: 24, fontWeight: 600, marginTop: 4 }}>{summary.active_total ?? 0}</div>
        </div>
        <div style={{ background: '#fff', border: '1px solid #e1e4e8', borderRadius: 6, padding: 14 }}>
          <div style={{ fontSize: 11, color: '#586069', textTransform: 'uppercase', fontWeight: 600 }}>P1 / P0 Priority</div>
          <div style={{ fontSize: 24, fontWeight: 600, marginTop: 4, color: summary.p1_count > 0 ? '#d73a49' : 'inherit' }}>
            {summary.p1_count ?? 0}
          </div>
        </div>
        <div style={{ background: '#fff', border: '1px solid #e1e4e8', borderRadius: 6, padding: 14 }}>
          <div style={{ fontSize: 11, color: '#586069', textTransform: 'uppercase', fontWeight: 600 }}>Waiting on Garage</div>
          <div style={{ fontSize: 24, fontWeight: 600, marginTop: 4, color: '#9a6700' }}>{summary.waiting_count ?? 0}</div>
        </div>
        <div style={{ background: '#fff', border: '1px solid #e1e4e8', borderRadius: 6, padding: 14 }}>
          <div style={{ fontSize: 11, color: '#586069', textTransform: 'uppercase', fontWeight: 600 }}>Needs Check (✅)</div>
          <div style={{ fontSize: 24, fontWeight: 600, marginTop: 4 }}>{summary.needs_check_count ?? 0}</div>
        </div>
      </div>

      {/* Health Signals */}
      {healthSignals.length > 0 && (
        <div style={{ marginBottom: 20, background: '#fff8c5', border: '1px solid #d4a72c', borderRadius: 6, padding: 14 }}>
          <h3 style={{ margin: '0 0 8px 0', fontSize: 14, color: '#6a5300', fontWeight: 600 }}>Correlated Cloud & CI Health Signals</h3>
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, color: '#6a5300' }}>
            {healthSignals.map((sig: any, idx: number) => (
              <li key={idx}>
                <strong>{sig.source}</strong> ({sig.metric_key}): status <code>{sig.status}</code> (value: {sig.value})
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Active Incidents Table */}
      <h3 style={{ fontSize: 16, marginBottom: 10, fontWeight: 600 }}>Unresolved Incidents ({activeIncidents.length})</h3>
      {activeIncidents.length === 0 ? (
        <div style={{ padding: 24, textAlign: 'center', background: '#fff', border: '1px solid #e1e4e8', borderRadius: 6, color: '#586069', fontSize: 13 }}>
          🎉 No active or unresolved incidents at this moment!
        </div>
      ) : (
        <div className="table-scroll-container">
          <table style={{ width: '100%', minWidth: 680, borderCollapse: 'collapse', textAlign: 'left', fontSize: 13 }}>
            <thead>
              <tr style={{ background: '#f6f8fa', borderBottom: '1px solid #e1e4e8' }}>
                <th style={{ padding: '8px 10px', fontWeight: 600 }}>Workflow</th>
                <th style={{ padding: '8px 10px', fontWeight: 600 }}>Pri</th>
                <th style={{ padding: '8px 10px', fontWeight: 600 }}>Status</th>
                <th style={{ padding: '8px 10px', fontWeight: 600 }}>Title / Thread</th>
                <th style={{ padding: '8px 10px', fontWeight: 600 }}>Jira</th>
                <th style={{ padding: '8px 10px', fontWeight: 600 }}>Age</th>
              </tr>
            </thead>
            <tbody>
              {activeIncidents.map((inc: any) => (
                <tr key={inc.id} style={{ borderBottom: '1px solid #eaecef' }}>
                  <td style={{ padding: '8px 10px', fontWeight: 500, whiteSpace: 'nowrap' }}>{inc.workflow_type}</td>
                  <td style={{ padding: '8px 10px', whiteSpace: 'nowrap' }}>
                    <span
                      style={{
                        padding: '2px 6px',
                        borderRadius: 4,
                        fontSize: 11,
                        fontWeight: 600,
                        background: inc.priority === 'P1' ? '#ffeef0' : '#f1f8ff',
                        color: inc.priority === 'P1' ? '#cf222e' : '#0366d6',
                      }}
                    >
                      {inc.priority}
                    </span>
                  </td>
                  <td style={{ padding: '8px 10px', whiteSpace: 'nowrap' }}>
                    <span
                      style={{
                        padding: '2px 6px',
                        borderRadius: 4,
                        fontSize: 11,
                        background: inc.status === 'waiting' ? '#fff8c5' : '#ffeef0',
                        color: inc.status === 'waiting' ? '#9a6700' : '#cf222e',
                      }}
                    >
                      {inc.status} {inc.waiting_on ? `(${inc.waiting_on})` : ''}
                    </span>
                  </td>
                  <td style={{ padding: '8px 10px' }}>
                    <a href={inc.permalink} target="_blank" rel="noreferrer" style={{ color: '#0366d6', textDecoration: 'none' }}>
                      {inc.title}
                    </a>
                  </td>
                  <td style={{ padding: '8px 10px', whiteSpace: 'nowrap' }}>
                    {inc.jira_keys?.map((j: string) => (
                      <a key={j} href={`https://appliedintuition.atlassian.net/browse/${j}`} target="_blank" rel="noreferrer" style={{ marginRight: 6, color: '#0366d6' }}>
                        {j}
                      </a>
                    ))}
                  </td>
                  <td style={{ padding: '8px 10px', color: '#586069', whiteSpace: 'nowrap' }}>{inc.age_hours}h</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Freshness Footer */}
      <div style={{ marginTop: 20, fontSize: 12, color: '#586069', borderTop: '1px solid #e1e4e8', paddingTop: 12, display: 'flex', flexWrap: 'wrap', gap: 12 }}>
        {Object.entries(freshness).map(([k, v]: [string, any]) => (
          <span key={k}>
            {k}: <strong style={{ color: v.stale ? '#cf222e' : '#1a7f37' }}>{v.stale ? 'Stale' : 'OK'}</strong> ({v.last_swept_at ? String(v.last_swept_at).slice(0, 16).replace('T', ' ') : 'never'})
          </span>
        ))}
      </div>
    </div>
  );
}
