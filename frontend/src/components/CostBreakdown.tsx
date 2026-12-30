import type { CostSlot } from '../types';

export const usd = (v: number): string => (v >= 100 ? `$${Math.round(v).toLocaleString()}` : `$${v.toFixed(2)}`);
export const num = (v: number): string => Math.round(v).toLocaleString();

/** Top 8 entries of a cost split (by sim type, cluster, CI request or day), costliest first. */
export function Breakdown({ title, data, labels, limit = 8 }: {
  title: string; data: Record<string, CostSlot>; labels?: Record<string, string>; limit?: number;
}) {
  const rows = Object.entries(data).sort((a, b) => b[1].cost_usd - a[1].cost_usd);
  return (
    <div>
      <h4>{title}</h4>
      <table className="mini">
        <tbody>
          {rows.slice(0, limit).map(([k, v]) => (
            <tr key={k}>
              <td className="mono">{labels?.[k] ?? k}</td>
              <td className="num">{usd(v.cost_usd)}</td>
              <td className="num">{num(v.n_sims)} sims</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
