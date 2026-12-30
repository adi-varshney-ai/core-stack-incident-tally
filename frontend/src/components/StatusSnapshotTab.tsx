import { useEffect, useState, useMemo } from 'react';
import { fetchCurrentStatus } from '../api';

export default function StatusSnapshotTab() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Search & Filter State
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedGroup, setSelectedGroup] = useState('all');
  const [selectedPriority, setSelectedPriority] = useState('all');
  const [selectedStatus, setSelectedStatus] = useState('all');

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

  const summary = data?.summary || {};
  const activeIncidents = data?.active_incidents || [];
  const healthSignals = data?.health_signals || [];
  const freshness = data?.freshness || {};
  const byWorkflow = data?.by_workflow || [];

  // Group options extracted dynamically from active incidents and by_workflow
  const groupOptions = useMemo(() => {
    const set = new Set<string>();
    activeIncidents.forEach((inc: any) => {
      if (inc.workflow_type) set.add(inc.workflow_type);
    });
    return Array.from(set).sort();
  }, [activeIncidents]);

  // Filtered and searched incidents
  const filteredIncidents = useMemo(() => {
    return activeIncidents.filter((inc: any) => {
      // Group filter
      if (selectedGroup !== 'all' && inc.workflow_type !== selectedGroup) {
        return false;
      }
      // Priority filter
      if (selectedPriority !== 'all') {
        if (selectedPriority === 'P1_P0' && inc.priority !== 'P1' && inc.priority !== 'P0') return false;
        if (selectedPriority === 'P2' && inc.priority !== 'P2') return false;
        if (selectedPriority === 'P3' && inc.priority !== 'P3') return false;
      }
      // Status filter
      if (selectedStatus !== 'all') {
        if (selectedStatus === 'waiting' && inc.status !== 'waiting') return false;
        if (selectedStatus === 'needs_check' && inc.status !== 'needs_check') return false;
        if (selectedStatus === 'open' && inc.status !== 'open') return false;
      }
      // Text search
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const titleMatch = (inc.title || '').toLowerCase().includes(q);
        const wfMatch = (inc.workflow_type || '').toLowerCase().includes(q);
        const waitingMatch = (inc.waiting_on || '').toLowerCase().includes(q);
        const jiraMatch = (inc.jira_keys || []).some((k: string) => k.toLowerCase().includes(q));
        const driMatch = (inc.dris || []).some((d: string) => d.toLowerCase().includes(q));
        if (!titleMatch && !wfMatch && !waitingMatch && !jiraMatch && !driMatch) {
          return false;
        }
      }
      return true;
    });
  }, [activeIncidents, selectedGroup, selectedPriority, selectedStatus, searchQuery]);

  if (loading) return <div style={{ padding: 20, color: '#888' }}>Loading active incident threads...</div>;
  if (error) return <div style={{ padding: 20, color: '#e06c75' }}>Error: {error}</div>;

  return (
    <div style={{ padding: '16px 12px', maxWidth: 1200, margin: '0 auto', width: '100%', boxSizing: 'border-box' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 20, fontWeight: 600 }}>Unresolved Incident Threads</h2>
          <div style={{ fontSize: 12, color: '#586069', marginTop: 4 }}>
            Snapshot generated {String(data?.generated_at).slice(0, 19).replace('T', ' ')} UTC · Environment: <strong style={{ color: data?.overall_status === 'ok' ? '#28a745' : '#d73a49' }}>{String(data?.overall_status).toUpperCase()}</strong>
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
        <div style={{ marginBottom: 16, padding: '10px 12px', background: '#fff8c5', border: '1px solid #d4a72c', borderRadius: 6, fontSize: 12, color: '#6a5300', lineHeight: 1.4 }}>
          <strong>Sample dataset active:</strong> Showing verified <code>#core-stack-incident-reports</code> thread links while <code>SLACK_BOT_TOKEN</code> approval is pending.
        </div>
      )}

      {/* KPI Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 12, marginBottom: 18 }}>
        <div style={{ background: '#fff', border: '1px solid #e1e4e8', borderRadius: 6, padding: 14 }}>
          <div style={{ fontSize: 11, color: '#586069', textTransform: 'uppercase', fontWeight: 600 }}>Active Threads</div>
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
          <div style={{ fontSize: 11, color: '#586069', textTransform: 'uppercase', fontWeight: 600 }}>Needs Check (No ✅)</div>
          <div style={{ fontSize: 24, fontWeight: 600, marginTop: 4 }}>{summary.needs_check_count ?? 0}</div>
        </div>
      </div>

      
      {/* Health Signals */}
      {healthSignals.length > 0 && (
        <div style={{ marginBottom: 16, background: "#fff8c5", border: "1px solid #d4a72c", borderRadius: 6, padding: 12 }}>
          <h3 style={{ margin: "0 0 6px 0", fontSize: 13, color: "#6a5300", fontWeight: 600 }}>Correlated Cloud & CI Health Signals</h3>
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, color: "#6a5300" }}>
            {healthSignals.map((sig: any, idx: number) => (
              <li key={idx}>
                <strong>{sig.source}</strong> ({sig.metric_key}): status <code>{sig.status}</code> (value: {sig.value})
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Interactive Group Chips */}
      {byWorkflow.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16, alignItems: 'center' }}>
          <span style={{ fontSize: 12, fontWeight: 600, color: '#586069', marginRight: 4 }}>Workflow Groups:</span>
          <button
            onClick={() => setSelectedGroup('all')}
            style={{
              padding: '3px 10px',
              borderRadius: 999,
              fontSize: 12,
              fontWeight: 500,
              cursor: 'pointer',
              border: '1px solid #d1d5da',
              background: selectedGroup === 'all' ? '#0366d6' : '#fff',
              color: selectedGroup === 'all' ? '#fff' : '#24292e',
            }}
          >
            All ({activeIncidents.length})
          </button>
          {byWorkflow.map((wf: any) => (
            <button
              key={wf.workflow_type}
              onClick={() => setSelectedGroup(selectedGroup === wf.workflow_type ? 'all' : wf.workflow_type)}
              style={{
                padding: '3px 10px',
                borderRadius: 999,
                fontSize: 12,
                fontWeight: 500,
                cursor: 'pointer',
                border: '1px solid #d1d5da',
                background: selectedGroup === wf.workflow_type ? '#0366d6' : '#fff',
                color: selectedGroup === wf.workflow_type ? '#fff' : '#24292e',
              }}
            >
              {wf.workflow_type} ({wf.active})
            </button>
          ))}
        </div>
      )}

      {/* Search and Filters Bar */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 12,
          background: '#fff',
          border: '1px solid #e1e4e8',
          borderRadius: 6,
          padding: 14,
          marginBottom: 20,
          alignItems: 'flex-end',
          width: '100%',
        }}
      >
        <div style={{ flex: '2 1 240px', minWidth: 0 }}>
          <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#586069', marginBottom: 4 }}>Search Threads</label>
          <input
            type="text"
            placeholder="Search by title, Jira key (AVP-), DRI, or text..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{ width: '100%', padding: '7px 10px', borderRadius: 4, border: '1px solid #d1d5da', fontSize: 13, background: '#fff' }}
          />
        </div>

        <div style={{ flex: '1 1 180px', minWidth: 0 }}>
          <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#586069', marginBottom: 4 }}>Filter by Group</label>
          <select
            value={selectedGroup}
            onChange={(e) => setSelectedGroup(e.target.value)}
            style={{ width: '100%', padding: '7px 10px', borderRadius: 4, border: '1px solid #d1d5da', fontSize: 13, background: '#fff' }}
          >
            <option value="all">All Groups ({activeIncidents.length})</option>
            {groupOptions.map((grp) => (
              <option key={grp} value={grp}>{grp}</option>
            ))}
          </select>
        </div>

        <div style={{ flex: '1 1 140px', minWidth: 0 }}>
          <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#586069', marginBottom: 4 }}>Priority</label>
          <select
            value={selectedPriority}
            onChange={(e) => setSelectedPriority(e.target.value)}
            style={{ width: '100%', padding: '7px 10px', borderRadius: 4, border: '1px solid #d1d5da', fontSize: 13, background: '#fff' }}
          >
            <option value="all">All Priorities</option>
            <option value="P1_P0">P1 / P0 High</option>
            <option value="P2">P2 General</option>
            <option value="P3">P3 Low</option>
          </select>
        </div>

        <div style={{ flex: '1 1 140px', minWidth: 0 }}>
          <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#586069', marginBottom: 4 }}>Status</label>
          <select
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            style={{ width: '100%', padding: '7px 10px', borderRadius: 4, border: '1px solid #d1d5da', fontSize: 13, background: '#fff' }}
          >
            <option value="all">All Active Statuses</option>
            <option value="waiting">Waiting on Garage</option>
            <option value="open">Open / In Progress</option>
            <option value="needs_check">Needs Check (No ✅)</option>
          </select>
        </div>

        <div>
          <button
            onClick={() => {
              setSearchQuery('');
              setSelectedGroup('all');
              setSelectedPriority('all');
              setSelectedStatus('all');
            }}
            style={{ padding: '7px 14px', background: '#f6f8fa', border: '1px solid #d1d5da', borderRadius: 4, cursor: 'pointer', fontSize: 13, fontWeight: 500 }}
          >
            Reset
          </button>
        </div>
      </div>

      {/* Unresolved Incidents Table */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
        <h3 style={{ fontSize: 16, margin: 0, fontWeight: 600 }}>
          Matching Unresolved Threads ({filteredIncidents.length})
        </h3>
        {filteredIncidents.length !== activeIncidents.length && (
          <span style={{ fontSize: 12, color: '#586069' }}>
            Filtered from {activeIncidents.length} total active threads
          </span>
        )}
      </div>

      {filteredIncidents.length === 0 ? (
        <div style={{ padding: 24, textAlign: 'center', background: '#fff', border: '1px solid #e1e4e8', borderRadius: 6, color: '#586069', fontSize: 13 }}>
          {activeIncidents.length === 0
            ? '🎉 No active or unresolved incidents at this moment!'
            : 'No active threads match your search and filter criteria.'}
        </div>
      ) : (
        <div className="table-scroll-container">
          <table style={{ width: '100%', minWidth: 720, borderCollapse: 'collapse', textAlign: 'left', fontSize: 13 }}>
            <thead>
              <tr style={{ background: '#f6f8fa', borderBottom: '1px solid #e1e4e8' }}>
                <th style={{ padding: '8px 10px', fontWeight: 600 }}>Workflow Group</th>
                <th style={{ padding: '8px 10px', fontWeight: 600 }}>Pri</th>
                <th style={{ padding: '8px 10px', fontWeight: 600 }}>Status</th>
                <th style={{ padding: '8px 10px', fontWeight: 600 }}>Title / Slack Thread</th>
                <th style={{ padding: '8px 10px', fontWeight: 600 }}>Jira</th>
                <th style={{ padding: '8px 10px', fontWeight: 600 }}>Age</th>
              </tr>
            </thead>
            <tbody>
              {filteredIncidents.map((inc: any) => (
                <tr key={inc.id} style={{ borderBottom: '1px solid #eaecef' }}>
                  <td style={{ padding: '8px 10px', fontWeight: 500, whiteSpace: 'nowrap' }}>
                    <span
                      onClick={() => setSelectedGroup(inc.workflow_type)}
                      style={{ cursor: 'pointer', color: '#0366d6', textDecoration: 'underline' }}
                      title={`Filter by ${inc.workflow_type}`}
                    >
                      {inc.workflow_type}
                    </span>
                  </td>
                  <td style={{ padding: '8px 10px', whiteSpace: 'nowrap' }}>
                    <span
                      style={{
                        padding: '2px 6px',
                        borderRadius: 4,
                        fontSize: 11,
                        fontWeight: 600,
                        background: inc.priority === 'P1' || inc.priority === 'P0' ? '#ffeef0' : '#f1f8ff',
                        color: inc.priority === 'P1' || inc.priority === 'P0' ? '#cf222e' : '#0366d6',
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
                        fontWeight: 500,
                        background: inc.status === 'waiting' ? '#fff8c5' : inc.status === 'needs_check' ? '#ffeef0' : '#f1f8ff',
                        color: inc.status === 'waiting' ? '#9a6700' : inc.status === 'needs_check' ? '#cf222e' : '#0366d6',
                      }}
                    >
                      {inc.status} {inc.waiting_on ? `(${inc.waiting_on})` : ''}
                    </span>
                  </td>
                  <td style={{ padding: '8px 10px' }}>
                    <a
                      href={inc.permalink}
                      target="_blank"
                      rel="noreferrer"
                      style={{ color: '#0366d6', textDecoration: 'none', fontWeight: 500 }}
                    >
                      💬 {inc.title}
                    </a>
                  </td>
                  <td style={{ padding: '8px 10px', whiteSpace: 'nowrap' }}>
                    {inc.jira_keys && inc.jira_keys.length > 0 ? (
                      inc.jira_keys.map((j: string) => (
                        <a
                          key={j}
                          href={`https://appliedintuition.atlassian.net/browse/${j}`}
                          target="_blank"
                          rel="noreferrer"
                          style={{ marginRight: 6, color: '#0366d6', fontWeight: 500 }}
                        >
                          {j}
                        </a>
                      ))
                    ) : (
                      <span style={{ color: '#8c959f' }}>—</span>
                    )}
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
