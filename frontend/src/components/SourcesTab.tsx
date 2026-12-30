import { useEffect, useState } from 'react';

export default function SourcesTab() {
  const [sources, setSources] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch('/api/sources')
      .then((res) => res.json())
      .then((data) => setSources(data.sources || []))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div style={{ padding: 24, color: '#888' }}>Loading data sources...</div>;
  if (error) return <div style={{ padding: 24, color: '#e06c75' }}>Error: {error}</div>;

  return (
    <div style={{ padding: 24, maxWidth: 1200, margin: '0 auto', fontFamily: 'var(--font-sans, sans-serif)' }}>
      <h2 style={{ margin: '0 0 4px 0', fontSize: 22, fontWeight: 600 }}>Data Sources & Monitoring Streams</h2>
      <div style={{ fontSize: 13, color: '#666', marginBottom: 20 }}>
        Configured monitoring feeds and incident streams used by the 10-minute sweep orchestrator.
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 20 }}>
        {sources.map((src: any) => (
          <div key={src.id} style={{ border: '1px solid #e1e4e8', borderRadius: 6, padding: 16, background: '#fafbfc' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>{src.name}</h3>
              <span style={{ fontSize: 11, padding: '2px 6px', borderRadius: 4, background: src.enabled ? '#dafbe1' : '#ffeef0', color: src.enabled ? '#28a745' : '#d73a49' }}>
                {src.enabled ? 'Enabled' : 'Disabled'}
              </span>
            </div>
            <div style={{ fontSize: 12, color: '#586069', marginBottom: 8 }}>
              Kind: <code>{src.kind}</code> · Base URL: <a href={src.base_url} target="_blank" rel="noreferrer" style={{ color: '#0366d6' }}>{src.base_url}</a>
            </div>
            <div style={{ fontSize: 12, marginBottom: 12 }}>
              Token Secret Configured: <strong style={{ color: src.token_present ? '#28a745' : '#d73a49' }}>{src.token_present ? 'Yes (Secret mounted)' : 'No (Missing secret)'}</strong>
            </div>
            <div style={{ background: '#fff', border: '1px solid #e1e4e8', borderRadius: 4, padding: 8, fontSize: 12, fontFamily: 'monospace' }}>
              Config: {JSON.stringify(src.config)}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
