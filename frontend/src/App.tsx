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
    <div style={{ minHeight: '100vh', background: '#fff', color: '#24292e' }}>
      {/* Header Bar */}
      <header style={{ borderBottom: '1px solid #e1e4e8', background: '#24292e', color: '#fff', padding: '12px 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <h1 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>🛡️ Core Stack Incident Tally</h1>
          <nav style={{ display: 'flex', gap: 8 }}>
            <button
              onClick={() => { setTab('status'); location.hash = '#status'; }}
              style={{ background: tab === 'status' ? '#0366d6' : 'transparent', color: '#fff', border: '1px solid #444', padding: '6px 12px', borderRadius: 4, cursor: 'pointer', fontSize: 13 }}
            >
              Status Snapshot
            </button>
            <button
              onClick={() => { setTab('weekly'); location.hash = '#weekly'; }}
              style={{ background: tab === 'weekly' ? '#0366d6' : 'transparent', color: '#fff', border: '1px solid #444', padding: '6px 12px', borderRadius: 4, cursor: 'pointer', fontSize: 13 }}
            >
              Weekly Tally & Trends
            </button>
            <button
              onClick={() => { setTab('sources'); location.hash = '#sources'; }}
              style={{ background: tab === 'sources' ? '#0366d6' : 'transparent', color: '#fff', border: '1px solid #444', padding: '6px 12px', borderRadius: 4, cursor: 'pointer', fontSize: 13 }}
            >
              Data Sources
            </button>
            <button
              onClick={() => { setTab('reference'); location.hash = '#reference'; }}
              style={{ background: tab === 'reference' ? '#0366d6' : 'transparent', color: '#fff', border: '1px solid #444', padding: '6px 12px', borderRadius: 4, cursor: 'pointer', fontSize: 13 }}
            >
              Reference (Explainers)
            </button>
          </nav>
        </div>
        <div style={{ fontSize: 12, color: '#959da5' }}>
          D4PAI Paseo Agent Connected
        </div>
      </header>

      {/* Main Content Area */}
      <main>
        {tab === 'status' && <StatusSnapshotTab />}
        {tab === 'weekly' && <WeeklyTallyTab />}
        {tab === 'sources' && <SourcesTab />}
        {tab === 'reference' && <ReferenceTab />}
      </main>
    </div>
  );
}
