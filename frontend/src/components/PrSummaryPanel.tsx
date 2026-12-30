import { useEffect, useState } from 'react';
import { fetchPrSummary } from '../api';
import type { PrSummary } from '../types';
import PrWait from './PrWait';
import PrTimeline from './PrTimeline';
import { waitDescription } from '../prWait';
import { ATTRIBUTION_LABELS, ATTRIBUTION_ORDER } from '../attribution';

const usd = (value: number) => `$${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const outcomes = (values: Record<string, number>) =>
  Object.entries(values).map(([name, count]) => `${count.toLocaleString()} ${name}`).join(' · ') || 'No outcomes';

export default function PrSummaryPanel({ number, repo, query, onClose }: { number: number; repo: string; query: string; onClose: () => void }) {
  const [data, setData] = useState<PrSummary | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  // Tags the viewer switched off; they narrow the changed-file evidence only, never the cost.
  const [hidden, setHidden] = useState<string[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setData(null);
    setError('');
    const timeout = window.setTimeout(() => controller.abort(), 4800);
    fetchPrSummary(number, query, controller.signal)
      .then((report) => { if (active) setData(report); })
      .catch((e: Error) => {
        if (active) setError(e.name === 'AbortError'
          ? 'The fast-summary deadline was reached. Retry; no live eval query was started.'
          : e.message);
      })
      .finally(() => window.clearTimeout(timeout));
    return () => {
      active = false;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [number, query, attempt]);

  return (
    <section className="pr-summary" aria-label={`Cost and utility summary for PR ${number}`} aria-live="polite">
      <header className="summary-header">
        <b>Cost &amp; utility · {repo}#{number}</b>
        <div className="summary-actions">
          <button className="chip" onClick={() => setAttempt((n) => n + 1)}>Retry / refresh</button>
          <button className="chip" onClick={onClose} aria-label="Close PR summary">Close</button>
        </div>
      </header>
      {!data && !error && <p className="sub" role="status">Reviewing PR diff and stored evidence… Target: under 5 seconds.</p>}
      {error && <p className="summary-error" role="alert">{error}</p>}
      {data && <>
        <div className="summary-labels">
          {data.changes.classification.labels.map((label) => {
            const count = data.changes.classification.evidence.find((e) => e.label === label)?.count;
            return <button key={label} className="chip" aria-pressed={!hidden.includes(label)} title="Show or hide this tag in the changed-file evidence"
              onClick={() => setHidden((h) => (h.includes(label) ? h.filter((x) => x !== label) : [...h, label]))}>
              {label}{count != null && ` · ${count}`}</button>;
          })}
          {!data.changes.classification.complete && <span className="sub">Incomplete change evidence</span>}
        </div>
        {data.changes.title && <h3>{data.changes.title}</h3>}
        <p className="summary-lead">{data.headline}</p>
        <p className="sub">{data.selection.start} → {data.selection.end} (end exclusive) · {data.selection.clusters.join(', ')}</p>
        {data.timeline && <PrTimeline data={data.timeline} />}
        <AttributionTable data={data} />
        <div className="summary-grid">
          <div>
            <h4>Cost drivers</h4>
            <p><b>Simulation wait time:</b> <PrWait value={data.wait_time} /></p>
            <p className="sub">{waitDescription(data.wait_time)}</p>
            <p>{data.cost.n_sims.toLocaleString()} completed sims across {data.cost.commits} commits.</p>
            <table className="mini summary-table">
              <thead><tr><th>Suite</th><th className="num">Est. cost</th><th className="num">Commits</th></tr></thead>
              <tbody>{data.cost.top_suites.map((suite) => <tr key={suite.name}>
                <td className="mono">{suite.name}</td><td className="num">{usd(suite.cost_usd)}</td><td className="num">{suite.commits}</td>
              </tr>)}</tbody>
            </table>
            {data.cost.top_commits.length > 0 && <p className="sub">Largest commit costs: {data.cost.top_commits.map((commit, i) =>
              <span key={commit.sha}>{i > 0 && ' · '}{/^[a-f0-9]{7,40}$/i.test(commit.sha)
                ? commit.sha === data.changes.head_sha && data.pr_repo
                  ? <a href={`https://github.com/${data.pr_repo}/commit/${commit.sha}`} target="_blank" rel="noreferrer">{commit.sha.slice(0, 7)}</a>
                  : commit.sha.slice(0, 7)
                : 'unknown commit'} {usd(commit.cost_usd)}</span>)}</p>}
            <p className="sub">{data.cost.caveat}</p>
          </div>
          <div>
            <h4>Eval / CI utility</h4>
            <p><b>{data.utility.verdict}</b></p>
            {data.utility.available && <>
              <p>{data.utility.requests.toLocaleString()} requests · {outcomes(data.utility.outcomes)}</p>
              <table className="mini summary-table">
                <thead><tr><th>Repeated suites</th><th>Observed results</th></tr></thead>
                <tbody>{data.utility.suites.slice(0, 8).map((suite) => <tr key={suite.suite}>
                  <td><span className="mono">{suite.suite}</span><br />
                    <span className="sub">{suite.requests} requests · {suite.commits} commits · {suite.same_commit_extra_requests} extra same-commit requests</span></td>
                  <td>{outcomes(suite.outcomes)}</td>
                </tr>)}</tbody>
              </table>
            </>}
            <p className="sub">{data.utility.caveat}</p>
            {data.utility.last_sampled_at && <p className="sub">Outcomes sampled: {data.utility.last_sampled_at} UTC</p>}
          </div>
        </div>
        {data.changes.classification.evidence.length > 0 && <details open>
          <summary>Changed-file and diff evidence</summary>
          <p className="sub">{data.changes.classification.method} Checked {data.changes.classification.files_checked}
            {data.changes.files_total != null && ` of ${data.changes.files_total}`} files
            {data.changes.classification.patches_checked != null && `; inspected ${data.changes.classification.patches_checked} complete patches`}.</p>
          {data.changes.classification.evidence.filter((evidence) => !hidden.includes(evidence.label)).map((evidence) => <p key={evidence.label}>
            <b>{evidence.label}</b> ({evidence.count} files)<br />
            <span className="sub">{[evidence.file_kinds, evidence.statuses, evidence.edits]
              .filter((values): values is Record<string, number> => !!values && Object.keys(values).length > 0)
              .map(outcomes).join(' · ')}</span><br />
            <span className="mono">{evidence.paths.join(' · ')}</span>
          </p>)}
        </details>}
        {data.gaps.length > 0 && <div className="summary-gaps"><b>Evidence gaps</b><ul>{data.gaps.map((gap) => <li key={gap}>{gap}</li>)}</ul></div>}
        <footer className="sub">Fast evidence summary, not a full agent investigation · {(data.elapsed_ms / 1000).toFixed(2)}s server time
          {' · '}{data.generated_at}{data.changes.cached && ' · cached change metadata'}
          {data.pr_url && <>{' · '}<a href={data.pr_url} target="_blank" rel="noreferrer">Open PR</a></>}
        </footer>
      </>}
    </section>
  );
}

/** Cost and eval outcomes split by how each run was tied to the PR. Shown when more than a CI link is involved. */
function AttributionTable({ data }: { data: PrSummary }) {
  const cost = data.cost.by_attribution ?? {};
  const util = data.utility.by_attribution ?? {};
  // Branch-path summaries carry no explicit attribution on their outcomes; they are branch matches.
  const kinds = ATTRIBUTION_ORDER.filter((k) => cost[k] || util[k]);
  if (kinds.length === 0 || (kinds.length === 1 && kinds[0] === 'ci_link')) return null;
  return <div className="attribution-split" aria-label="Runs by attribution">
    <h4>How runs were tied to this PR</h4>
    <table className="mini summary-table">
      <thead><tr><th>Attribution</th><th className="num">Sims</th><th className="num">Est. cost</th>
        <th className="num">Requests</th><th>Outcomes</th></tr></thead>
      <tbody>{kinds.map((k) => <tr key={k}>
        <td><span className={`attr-badge attr-${k}`}>{ATTRIBUTION_LABELS[k].label}</span><br />
          <span className="sub">{ATTRIBUTION_LABELS[k].meaning}</span></td>
        <td className="num">{(cost[k]?.n_sims ?? 0).toLocaleString()}</td>
        <td className="num">{usd(cost[k]?.cost_usd ?? 0)}</td>
        <td className="num">{(util[k]?.requests ?? 0).toLocaleString()}</td>
        <td>{util[k] ? outcomes(util[k]!.outcomes) : '—'}</td>
      </tr>)}</tbody>
    </table>
  </div>;
}
