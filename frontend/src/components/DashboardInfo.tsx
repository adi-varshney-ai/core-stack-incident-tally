import { useEffect, useState } from 'react';
import { fetchDashboardInfo } from '../api';
import type { DashboardInfo } from '../types';

export default function DashboardInfo() {
  const [info, setInfo] = useState<DashboardInfo | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setError('');
    fetchDashboardInfo(controller.signal).then(setInfo).catch((e: Error) => {
      if (e.name !== 'AbortError') setError(e.message);
    });
    return () => controller.abort();
  }, [attempt]);

  return (
    <article className="dashboard-info" aria-labelledby="dashboard-info-title">
      <header className="dashboard-info-header">
        <h2 id="dashboard-info-title">Configuration and PR cost</h2>
        <p>Refresh strategy, access setup, how PR cost is estimated, terminology, and coverage limitations.</p>
      </header>
      <div className="dashboard-info-body">
        {!info && !error && <p role="status">Loading current configuration…</p>}
        {error && <p role="alert">{error} <button className="chip" onClick={() => setAttempt((n) => n + 1)}>Retry</button></p>}
        {info && <>
          <section>
            <h3>Materialization strategy</h3>
            <p>Hourly refresh updates recent stored data within 20 minutes. Older terminal scenario days are reused unless forced; other history stays as sampled. Refresh/backfill can requery history. Reads use the backing database; freshness and failures are tracked per dashboard.</p>
          </section>
          <section>
            <h3>Repository coverage: core-stack only</h3>
            <p>The PR cost table, its figures, owners, CSV, and summaries currently cover <b>{info.covered_repo}</b> only.
              A matching PR number in another repository is never sufficient.</p>
            <p>Original CI links to core-stack count immediately. GitHub lookup supplies authors and change details,
              but isn't required for costs with those links. Legacy facts without a link require branch evidence;
              a bare PR number never establishes repository identity.</p>
            <p>Unresolved rows are excluded from the table, totals, charts, and CSV. While any remain pending,
              the figures cover only the attributed subset, not complete monthly spend.</p>
            <p><b>Fleet Trend is different:</b> it aggregates simulation populations by cluster;
              it is not filtered by GitHub repository.</p>
          </section>
          <section>
            <h3>How estimated PR cost is calculated</h3>
            {info.rates.placeholder && <p className="banner"><b>Placeholder pricing:</b> current dollar amounts are not calibrated estimates.</p>}
            <p>Source records are completed object-sim and logsim executions associated with Frontier
              <code> COMMIT_TEST</code> or <code>ADHOC_ASSESSMENT</code> requests. Facts are grouped by cloud,
              UTC day, PR, commit, request name/type, and simulation type.</p>
            <pre>Estimated PR cost = Σ (estimated wall minutes × USD per wall-minute for that sim type)</pre>
            <table>
              <thead><tr><th>Simulation type</th><th>Applied USD / wall-minute</th><th>Calibration reference USD / sim</th></tr></thead>
              <tbody>{(['object_sim', 'logsim'] as const).map((type) => <tr key={type}>
                <td>{type === 'object_sim' ? 'Object sim' : 'Logsim'}</td>
                <td>${info.rates.usd_per_min[type].toFixed(6)}</td>
                <td>{info.rates.usd_per_sim ? `$${info.rates.usd_per_sim[type].toFixed(4)}` : 'Not configured'}</td>
              </tr>)}</tbody>
            </table>
            <p><b>Rate source:</b> {info.rates.source ?? 'Custom configuration'}. Version: <code>{info.rates.version}</code>.
              The same configured per-type rates apply to both Frontier clouds. The per-sim values are calibration references,
              not flat prices multiplied by every run. Reference node/pod prices in the cost-model details are not the rates used here.</p>
            <p>Wall time uses CSV2 <code>core_sim_wall_time_in_seconds</code>; CSV1 uses
              <code> total_runtime</code>, falling back to core-sim wall time. The definition includes simulation/stack bring-up
              and teardown. Missing wall time is filled using the mean of known runs in the same fact group.
              If every wall-time value in a group is missing, simulated duration is used as a fallback.</p>
            <p>Costs and run counts include reruns. Only completed execution records enter this estimator:
              execution errors, cancellations, and incomplete runs can incur real spend that is absent here.
              A completed simulation that fails evaluation criteria can still contribute cost.</p>
          </section>
          <section>
            <h3>Simulation wait time and PR timeline</h3>
            <p>Sim wait is elapsed ADP submission-to-end time, including setup and queueing, for selected Trucking OCI
              production and staging requests. Overlapping batches count only once per PR across suites, commits and
              selected clusters. Failures and cancellations
              count; ongoing requests stop at their last sample. Missing timing is unknown, not zero.</p>
            <ul>
              <li>p50/p99 and the wait histogram summarize per-PR non-overlapping lifetimes, not individual batch durations.
                Only complete, non-ongoing observations with at least one request qualify. p50 is the median; p99 uses
                nearest rank. The PR cost tab shows the current sample size, excluded count and sampled cluster-days.</li>
              <li>Row values prefixed ≥ are partial or ongoing; — means unknown or no applicable observations.
                PRs with wait evidence but no completed simulations can have $0 sim cost.</li>
            </ul>
            <p>The PR table uses requests submitted within the date filter, counting their full observed lifetimes even
              if they finish after the selected end date. The summary timeline uses all stored history
              for that PR, from opening through the later of closure or the last batch finishing. UTC window
              controls, zoom/pan, and scrolling let you inspect it. Each request has a separate lane, test name,
              request type and commit label. Commit CI is orange/red, adhoc is blue, and idle gaps are gray
              (only no observed batch if coverage is partial). Combined-outcome segments avoid double-counting
              overlaps. Work after closure is visible but not automatically misuse.</p>
            <p>Time is not converted to engineering dollars or claimed as measured human idle time.
              Historical timing needs a backfill. Discovering every applied/cloud_engine status linked from GitHub remains a TODO.</p>
          </section>
          <section>
            <h3>Clusters: what do they point to?</h3>
            <p><b>OCI</b> means Oracle Cloud Infrastructure. In the PR cost filters these are specifically the
              Frontier deployments below, not all company-wide Oracle spending.</p>
            <table>
              <thead><tr><th>Filter</th><th>Deployment</th><th>Cluster / query gateway</th></tr></thead>
              <tbody>{info.clusters.filter((c) => c.pr_cost).map((cluster) => <tr key={cluster.key}>
                <td>OCI</td><td>{cluster.label}</td>
                <td><a href={cluster.url} target="_blank" rel="noreferrer">{cluster.host}</a><br />
                  <code>{cluster.api_url}query_sql</code></td>
              </tr>)}</tbody>
            </table>
          </section>
          <section>
            <h3>Access setup</h3>
            <ul>
              <li><b>Dana app access:</b> signing in and having permission to open this app is separate from repository access.</li>
              {info.access.github_via_connector ? <li><b>GitHub:</b> the configured connector is <code>{info.access.github_connector}</code> ({info.access.github_mode}).
                With the default personal-key connector, each viewer sets up their own restricted credential for this app.
                Dana stores it and injects it into server-side GitHub requests. The browser and app code do not receive the provider token.
                The app sends its own workload identity and your signed Dana identity to the proxy.</li>
                : <li><b>GitHub:</b> this deployment uses an explicitly provisioned app machine token from its environment/secrets,
                  not a viewer’s personal connector. The server reads that token; the browser does not receive it.
                  Access is bounded by the credential’s GitHub repository permissions. Ask the app administrator to configure or rotate it.</li>}
              <li><b>Required repo permission:</b> read-only pull-request access to <code>{info.covered_repo}</code>,
                plus any GitHub organization approval required for the key. Adding a connector to the app is not the same
                as saving an authorized credential.</li>
              <li><b>No local Git setup:</b> SSH keys, <code>git</code> authentication, and a local <code>gh</code> login are not used by this deployed dashboard.</li>
              <li><b>Cluster data:</b> stored samples come from the ADP query gateways. App machine credentials are
                {info.access.cluster_machine_credential_configured ? ' configured' : ' not configured'}.
                Machine sampling credentials are injected as Dana secrets.</li>
            </ul>
            <p>{info.access.github_setup_url && <><a href={info.access.github_setup_url} target="_blank" rel="noreferrer">Configure this app’s GitHub credential</a>{' · '}</>}
              <a href={info.access.app_settings_url} target="_blank" rel="noreferrer">Dana app settings</a></p>
            <p>A GitHub 404 can mean the current key cannot read a private resource; it does not by itself prove a PR is missing.
              Access failures stay pending and are not counted. Never paste provider keys into a chat.</p>
          </section>
          <section>
            <h3>Change tags</h3>
            <p>Each changed file in a PR summary gets one tag from its path, and the summary's tag chips filter the
              changed-file evidence. Cost is for the whole PR and does not change with the filter. A path alone cannot place shared code, so
              directories that AV components depend on are listed explicitly:
              {Object.entries(info.av_path_prefixes).map(([prefix, component], i) =>
                <span key={prefix}>{i > 0 && ', '} <code>{prefix}</code> → AV · {component}</span>)}.
              A file landing in <b>non-AV · other</b> that the AV stack actually uses needs an entry there.</p>
            <table>
              <thead><tr><th>Tag</th><th>Meaning</th></tr></thead>
              <tbody>{info.change_tags.map((t) => <tr key={t.label}><td>{t.label}</td><td>{t.meaning}</td></tr>)}</tbody>
            </table>
          </section>
          <section>
            <h3>Terms and figures</h3>
            <dl>
              <dt>PR / owner</dt><dd>A PR is identified by repository and number. Owner means its GitHub author—not an assignee, last committer, or branch-name guess.</dd>
              <dt>Object sim / logsim</dt><dd>Synthetic/object simulation versus simulation using recorded logs. They use different calibrated cost rates.</dd>
              <dt>CSV1 / CSV2</dt><dd>Core simulation engine versions, not CSV file formats.</dd>
              <dt>Sim-to-real ratio</dt><dd>Simulated seconds divided by wall-clock seconds per completed run. Higher is faster; this is not a dollar-cost metric.</dd>
              <dt>Sims / $ per sim</dt><dd>Completed executions, not distinct scenarios. $/sim is estimated cost divided by those executions, not a quoted unit price.</dd>
              <dt>Commits</dt><dd>Distinct non-empty commit SHAs reported in the sampled CI facts, not the complete GitHub PR commit count. A CI SHA is linked only when its repo identity is verified.</dd>
              <dt>CI request / suite</dt><dd>A request submits work and can contain many simulations. A suite is grouped by CI request name. Fact-based CSV request counts can repeat a request across groups; request-level outcome evidence is separate.</dd>
              <dt>PR total / median / p90 / most expensive</dt><dd>Statistics over included rows of kind PR in the selected period. Median is the middle PR cost; p90 is the 90th-percentile PR cost; most expensive is the maximum. Selected master/branch rows appear in breakdowns, not PR-only headline statistics.</dd>
              <dt>p05 / p50 / p95 on fleet charts</dt><dd>Per-run distribution percentiles for the chosen runtime metric and population. They are not PR-cost percentiles.</dd>
              <dt>Population / bucket</dt><dd>A CI-request grouping and a UTC day or ISO week. Weekly percentiles are sampled directly, not averaged from daily percentiles. Today/current week can be provisional.</dd>
              <dt>End exclusive</dt><dd>Data at or after the selected end date’s UTC midnight is excluded.</dd>
              <dt>Master / other branches</dt><dd>Post-merge <code>master/trucking</code> runs and non-PR-attributed source rows. Other branches need a matched core-stack PR to enter the scoped view.</dd>
              <dt>Pass / fail / error / cancelled</dt><dd>Observed CI request outcomes. A successful trigger is not proof the eval passed; a failed eval criterion is different from an execution error.</dd>
            </dl>
          </section>
          <section>
            <h3>Limitations and uncertainty</h3>
            <ul>
              <li>Estimates, not invoices, node-hour allocation, all cloud spend, or a complete bill. Rates are calibrated averages and missing wall time is imputed.</li>
              <li>Only verified core-stack PRs and matched branches are included, alongside known master runs. Unmatched or unverified rows are excluded. Head renames or reused branches can prevent confident historical matching. Pending coverage means partial totals.</li>
              <li>Historical facts that lost repository metadata can remain separate source groups until resampled; identity gaps can affect PR-row counts and percentiles.</li>
              <li>Boundary weeks are partial. Longer-range source queries may take minutes. Check the Method sections above for coverage.</li>
              <li>The summary groups changed files by area and type, and inspects available diff hunks. Missing patches fall back to file metadata. It waits up to {info.summary_deadline_seconds} seconds for GitHub evidence, caches metadata for {info.metadata_cache_minutes} minutes per caller, and checks at most {info.metadata_file_limit} changed files. It does not prove behavioral impact.</li>
              <li>Request outcomes may be missing or stale, and use request creation dates while cost uses simulation creation dates. They do not establish scenario-level new signal, causality, or whether a rerun was “wasted.”</li>
              <li>PR cost attribution associates spend with CI metadata; it does not prove the PR’s code changes caused that spend or a regression.</li>
            </ul>
          </section>
        </>}
      </div>
    </article>
  );
}
