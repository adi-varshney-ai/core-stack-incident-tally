import { useEffect, useState } from 'react';
import { ApiError, fetchPrLookup, prCostQuery } from '../api';
import type { PrLookupResult } from '../types';
import { Breakdown, num, usd } from './CostBreakdown';
import PrSummaryPanel from './PrSummaryPanel';
import PrWait from './PrWait';

/** Summary query over the range and PR key the server chose (its whole stored history, within the cap). */
function summaryQuery(result: PrLookupResult, program: string): string {
  const q = new URLSearchParams(prCostQuery({ ...result.summary_range, clusters: result.clusters,
    kinds: ['pr', 'branch'], program }));
  q.set('repo', result.pr.repo);
  q.set('source_key', result.pr.key);
  return q.toString();
}

/**
 * "Find a PR": the current cost of one core-stack PR over its whole stored history, independent of the
 * tab's date and cluster filters. Reads stored facts only, so it is as current as the last hourly refresh.
 */
export default function PrLookup({ program, labels, value, onChange }: {
  program: string; labels: Record<string, string>; value: string; onChange: (pr: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  const [result, setResult] = useState<PrLookupResult | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => setDraft(value), [value]);
  useEffect(() => {
    setResult(null); setError(''); setSummary(false);
    if (!value) return;
    const controller = new AbortController();
    let active = true;
    setBusy(true);
    // The server waits at most 2.8 s for GitHub; leave room for the database reads.
    const timer = window.setTimeout(() => controller.abort(), 10000);
    fetchPrLookup(value, program, controller.signal)
      .then((r) => { if (active) setResult(r); })
      .catch((e: Error) => { if (active) setError(e.name === 'AbortError' ? 'The lookup timed out. Retry.'
        : e instanceof ApiError ? e.message : String(e)); })
      .finally(() => { window.clearTimeout(timer); if (active) setBusy(false); });
    return () => { active = false; window.clearTimeout(timer); controller.abort(); };
  }, [value, program, attempt]);

  const c = result?.cost;
  const f = result?.freshness;
  const ev = result?.evidence;
  const author = result?.pr.author;
  return <section className="panel pr-lookup" aria-label="Find a PR">
    <h3>Find a PR</h3>
    <p className="sub">Current estimated cost of one core-stack PR over all stored history, regardless of the date and
      cluster filters below. Stored data only: as current as the last hourly refresh.</p>
    <form className="pr-lookup-form" onSubmit={(e) => { e.preventDefault(); const v = draft.trim();
      if (v === value) setAttempt((n) => n + 1); else onChange(v); }}>
      <input aria-label="PR number or URL" placeholder="PR number, #number or core-stack PR URL" value={draft}
        onChange={(e) => setDraft(e.target.value)} />
      <button type="submit" className="btn primary" disabled={!draft.trim() || busy}>{busy ? 'Calculating…' : 'Calculate cost'}</button>
      {value && <button type="button" className="btn" onClick={() => onChange('')}>Clear</button>}
    </form>
    {error && <p className="status err" role="alert">{error}</p>}
    {result && <div aria-live="polite">
      <p><a href={result.pr.url} target="_blank" rel="noreferrer"><b>{result.pr.repo.split('/')[1]} #{result.pr.number}</b></a>
        {author?.owner && <> · by {author.owner_url ? <a href={author.owner_url} target="_blank" rel="noreferrer">{author.owner}</a> : author.owner}</>}
        {author?.head_branch && <> · head <code>{author.head_branch}</code></>}</p>
      {!result.found ? <p>No stored simulation cost or CI requests for this PR. It may have no Frontier CI yet, its
        runs may be newer than the last refresh{f?.last_sampled_at ? ` (${f.last_sampled_at} UTC)` : ''}, or older than
        stored history{f?.first_stored_day ? ` (from ${f.first_stored_day})` : ''}.</p> : <>
        <div className="tiles">
          {([['Current cost', c ? usd(c.cost_usd) : '$0.00'], ['Completed sims', c ? num(c.n_sims) : '0'],
            ['Wall minutes', c ? num(c.wall_min) : '0'], ['Commits', c ? String(c.commits) : '0']] as const).map(([k, v]) =>
            <div className="tile" key={k}><div className="tilek">{k}</div><div className="tilev">{v}</div></div>)}
          <div className="tile"><div className="tilek">Sim wait (OCI)</div><div className="tilev"><PrWait value={result.wait_time} /></div></div>
        </div>
        <ul className="sub">
          {c && <li>Sims from {c.first_day} to {c.last_day} (UTC creation days) on {Object.keys(c.by_cluster).map((k) => labels[k] ?? k).join(', ')}
            {c.n_sims_no_wall > 0 && <>; {num(c.n_sims_no_wall)} sims had no wall time and are estimated from their suite's mean</>}.</li>}
          {!c && <li>CI requests were observed but none produced a completed sim, so there is no cost yet.</li>}
          {f?.still_changing && <li>Still changing: sims in the last {f.refresh_window_days} days are re-sampled hourly
            {result.wait_time.provisional ? ', and some requests were still running at their last sample' : ''}.</li>}
          {f?.may_predate_history && <li>Lower bound: this PR's first stored day is the first day of stored history
            ({f.first_stored_day}); earlier CI was not sampled. A backfill would add it.</li>}
          {ev && ev.unverified > 0 && <li>{num(ev.unverified)} sims without an original CI link are not counted: neither
            their branch nor their image commit has been tied to exactly this PR by the hourly owner check (new since the
            last refresh, a branch name shared by several PRs, or a commit GitHub has no PR for).</li>}
          {ev && !!ev.commit_match && <li>{num(ev.commit_match)} sims ran on a branch with no PR and no link, on an image
            built from this PR's commit; they are included as <b>commit matches</b>
            {c?.by_attribution?.commit ? ` (${usd(c.by_attribution.commit.cost_usd)})` : ''}.</li>}
          {ev && !ev.owners_resolved && <li>This PR is not in the hourly owners table yet, so runs triggered without a PR
            link (e.g. adhoc evals on its branch) count only after the next refresh.
            {author?.error && <> Author lookup: {author.error}</>}</li>}
          <li>Last refresh: {f?.last_sampled_at ? `${f.last_sampled_at} UTC` : 'never'}. Estimate at current rates, not an invoice.</li>
        </ul>
        {c && <div className="detail">
          <Breakdown title="By sim type" data={c.by_sim_type} />
          <Breakdown title="By cluster" data={c.by_cluster} labels={labels} />
          <Breakdown title="By CI request" data={c.by_ci_name} />
        </div>}
        <button className="chip summary-trigger" aria-expanded={summary} onClick={() => setSummary((v) => !v)}>
          {summary ? 'Hide summary' : 'Cost & utility summary'}</button>
        {summary && <PrSummaryPanel number={result.pr.number} repo={result.pr.repo}
          query={summaryQuery(result, program)} onClose={() => setSummary(false)} />}
      </>}
    </div>}
  </section>;
}
