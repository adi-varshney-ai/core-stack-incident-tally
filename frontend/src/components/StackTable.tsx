import { Fragment, useState } from 'react';
import type { PrCostResponse, PrStackRow } from '../types';
import { num, usd } from './CostBreakdown';
import PrWait from './PrWait';

/** PR stacks in the selection, costliest first. Each row expands to its PRs in stack order. */
export default function StackTable({ stacks, scope, onFind }: {
  stacks: PrStackRow[]; scope?: PrCostResponse['stacks_scope']; onFind: (pr: string) => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? stacks : stacks.slice(0, 25);
  const total = stacks.reduce((a, s) => a + s.cost_usd, 0);
  return <div className="panel">
    <h3>PR stacks by cost</h3>
    <div className="sub">{stacks.length.toLocaleString()} stacks · {usd(total)} in this selection. A stack is a GitHub stack, or PRs
      chained by base branch (a PR based on another PR's head branch, including bases retargeted after a parent merged).
      Cost sums the members' rows in the selected dates and clusters; sim wait is the union of all members' CI requests,
      so overlapping CI on different PRs counts once. Only PRs with stored cost can be members.</div>
    {scope && !scope.complete && <p className="status err" role="status">Partial: stack data for {scope.prs_without_meta.toLocaleString()} PRs
      hasn't been fetched yet by the hourly owner check, so some stacks may be missing members or split. It fills in over the next refreshes.</p>}
    {!stacks.length ? <div className="empty">No PR stacks in this selection.</div> : <div className="tblwrap">
      <table className="stack-table">
        <thead><tr><th>#</th><th>Stack (bottom → top)</th><th>Owner</th><th>Base</th><th className="num">PRs</th>
          <th className="num">Cost</th><th className="num">Sim wait (OCI)</th><th className="num">Sims</th><th>Last day</th></tr></thead>
        <tbody>{shown.map((s, i) => <Fragment key={s.stack_id}>
          <tr className="clickrow" onClick={() => setOpen(open === s.stack_id ? null : s.stack_id)}>
            <td>{i + 1}</td>
            <td className="mono stack-prs">{s.prs.map((n, j) => <span key={n}>{j > 0 && ' → '}
              <a href={s.pr_urls[String(n)]} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}
                className={s.prs_in_selection.includes(n) ? '' : 'stack-outside'}
                title={s.prs_in_selection.includes(n) ? undefined : 'No cost in this selection'}>#{n}</a></span>)}
              <small className="sub"> · {s.source === 'github' ? 'GitHub stack' : 'by base branch'}</small></td>
            <td className="stack-owners">{s.owners.join(', ') || '—'}</td>
            <td className="mono stack-base" title={s.base_ref ?? undefined}>{s.base_ref ?? '—'}</td>
            <td className="num">{s.prs_in_selection.length}/{s.size}</td>
            <td className="num">{usd(s.cost_usd)}</td>
            <td className="num"><PrWait value={s.wait_time} /></td>
            <td className="num">{num(s.n_sims)}</td>
            <td className="mono">{s.last_day}</td>
          </tr>
          {open === s.stack_id && <tr><td colSpan={9}><table className="mini stack-members"><tbody>
            {s.prs.map((n, j) => { const v = s.by_pr[String(n)]; return <tr key={n}>
              <td>{j + 1}</td><td className="mono"><a href={s.pr_urls[String(n)]} target="_blank" rel="noreferrer">#{n}</a></td>
              <td className="num">{v ? usd(v.cost_usd) : '—'}</td><td className="num">{v ? `${num(v.n_sims)} sims` : 'not in selection'}</td>
              <td><button className="chip" onClick={() => onFind(String(n))}>Current cost</button></td></tr>; })}
          </tbody></table></td></tr>}
        </Fragment>)}</tbody>
      </table>
    </div>}
    {stacks.length > 25 && <button className="btn" onClick={() => setShowAll(!showAll)}>{showAll ? 'Show top 25' : `Show all ${stacks.length}`}</button>}
  </div>;
}
