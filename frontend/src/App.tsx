import { useCallback, useEffect, useState } from 'react';
import { fetchClusters, fetchCoverage, fetchGitSha } from './api';
import PrCostTab from './components/PrCostTab';
import ScenarioCostTab from './components/ScenarioCostTab';
import TrendTab from './components/TrendTab';
import QueueTab from './components/QueueTab';
import MaterializationBar from './components/MaterializationBar';
import Tour from './components/Tour';
import { CONTRIBUTE_HREF, QUESTIONS_CHANNEL, QUESTIONS_URL, markTourSeen, shouldShowTour } from './tour';
import ReferenceTab from './explainers/ReferenceTab';
import { recentRange } from './trendFreshness';
import type { ClusterInfo, ClustersResponse, Coverage, SampleRun, TrendFilters } from './types';

type Tab = 'trend' | 'queue' | 'prcost' | 'scenariocost' | 'reference';

// The reference tab owns everything after `#reference/` (page and section).
function tabFromHash(): Tab {
  const h = location.hash.replace('#', '').split('/')[0];
  return h === 'queue' || h === 'reference' || h === 'prcost' || h === 'scenariocost' ? h : 'trend';
}

export default function App() {
  const [tab, setTab] = useState<Tab>(tabFromHash);
  const [meta, setMeta] = useState<ClustersResponse | null>(null);
  const [coverage, setCoverage] = useState<Coverage[]>([]);
  const [runs, setRuns] = useState<SampleRun[]>([]);
  const [error, setError] = useState('');
  const [gitSha, setGitSha] = useState('');
  const [filters, setFilters] = useState<TrendFilters | null>(null);
  const [program, setProgram] = useState('all');
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [touring, setTouring] = useState(shouldShowTour);

  useEffect(() => {
    fetchClusters()
      .then((m) => {
        setMeta(m);
        const c = m.clusters.find((x) => x.key === m.default) ?? m.clusters[0];
        setFilters({ cluster: c.key, population: 'all', ...recentRange(), granularity: 'day', source: 'stored', ciNameLike: '' });
      })
      .catch((e: Error) => setError(e.message));
    fetchGitSha().then((h) => setGitSha(h.git_sha)).catch(() => undefined);
    fetchCoverage()
      .then((r) => {
        setCoverage(r.coverage);
        setRuns(r.runs);
      })
      .catch(() => undefined);
  }, []);

  // Links inside the reference pages (#reference/...) switch tabs too.
  useEffect(() => {
    const onHash = () => {
      const next = tabFromHash();
      if ((next === 'reference' || next === 'trend' || next === 'queue') && location.search) {
        history.replaceState(null, '', `${location.pathname}${location.hash}`);
      }
      setTab(next);
    };
    window.addEventListener('hashchange', onHash);
    window.addEventListener('popstate', onHash);
    return () => {
      window.removeEventListener('hashchange', onHash);
      window.removeEventListener('popstate', onHash);
    };
  }, []);

  const inProgram = (c: ClusterInfo, p: string) => p === 'all' || c.program === p;
  const chooseProgram = (p: string) => {
    setProgram(p);
    const visible = meta?.clusters.filter((c) => inProgram(c, p)) ?? [];
    if (filters && visible.length && !visible.some((c) => c.key === filters.cluster)) {
      setFilters({ ...filters, cluster: visible[0].key, population: visible[0].default_population });
    }
  };
  const visibleClusters = meta?.clusters.filter((c) => inProgram(c, program)) ?? [];
  const chooseTab = useCallback((next: Tab) => {
    // A new tab starts with its own defaults, not the previous tab's query parameters.
    if (tabFromHash() === next) return;
    history.pushState(null, '', `${location.pathname}${next === 'trend' ? '' : `#${next}`}`);
    setTab(next);
  }, []);
  const endTour = useCallback((how: 'done' | 'skipped') => { markTourSeen(how); setTouring(false); }, []);

  return (
    <>
      <header className="topbar">
        <h1>SDS Sim Runtime</h1>
        <span className="tagline">sim-to-real runtime, queue, PR costs and scenario outcomes</span>
        <span className="top-links">
          <a data-tour="contribute" href={CONTRIBUTE_HREF} title="Repo, access and the PR checks">Contribute</a>
          <a data-tour="questions" href={QUESTIONS_URL} target="_blank" rel="noreferrer" title="Ask questions or give feedback on Slack">Questions? {QUESTIONS_CHANNEL}</a>
          <button type="button" className="btn" onClick={() => setTouring(true)} title="A short walk through the tabs">Tour</button>
        </span>
      </header>
      {touring && <Tour onTab={chooseTab} onClose={endTour} />}
      <main>
        <p className="sub">Current access: ADP clusters for simulation data; core-stack only for GitHub PR metadata.</p>
        <nav className="tabs" role="tablist" aria-label="Dashboard">
          <button role="tab" data-tour="tab-trend" aria-selected={tab === 'trend'} onClick={() => chooseTab('trend')}>Trend</button>
          <button role="tab" data-tour="tab-queue" aria-selected={tab === 'queue'} onClick={() => chooseTab('queue')}>Queue</button>
          <button role="tab" data-tour="tab-prcost" aria-selected={tab === 'prcost'} onClick={() => chooseTab('prcost')}>PR cost</button>
          <button role="tab" data-tour="tab-scenariocost" aria-selected={tab === 'scenariocost'} onClick={() => chooseTab('scenariocost')}>Scenario cost</button>
          <button role="tab" data-tour="tab-reference" aria-selected={tab === 'reference'} onClick={() => chooseTab('reference')}>Reference</button>
          {meta && tab !== 'reference' && tab !== 'queue' && meta.programs.length > 2 && (
            <span className="programs" role="group" aria-label="SDS program">
              Program
              {meta.programs.map((p) => (
                <button key={p.key} className="chip" aria-pressed={program === p.key} onClick={() => chooseProgram(p.key)}>{p.label}</button>
              ))}
            </span>
          )}
        </nav>
        {tab !== 'queue' && <div data-tour="refresh"><MaterializationBar tab={tab} onUpdated={() => {
          setRefreshVersion((v) => v + 1);
          fetchCoverage().then((r) => { setCoverage(r.coverage); setRuns(r.runs); }).catch(() => undefined);
        }} /></div>}
        {error && <div className="status err">{error}</div>}
        {!meta || !filters ? (
          <div className="status">Loading…</div>
        ) : tab === 'reference' ? (
          <ReferenceTab coverage={coverage} runs={runs} />
        ) : tab === 'queue' ? (
          <QueueTab />
        ) : tab === 'prcost' ? (
          <PrCostTab clusters={meta.clusters.filter((c) => Object.keys(c.predicates).length > 0)} program={program} refreshVersion={refreshVersion} />
        ) : tab === 'scenariocost' ? (
          <ScenarioCostTab clusters={meta.clusters.filter(c => Object.keys(c.predicates).length > 0)} program={program} refreshVersion={refreshVersion} />
        ) : (
          <TrendTab clusters={visibleClusters} coverage={coverage} filters={filters} onChange={setFilters} refreshVersion={refreshVersion} />
        )}
      </main>
      <footer className="foot">Stack Tooling team · DRI adiv · Questions: <a href={QUESTIONS_URL} target="_blank" rel="noreferrer">{QUESTIONS_CHANNEL}</a> · <a href="https://github.com/AppliedNeuron/sds-sim-runtime" target="_blank" rel="noreferrer">AppliedNeuron/sds-sim-runtime</a>{gitSha && gitSha !== 'unknown' && <> · build {gitSha.endsWith('-dirty') ? gitSha : <a href={`https://github.com/AppliedNeuron/sds-sim-runtime/commit/${gitSha}`} target="_blank" rel="noreferrer">{gitSha}</a>}</>}</footer>
    </>
  );
}
