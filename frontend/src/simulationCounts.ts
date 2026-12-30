import type { ThroughputHour } from './types';

type Breakdown = Pick<ThroughputHour, 'by_outcome' | 'by_sim_type'>;
export interface CountsResponse {
  start: string; end: string;
  days: Record<string, Breakdown & { sampled_at: string }>;
  snapshot: { enqueued: number; starting: number; running: number; stalled: number; taken_at: string; stale: boolean } | null;
}
export type Group = 'Daily' | 'Weekly' | 'Monthly';
export interface Bucket extends Breakdown {
  start: string; last: string; n: number; sampled: number; expected: number; partial: boolean;
}
const DAY = 86400000;
export const dayCount = (data: CountsResponse) => (Date.parse(data.end) - Date.parse(data.start)) / DAY;

/** Clip edge weeks to the requested dates. Retain missing dates, even at either end. */
export function buckets(data: CountsResponse, group: Group): Bucket[] {
  const result: Bucket[] = [];
  for (let t = Date.parse(data.start); t < Date.parse(data.end); t += DAY) {
    const date = new Date(t);
    const key = date.toISOString().slice(0, 10);
    const day = data.days[key];
    const boundary = group === 'Daily' || (group === 'Weekly' ? date.getUTCDay() === 1 : date.getUTCDate() === 1);
    let b = result[result.length - 1];
    if (!b || boundary) {
      b = { start: key, last: key, n: 0, sampled: 0, expected: 0, partial: !boundary,
        by_outcome: { finished: 0, error: 0, timeout: 0, cancelled: 0, external: 0 },
        by_sim_type: { logsim: 0, object_sim: 0, other: 0 } };
      result.push(b);
    }
    b.last = key;
    b.expected++;
    if (!day || day.sampled_at.slice(0, 10) <= key) b.partial = true;
    if (!day) continue;
    b.sampled++;
    for (const outcome of Object.keys(day.by_outcome) as (keyof Breakdown['by_outcome'])[]) {
      b.by_outcome[outcome] += day.by_outcome[outcome];
      b.n += day.by_outcome[outcome];
    }
    for (const type of Object.keys(day.by_sim_type) as (keyof Breakdown['by_sim_type'])[]) {
      b.by_sim_type[type] += day.by_sim_type[type];
    }
  }
  const end = new Date(data.end);
  if (result.length && (group === 'Weekly' ? end.getUTCDay() !== 1 : group === 'Monthly' && end.getUTCDate() !== 1)) {
    result[result.length - 1].partial = true;
  }
  return result;
}
