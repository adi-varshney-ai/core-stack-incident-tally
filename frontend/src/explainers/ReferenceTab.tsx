import { useEffect, useState } from 'react';
import DashboardInfo from '../components/DashboardInfo';
import MethodTab from '../components/MethodTab';
import type { Coverage, SampleRun } from '../types';
import ExplainerPage from './ExplainerPage';
import { PAGES, PARTS, TITLES } from './content';
import { pageHref } from './markdown';
import './explainers.css';

// The live method and configuration reference, served by /api/method and /api/dashboard-info.
const METHOD_ID = 'method';
const ALL_TITLES: Record<string, string> = { ...TITLES, [METHOD_ID]: 'Method, configuration and access' };

function route(): { id: string; section?: string } {
  const [, id = '', section] = location.hash.replace(/^#/, '').split('/');
  return { id, section };
}

export default function ReferenceTab({ coverage, runs }: { coverage: Coverage[]; runs: SampleRun[] }) {
  const [{ id, section }, setRoute] = useState(route);
  useEffect(() => {
    const onHash = () => setRoute(route());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const index = PAGES.findIndex((p) => p.meta.id === id);
  const page = PAGES[index];

  return <div className="reference">
    <nav className="ref-nav" aria-label="Reference pages">
      <a href="#reference" aria-current={!id ? 'page' : undefined}>Contents</a>
      {PARTS.map((part) => {
        const pages = PAGES.filter((p) => p.meta.part === part);
        return pages.length ? <div key={part}>
          <div className="eyebrow">{part}</div>
          {pages.map((p) => <a key={p.meta.id} href={pageHref(p.meta.id)} aria-current={p.meta.id === id ? 'page' : undefined}>{p.meta.title}</a>)}
        </div> : null;
      })}
      <div>
        <div className="eyebrow">Live reference</div>
        <a href={pageHref(METHOD_ID)} aria-current={id === METHOD_ID ? 'page' : undefined}>{ALL_TITLES[METHOD_ID]}</a>
      </div>
    </nav>
    <div className="ref-body">
      {id === METHOD_ID ? <>
        <MethodTab coverage={coverage} runs={runs} />
        <DashboardInfo />
      </> : page ? (
        <ExplainerPage key={page.meta.id} page={page} titles={ALL_TITLES} prev={PAGES[index - 1]} next={PAGES[index + 1]} section={section} />
      ) : <article className="explainer">
        <header className="ex-head">
          <div className="eyebrow">Reference</div>
          <h1>How SDS Sim Runtime works</h1>
          <p className="lede">An explainer for the app behind this page: the ADP queries it runs, how cost and time
            are gathered, stored and refreshed, and the parts of the frontend that are not ordinary tables and charts.
            {id && !page && <> There is no page named <code>{id}</code>.</>}</p>
          <p className="ex-meta">Written from the code in <code>docs/explainers/pages</code> of this repo and published here at build time.
            The method, configured rates, hosts and access setup are under <a href={pageHref(METHOD_ID)}>{ALL_TITLES[METHOD_ID]}</a>, generated from the running configuration.</p>
        </header>
        {PARTS.map((part) => {
          const pages = PAGES.filter((p) => p.meta.part === part);
          return pages.length ? <section key={part} className="ex-contents">
            <h2>{part}</h2>
            <ol>{pages.map((p) => <li key={p.meta.id}><a href={pageHref(p.meta.id)}>{p.meta.title}</a><small>{p.meta.tagline}</small></li>)}</ol>
          </section> : null;
        })}
      </article>}
    </div>
  </div>;
}
