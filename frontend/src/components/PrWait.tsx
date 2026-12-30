import type { PrWaitTime } from '../types';
import { waitDescription, waitLabel } from '../prWait';

export default function PrWait({ value }: { value?: PrWaitTime }) {
  const note = !value ? 'Not sampled' : !value.clusters.length ? 'OCI only'
    : value.seconds == null ? 'Not sampled / incomplete'
    : !value.complete ? 'Partial'
    : value.provisional ? 'Ongoing' : '';
  return <span title={waitDescription(value)}>
    {waitLabel(value)}{note && <><br /><small className="sub">{note}</small></>}
  </span>;
}
