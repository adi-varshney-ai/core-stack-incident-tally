export interface TimeWindow { from: number; to: number }

/** Clamp a viewport to the full PR domain while retaining its width when possible. */
export function fitWindow(full: TimeWindow, proposed: TimeWindow): TimeWindow {
  const extent = Math.max(1, full.to - full.from);
  const width = Math.min(extent, Math.max(Math.min(1000, extent), proposed.to - proposed.from));
  const from = Math.max(full.from, Math.min(full.to - width, proposed.from));
  return { from, to: from + width };
}

export function zoomWindow(full: TimeWindow, current: TimeWindow, factor: number): TimeWindow {
  const middle = (current.from + current.to) / 2;
  const half = (current.to - current.from) * factor / 2;
  return fitWindow(full, { from: middle - half, to: middle + half });
}

export function requestColor(type: string): string {
  if (type === 'COMMIT_TEST' || type === 'commit_ci') return '#c85d25';
  if (type === 'ADHOC_ASSESSMENT' || type === 'adhoc') return '#3278c7';
  return '#8a65a8';
}

export function activityColor(types: string[]): string {
  if (!types.length) return '#a6a8ad';
  if (types.length === 1) return requestColor(types[0]);
  return `repeating-linear-gradient(135deg, ${types.map((type, i) =>
    `${requestColor(type)} ${i * 6}px ${(i + 1) * 6}px`).join(', ')})`;
}
