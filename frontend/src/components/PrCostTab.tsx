import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { fetchPrCost, fetchRepositories, prCostQuery, toCsv } from '../api';
import type { ClusterInfo, CostSlot, HistBucket, PrAuthor, PrCostResponse, PrCostRow, PrKind, RepositoryInfo } from '../types';
import { ATTRIBUTION_LABELS, ATTRIBUTION_ORDER, numberProven } from '../attribution';
import PrSummaryPanel from './PrSummaryPanel';
import PrLookup from './PrLookup';
import { Breakdown, num, usd } from './CostBreakdown';
import PrOwner from './PrOwner';
import PrWait from './PrWait';
import PrWaitCoverage from './PrWaitCoverage';
import { duration, percentileLabel, waitHistogram } from '../prWait';
import { costSummary, scopedCostRows, scopedHistogram } from '../prCostScope';

const SCOPE_REASONS: Record<string, string> = {
  core_ci_link: 'Original CI link points to a core-stack PR',
  verified_core_branch: 'CI branch matched a core-stack PR',
  commit_match: 'No link and the branch has no PR; the image commit belongs to a core-stack PR',
  post_merge: 'Known post-merge run (not counted as a PR)',
  outside_repository: 'CI link points to a repository outside core-stack coverage',
  unsupported_ci_link: 'CI link is not a recognized GitHub PR link',
  no_core_branch_match: 'Branch lookup found no matching core-stack PR',
  branch_unresolved: 'CI branch has not been conclusively matched',
  missing_identity: 'No repository-qualified PR link or usable CI branch',
};

function ScopeBreakdown({ breakdown }: { breakdown: NonNullable<PrCostResponse['scope']['breakdown']> }) {
  const groups = [['included', 'Included'], ['excluded', 'Excluded'], ['pending', 'Pending']] as const;
  return (
    <details className="scope-breakdown">
      <summary>Included, excluded, and pending breakdown</summary>
      <p className="sub">Counts are grouped report rows after the selected filters, not individual test runs. Pending rows are unresolved, not confirmed exclusions.</p>
      <div className="tblwrap">
        <table className="mini">
          <thead><tr><th scope="col">Status</th><th scope="col">Reason</th><th scope="col" className="num">Rows</th></tr></thead>
          <tbody>
            {groups.flatMap(([state, label]) => {
              const reasons = Object.entries(breakdown[state]).sort(([a, ac], [b, bc]) => bc - ac || a.localeCompare(b));
              return (reasons.length ? reasons : [['', 0] as const]).map(([reason, count]) =>
                <tr key={`${state}:${reason}`}>
                  <td>{label}</td><td>{reason ? SCOPE_REASONS[reason] ?? 'Other' : 'None'}</td>
                  <td className="num">{count.toLocaleString()}</td>
                </tr>);
            })}
          </tbody>
        </table>
      </div>
    </details>
  );
}
import { KIND_LABEL, PRESET_DAYS, PRESET_LABEL, presetRange, readPrCostView, writePrCostView } from '../prCostUrl';
import StackTable from './StackTable';
import type { PrCostView, RangeMode, RangePreset, SortKey } from '../prCostUrl';




function bucketLabel(b: HistBucket, money: boolean, wait = false): string {
  const f = (v: number) => (wait ? duration(v) : money ? `$${v}` : String(v));
  return b.hi == null ? `${f(b.lo)}+` : `${f(b.lo)}-${f(b.hi)}`;
}

function Histogram({ buckets, money, wait = false }: {
  buckets: (HistBucket & { wait_seconds?: number })[]; money: boolean; wait?: boolean;
}) {
  const W = 640, H = 240, ML = 40, MR = 12, MT = 12, MB = 44;
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...buckets.map((b) => b.prs));
  const bw = (W - ML - MR) / buckets.length;
  const y = (v: number) => MT + (H - MT - MB) * (1 - v / max);
  const ticks = [0, 0.5, 1].map((t) => Math.round(max * t));
  const h = hover == null ? null : buckets[hover];
  return (
    <div style={{ position: 'relative' }}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={wait ? 'PRs by simulation wait' : money ? 'PRs by simulation cost' : 'PRs by simulation count'}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={ML} x2={W - MR} y1={y(t)} y2={y(t)} stroke="var(--rule)" strokeWidth={1} />
            <text x={ML - 6} y={y(t) + 4} textAnchor="end" fontSize={11} fill="var(--muted)">{t}</text>
          </g>
        ))}
        {buckets.map((b, i) => {
          const x = ML + i * bw;
          const top = y(b.prs);
          return (
            <g key={i} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(i)} onBlur={() => setHover(null)} tabIndex={0}>
              <rect x={x} y={MT} width={bw} height={H - MT - MB} fill="transparent" />
              {b.prs > 0 && <path d={`M${x + 2},${H - MB} V${top + 4} a4,4 0 0 1 4,-4 h${bw - 12} a4,4 0 0 1 4,4 V${H - MB} Z`} fill="var(--s1)" opacity={hover == null || hover === i ? 1 : 0.55} />}
              <text x={x + bw / 2} y={H - MB + 16} textAnchor="middle" fontSize={11} fill="var(--fg2)">{bucketLabel(b, money, wait)}</text>
            </g>
          );
        })}
        <text x={ML + (W - ML - MR) / 2} y={H - 6} textAnchor="middle" fontSize={11} fill="var(--muted)">
          {wait ? 'non-overlapping OCI sim wait per PR' : money ? 'estimated sim cost per PR (USD)' : 'completed sims per PR'}
        </text>
      </svg>
      {h && hover != null && (
        <div className="tip" style={{ left: `${((ML + (hover + 0.5) * bw) / W) * 100}%`, top: 8 }}>
          <b>{bucketLabel(h, money, wait)}</b>
          <div>{h.prs} PRs</div>
          <div>{wait ? `${duration(h.wait_seconds ?? 0)} across PRs` : `${usd(h.cost_usd)} total`}</div>
        </div>
      )}
    </div>
  );
}


const DEFAULT_VIEW = (): PrCostView => ({
  range: '7d', ...presetRange('7d'), kinds: ['pr'], clusters: null, sort: 'cost_usd', histMetric: 'cost_usd', showAll: false, pr: '', stacks: false,
});

export default function PrCostTab({ clusters: costClusters, program, refreshVersion }: { clusters: ClusterInfo[]; program: string; refreshVersion: number }) {
  // Filters and sorting live in the query string so a copied link reproduces the view.
  const [initial] = useState(() => readPrCostView(location.hash.split('/')[0] === '#prcost' ? location.search : '', DEFAULT_VIEW()));
  const [range, setRange] = useState<RangeMode>(initial.range);
  const [start, setStart] = useState(initial.start);
  const [end, setEnd] = useState(initial.end);
  const [kinds, setKinds] = useState<PrKind[]>(initial.kinds);
  const [deselected, setDeselected] = useState<string[]>(
    () => (initial.clusters ? costClusters.map((c) => c.key).filter((k) => !initial.clusters!.includes(k)) : []));
  const [histMetric, setHistMetric] = useState(initial.histMetric);
  const [sort, setSort] = useState<SortKey>(initial.sort);
  const [showAll, setShowAll] = useState(initial.showAll);
  const [lookupPr, setLookupPr] = useState(initial.pr);
  const [byStack, setByStack] = useState(initial.stacks);
  const [open, setOpen] = useState<string | null>(null);
  const [summaryPr, setSummaryPr] = useState<string | null>(null);
  const [data, setData] = useState<PrCostResponse | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [authors, setAuthors] = useState<Record<string, PrAuthor>>({});
  const [repos, setRepos] = useState<RepositoryInfo[]>([]);
  const onAuthorResolved = useCallback((key: string, author: PrAuthor) => {
    setAuthors((current) => ({ ...current, [key]: author }));
  }, []);
  useEffect(() => { fetchRepositories().then((r) => setRepos(r.repositories)).catch(() => undefined); }, []);

  const available = costClusters.filter((c) => program === 'all' || c.program === program);
  const labels = Object.fromEntries(costClusters.map((c) => [c.key, c.label]));
  const clusters = available.map((c) => c.key).filter((k) => !deselected.includes(k));
  const params = { start, end, clusters, kinds, program };
  useEffect(() => {
    if (location.hash.split('/')[0] !== '#prcost') return;
    const view: PrCostView = { range, start, end, kinds, clusters: deselected.length ? clusters : null, sort, histMetric, showAll, pr: lookupPr, stacks: byStack };
    const qs = writePrCostView(view, DEFAULT_VIEW());
    history.replaceState(null, '', `${location.pathname}${qs ? `?${qs}` : ''}${location.hash}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range, start, end, kinds, clusters.join(','), deselected.length, sort, histMetric, showAll, lookupPr, byStack]);
  const summaryQuery = prCostQuery(params);
  useEffect(() => { setSummaryPr(null); }, [start, end, clusters.join(','), kinds, program]);
  useEffect(() => {
    if (!clusters.length || !kinds.length) { setData(null); setBusy(false); return; }
    setBusy(true);
    setData(null);
    setError('');
    let active = true;
    fetchPrCost(params)
      .then((value) => { if (active) { setAuthors({}); setData(value); } })
      .catch((e: Error) => { if (active) setError(e.message); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [start, end, kinds, clusters.join(','), program, refreshVersion]);

  const pickPreset = (p: RangePreset) => {
    const r = presetRange(p);
    setRange(p);
    setStart(r.start);
    setEnd(r.end);
  };
  const toggle = <T extends string>(list: T[], v: T, set: (l: T[]) => void) =>
    set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  const scope = useMemo(() => data ? scopedCostRows(data, {}) : { rows: [], pending: 0, excluded: 0 }, [data]);
  const waitDistribution = useMemo(() => waitHistogram(scope.rows), [scope.rows]);
  const sorted = useMemo(() => [...scope.rows].sort((a, b) =>
    sort === 'last_day' ? b.last_day.localeCompare(a.last_day)
    : sort === 'wait_seconds' ? (b.wait_time?.seconds ?? -1) - (a.wait_time?.seconds ?? -1)
    : b[sort] - a[sort]), [scope.rows, sort]);
  const shown = showAll ? sorted : sorted.slice(0, 25);
  const s = data ? costSummary(scope.rows) : null;
  const resolved = (r: PrCostRow): PrCostRow => {
    const author = authors[r.pr_key];
    return author?.owner_source === 'github' && author.pr_repo === r.pr_repo && author.pr_number === r.pr_number
      ? { ...r, owner: author.owner, owner_source: 'github', owner_url: author.owner_url }
      : r;
  };
  const rowSummaryQuery = (r: PrCostRow): string => {
    const q = new URLSearchParams(summaryQuery);
    if (r.pr_repo) q.set('repo', r.pr_repo);
    if (r.branch && !numberProven(r.repo_source)) q.set('branch', r.branch);
    q.set('source_key', r.pr_key);
    return q.toString();
  };
  const download = (rows: PrCostRow[]) => {
    const flat = rows.map((raw) => {
      const r = resolved(raw);
      const author = authors[r.pr_key];
      return { pr_key: r.pr_key, pr_repo: r.pr_repo, pr_number: r.pr_number, pr_url: r.pr_url,
        source_pr_number: r.source_pr_number, kind: r.pr_kind, owner: r.owner,
        lookup_error: r.lookup_error,
        owner_source: r.owner_source === 'github' ? 'github' : author?.owner_source ?? r.owner_source,
        branch_owner_guess: r.branch_owner_guess,
        stack_id: r.stack?.stack_id ?? '', stack_position: r.stack?.position ?? '',
        branch: r.branch, first_day: r.first_day, last_day: r.last_day, commits: r.commits,
        requests: r.requests, n_sims: r.n_sims, wall_min: r.wall_min.toFixed(1), cost_usd: r.cost_usd.toFixed(2),
        sim_wait_seconds: r.wait_time?.seconds ?? '', sim_wait_complete: r.wait_time?.complete ?? '',
        sim_wait_provisional: r.wait_time?.provisional ?? '', sim_wait_requests: r.wait_time?.requests ?? '',
        sim_wait_batches: r.wait_time?.batches ?? '', sim_wait_missing_timestamps: r.wait_time?.missing_timestamps ?? '',
        sim_wait_sampled_at: r.wait_time?.sampled_at ?? '', sim_wait_clusters: r.wait_time?.clusters.join(',') ?? '',
        logsim_usd: (r.by_sim_type.logsim?.cost_usd ?? 0).toFixed(2), object_sim_usd: (r.by_sim_type.object_sim?.cost_usd ?? 0).toFixed(2) };
    });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([toCsv(flat as never)], { type: 'text/csv' }));
    a.download = `pr_cost_${start}_${end}.csv`;
    a.click();
  };

  return (
    <>
      {data && !data.rates.placeholder && (
        <div className="sub">
          Rates (USD per wall-minute): object sim ${data.rates.usd_per_min.object_sim.toFixed(4)}, logsim ${data.rates.usd_per_min.logsim.toFixed(4)}
          {data.rates.usd_per_sim && ` (about $${data.rates.usd_per_sim.object_sim.toFixed(3)} and $${data.rates.usd_per_sim.logsim.toFixed(3)} per sim)`}. Source: {data.rates.source}. Estimates, not invoices.
        </div>
      )}
      {data?.rates.placeholder && (
        <div className="banner" role="alert">
          <b>Placeholder rates.</b> Costs below use ${data.rates.usd_per_min.object_sim}/min (object sim) and ${data.rates.usd_per_min.logsim}/min (logsim) of wall time, which are not real estimates yet. Relative ordering is meaningful; dollar amounts are not.
        </div>
      )}
      <PrLookup program={program} labels={labels} value={lookupPr} onChange={setLookupPr} />
      <div className="filters">
        <label>Range
          <span className="sets">
            {(Object.keys(PRESET_DAYS) as RangePreset[]).map((p) => (
              <button key={p} className="chip" aria-pressed={range === p} onClick={() => pickPreset(p)}>{PRESET_LABEL[p]}</button>
            ))}
            <button className="chip" aria-pressed={range === 'custom'} onClick={() => setRange('custom')}>custom</button>
          </span>
        </label>
        {range === 'custom' && <>
          <label>Start<input type="date" value={start} max={end} onChange={(e) => setStart(e.target.value)} /></label>
          <label>End (exclusive)<input type="date" value={end} min={start} onChange={(e) => setEnd(e.target.value)} /></label>
        </>}
        <label>Cluster
          <span className="sets">
            {available.map((c) => (
              <button key={c.key} className="chip" aria-pressed={clusters.includes(c.key)} onClick={() => toggle(deselected, c.key, setDeselected)}>{c.label}</button>
            ))}
          </span>
        </label>
        <label className="inline-check" title="Group PRs into GitHub stacks and base-branch chains">
          <input type="checkbox" checked={byStack} onChange={(e) => setByStack(e.target.checked)} />By stack
        </label>
        <label>Include
          <span className="sets">
            {(Object.keys(KIND_LABEL) as PrKind[]).map((k) => (
              <button key={k} className="chip" aria-pressed={kinds.includes(k)} onClick={() => toggle(kinds, k, setKinds)}>{KIND_LABEL[k]}</button>
            ))}
          </span>
        </label>
        <div className="actions">
          <button className="btn" disabled={!data} onClick={() => data && download(sorted)}>PR table CSV</button>
        </div>
      </div>
      {error && <div className="status err">{error}</div>}
      {busy && <div className="status">Loading…</div>}
      {data && s && (
        <>
          <div className="banner">
            <div role="status">
              <b>Core-stack only.</b> {data.scope.included_rows.toLocaleString()} included rows · {data.scope.excluded_rows.toLocaleString()} excluded · {data.scope.pending_rows.toLocaleString()} pending verification.
              {scope.pending > 0 && <><br />Candidates without a confirmed core-stack identity are not counted.
                Older samples may be missing the original CI PR link. GitHub author lookup does not affect this count.</>}
            </div>
            {data.scope.breakdown && <ScopeBreakdown breakdown={data.scope.breakdown} />}
          </div>
          <div className="tiles">
            {[['Attributed PRs', num(s.prs)], ['Attributed PR total', usd(s.total_usd)],
              ['Avg sims / PR', num(Math.round(s.mean_sims))],
              ['p50 E2E sim wait / PR', percentileLabel(data.wait_time?.p50_seconds)],
              ['p99 E2E sim wait / PR', percentileLabel(data.wait_time?.p99_seconds)],
              ['Median PR', usd(s.median_usd)], ['p90 PR', usd(s.p90_usd)], ['Most expensive', usd(s.max_usd)]].map(([k, v]) => (
              <div className="tile" key={k}><div className="tilek">{k}</div><div className="tilev">{scope.pending && !s.prs ? '—' : v}</div></div>
            ))}
          </div>
          <PrWaitCoverage wait={data.wait_time} />
          <BaselineAndAttribution data={data} />
          {!scope.rows.length && <div className="panel"><p>No core-stack costs are attributed in this selection. Cost rows without a repository-qualified CI link or branch proof remain pending.</p></div>}
          <div className="grid">
            <div className="panel">
              <h3>Verified PRs by {histMetric === 'cost_usd' ? 'cost' : 'sim volume'}</h3>
              <div className="sub">
                Distribution of PRs (kind "PR" only).{' '}
                <button className="chip" aria-pressed={histMetric === 'cost_usd'} onClick={() => setHistMetric('cost_usd')}>cost</button>{' '}
                <button className="chip" aria-pressed={histMetric === 'n_sims'} onClick={() => setHistMetric('n_sims')}>sim count</button>
              </div>
              <Histogram buckets={scopedHistogram(scope.rows, histMetric === 'cost_usd' ? data.histogram_cost_usd : data.histogram_n_sims, histMetric)} money={histMetric === 'cost_usd'} />
              <h3>Verified PRs by sim wait</h3>
              <p className="sub">
                Distribution of non-overlapping E2E sim wait per core-stack PR, for Trucking OCI prod/staging.
                {' '}Uses the same complete, non-ongoing observations as p50/p99; overlaps count once per PR.
                {' '}{waitDistribution.included.toLocaleString()} included · {(waitDistribution.total - waitDistribution.included).toLocaleString()} excluded
                {' '}({waitDistribution.excluded.unknown} unknown timing, {waitDistribution.excluded.incomplete} incomplete,
                {' '}{waitDistribution.excluded.ongoing} ongoing, {waitDistribution.excluded.no_requests} no requests).
              </p>
              {waitDistribution.included > 0
                ? <Histogram buckets={waitDistribution.buckets} money={false} wait />
                : <div className="empty">No complete PR sim wait observations in this selection.</div>}
            </div>
            <div className="panel">
              <h3>Where the cost goes</h3>
              <div className="sub">Totals over the selected rows.</div>
              <Breakdown title="By sim type" data={sumSlots(sorted, 'by_sim_type')} />
              <Breakdown title="By cluster" data={sumSlots(sorted, 'by_cluster')} labels={labels} />
              <Breakdown title="By CI request (top 8)" data={sumSlots(sorted, 'by_ci_name')} />
            </div>
          </div>
          {byStack ? <StackTable stacks={data.stacks ?? []} scope={data.stacks_scope} onFind={(pr) => { setLookupPr(pr); window.scrollTo({ top: 0 }); }} /> : <div className="panel">
            <h3>Most expensive core-stack rows</h3>
            <div className="sub">Original core-stack CI links and verified legacy matches are included; GitHub author access does not gate cost attribution. Unverified branches are excluded. Owner is the GitHub PR author; CSV contains exactly the included rows and preserves source provenance.</div>
            <div className="tblwrap">
              <table>
                <thead>
                  <tr>
                    <th>#</th><th>PR / key</th><th>Owner</th><th>Branch</th>
                    {([['cost_usd', 'Cost'], ['wait_seconds', 'Sim wait (OCI)'], ['n_sims', 'Sims'], ['commits', 'Commits'], ['cost_per_sim_usd', '$/sim'], ['last_day', 'Last day']] as [SortKey, string][]).map(([k, l]) => (
                      <th key={k} className={k === 'last_day' ? '' : 'num'}><button className="sortbtn" aria-pressed={sort === k} onClick={() => setSort(k)}>{l}{sort === k ? ' ▾' : ''}</button></th>
                    ))}
                    <th className="num">logsim share</th>
                    <th>Summary</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((raw, i) => {
                    const r = resolved(raw);
                    return (
                    <Fragment key={r.pr_key}>
                      <tr className="clickrow" onClick={() => setOpen(open === r.pr_key ? null : r.pr_key)}>
                        <td>{i + 1}</td>
                        <td className="mono"><span className="pr-reference">
                          {r.pr_url && r.pr_repo
                            ? <a href={r.pr_url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>#{r.pr_number}</a>
                            : <span>{r.pr_number ? `#${r.pr_number}` : r.pr_key}</span>}
                          {r.pr_kind !== 'master' && <small className="repo-label" title={r.pr_repo ?? 'No repository assumed'}>
                            {r.pr_repo ? r.pr_repo.split('/').slice(-1)[0] : 'repository unresolved'}
                          </small>}
                          {r.by_attribution?.commit && <small className="attr-badge attr-commit"
                            title={`${num(r.by_attribution.commit.n_sims)} sims (${usd(r.by_attribution.commit.cost_usd)}) tied by image commit: ${ATTRIBUTION_LABELS.commit.meaning}`}>
                            commit</small>}
                        </span></td>
                        <td><PrOwner row={r} onResolved={onAuthorResolved} /></td>
                        <td className="mono trunc" title={r.branch}>{r.branch}</td>
                        <td className="num">{usd(r.cost_usd)}</td>
                        <td className="num"><PrWait value={r.wait_time} /></td>
                        <td className="num">{num(r.n_sims)}</td>
                        <td className="num">{r.commits}</td>
                        <td className="num">{usd(r.cost_per_sim_usd)}</td>
                        <td className="mono">{r.last_day}</td>
                        <td className="num">{r.cost_usd ? `${Math.round(((r.by_sim_type.logsim?.cost_usd ?? 0) / r.cost_usd) * 100)}%` : '-'}</td>
                        <td>{r.pr_number != null && <button className="chip summary-trigger"
                          disabled={!r.pr_repo || !r.pr_url}
                          aria-expanded={summaryPr === r.pr_key}
                          title={r.pr_repo ? 'Summary for the resolved repository and PR.' : 'Resolve the repository before opening a PR summary.'}
                          onClick={(e) => { e.stopPropagation(); setSummaryPr(summaryPr === r.pr_key ? null : r.pr_key); }}>
                          {summaryPr === r.pr_key ? 'Hide summary' : 'Cost & utility summary'}
                        </button>}</td>
                      </tr>
                      {summaryPr === r.pr_key && r.pr_number != null && r.pr_repo && <tr className="summary-row"><td colSpan={12}>
                        <PrSummaryPanel key={`${r.pr_key}:${r.pr_repo}:${summaryQuery}`} number={r.pr_number}
                          repo={r.pr_repo} query={rowSummaryQuery(r)} onClose={() => setSummaryPr(null)} />
                      </td></tr>}
                      {open === r.pr_key && (
                        <tr><td colSpan={12}>
                          <div className="detail">
                            {r.by_attribution && Object.keys(r.by_attribution).length > 1 &&
                              <Breakdown title="By attribution" data={r.by_attribution as Record<string, CostSlot>}
                                labels={Object.fromEntries(ATTRIBUTION_ORDER.map((k) => [k, ATTRIBUTION_LABELS[k].label]))} />}
                            <Breakdown title="By CI request" data={r.by_ci_name} />
                            <Breakdown title="By day" data={r.by_day} />
                            <Breakdown title="By cluster" data={r.by_cluster} labels={labels} />
                          </div>
                        </td></tr>
                      )}
                    </Fragment>
                  ); })}
                </tbody>
              </table>
            </div>
            {sorted.length > 25 && <button className="btn" onClick={() => setShowAll(!showAll)}>{showAll ? 'Show top 25' : `Show all ${sorted.length}`}</button>}
          </div>}
          <details className="tbldetails">
            <summary>Supported GitHub repository</summary>
            <p>PR metadata access is limited to core-stack. Read-only GitHub access is required; see Info → Access setup.</p>
            <ul>{repos.filter((repo) => repo.enabled).map((repo) => <li key={repo.full_name}><a href={repo.url} target="_blank" rel="noreferrer">{repo.full_name}</a></li>)}</ul>
          </details>
          <details className="tbldetails">
            <summary>Cost model behind the rates</summary>
            <p className="sub">
              Billed cost is node-hours at ${data.cost_model.usd_per_node_hour.toFixed(2)} per node-hour, and cost per sim is proportional to pod lifetime, so cost is roughly pod-minutes times a rate per sim type:
              object sim ${data.cost_model.usd_per_pod_min.object_sim}/pod-min, logsim ${data.cost_model.usd_per_pod_min.logsim}/pod-min.
              Averages are ${data.cost_model.usd_per_finished_sim.object_sim} per finished object sim and ${data.cost_model.usd_per_finished_sim.logsim} per finished logsim;
              a flat per-sim price is off by about 30% for a single scenario. About {(data.cost_model.not_finished_cost_share * 100).toFixed(1)}% of cost goes to sims that did not finish.
              Pod lifetime includes startup and teardown, so these are not the per-wall-minute rates applied above. Source: {data.cost_model.source}.
            </p>
          </details>
          <details className="tbldetails">
            <summary>For agents: raw endpoints</summary>
            <p className="sub">Same filters as this page. Facts are the unaggregated rows (cluster, day, PR, commit, CI request name, sim type) with no rates applied, so any grouping by team, user, diff size or time range can be done downstream.</p>
            <pre className="mono">{`GET /api/prcost/prs?${prCostQuery(params)}\nGET /api/prcost/facts?${prCostQuery(params)}`}</pre>
          </details>
        </>
      )}
    </>
  );
}

function sumSlots(rows: PrCostRow[], field: 'by_sim_type' | 'by_cluster' | 'by_ci_name'): Record<string, CostSlot> {
  const out: Record<string, CostSlot> = {};
  for (const r of rows) {
    for (const [k, v] of Object.entries(r[field])) {
      const o = (out[k] ??= { n_sims: 0, wall_min: 0, cost_usd: 0 });
      o.n_sims += v.n_sims;
      o.wall_min += v.wall_min;
      o.cost_usd += v.cost_usd;
    }
  }
  return out;
}

/** Top-level tally of baseline runs (not in any PR or stack total) and how the included cost was attributed. */
function BaselineAndAttribution({ data }: { data: PrCostResponse }) {
  const base = data.baseline;
  const split = data.attribution;
  if (!base || !split) return null;
  const kinds = ATTRIBUTION_ORDER.filter((k) => k !== 'baseline' && split[k]?.n_sims);
  return <div className="panel baseline-panel" aria-label="Baseline runs and attribution">
    <h3>Baseline runs <span className="sub">· not counted in any PR or stack</span></h3>
    <div className="tiles">
      {[['Baseline sims', num(base.n_sims)], ['Baseline est. cost', usd(base.cost_usd)],
        ['Baseline sim wait (union)', <PrWait key="w" value={base.wait_time} />],
        ['Baseline CI requests', num(base.requests)], ['Baseline commits', num(base.commits)]].map(([k, v]) => (
        <div className="tile" key={k as string}><div className="tilek">{k}</div><div className="tilev">{v}</div></div>))}
    </div>
    <p className="sub">{ATTRIBUTION_LABELS.baseline.meaning} Typically the "before" arm of an A/B eval. Wait is the union of baseline CI request lifetimes on
      Trucking OCI prod/staging, so overlapping requests count once.</p>
    {kinds.length > 0 && <p className="sub">Included cost by attribution: {kinds.map((k, i) => <span key={k}>
      {i > 0 && ' · '}<span className={`attr-badge attr-${k}`} title={ATTRIBUTION_LABELS[k].meaning}>{ATTRIBUTION_LABELS[k].label}</span>
      {' '}{usd(split[k].cost_usd)} ({num(split[k].n_sims)} sims)</span>)}</p>}
    {!!data.commit_backlog_sims && <p className="sub">{num(data.commit_backlog_sims)} sims run on commits the hourly
      owner job has not looked up yet; they stay pending until it does.</p>}
  </div>;
}
