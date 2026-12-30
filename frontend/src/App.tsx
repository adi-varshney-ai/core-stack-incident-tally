import { useState } from 'react';
import StatusSnapshotTab from './components/StatusSnapshotTab';
import WeeklyTallyTab from './components/WeeklyTallyTab';
import SourcesTab from './components/SourcesTab';
import ReferenceTab from './explainers/ReferenceTab';

type Tab = 'status' | 'weekly' | 'sources' | 'reference';

function tabFromHash(): Tab {
  const h = location.hash.replace('#', '').split('/')[0];
  if (h === 'weekly' || h === 'sources' || h === 'reference') return h;
  return 'status';
}

export default function App() {
  const [tab, setTab] = useState<Tab>(tabFromHash);

  return (
    <div style={{ minHeight: '100vh', width: '100%', background: '#f8f9fa', color: '#24292e', display: 'flex', flexDirection: 'column' }}>
      {/* Header Bar */}
      <header
        style={{
          borderBottom: '1px solid #e1e4e8',
          background: '#1f2428',
          color: '#fff',
          padding: '12px 16px',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          width: '100%',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, flexWrap: 'wrap' }}>
          <h1 style={{ margin: 0, fontSize: 17, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8, whiteSpace: 'nowrap' }}>
            <span>🛡️</span>
            <span>Core Stack Incident Tally</span>
          </h1>
        </div>

        <nav
          className="nav-scroll"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            flexWrap: 'wrap',
            maxWidth: '100%',
          }}
        >
          <button
            onClick={() => { setTab('status'); location.hash = '#status'; }}
            style={{
              background: tab === 'status' ? '#0366d6' : 'rgba(255, 255, 255, 0.08)',
              color: '#fff',
              border: tab === 'status' ? '1px solid #0366d6' : '1px solid rgba(255, 255, 255, 0.15)',
              padding: '6px 12px',
              borderRadius: 6,
              cursor: 'pointer',
              fontSize: 13,
              fontWeight: 500,
              whiteSpace: 'nowrap',
            }}
          >
            Status Snapshot
          </button>
          <button
            onClick={() => { setTab('weekly'); location.hash = '#weekly'; }}
            style={{
              background: tab === 'weekly' ? '#0366d6' : 'rgba(255, 255, 255, 0.08)',
              color: '#fff',
              border: tab === 'weekly' ? '1px solid #0366d6' : '1px solid rgba(255, 255, 255, 0.15)',
              padding: '6px 12px',
              borderRadius: 6,
              cursor: 'pointer',
              fontSize: 13,
              fontWeight: 500,
              whiteSpace: 'nowrap',
            }}
          >
            Weekly Tally & Trends
          </button>
          <button
            onClick={() => { setTab('sources'); location.hash = '#sources'; }}
            style={{
              background: tab === 'sources' ? '#0366d6' : 'rgba(255, 255, 255, 0.08)',
              color: '#fff',
              border: tab === 'sources' ? '1px solid #0366d6' : '1px solid rgba(255, 255, 255, 0.15)',
              padding: '6px 12px',
              borderRadius: 6,
              cursor: 'pointer',
              fontSize: 13,
              fontWeight: 500,
              whiteSpace: 'nowrap',
            }}
          >
            Data Sources
          </button>
          <button
            onClick={() => { setTab('reference'); location.hash = '#reference'; }}
            style={{
              background: tab === 'reference' ? '#0366d6' : 'rgba(255, 255, 255, 0.08)',
              color: '#fff',
              border: tab === 'reference' ? '1px solid #0366d6' : '1px solid rgba(255, 255, 255, 0.15)',
              padding: '6px 12px',
              borderRadius: 6,
              cursor: 'pointer',
              fontSize: 13,
              fontWeight: 500,
              whiteSpace: 'nowrap',
            }}
          >
            Reference (Explainers)
          </button>
        </nav>

        <div style={{ fontSize: 11, color: '#8b949e', whiteSpace: 'nowrap', marginLeft: 'auto' }}>
          D4PAI Paseo Connected
        </div>
      </header>

      {/* Main Content Area */}
      <main style={{ flex: 1, width: '100%', maxWidth: '100%', overflowX: 'hidden' }}>
        {tab === 'status' && <StatusSnapshotTab />}
        {tab === 'weekly' && <WeeklyTallyTab />}
        {tab === 'sources' && <SourcesTab />}
        {tab === 'reference' && <ReferenceTab />}
      </main>
    </div>
  );
}
