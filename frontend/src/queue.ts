import type { Capacity, ThroughputResponse } from './types';

interface Counts { enqueued: number; starting: number; stalled: number; running: number }
interface State { enqueued: number | null; running_max: number }
export interface Lane extends Counts {
  queue_name: string; rate: number; moving_finish_s: number | null; drain_s: number | null; finish_s: number | null;
}
export interface QueueLine extends Counts {
  queue_name: string; priority: number | null; batch_id: number | null; batch_run_id: number | null;
  name: string | null; requester: string | null; first_place: number | null; last_place: number | null;
  oldest: string | null; start_s: number | null; finish_s: number | null;
}
export interface QueuePoint { taken_at: string; queues: Record<string, Counts> }
export interface QueueData {
  host: string; version: string; stale: boolean;
  snapshot: { taken_at: string; queues: Lane[]; lines: QueueLine[] } | null;
  points: QueuePoint[];
  hourly: Record<string, State & { samples: number; queues: Record<string, State> }>;
}
export const HOUR = 3600000;
export const staleAt = (stamp: string, now: number) => now - Date.parse(stamp) > HOUR / 4;
export const waiting = (row: Counts) => row.enqueued + row.starting;
export const label = (name: string) => name || 'Unassigned';
export const fmt = (n: number | null) => n == null ? '—' : n.toLocaleString();
export const clock = (ms: number) => new Date(ms).toISOString().slice(11, 16);

export function eta(at: number, seconds: number | null, now = Date.now()) {
  if (seconds == null) return '—';
  if (at + seconds * 1000 < now) return 'Due · recheck';
  const end = new Date(at + seconds * 1000).toISOString();
  return `${end.slice(0, 10) === new Date(at).toISOString().slice(0, 10) ? '' : end.slice(5, 10) + ' '}${end.slice(11, 19)}`;
}

// Independent lanes drain in parallel. Never use a busy queue's rate for a stopped one.
export function totals(lanes: Lane[]) {
  const total = { enqueued: 0, starting: 0, running: 0, stalled: 0, rate: 0 };
  let finish: number | null = 0;
  for (const lane of lanes) {
    for (const key of Object.keys(total) as (keyof typeof total)[]) total[key] += lane[key];
    if (waiting(lane) + lane.running + lane.stalled > 0) {
      finish = lane.finish_s == null || finish == null ? null : Math.max(finish, lane.finish_s);
    }
  }
  return { ...total, finish_s: finish };
}

export function queueCapacity(history: ThroughputResponse | null, selected: string | null): Capacity {
  const stats = selected == null ? history?.summary : history?.queue_capacity[selected];
  // A queue with no exits has no fact rows, but covered hours still count as zero.
  return stats ?? { peak_per_hour: history?.summary.hours ? 0 : null, peak_hour: null,
    max_load_level: null, max_load_hours: null };
}

export function pace(lane: Lane, peakRate: number | null, peakConcurrency: number | null) {
  if (lane.enqueued && !lane.starting && !lane.running && !lane.rate) return 'Not moving';
  if (!peakRate) return 'No baseline';
  if (lane.enqueued <= peakRate) return 'Keeping up';
  return lane.rate >= peakRate * 0.7 || (peakConcurrency && lane.running >= peakConcurrency * 0.7) ? 'At full pace' : 'Slower';
}

export function forecast(lanes: Lane[], seconds: number) {
  let left = 0;
  for (const lane of lanes) {
    if (waiting(lane) && !lane.rate) return null;
    left += Math.max(0, waiting(lane) - lane.rate * seconds / 3600);
  }
  return left;
}

// Fixed entity slots: never reassign colors when queue rankings change.
export function backlog(point: QueuePoint, selected: string | null) {
  const values = [0, 0, 0];
  for (const [name, q] of Object.entries(point.queues)) {
    if (selected === null || selected === name) values[name === 'object-sim' ? 0 : name === 'log-sim' ? 1 : 2] += waiting(q);
  }
  return values;
}

export function insightSlots(data: ThroughputResponse, states: QueueData['hourly'], selected: string | null, now: number) {
  const start = Date.parse(`${data.start}T00:00Z`);
  const end = Math.min(Date.parse(`${data.end}T00:00Z`), now);
  const hours = new Map(data.hours.map(h => [h.hour, h]));
  return Array.from({ length: Math.ceil((end - start) / HOUR) }, (_, i) => {
    const at = start + i * HOUR;
    const key = new Date(at).toISOString().slice(0, 16);
    const h = hours.get(key), observation = states[key];
    const state = selected == null ? observation : observation?.queues[selected];
    return { at, count: !h ? null : selected == null ? h.n : h.by_queue[selected] ?? 0,
      partial: h?.provisional ?? false,
      running: !observation ? null : state?.running_max ?? 0,
      enqueued: observation?.enqueued == null ? null : state?.enqueued ?? 0 };
  });
}

/** A partial observation cannot serve as its own baseline for pace. */
export function peakRunning(history: ThroughputResponse | null, states: QueueData['hourly'], selected: string | null) {
  let max: number | null = null;
  for (const h of history?.hours ?? []) {
    const state = states[h.hour];
    if (h.provisional || !state) continue;
    const running = selected == null ? state.running_max : state.queues[selected]?.running_max ?? 0;
    max = Math.max(max ?? 0, running);
  }
  return max;
}

export function queueNames(queue: QueueData | null, history: ThroughputResponse | null, selected: string | null) {
  const names = new Set(queue?.snapshot?.queues.map(q => q.queue_name));
  for (const key of Object.keys(history?.queue_capacity ?? {})) names.add(key);
  for (const [hour, state] of Object.entries(queue?.hourly ?? {})) {
    if (!history || (hour >= history.start && hour < history.end)) {
      for (const key of Object.keys(state.queues)) names.add(key);
    }
  }
  if (selected != null) names.add(selected);
  return [...names];
}

export function matches(row: QueueLine, search: string, requester: string | null) {
  const who = row.requester || 'Unknown';
  if (requester != null) return who === requester;
  return [who, row.name, row.batch_id].some(s => String(s ?? '').toLowerCase().includes(search.trim().toLowerCase()));
}
