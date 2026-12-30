import type { Row } from '../types';

export default function DataTable({ rows, showCluster }: { rows: Row[]; showCluster?: boolean }) {
  if (!rows.length) return null;
  const f = (v: number | null, d = 3) => (v == null ? '-' : Number(v).toFixed(d));
  return (
    <details className="tbldetails">
      <summary>Rows ({rows.length})</summary>
      <div className="tblwrap">
        <table>
          <thead>
            <tr>
              <th>Bucket</th>
              {showCluster && <th>Cluster</th>}
              <th>Population</th>
              <th>Sim type</th>
              <th>Engine</th>
              <th>Method</th>
              <th className="num">n</th>
              <th className="num">ratio p05</th>
              <th className="num">ratio p50</th>
              <th className="num">ratio p95</th>
              <th className="num">sim s p50</th>
              <th className="num">wall s p50</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td className="mono">{String(r.bucket).slice(0, 10)}</td>
                {showCluster && <td>{r.cluster}</td>}
                <td>{r.population}</td>
                <td>{r.sim_type}</td>
                <td>{r.engine}</td>
                <td className="mono">{r.method_version}</td>
                <td className="num">{r.n}</td>
                <td className="num">{f(r.ratio_p05)}</td>
                <td className="num">{f(r.ratio_p50)}</td>
                <td className="num">{f(r.ratio_p95)}</td>
                <td className="num">{f(r.sim_s_p50, 1)}</td>
                <td className="num">{f(r.wall_s_p50, 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
