import { useEffect, useState } from 'react';
import { fetchMethod } from '../api';
import type { Coverage, InfoBlock, InfoSection, SampleRun } from '../types';

function Block({ b }: { b: InfoBlock }) {
  if ('p' in b) return <p>{linkify(b.p)}</p>;
  if ('ul' in b)
    return (
      <ul>
        {b.ul.map((li, i) => (
          <li key={i}>{li}</li>
        ))}
      </ul>
    );
  if ('code' in b) return <pre>{b.code}</pre>;
  return (
    <table>
      <tbody>
        {b.table.map((row, i) => (
          <tr key={i}>
            {row.map((cell, j) => (
              <td key={j}>{cell}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function linkify(text: string) {
  const parts = text.split(/(https?:\/\/[^\s)]+)/g);
  return parts.map((p, i) =>
    /^https?:\/\//.test(p) ? (
      <a key={i} href={p} target="_blank" rel="noreferrer">
        {p.replace(/^https?:\/\//, '').slice(0, 60)}
        {p.length > 68 ? '…' : ''}
      </a>
    ) : (
      p
    ),
  );
}

interface Props {
  coverage: Coverage[];
  runs: SampleRun[];
}

export default function MethodTab({ coverage, runs }: Props) {
  const [sections, setSections] = useState<InfoSection[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    fetchMethod()
      .then((r) => setSections(r.sections))
      .catch((e: Error) => setError(e.message));
  }, []);
  if (error) return <div className="status err">{error}</div>;
  if (!sections) return <div className="status">Loading…</div>;
  return (
    <div className="info">
      {sections.map((s) => (
        <section key={s.title}>
          <h2>{s.title}</h2>
          {s.blocks.map((b, i) => (
            <Block key={i} b={b} />
          ))}
        </section>
      ))}
      <section>
        <h2>Stored coverage</h2>
        {coverage.length === 0 ? (
          <p>No samples stored yet.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Cluster</th>
                <th>Bucket</th>
                <th>Method</th>
                <th>First</th>
                <th>Last</th>
                <th className="num">Buckets</th>
                <th>Last sampled (UTC)</th>
              </tr>
            </thead>
            <tbody>
              {coverage.map((c, i) => (
                <tr key={i}>
                  <td>{c.cluster}</td>
                  <td>{c.granularity}</td>
                  <td className="mono">{c.method_version}</td>
                  <td className="mono">{c.first}</td>
                  <td className="mono">{c.last}</td>
                  <td className="num">{c.buckets}</td>
                  <td className="mono">{c.last_sampled_at}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      <section>
        <h2>Recent sampling runs</h2>
        {runs.length === 0 ? (
          <p>No runs recorded yet.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Started (UTC)</th>
                <th>Kind</th>
                <th>Cluster</th>
                <th>Bucket</th>
                <th>Range</th>
                <th className="num">Rows</th>
                <th>Result</th>
              </tr>
            </thead>
            <tbody>
              {runs.map((r) => (
                <tr key={r.id}>
                  <td className="mono">{r.started_at}</td>
                  <td>{r.kind}</td>
                  <td>{r.cluster}</td>
                  <td>{r.granularity}</td>
                  <td className="mono">
                    {r.start_bucket} to {r.end_bucket}
                  </td>
                  <td className="num">{r.rows_written}</td>
                  <td className={r.error ? 'err' : ''}>{r.error ?? 'ok'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
