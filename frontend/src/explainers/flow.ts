// Flow DSL -> layered SVG diagram, ported from the Trucking Stack Atlas (js/flow.js).
// Syntax is documented in docs/explainers/README.md.
//
// Layout: ranks by longest path from sources (back edges ignored), order within a rank by a
// few barycenter sweeps, then straight placement. Meant for diagrams of about 12 nodes.

import { pageHref } from './markdown';

interface FlowNode { id: string; label: string; link: string | null }
interface FlowEdge { a: string; b: string; dashed: boolean; label: string | null; back?: boolean }
export interface Flow { nodes: FlowNode[]; edges: FlowEdge[]; groups: { label: string; members: string[] }[]; direction: 'LR' | 'TB' }

const NODE_RE = /^([A-Za-z_][\w-]*)(?:\[([^\]]*)\])?(?:\(([a-z0-9-]+)\))?$/;

export function parseFlow(src: string): Flow {
  const nodes = new Map<string, FlowNode>();
  const edges: FlowEdge[] = [];
  const groups: Flow['groups'] = [];
  let direction: Flow['direction'] = 'LR';
  const node = (tok: string) => {
    const m = NODE_RE.exec(tok.trim());
    if (!m) throw new Error(`bad node "${tok.trim()}"`);
    const [, id, label, link] = m;
    if (!nodes.has(id)) nodes.set(id, { id, label: id, link: null });
    const n = nodes.get(id)!;
    if (label != null) n.label = label;
    if (link) n.link = link;
    return id;
  };
  for (const raw of src.split('\n')) {
    const line = raw.replace(/\s+#.*$/, '').trim();
    if (!line || line.startsWith('#')) continue;
    let m: RegExpExecArray | null;
    if ((m = /^direction:\s*(LR|TB)$/i.exec(line))) { direction = m[1].toUpperCase() as Flow['direction']; continue; }
    if ((m = /^group\s+([^:]+):\s*(.+)$/.exec(line))) {
      groups.push({ label: m[1].trim(), members: m[2].split(',').map((x) => node(x)) });
      continue;
    }
    let label: string | null = null;
    const colon = line.search(/\s:\s/);
    let chain = line;
    if (colon >= 0) { label = line.slice(colon + 3).trim(); chain = line.slice(0, colon); }
    const parts = chain.split(/\s*(-\.->|->)\s*/);
    if (parts.length === 1) { node(parts[0]); continue; }
    for (let i = 0; i + 2 < parts.length; i += 2) {
      const a = node(parts[i]);
      const b = node(parts[i + 2]);
      edges.push({ a, b, dashed: parts[i + 1] === '-.->', label: i + 3 >= parts.length ? label : null });
    }
  }
  return { nodes: [...nodes.values()], edges, groups, direction };
}

let canvas: HTMLCanvasElement | null = null;
function textWidth(text: string, font: string): number {
  canvas ||= document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return text.length * 7;
  ctx.font = font;
  return ctx.measureText(text).width;
}

const NODE_FONT = '500 12.5px "IBM Plex Sans", system-ui, sans-serif';
const LABEL_FONT = '10.5px "IBM Plex Mono", ui-monospace, monospace';

function layout(g: Flow) {
  const padX = 12, nodeH = 30, rankGap = 70, orderGap = 22;
  const ids = g.nodes.map((n) => n.id);
  const out = new Map(ids.map((id) => [id, [] as string[]]));
  const inc = new Map(ids.map((id) => [id, [] as string[]]));
  // Drop back edges found by DFS so ranking is acyclic.
  const state = new Map<string, number>();
  const visit = (u: string) => {
    state.set(u, 1);
    for (const e of g.edges.filter((x) => x.a === u)) {
      const st = state.get(e.b);
      if (st === 1) { e.back = true; continue; }
      out.get(e.a)!.push(e.b);
      inc.get(e.b)!.push(e.a);
      if (!st) visit(e.b);
    }
    state.set(u, 2);
  };
  for (const id of ids) if (!state.get(id)) visit(id);

  const rank = new Map<string, number>();
  const r = (id: string): number => {
    if (rank.has(id)) return rank.get(id)!;
    rank.set(id, 0);
    const v = inc.get(id)!.length ? Math.max(...inc.get(id)!.map(r)) + 1 : 0;
    rank.set(id, v);
    return v;
  };
  ids.forEach(r);
  const ranks: string[][] = [];
  for (const id of ids) (ranks[rank.get(id)!] ||= []).push(id);
  const ranksFull = ranks.filter(Boolean);

  const pos = new Map<string, number>();
  ranksFull.forEach((rk) => rk.forEach((id, i) => pos.set(id, i)));
  const bary = (id: string, nbrs: Map<string, string[]>) => {
    const ns = nbrs.get(id)!;
    return ns.length ? ns.reduce((a, n) => a + pos.get(n)!, 0) / ns.length : pos.get(id)!;
  };
  for (let it = 0; it < 6; it++) {
    const down = it % 2 === 0;
    const seq = down ? ranksFull.slice(1) : ranksFull.slice(0, -1).reverse();
    for (const rk of seq) {
      rk.sort((x, y) => bary(x, down ? inc : out) - bary(y, down ? inc : out));
      rk.forEach((id, i) => pos.set(id, i));
    }
  }

  const size = new Map(g.nodes.map((n) => [n.id, { w: Math.ceil(textWidth(n.label, NODE_FONT)) + padX * 2, h: nodeH }]));
  const LR = g.direction === 'LR';
  const rankSpan = ranksFull.map((rk) => Math.max(...rk.map((id) => (LR ? size.get(id)!.w : size.get(id)!.h))));
  const rankCross = ranksFull.map((rk) => rk.reduce((a, id) => a + (LR ? size.get(id)!.h : size.get(id)!.w), 0) + orderGap * (rk.length - 1));
  const maxCross = Math.max(...rankCross);
  // In LR layouts each gap must fit the widest label on edges leaving that rank.
  const gaps = ranksFull.map((rk) => {
    if (!LR) return rankGap + (g.edges.some((e) => e.label) ? 10 : 0);
    const ws = g.edges.filter((e) => !e.back && rk.includes(e.a) && e.label).map((e) => textWidth(e.label!, LABEL_FONT) + 24);
    return Math.max(rankGap, ...ws);
  });
  let along = 0;
  const geo = new Map<string, { x: number; y: number; w: number; h: number }>();
  ranksFull.forEach((rk, ri) => {
    let cross = (maxCross - rankCross[ri]) / 2;
    for (const id of rk) {
      const { w, h } = size.get(id)!;
      geo.set(id, { x: LR ? along + (rankSpan[ri] - w) / 2 : cross, y: LR ? cross : along, w, h });
      cross += (LR ? h : w) + orderGap;
    }
    along += rankSpan[ri] + gaps[ri];
  });
  const W = LR ? along - gaps[gaps.length - 1] : maxCross;
  const H = LR ? maxCross : along - gaps[gaps.length - 1];
  return { geo, W, H, LR };
}

const NS = 'http://www.w3.org/2000/svg';
function s(tag: string, attrs: Record<string, string | number | null> = {}, text?: string): SVGElement {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) el.setAttribute(k, String(v));
  if (text != null) el.textContent = text;
  return el;
}

/** Theme colors are CSS variables, so the diagram follows light/dark without a redraw. */
export function renderFlow(container: HTMLElement, src: string, titles: Record<string, string>): void {
  const g = parseFlow(src);
  const { geo, W, H, LR } = layout(g);
  const pad = { l: 8, r: 8, t: g.groups.length ? 26 : 8, b: 8 };
  container.innerHTML = '';
  const svg = s('svg', {
    width: W + pad.l + pad.r, height: H + pad.t + pad.b,
    viewBox: `${-pad.l} ${-pad.t} ${W + pad.l + pad.r} ${H + pad.t + pad.b}`, role: 'img', 'aria-label': 'Data-flow diagram',
  });
  const marker = `ah-${Math.random().toString(36).slice(2, 8)}`;
  const defs = s('defs');
  const mk = s('marker', { id: marker, viewBox: '0 0 8 8', refX: 7, refY: 4, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' });
  mk.append(s('path', { d: 'M0,0.8 L7,4 L0,7.2 z', fill: 'var(--fg2)' }));
  defs.append(mk);
  svg.append(defs);

  for (const grp of g.groups) {
    const bs = grp.members.map((id) => geo.get(id)!);
    const x0 = Math.min(...bs.map((b) => b.x)) - 8, y0 = Math.min(...bs.map((b) => b.y)) - 8;
    const x1 = Math.max(...bs.map((b) => b.x + b.w)) + 8, y1 = Math.max(...bs.map((b) => b.y + b.h)) + 8;
    svg.append(
      s('rect', { x: x0, y: y0, width: x1 - x0, height: y1 - y0, fill: 'none', stroke: 'var(--rule)', 'stroke-dasharray': '3 3', rx: 4 }),
      s('text', { x: x0 + 2, y: y0 - 6, 'font-size': 10, 'letter-spacing': '0.12em', fill: 'var(--muted)' }, grp.label.toUpperCase()),
    );
  }

  for (const e of g.edges) {
    const A = geo.get(e.a)!, B = geo.get(e.b)!;
    let d: string, lx: number, ly: number;
    if (LR) {
      const back = A.x >= B.x;
      const x1 = back ? A.x + A.w / 2 : A.x + A.w, y1 = back ? A.y + A.h : A.y + A.h / 2;
      const x2 = back ? B.x + B.w / 2 : B.x, y2 = back ? B.y + B.h : B.y + B.h / 2;
      if (back) {
        const dip = Math.max(y1, y2) + 28;
        d = `M${x1},${y1} C${x1},${dip} ${x2},${dip} ${x2},${y2 + 1}`;
        lx = (x1 + x2) / 2; ly = dip - 4;
      } else {
        const mx = (x1 + x2) / 2;
        d = `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2 - 1},${y2}`;
        lx = mx; ly = (y1 + y2) / 2 - 5;
      }
    } else {
      const x1 = A.x + A.w / 2, y1 = A.y + A.h, x2 = B.x + B.w / 2, y2 = B.y;
      const my = (y1 + y2) / 2;
      d = `M${x1},${y1} C${x1},${my} ${x2},${my} ${x2},${y2 - 1}`;
      lx = (x1 + x2) / 2 + 6; ly = my + 3;
    }
    svg.append(s('path', { d, fill: 'none', stroke: 'var(--fg2)', 'stroke-width': 1, 'stroke-dasharray': e.dashed ? '4 3' : null, 'marker-end': `url(#${marker})` }));
    if (e.label) {
      svg.append(s('text', {
        x: lx, y: ly, 'text-anchor': LR ? 'middle' : 'start', 'font-size': 10.5, fill: 'var(--accent)',
        'font-family': 'var(--font-mono)', 'paint-order': 'stroke', stroke: 'var(--bg)', 'stroke-width': 4, 'stroke-linejoin': 'round',
      }, e.label));
    }
  }

  for (const n of g.nodes) {
    const b = geo.get(n.id)!;
    const group = s('g');
    group.append(
      s('rect', { x: b.x, y: b.y, width: b.w, height: b.h, rx: 2, fill: 'var(--panel)', stroke: n.link ? 'var(--fg)' : 'var(--rule)', 'stroke-width': 1 }),
      s('text', { x: b.x + b.w / 2, y: b.y + b.h / 2 + 4.3, 'text-anchor': 'middle', 'font-size': 12.5, 'font-weight': 500, fill: 'var(--fg)' }, n.label),
    );
    if (n.link) {
      const a = s('a', { href: pageHref(n.link) });
      a.append(s('title', {}, titles[n.link] ?? n.link), group);
      svg.append(a);
    } else svg.append(group);
  }
  container.append(svg);
  // Edge labels can extend past the node layout (TB labels sit beside the edge); fit the view to
  // everything drawn. getBBox needs the SVG in the document, which it is once hydrated.
  try {
    const bb = (svg as SVGGraphicsElement).getBBox();
    if (bb.width > 0 && bb.height > 0) {
      const x = Math.floor(bb.x) - 6, y = Math.floor(bb.y) - 6;
      const w = Math.ceil(bb.width) + 12, h = Math.ceil(bb.height) + 12;
      svg.setAttribute('viewBox', `${x} ${y} ${w} ${h}`);
      svg.setAttribute('width', String(w));
      svg.setAttribute('height', String(h));
    }
  } catch {
    // Not rendered (e.g. a detached container): keep the computed size.
  }
}
