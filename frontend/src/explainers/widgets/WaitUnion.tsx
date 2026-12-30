import { useRef, useState } from 'react';

// Mirrors simruntime/prwait.py union_seconds and the sweep-line partition in
// simruntime/prtimeline.py build(). Colors match components/PrTimeline.tsx.
const COLORS: Record<string, string> = { pass: '#25816a', fail: '#b83d42', cancelled: '#777c85' };
const MIXED = '#536472';
const HOURS = 12;
const W = 640, ML = 118, MR = 14, LANE = 26;

interface Req { label: string; outcome: keyof typeof COLORS; start: number; end: number }
const INITIAL: Req[] = [
  { label: 'commit CI, sha a', outcome: 'cancelled', start: 0.5, end: 3.5 },
  { label: 'commit CI, sha b', outcome: 'pass', start: 2.5, end: 6 },
  { label: 'adhoc eval', outcome: 'pass', start: 4, end: 7.5 },
  { label: 'commit CI, sha c', outcome: 'fail', start: 9, end: 11 },
];

export function union(intervals: [number, number][]): [number, number][] {
  const merged: [number, number][] = [];
  for (const [a, b] of [...intervals].sort((x, y) => x[0] - y[0])) {
    const last = merged[merged.length - 1];
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else merged.push([a, b]);
  }
  return merged;
}

export function partition(reqs: Req[]): { outcomes: string[]; start: number; end: number }[] {
  const edges = [...new Set(reqs.flatMap((r) => [r.start, r.end]))].sort((a, b) => a - b);
  const out: { outcomes: string[]; start: number; end: number }[] = [];
  for (let i = 0; i + 1 < edges.length; i++) {
    const [a, b] = [edges[i], edges[i + 1]];
    const active = [...new Set(reqs.filter((r) => r.start < b && r.end > a).map((r) => r.outcome))].sort();
    if (active.length) out.push({ outcomes: active, start: a, end: b });
  }
  return out;
}

const fmt = (h: number) => `${Math.floor(h)}h ${String(Math.round((h % 1) * 60)).padStart(2, '0')}m`;

export default function WaitUnion() {
  const [reqs, setReqs] = useState(INITIAL);
  const drag = useRef<{ i: number; mode: 'move' | 'start' | 'end'; x0: number; r0: Req } | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const x = (h: number) => ML + (h / HOURS) * (W - ML - MR);
  const hoursPerPx = () => {
    const rect = svg.current!.getBoundingClientRect();
    return (HOURS / (W - ML - MR)) * (W / rect.width);
  };
  const snap = (h: number) => Math.round(h * 4) / 4;

  const merged = union(reqs.map((r) => [r.start, r.end]));
  const sum = reqs.reduce((a, r) => a + r.end - r.start, 0);
  const total = merged.reduce((a, [s, e]) => a + e - s, 0);
  const parts = partition(reqs);
  const byCombo = new Map<string, number>();
  for (const p of parts) byCombo.set(p.outcomes.join(' + '), (byCombo.get(p.outcomes.join(' + ')) ?? 0) + p.end - p.start);
  const top = 22;
  const unionY = top + reqs.length * LANE + 14;
  const partY = unionY + LANE + 6;
  const H = partY + LANE + 8;

  const onDown = (i: number) => (e: React.PointerEvent<SVGRectElement>) => {
    const r = reqs[i];
    const rect = (e.currentTarget as SVGRectElement).getBoundingClientRect();
    const px = e.clientX - rect.left;
    const mode = px < 8 ? 'start' : px > rect.width - 8 ? 'end' : 'move';
    drag.current = { i, mode, x0: e.clientX, r0: r };
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
  };
  const onMove = (e: React.PointerEvent<SVGRectElement>) => {
    const d = drag.current;
    if (!d) return;
    const dh = (e.clientX - d.x0) * hoursPerPx();
    const { start, end } = d.r0;
    let next = { ...d.r0 };
    if (d.mode === 'move') {
      const len = end - start;
      const s0 = Math.min(HOURS - len, Math.max(0, snap(start + dh)));
      next = { ...next, start: s0, end: s0 + len };
    } else if (d.mode === 'start') next.start = Math.min(end - 0.25, Math.max(0, snap(start + dh)));
    else next.end = Math.max(start + 0.25, Math.min(HOURS, snap(end + dh)));
    setReqs((rs) => rs.map((r, j) => (j === d.i ? next : r)));
  };
  const onUp = () => { drag.current = null; };

  return <div className="wait-union">
    <svg ref={svg} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Four CI requests of one PR, their union and their outcome partition">
      {[0, 3, 6, 9, 12].map((h) => <g key={h}>
        <line x1={x(h)} x2={x(h)} y1={top - 6} y2={H - 4} stroke="var(--rule)" />
        <text x={x(h)} y={top - 10} textAnchor="middle" fontSize={10} fill="var(--muted)" fontFamily="var(--font-mono)">{h}h</text>
      </g>)}
      {reqs.map((r, i) => {
        const y = top + i * LANE;
        return <g key={r.label}>
          <text x={ML - 8} y={y + 15} textAnchor="end" fontSize={11} fill="var(--fg2)">{r.label}</text>
          <rect x={x(r.start)} y={y + 4} width={x(r.end) - x(r.start)} height={LANE - 10} rx={2}
            fill={COLORS[r.outcome]} style={{ cursor: 'grab', touchAction: 'none' }}
            onPointerDown={onDown(i)} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
            <title>{`${r.label}: ${r.outcome}, ${fmt(r.end - r.start)}. Drag to move; drag an end to resize.`}</title>
          </rect>
        </g>;
      })}
      <text x={ML - 8} y={unionY + 15} textAnchor="end" fontSize={11} fontWeight={600} fill="var(--fg)">union (reported)</text>
      {merged.map(([a, b]) => <rect key={a} x={x(a)} y={unionY + 4} width={x(b) - x(a)} height={LANE - 10} rx={2} fill="var(--accent)" />)}
      <text x={ML - 8} y={partY + 15} textAnchor="end" fontSize={11} fill="var(--fg2)">by outcome</text>
      {parts.map((p) => <rect key={p.start} x={x(p.start)} y={partY + 4} width={x(p.end) - x(p.start)} height={LANE - 10}
        fill={p.outcomes.length === 1 ? COLORS[p.outcomes[0]] : MIXED}>
        <title>{`${p.outcomes.join(' + ')}: ${fmt(p.end - p.start)}`}</title>
      </rect>)}
    </svg>
    <p className="readout">
      Sum of request lifetimes <b>{fmt(sum)}</b> · union <b>{fmt(total)}</b>
      {' '}· by outcome {[...byCombo.entries()].map(([k, v], i) => <span key={k}>{i ? ', ' : ''}{k} <b>{fmt(v)}</b></span>)}
      {' '}= <b>{fmt([...byCombo.values()].reduce((a, b) => a + b, 0))}</b>
    </p>
  </div>;
}
