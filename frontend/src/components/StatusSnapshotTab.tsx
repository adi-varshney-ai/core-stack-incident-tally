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

  if (loading) return <div style={{ padding: 24, color: '#888' }}>Loading current status snapshot...</div>;
  if (error) return <div style={{ padding: 24, color: '#e06c75' }}>Error: {error}</div>;

  const summary = data?.summary || {};
  const activeIncidents = data?.active_incidents || [];
  const healthSignals = data?.health_signals || [];
  const freshness = data?.freshness || {};

  return (
    <div style={{ padding: 24, maxWidth: 1200, margin: '0 auto', fontFamily: 'var(--font-sans, sans-serif)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 22, fontWeight: 600 }}>Current Status Snapshot</h2>
          <div style={{ fontSize: 13, color: '#666', marginTop: 4 }}>
            Generated at: {data?.generated_at} · Overall Status: <strong style={{ color: data?.overall_status === 'ok' ? '#98c379' : '#e06c75' }}>{data?.overall_status?.toUpperCase()}</strong>
          </div>
        </div>
        <button onClick={loadData} style={{ padding: '6px 12px', background: '#0066cc', color: '#fff', border: 'none', borderRadius: 4, cursor: 'pointer' }}>
          Refresh
        </button>
      </div>

      {/* KPI Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 16, marginBottom: 24 }}>
        <div style={{ background: '#f8f9fa', border: '1px solid #e1e4e8', borderRadius: 6, padding: 16 }}>
          <div style={{ fontSize: 12, color: '#586069', textTransform: 'uppercase' }}>Active Incidents</div>
          <div style={{ fontSize: 28, fontWeight: 600, marginTop: 6 }}>{summary.active_total}</div>
        </div>
        <div style={{ background: '#f8f9fa', border: '1px solid #e1e4e8', borderRadius: 6, padding: 16 }}>
          <div style={{ fontSize: 12, color: '#586069', textTransform: 'uppercase' }}>P1 / P0 Priority</div>
          <div style={{ fontSize: 28, fontWeight: 600, marginTop: 6, color: summary.p1_count > 0 ? '#e06c75' : 'inherit' }}>{summary.p1_count}</div>
        </div>
        <div style={{ background: '#f8f9fa', border: '1px solid #e1e4e8', borderRadius: 6, padding: 16 }}>
          <div style={{ fontSize: 12, color: '#586069', textTransform: 'uppercase' }}>Waiting on Garage</div>
          <div style={{ fontSize: 28, fontWeight: 600, marginTop: 6 }}>{summary.waiting_count}</div>
        </div>
        <div style={{ background: '#f8f9fa', border: '1px solid #e1e4e8', borderRadius: 6, padding: 16 }}>
          <div style={{ fontSize: 12, color: '#586069', textTransform: 'uppercase' }}>Needs Check (✅)</div>
          <div style={{ fontSize: 28, fontWeight: 600, marginTop: 6 }}>{summary.needs_check_count}</div>
        </div>
      </div>

      {/* Health Signals */}
      {healthSignals.length > 0 && (
        <div style={{ marginBottom: 24, background: '#fff3cd', border: '1px solid #ffeeba', borderRadius: 6, padding: 16 }}>
          <h3 style={{ margin: '0 0 8px 0', fontSize: 15, color: '#856404' }}>Correlated Cloud & CI Health Signals</h3>
          <ul style={{ margin: 0, paddingLeft: 20, fontSize: 13, color: '#856404' }}>
            {healthSignals.map((sig: any, idx: number) => (
              <li key={idx}>
                <strong>{sig.source}</strong> ({sig.metric_key}): status <code>{sig.status}</code> (value: {sig.value})
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Active Incidents Table */}
      <h3 style={{ fontSize: 18, marginBottom: 12 }}>Unresolved Incidents</h3>
      {activeIncidents.length === 0 ? (
        <div style={{ padding: 32, textAlign: 'center', background: '#f8f9fa', borderRadius: 6, color: '#666' }}>
          🎉 No active or unresolved incidents at this moment!
        </div>
      ) : (
        <div style={{ overflowX: 'auto', border: '1px solid #e1e4e8', borderRadius: 6 }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 13 }}>
            <thead>
              <tr style={{ background: '#f1f8ff', borderBottom: '1px solid #c8e1ff' }}>
                <th style={{ padding: 10 }}>Workflow</th>
                <th style={{ padding: 10 }}>Pri</th>
                <th style={{ padding: 10 }}>Status</th>
                <th style={{ padding: 10 }}>Title / Thread</th>
                <th style={{ padding: 10 }}>Jira</th>
                <th style={{ padding: 10 }}>Age</th>
              </tr>
            </thead>
            <tbody>
              {activeIncidents.map((inc: any, idx: number) => (
                <tr key={idx} style={{ borderBottom: '1px solid #eaecef' }}>
                  <td style={{ padding: 10, fontWeight: 500 }}>{inc.workflow_type}</td>
                  <td style={{ padding: 10 }}>
                    <span style={{ padding: '2px 6px', borderRadius: 4, fontSize: 11, background: inc.priority === 'P1' ? '#ffeef0' : '#f1f8ff', color: inc.priority === 'P1' ? '#d73a49' : '#0366d6' }}>
                      {inc.priority}
                    </span>
                  </td>
                  <td style={{ padding: 10 }}>{inc.status} {inc.waiting_on ? `(${inc.waiting_on})` : ''}</td>
                  <td style={{ padding: 10 }}>
                    <a href={inc.permalink} target="_blank" rel="noreferrer" style={{ color: '#0366d6', textDecoration: 'none' }}>
                      {inc.title}
                    </a>
                  </td>
                  <td style={{ padding: 10 }}>
                    {inc.jira_keys?.map((j: string) => (
                      <a key={j} href={`https://appliedintuition.atlassian.net/browse/${j}`} target="_blank" rel="noreferrer" style={{ marginRight: 6, color: '#0366d6' }}>
                        {j}
                      </a>
                    ))}
                  </td>
                  <td style={{ padding: 10, color: '#586069' }}>{inc.age_hours}h</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Freshness Footer */}
      <div style={{ marginTop: 24, fontSize: 12, color: '#666', borderTop: '1px solid #eaecef', paddingTop: 12 }}>
        Source Freshness: {Object.entries(freshness).map(([k, v]: [string, any]) => (
          <span key={k} style={{ marginRight: 16 }}>
            {k}: <strong style={{ color: v.stale ? '#d73a49' : '#28a745' }}>{v.stale ? 'Stale' : 'OK'}</strong> ({v.last_swept_at || 'never'})
          </span>
        ))}
      </div>
    </div>
  );
}
