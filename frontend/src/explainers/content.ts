// The explainer pages, bundled at build time from docs/explainers/pages/*.md.
import { parsePage } from './markdown';
import type { ExplainerMeta } from './markdown';

const raw = import.meta.glob('../../../docs/explainers/pages/*.md', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

export interface Page { meta: ExplainerMeta; body: string }

// Parts in reading order; a page's `part` must be one of these.
export const PARTS = ['Overview', 'Data sources and queries', 'Backend', 'Frontend'] as const;

export const PAGES: Page[] = Object.entries(raw)
  .map(([file, text]) => parsePage(file, text))
  .sort((a, b) => PARTS.indexOf(a.meta.part as typeof PARTS[number]) - PARTS.indexOf(b.meta.part as typeof PARTS[number])
    || a.meta.order - b.meta.order);

export const TITLES: Record<string, string> = Object.fromEntries(PAGES.map((p) => [p.meta.id, p.meta.title]));
