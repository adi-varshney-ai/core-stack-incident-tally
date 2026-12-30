import { useEffect, useRef, useState } from 'react';
import { fetchPrAuthor } from '../api';
import type { PrAuthor, PrCostRow } from '../types';
import { numberProven } from '../attribution';

// Only nearby rows are enriched, with two requests in flight. "Show all" must not
// launch thousands of GitHub calls or block the table/summary buttons.
const queue: (() => Promise<void>)[] = [];
let running = 0;
function drain() {
  while (running < 2 && queue.length) {
    const task = queue.shift()!;
    running += 1;
    void task().finally(() => { running -= 1; drain(); });
  }
}
export function schedulePrLookup(task: () => Promise<void>) {
  queue.push(task);
  drain();
}

export default function PrOwner({ row, onResolved }: {
  row: PrCostRow;
  onResolved: (key: string, author: PrAuthor) => void;
}) {
  const anchor = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);
  const [result, setResult] = useState<PrAuthor | null>(null);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const number = row.pr_number;
  const branch = numberProven(row.repo_source) ? '' : row.branch;
  const repo = row.pr_repo;
  const key = row.pr_key;
  const lookup = row.pr_kind !== 'master' && !row.lookup_error && Boolean(number || branch);
  const known = row.owner_source === 'github' && Boolean(repo);
  useEffect(() => {
    if (!lookup || known) return;
    if (!('IntersectionObserver' in window)) { setVisible(true); return; }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setVisible(true);
        observer.disconnect();
      }
    }, { rootMargin: '240px' });
    if (anchor.current) observer.observe(anchor.current);
    return () => observer.disconnect();
  }, [lookup, known]);

  useEffect(() => {
    if (!visible || !lookup || known) return;
    let active = true;
    const controller = new AbortController();
    setBusy(true);
    schedulePrLookup(async () => {
      if (!active) return;
      const timeout = window.setTimeout(() => controller.abort(), 6000);
      let value: PrAuthor;
      try {
        value = await fetchPrAuthor({ pr_number: number, pr_repo: repo, branch }, controller.signal);
      } catch (e) {
        value = { owner: '', owner_source: 'unavailable', owner_url: null,
          error: e instanceof Error && e.name !== 'AbortError' ? e.message : 'GitHub author lookup timed out.' };
      } finally {
        window.clearTimeout(timeout);
      }
      if (active) {
        setResult(value);
        setBusy(false);
        onResolved(key, value);
      }
    });
    return () => { active = false; controller.abort(); };
  }, [number, repo, branch, key, visible, attempt, known, lookup, onResolved]);

  const author = known ? { owner: row.owner, owner_source: 'github', owner_url: row.owner_url } : result;
  return <span ref={anchor} className="pr-owner" onClick={(e) => e.stopPropagation()}>
    {row.lookup_error ? <span title={row.lookup_error}>Unknown</span>
      : !lookup ? <span title="Non-PR row: branch-name guess, not a GitHub author">{row.owner || '—'} <small>(branch)</small></span>
      : author?.owner_source === 'github' && author.owner_url
        ? <a href={author.owner_url} target="_blank" rel="noreferrer" title="GitHub PR author">{author.owner}</a>
        : busy || !result
          ? <span className="sub" title="Resolving the PR author from GitHub">{visible ? 'Looking up…' : 'Pending lookup'}</span>
          : <span title={result.error || 'GitHub author unavailable'}>Unknown{' '}
            <button className="owner-retry" onClick={() => setAttempt((n) => n + 1)}>Retry</button></span>}
  </span>;
}
