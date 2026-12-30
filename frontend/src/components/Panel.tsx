import { useMemo, useState } from 'react';
import type { Metric, Row } from '../types';
import { niceMax } from '../chartScale';

interface Props {
  title: string;
  sub: string;
  rows: Row[];
  seriesKey: (r: Row) => string;
  colorOf: (series: string) => string;
  metric: Metric;
  tall?: boolean;
}

const W = 640;
const ML = 44;
const MR = 16;
const MT = 12;
const MB = 30;

const METRIC_LABEL: Record<Metric, string> = {
  ratio_p50: 'p50 sim-to-real ratio',
  wall_s_p50: 'median wall seconds',
  sim_s_p50: 'median simulated seconds',
};

export default function Panel({ title, sub, rows, seriesKey, colorOf, metric, tall }: Props) {
  const H = tall ? 340 : 260;
  const [hover, setHover] = useState<{ i: number; x: number; y: number } | null>(null);

  const { buckets, series, ymax } = useMemo(() => {
    const bucketSet = new Set<string>();
    const bySeries = new Map<string, Map<string, Row>>();
    for (const r of rows) {
      const b = String(r.bucket).slice(0, 10);
      bucketSet.add(b);
      const k = seriesKey(r);
      if (!bySeries.has(k)) bySeries.set(k, new Map());
      bySeries.get(k)!.set(b, r);
    }
    const buckets = [...bucketSet].sort();
    const series = [...bySeries.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([name, m]) => ({ name, points: buckets.map((b) => m.get(b) ?? null) }));
    const vals = rows.map((r) => Number(r[metric])).filter((v) => Number.isFinite(v));
    const top = metric === 'ratio_p50' ? Math.max(...vals, 0.1) : Math.max(...vals, 10);
    return { buckets, series, ymax: niceMax(top * 1.08) };
  }, [rows, seriesKey, metric]);

  if (!rows.length) {
    return (
      <div className="panel">
        <h3>{title}</h3>
        <div className="sub">{sub}</div>
        <div className="empty">No completed runs in range</div>
      </div>
    );
  }

  const x = (i: number) => (buckets.length === 1 ? (ML + W - MR) / 2 : ML + (i * (W - ML - MR)) / (buckets.length - 1));
  const y = (v: number) => MT + (H - MT - MB) * (1 - v / ymax);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * ymax);
  const fmt = (v: number) => (metric === 'ratio_p50' ? v.toFixed(2) : `${Math.round(v)}`);
  const labelEvery = Math.max(1, Math.ceil(buckets.length / 8));

  const onMove = (e: React.MouseEvent<SVGRectElement>) => {
    const rect = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
    const px = ((e.clientX - rect.left) * W) / rect.width;
    const step = buckets.length > 1 ? (W - ML - MR) / (buckets.length - 1) : 1;
    const i = Math.max(0, Math.min(buckets.length - 1, Math.round((px - ML) / step)));
    const host = e.currentTarget.ownerSVGElement!.parentElement!.getBoundingClientRect();
    setHover({ i, x: e.clientX - host.left, y: e.clientY - host.top });
  };

  return (
    <div className="panel">
      <h3>{title}</h3>
      <div className="sub">{sub}</div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title}: ${METRIC_LABEL[metric]} per bucket`}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={ML} x2={W - MR} y1={y(t)} y2={y(t)} stroke="var(--rule)" strokeWidth={1} />
            <text x={ML - 6} y={y(t) + 4} textAnchor="end" fontSize={10} fill="var(--muted)" fontFamily="var(--font-mono)">
              {fmt(t)}
            </text>
          </g>
        ))}
        {buckets.map((b, i) =>
          i % labelEvery === 0 ? (
            <text key={b} x={x(i)} y={H - MB + 16} textAnchor="middle" fontSize={10} fill="var(--muted)" fontFamily="var(--font-mono)">
              {b.slice(5)}
            </text>
          ) : null,
        )}
        {series.map((s) => {
          let d = '';
          let pen = false;
          s.points.forEach((p, i) => {
            const v = p ? Number(p[metric]) : NaN;
            if (!Number.isFinite(v)) {
              pen = false;
              return;
            }
            d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)} `;
            pen = true;
          });
          const lastIdx = s.points.map((p, i) => (p && Number.isFinite(Number(p[metric])) ? i : -1)).filter((i) => i >= 0).pop();
          return (
            <g key={s.name}>
              <path d={d} fill="none" stroke={colorOf(s.name)} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
              {s.points.map((p, i) => {
                const lone = p && (i === 0 || !s.points[i - 1]) && (i === s.points.length - 1 || !s.points[i + 1]);
                return lone ? <circle key={i} cx={x(i)} cy={y(Number(p[metric]))} r={3} fill={colorOf(s.name)} /> : null;
              })}
              {lastIdx !== undefined && (
                <circle cx={x(lastIdx)} cy={y(Number(s.points[lastIdx]![metric]))} r={3.5} fill={colorOf(s.name)} stroke="var(--panel)" strokeWidth={2} />
              )}
            </g>
          );
        })}
        {hover && <line x1={x(hover.i)} x2={x(hover.i)} y1={MT} y2={H - MB} stroke="var(--fg2)" strokeWidth={1} />}
        <rect x={ML} y={MT} width={W - ML - MR} height={H - MT - MB} fill="transparent" onMouseMove={onMove} onMouseLeave={() => setHover(null)} />
      </svg>
      <div className="legend">
        {series.map((s) => (
          <span key={s.name}>
            <i style={{ background: colorOf(s.name) }} />
            {s.name}
          </span>
        ))}
      </div>
      {hover && (
        <div className="tip" style={{ left: Math.min(hover.x + 12, 360), top: hover.y + 10 }}>
          <b>{buckets[hover.i]}</b>
          {series.map((s) => {
            const p = s.points[hover.i];
            return (
              <div key={s.name}>
                <span style={{ display: 'inline-block', width: 10, height: 3, background: colorOf(s.name), verticalAlign: 'middle', marginRight: 6 }} />
                {s.name}:{' '}
                {p
                  ? `${Number(p.ratio_p50).toFixed(3)} (p05 ${Number(p.ratio_p05).toFixed(3)}, p95 ${Number(p.ratio_p95).toFixed(3)}) · ${Math.round(Number(p.wall_s_p50))} s wall for ${Math.round(Number(p.sim_s_p50))} s sim · n=${p.n}`
                  : 'no runs'}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
