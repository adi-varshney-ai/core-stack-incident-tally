import { useEffect, useState } from 'react';
import ExplainerPage from './ExplainerPage';
import { PAGES, PARTS, TITLES } from './content';
import { pageHref } from './markdown';
import './explainers.css';

function route(): { id: string; section?: string } {
  const parts = location.hash.replace(/^#/, '').split('/');
  if (parts[0] !== 'reference') return { id: '' };
  return { id: parts[1] || '', section: parts[2] };
}

export default function ReferenceTab() {
  const [{ id, section }, setRoute] = useState(route);

  useEffect(() => {
    const onHash = () => setRoute(route());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const index = PAGES.findIndex((p) => p.meta.id === id);
  const page = PAGES[index];

  return (
    <div style={{ maxWidth: 1200, margin: '0 auto', padding: '16px 12px', width: '100%', boxSizing: 'border-box' }}>
      <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap' }}>
        {/* Sidebar Nav */}
        <nav
          style={{
            flex: '0 0 240px',
            minWidth: 200,
            background: '#fff',
            border: '1px solid #e1e4e8',
            borderRadius: 6,
            padding: 16,
            height: 'fit-content',
          }}
          aria-label="Reference pages"
        >
          <div style={{ marginBottom: 12 }}>
            <a
              href="#reference"
              style={{
                display: 'block',
                fontWeight: !id ? 600 : 400,
                color: !id ? '#0366d6' : '#24292e',
                textDecoration: 'none',
                marginBottom: 8,
                fontSize: 14,
              }}
            >
              📖 Contents Overview
            </a>
          </div>

          {PARTS.map((part) => {
            const pages = PAGES.filter((p) => p.meta.part === part);
            if (!pages.length) return null;
            return (
              <div key={part} style={{ marginBottom: 14 }}>
                <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: '#586069', marginBottom: 6, letterSpacing: '0.04em' }}>
                  {part}
                </div>
                {pages.map((p) => (
                  <a
                    key={p.meta.id}
                    href={pageHref(p.meta.id)}
                    style={{
                      display: 'block',
                      padding: '4px 0',
                      fontSize: 13,
                      color: p.meta.id === id ? '#0366d6' : '#586069',
                      fontWeight: p.meta.id === id ? 600 : 400,
                      textDecoration: 'none',
                    }}
                  >
                    {p.meta.title}
                  </a>
                ))}
              </div>
            );
          })}
        </nav>

        {/* Content Body */}
        <div style={{ flex: '1 1 600px', minWidth: 0, background: '#fff', border: '1px solid #e1e4e8', borderRadius: 6, padding: '24px 28px' }}>
          {page ? (
            <ExplainerPage
              key={page.meta.id}
              page={page}
              titles={TITLES}
              prev={PAGES[index - 1]}
              next={PAGES[index + 1]}
              section={section}
            />
          ) : (
            <article>
              <header style={{ marginBottom: 24, borderBottom: '1px solid #e1e4e8', paddingBottom: 16 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: '#0366d6', textTransform: 'uppercase', marginBottom: 4 }}>
                  Reference & Architecture
                </div>
                <h1 style={{ margin: '0 0 8px 0', fontSize: 24, fontWeight: 600 }}>
                  How Core Stack Incident Tally Works
                </h1>
                <p style={{ margin: 0, fontSize: 14, color: '#586069', lineHeight: 1.6 }}>
                  Detailed architectural guides and reference documentation for the Core Stack Incident Tally platform:
                  the Slack thread ingestion parser, state lifecycle transitions, extensible monitoring stream adapters,
                  10-minute sweep orchestrator, and D4PAI Paseo agent API integration.
                </p>
              </header>

              {PARTS.map((part) => {
                const pages = PAGES.filter((p) => p.meta.part === part);
                if (!pages.length) return null;
                return (
                  <section key={part} style={{ marginBottom: 24 }}>
                    <h2 style={{ fontSize: 16, fontWeight: 600, borderBottom: '1px solid #eaecef', paddingBottom: 6, marginBottom: 12 }}>
                      {part}
                    </h2>
                    <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
                      {pages.map((p) => (
                        <li key={p.meta.id} style={{ marginBottom: 10 }}>
                          <a href={pageHref(p.meta.id)} style={{ fontSize: 14, fontWeight: 600, color: '#0366d6', textDecoration: 'none' }}>
                            {p.meta.title}
                          </a>
                          <div style={{ fontSize: 12, color: '#586069', marginTop: 2 }}>{p.meta.tagline}</div>
                        </li>
                      ))}
                    </ul>
                  </section>
                );
              })}
            </article>
          )}
        </div>
      </div>
    </div>
  );
}
