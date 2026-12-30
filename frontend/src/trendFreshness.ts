import type { Row } from './types';

export function recentRange(now = new Date()): { start: string; end: string } {
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
  const start = new Date(end);
  start.setUTCDate(end.getUTCDate() - 30);
  return { start: start.toISOString().slice(0, 10), end: end.toISOString().slice(0, 10) };
}

export function trendFreshness(rows: Row[], end: string, now = new Date()) {
  const newestBucket = rows.reduce((latest, r) => r.bucket > latest ? r.bucket : latest, '');
  const sampledAt = rows.reduce((latest, r) => (r.sampled_at ?? '') > latest ? r.sampled_at! : latest, '');
  // DB timestamps are UTC without an offset. Never interpret them in the viewer's local zone.
  const sampledMs = sampledAt ? Date.parse(`${sampledAt.replace(' ', 'T').replace(/Z$/, '')}Z`) : NaN;
  const historical = end <= now.toISOString().slice(0, 10);
  return { newestBucket, sampledAt, stale: !historical && (!Number.isFinite(sampledMs) || now.getTime() - sampledMs > 36 * 3600_000) };
}
