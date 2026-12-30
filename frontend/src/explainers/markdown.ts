// Explainer Markdown: YAML frontmatter + GFM + the Trucking Stack Atlas extensions
// (docs/explainers/README.md). Pure string functions, so the node tests can render every
// page without a DOM; ExplainerPage hydrates flow diagrams and widgets afterwards.

import { marked } from '../vendor/marked.esm.js';
import yaml from '../vendor/js-yaml.js';

marked.setOptions({ gfm: true, breaks: false });

export const REPO_URL = 'https://github.com/AppliedNeuron/sds-sim-runtime';

export interface KeyFile { path: string; note?: string }
export interface DocLink { title: string; url: string; kind?: string }
export interface ExplainerMeta {
  id: string;
  title: string;
  part: string;
  order: number;
  tagline: string;
  summary: string;
  key_files?: KeyFile[];
  docs?: DocLink[];
  related?: string[];
  verified_commit?: string;
  updated?: string;
}

export interface RenderState { sn: number; flows: string[] }

export function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function splitFrontmatter(text: string): { meta: Record<string, unknown>; body: string } {
  const m = /^---\n([\s\S]*?)\n---\n?/.exec(text.replace(/\r\n/g, '\n'));
  if (!m) return { meta: {}, body: text };
  const meta = yaml.load(m[1]);
  return { meta: (meta && typeof meta === 'object' ? meta : {}) as Record<string, unknown>, body: text.replace(/\r\n/g, '\n').slice(m[0].length) };
}

/** `src:` paths are relative to the repo root; a trailing slash is a directory. */
export function githubUrl(path: string, commit?: string): string {
  const [file, anchor] = path.split('#');
  const kind = file.endsWith('/') ? 'tree' : 'blob';
  return `${REPO_URL}/${kind}/${commit || 'main'}/${file.replace(/\/$/, '')}${anchor ? `#${anchor}` : ''}`;
}

export const pageHref = (id: string, section?: string) => `#reference/${id}${section ? `/${section}` : ''}`;

// Placeholders survive marked untouched. The brackets are Unicode punctuation, so emphasis
// delimiters next to a placeholder still flank correctly (e.g. `**bold**^[note]`).
function makeStash() {
  const items: string[] = [];
  return {
    put(html: string) { items.push(html); return `\u27e6${items.length - 1}\u27e7`; },
    restore(html: string) {
      let out = html.replace(/<p>\s*\u27e6(\d+)\u27e7\s*<\/p>/g, (_, i) => items[+i]);
      for (let pass = 0; pass < 4 && /\u27e6\d+\u27e7/.test(out); pass++) {
        out = out.replace(/\u27e6(\d+)\u27e7/g, (_, i) => items[+i]);
      }
      return out;
    },
  };
}
type Stash = ReturnType<typeof makeStash>;

/** Replace each ^[ ... ] (balanced brackets) with fn(inner). */
function replaceSidenotes(src: string, fn: (inner: string) => string): string {
  let out = '';
  let i = 0;
  while (i < src.length) {
    const j = src.indexOf('^[', i);
    if (j < 0) { out += src.slice(i); break; }
    let depth = 0;
    let k = j + 1;
    for (; k < src.length; k++) {
      if (src[k] === '[') depth++;
      else if (src[k] === ']') { depth--; if (depth === 0) break; }
    }
    if (k >= src.length) { out += src.slice(i); break; }
    out += src.slice(i, j) + fn(src.slice(j + 2, k));
    i = k + 1;
  }
  return out;
}

interface RenderOptions {
  titles?: Record<string, string>;
  commit?: string;
  state?: RenderState;
  nested?: Stash | null;
}

export function renderMarkdown(body: string, { titles = {}, commit, state = { sn: 0, flows: [] }, nested = null }: RenderOptions = {}): { html: string; state: RenderState } {
  const stash = nested || makeStash();
  let src = body.replace(/\r\n/g, '\n');

  // 1. Fenced code: flow diagrams become placeholders; other code is protected verbatim.
  src = src.replace(/^(```+|~~~+)([^\n]*)\n([\s\S]*?)\n\1[ \t]*$/gm, (all, _fence, info: string, code: string) => {
    if (info.trim() === 'flow') {
      state.flows.push(code);
      return stash.put(`<div class="flow-wrap" data-flow="${state.flows.length - 1}"></div>`);
    }
    return stash.put(marked.parse(all));
  });
  // 2. Inline code spans.
  src = src.replace(/(`+)([^`\n]|[^`\n][\s\S]*?[^`\n])\1(?!`)/g, (all) => stash.put(marked.parseInline(all)));

  // 3. Asides (:::kind ... :::), rendered recursively into the same stash.
  src = src.replace(/^:::\s*(aside|gotcha|try)\s*\n([\s\S]*?)\n:::[ \t]*$/gm, (_, kind: string, inner: string) => {
    const html = renderMarkdown(inner, { titles, commit, state, nested: stash }).html;
    return stash.put(`<div class="aside ${kind}">${html}</div>`);
  });

  // 4. Page links: [[id]] or [[id|label]], optionally [[id#section]].
  src = src.replace(/\[\[([a-z0-9-]+)(?:#([a-z0-9-]+))?(?:\|([^\]]+))?\]\]/g, (_, id: string, section: string | undefined, label: string | undefined) =>
    stash.put(`<a class="mlink" href="${pageHref(id, section)}">${esc(label || titles[id] || id)}</a>`));

  // 5. Sidenotes.
  src = replaceSidenotes(src, (inner) => {
    const n = ++state.sn;
    const content = stash.restore(marked.parseInline(inner));
    return stash.put(`<label class="sn-ref" aria-hidden="true">${n}</label><span class="sidenote" role="note"><span class="sn-num">${n}</span>${content}</span>`);
  });

  let html = marked.parse(src);
  if (nested) return { html, state };
  html = stash.restore(html);
  html = html.replace(/href="src:([^"]+)"/g, (_, p: string) => `href="${githubUrl(p, commit)}" target="_blank" rel="noreferrer"`);
  html = html.replace(/<a href="(https?:[^"]+)"/g, '<a href="$1" target="_blank" rel="noreferrer"');
  return { html, state };
}

export function slug(text: string): string {
  return text.toLowerCase().replace(/<[^>]+>/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
}

/** Validated page metadata; throws on a malformed page so a bad doc fails the build and tests. */
export function parsePage(file: string, text: string): { meta: ExplainerMeta; body: string } {
  const { meta, body } = splitFrontmatter(text);
  const name = file.replace(/^.*\//, '').replace(/\.md$/, '');
  const need = (k: string, type: string) => {
    if (typeof meta[k] !== type) throw new Error(`${file}: frontmatter "${k}" must be a ${type}`);
  };
  need('id', 'string'); need('title', 'string'); need('part', 'string'); need('order', 'number');
  need('tagline', 'string'); need('summary', 'string');
  if (meta.id !== name) throw new Error(`${file}: id "${String(meta.id)}" must equal the file name`);
  for (const k of ['verified_commit', 'updated']) {
    if (meta[k] != null) meta[k] = String(meta[k] instanceof Date ? (meta[k] as Date).toISOString().slice(0, 10) : meta[k]);
  }
  return { meta: meta as unknown as ExplainerMeta, body };
}
