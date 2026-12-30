import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CONTRIBUTE_HREF, QUESTIONS_URL, REPO_URL, TOUR_STEPS, type TourTab } from '../tour';

interface Props {
  onTab: (tab: TourTab) => void;
  onClose: (how: 'done' | 'skipped') => void;
}

const GAP = 10;
const WIDTH = 360;

// A step card anchored under the element it describes (`data-tour`), with that element outlined.
export default function Tour({ onTab, onClose }: Props) {
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const step = TOUR_STEPS[i];
  const last = i === TOUR_STEPS.length - 1;

  useEffect(() => { if (step.tab) onTab(step.tab); }, [step, onTab]);

  // Re-measure after the tab renders and whenever the page moves.
  useLayoutEffect(() => {
    const measure = () => {
      const el = step.target ? document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`) : null;
      const r = el?.getBoundingClientRect();
      setRect(r && r.width > 0 && r.height > 0 ? r : null);  // hidden or empty: a centred card
    };
    const el = step.target ? document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`) : null;
    el?.scrollIntoView({ block: 'nearest' });
    measure();
    const t = window.setTimeout(measure, 150);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [step]);

  useEffect(() => { card.current?.focus(); }, [i]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose('skipped');
      else if (e.key === 'ArrowRight') setI((n) => Math.min(n + 1, TOUR_STEPS.length - 1));
      else if (e.key === 'ArrowLeft') setI((n) => Math.max(n - 1, 0));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const width = Math.min(WIDTH, window.innerWidth - 2 * GAP);
  const style: React.CSSProperties = rect
    ? { top: rect.bottom + GAP, left: Math.max(GAP, Math.min(rect.left, window.innerWidth - width - GAP)), width }
    : { top: '30%', left: '50%', transform: 'translateX(-50%)', width };

  return <div className="tour" role="dialog" aria-modal="false" aria-labelledby="tour-title">
    {rect && <div className="tour-ring" aria-hidden="true"
      style={{ top: rect.top - 4, left: rect.left - 4, width: rect.width + 8, height: rect.height + 8 }} />}
    <div className="tour-card" ref={card} tabIndex={-1} style={style}>
      <div className="tour-count">{i + 1} of {TOUR_STEPS.length}</div>
      <h3 id="tour-title">{step.title}</h3>
      {step.body.map((line) => <p key={line}>{line}</p>)}
      {step.id === 'contribute' && <p><a href={REPO_URL} target="_blank" rel="noreferrer">Open the repo ↗</a>{' · '}
        <a href={CONTRIBUTE_HREF}>How to contribute</a></p>}
      {step.id === 'questions' && <p><a href={QUESTIONS_URL} target="_blank" rel="noreferrer">Open the Slack channel ↗</a></p>}
      <div className="tour-actions">
        {!last && <button type="button" className="btn tour-skip" onClick={() => onClose('skipped')}>Skip tour</button>}
        {i > 0 && <button type="button" className="btn" onClick={() => setI(i - 1)}>Back</button>}
        {last
          ? <button type="button" className="btn primary" onClick={() => onClose('done')}>Done</button>
          : <button type="button" className="btn primary" onClick={() => setI(i + 1)}>Next</button>}
      </div>
    </div>
  </div>;
}
