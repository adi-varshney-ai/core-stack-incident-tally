import type { PrCostResponse } from '../types';

export default function PrWaitCoverage({ wait }: { wait?: PrCostResponse['wait_time'] }) {
  const coverage = wait?.coverage;
  return (
    <ul className="sub" aria-label="Simulation wait coverage">
      <li>Sim wait percentiles: {wait?.percentile_prs != null
        ? <>{wait.percentile_prs.toLocaleString()} PRs · {wait.percentile_excluded_prs?.toLocaleString() ?? '—'} excluded.</>
        : 'sample counts unavailable.'}</li>
      <li>{coverage?.clusters.length
        ? <>Timing coverage: {coverage.sampled_days?.toLocaleString() ?? '—'}/{coverage.expected_days?.toLocaleString() ?? '—'} selected cluster-days{coverage.complete ? '' : ' (partial)'}.</>
        : coverage ? 'No OCI timing clusters selected.' : 'Timing coverage unavailable.'}</li>
    </ul>
  );
}
