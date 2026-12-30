import type { FlakinessHeadline, SimMode } from './scenarioTypes';

// The overall flakiness headline (all request sets) as short bullets for FlakinessPanel. Kept pure so
// tests/flakinessHeadline.test.cjs can check the length cap.
export const MAX_BULLET = 100;
const ORDER: SimMode[] = ['logsim_nondet', 'logsim_det', 'object_nondet', 'object_det'];
const LONG: Record<SimMode, string> = {
  logsim_nondet: 'Nondeterministic logsims', logsim_det: 'Deterministic logsims',
  object_nondet: 'Nondeterministic object sims', object_det: 'Deterministic object sims',
};
const SHORT: Record<SimMode, string> = {
  logsim_nondet: 'nondet. logsims', logsim_det: 'det. logsims', object_nondet: 'nondet. object sims', object_det: 'det. object sims',
};
const pct = (v: number | null | undefined) => (v == null ? '—' : `${v.toFixed(1)}%`);
const clip = (s: string) => (s.length <= MAX_BULLET ? s : `${s.slice(0, MAX_BULLET - 1)}…`);

/** At most three bullets, each at most MAX_BULLET characters. */
export function headlineBullets(h: FlakinessHeadline): string[] {
  const top = h.top_mode;
  if (!top) return [clip(`Too few scenarios re-ran on one image to rank sim modes`)];
  const t = h.modes[top];
  const others = ORDER.filter(m => m !== top && h.modes[m]?.mean_disagree_pct != null)
    .map(m => `${SHORT[m]} ${pct(h.modes[m].mean_disagree_pct)}`);
  return [
    `${LONG[top]} flip most: two runs on one image disagree ${pct(t.mean_disagree_pct)} of the time`,
    ...(others.length ? [`Others: ${others.join(' · ')}`] : []),
    `Mean of ${t.rated_scenarios.toLocaleString()} scenarios with ${h.min_repeats}+ repeat sets; median ${pct(t.median_disagree_pct)}`,
  ].map(clip);
}
