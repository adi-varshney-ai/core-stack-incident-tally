import { useEffect, useState } from 'react';
import { BUCKET_TABS } from '../flakinessBucket';
import type { FlakinessBucket, FlakinessCounts, FlakinessReport, FlakinessRow } from '../scenarioTypes';

interface Props {
  start: string; end: string; lookup: string; refreshVersion: number; onLookup: (name: string) => void;
}
interface FileResult {
  scenario_uri: string; history_url: string | null; legacy_days: string[];
  summary: Pick<FlakinessCounts, 'runs' | 'classified_runs' | 'pass_count' | 'fail_count' | 'error_count' |
    'pass_pct' | 'fail_pct' | 'error_pct' | 'repeat_groups' | 'error_repeat_groups' | 'fail_pass_groups' | 'error_pass_groups'>;
  batches: Record<FlakinessBucket, { id: string; url: string }[]>;
}
type Results = Pick<FlakinessReport, 'coverage'> & {
  lookup: string; set_labels: Record<string, string>; mode_labels: Record<string, string>;
  files: FileResult[]; scenarios: (FlakinessRow & { request_set: string })[];
};

function flips(count: number, repeats: number) {
  if (!repeats) return 'No comparable repeats';
  return `${count} / ${repeats} (${(100 * count / repeats).toFixed(1)}%)`;
}

function FileSummary({ file, data }: { file: FileResult; data: Results }) {
  const s = file.summary;
  const [bucket, choose] = useState<FlakinessBucket>(s.fail_pass_groups || !s.error_pass_groups ? 'interface' : 'orchestration');
  const links = file.batches[bucket];
  const rows = data.scenarios.filter(r => r.scenario_uri === file.scenario_uri);
  const count = bucket === 'interface' ? s.fail_pass_groups : s.error_pass_groups;
  return <article className="lookup-file">
    <div className="flk-controls">
      <strong>{file.scenario_uri || 'Unknown YAML path'}</strong>
      {file.history_url && <a href={file.history_url} target="_blank" rel="noreferrer">Full Cloud Engine history ↗</a>}
    </div>
    <p className="sub">{s.runs.toLocaleString()} runs across all request sets · {s.classified_runs.toLocaleString()} classified for outcome rates · baseline not counted twice</p>
    {file.legacy_days.length > 0 && <p className="status">Older samples lack batch IDs and overlap corrections ({file.legacy_days.join(', ')}).
      Links may be incomplete and runs in multiple sets may count more than once.</p>}
    <div className="tiles">
      {(['pass', 'fail', 'error'] as const).map(k => {
        const rate = s[`${k}_pct`];
        return <div className="tile" key={k}><div className="tilek">{k}</div>
          <div className="tilev">{rate == null ? '—' : `${rate.toFixed(1)}%`}</div><div className="sub">{s[`${k}_count`].toLocaleString()} runs</div></div>;
      })}
    </div>
    <div className="flk-buckets" role="group" aria-label="Flipped batches">
      {BUCKET_TABS.map(t => <button key={t.key} type="button" aria-pressed={bucket === t.key} onClick={() => choose(t.key)}>
        <span className="flk-bucket-title">{t.flip}</span>
        <span>{t.key === 'interface' ? flips(s.fail_pass_groups, s.repeat_groups) : flips(s.error_pass_groups, s.error_repeat_groups)}</span>
      </button>)}
    </div>
    <div aria-live="polite" className="lookup-links">
      {!count ? 'No observed flips of this type.' : !links.length ? 'Batch IDs unavailable for these flips.' : <>
        <b>{links.length} linked {links.length === 1 ? 'batch' : 'batches'}</b>
        {links.map(b => <a key={b.id} href={b.url} target="_blank" rel="noreferrer">#{b.id} ↗</a>)}
      </>}
    </div>
    <details><summary>By request set, test and mode ({rows.length})</summary>
      <div className="tblwrap"><table aria-label="Scenario lookup results">
        <thead><tr><th>Request set / test</th><th>Sim mode</th><th>Runs</th><th>Pass / fail / error</th>
          <th>Mixed pass &amp; fail</th><th>Fail → pass</th><th>Error → pass</th></tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>
          <td>{data.set_labels[r.request_set]}<br />{r.test_name}</td>
          <td>{data.mode_labels[r.sim_mode]}</td><td>{r.runs}</td><td>{r.pass_count} / {r.fail_count} / {r.error_count}</td>
          <td>{flips(r.flaky_groups, r.repeat_groups)}</td><td>{flips(r.fail_pass_groups, r.repeat_groups)}</td>
          <td>{flips(r.error_pass_groups, r.error_repeat_groups)}</td>
        </tr>)}</tbody>
      </table></div>
    </details>
  </article>;
}

function Matches({ query, lookup }: { query: string; lookup: string }) {
  const [data, setData] = useState<Results>();
  const [error, setError] = useState('');
  useEffect(() => {
    const ctl = new AbortController();
    async function load() {
      const res = await fetch(`/api/scenario-flakiness?${query}`, { signal: ctl.signal });
      const body = await res.json();
      if (!res.ok || body.lookup !== lookup || !Array.isArray(body.files) || !Array.isArray(body.scenarios) || !body.coverage || !body.mode_labels || !body.set_labels)
        throw new Error(body.error || 'Lookup unavailable. Please retry.');
      setData(body);
    }
    load().catch(e => { if (!ctl.signal.aborted) setError(e.message); });
    return () => ctl.abort();
  }, [query, lookup]);
  if (error) return <p role="alert" className="status err">{error}</p>;
  if (!data) return <p role="status">Looking up {lookup}…</p>;
  const { coverage: c, scenarios } = data;
  return <>
    <p role="status"><b>{lookup}</b> · {c.sampled_days}/{c.expected_days} days sampled
      {!c.complete && ` · Partial coverage: missing ${c.missing_days.join(', ')}`}</p>
    {!scenarios.length ? <p>No stored matches on sampled days. Check the exact name or widen the date range. This does not rule out flips.</p> : <>
      <p className="sub">Flips / comparable repeat sets on one image within 48 h, counted separately by test, request set and mode.
        Select a flip type to see both the original and recovery batches. No repeats means we can’t tell.</p>
      {data.files.map(file => <FileSummary key={file.scenario_uri} file={file} data={data} />)}
    </>}
  </>;
}

export default function ScenarioLookup({ start, end, lookup, refreshVersion, onLookup }: Props) {
  const [name, setName] = useState(lookup);
  const [retry, setRetry] = useState(0);
  const query = new URLSearchParams({ start, end, lookup }).toString();
  return <section className="panel flk lookup">
    <h3>Find a scenario’s flakiness</h3>
    <p className="sub">Search all Frontier OCI production sets and modes for the dates above, even below 100 runs or outside the top 200. Rankings below stay unchanged.</p>
    <form className="flk-controls" onSubmit={e => { e.preventDefault(); onLookup(name.trim()); setRetry(v => v + 1); }}>
      <input type="search" aria-label="Exact scenario name" placeholder="Paste the exact ADP scenario name" value={name}
        maxLength={512} onChange={e => setName(e.target.value)} />
      <button className="btn" disabled={!name.trim()}>Look up</button>
      {lookup && <button type="button" className="btn" onClick={() => { setName(''); onLookup(''); }}>Clear</button>}
    </form>
    {lookup && <Matches key={`${query}:${refreshVersion}:${retry}`} query={query} lookup={lookup} />}
  </section>;
}
