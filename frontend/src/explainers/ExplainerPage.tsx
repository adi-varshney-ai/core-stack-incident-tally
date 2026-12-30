import { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderFlow } from './flow';
import { esc, githubUrl, pageHref, renderMarkdown, slug } from './markdown';
import type { Page } from './content';
import { WIDGETS } from './widgets';

interface Props { page: Page; titles: Record<string, string>; prev?: Page; next?: Page; section?: string }

export default function ExplainerPage({ page, titles, prev, next, section }: Props) {
  const { meta, body } = page;
  const commit = meta.verified_commit;
  const rendered = useMemo(() => renderMarkdown(body, { titles, commit }), [body, titles, commit]);
  const root = useRef<HTMLDivElement>(null);
  const [toc, setToc] = useState<{ id: string; text: string }[]>([]);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const seen = new Set<string>();
    const headings: { id: string; text: string }[] = [];
    for (const h of el.querySelectorAll<HTMLHeadingElement>('h2, h3')) {
      let id = slug(h.textContent ?? '') || 'section';
      while (seen.has(id)) id += '-x';
      seen.add(id);
      h.id = `${meta.id}--${id}`;
      const a = document.createElement('a');
      a.className = 'anchor';
      a.href = pageHref(meta.id, id);
      a.setAttribute('aria-label', `Link to ${h.textContent}`);
      a.textContent = '#';
      h.append(a);
      if (h.tagName === 'H2') headings.push({ id, text: (h.textContent ?? '').replace(/#$/, '') });
    }
    setToc(headings);
    // Asides render before the surrounding text, so number sidenotes in document order here.
    el.querySelectorAll('.sn-ref').forEach((ref, i) => {
      ref.textContent = String(i + 1);
      const num = ref.nextElementSibling?.querySelector('.sn-num');
      if (num) num.textContent = String(i + 1);
    });
    for (const t of el.querySelectorAll('table')) {
      if (t.parentElement?.classList.contains('table-wrap')) continue;
      const w = document.createElement('div');
      w.className = 'table-wrap';
      t.replaceWith(w);
      w.append(t);
    }
    for (const f of el.querySelectorAll<HTMLElement>('[data-flow]')) {
      try {
        renderFlow(f, rendered.state.flows[Number(f.dataset.flow)], titles);
      } catch (e) {
        f.innerHTML = `<div class="widget-error">flow diagram: ${esc(e instanceof Error ? e.message : String(e))}</div>`;
      }
    }
    const roots: Root[] = [];
    for (const fig of el.querySelectorAll<HTMLElement>('figure[data-widget]')) {
      const Widget = WIDGETS[fig.dataset.widget ?? ''];
      const holder = document.createElement('div');
      holder.className = 'widget-root';
      fig.insertBefore(holder, fig.querySelector('figcaption'));
      if (!Widget) {
        holder.innerHTML = `<div class="widget-error">unknown widget "${esc(fig.dataset.widget ?? '')}"</div>`;
        continue;
      }
      const r = createRoot(holder);
      r.render(<Widget data={{ ...fig.dataset } as Record<string, string>} />);
      roots.push(r);
    }
    return () => {
      // Unmount after the current render pass; React warns on synchronous unmount during render.
      setTimeout(() => roots.forEach((r) => r.unmount()));
    };
  }, [rendered, meta.id, titles]);

  useEffect(() => {
    const target = section ? document.getElementById(`${meta.id}--${section}`) : null;
    if (target) target.scrollIntoView({ block: 'start' });
    else window.scrollTo({ top: 0 });
  }, [meta.id, section, toc]);

  return <article className="explainer">
    <header className="ex-head">
      <div className="eyebrow">{meta.part}</div>
      <h1>{meta.title}</h1>
      <p className="ex-tagline">{meta.tagline}</p>
      <p className="lede">{meta.summary}</p>
      <p className="ex-meta">
        {commit && <>Checked against <a href={`https://github.com/AppliedNeuron/sds-sim-runtime/commit/${commit}`} target="_blank" rel="noreferrer"><code>{commit}</code></a></>}
        {meta.updated && <> on {meta.updated}</>}. Pages may lag the code; the source links pin that commit.
      </p>
      {toc.length > 1 && <nav className="ex-toc" aria-label="On this page">
        <span className="eyebrow">On this page</span>
        {toc.map((t) => <a key={t.id} href={pageHref(meta.id, t.id)}>{t.text}</a>)}
      </nav>}
    </header>
    <div className="prose" ref={root} dangerouslySetInnerHTML={{ __html: rendered.html }} />
    {(meta.key_files?.length || meta.docs?.length || meta.related?.length) ? <section className="ex-refs" aria-label="References">
      {!!meta.key_files?.length && <section>
        <h2>Key files</h2>
        <ul>{meta.key_files.map((f) => <li key={f.path}>
          <a href={githubUrl(f.path, commit)} target="_blank" rel="noreferrer"><code>{f.path}</code></a>
          {f.note && <small>{f.note}</small>}
        </li>)}</ul>
      </section>}
      {!!meta.docs?.length && <section>
        <h2>Documents</h2>
        <ul>{meta.docs.map((d) => <li key={d.url}>
          {d.kind && <span className="kind">{d.kind}</span>}
          <a href={d.url} target="_blank" rel="noreferrer">{d.title}</a>
        </li>)}</ul>
      </section>}
      {!!meta.related?.length && <section>
        <h2>Related</h2>
        <ul>{meta.related.map((id) => <li key={id}><a href={pageHref(id)}>{titles[id] ?? id}</a></li>)}</ul>
      </section>}
    </section> : null}
    <nav className="ex-pager" aria-label="Chapters">
      {prev ? <a href={pageHref(prev.meta.id)}><small>Previous</small>{prev.meta.title}</a> : <span />}
      {next ? <a href={pageHref(next.meta.id)} className="next"><small>Next</small>{next.meta.title}</a> : <span />}
    </nav>
  </article>;
}
