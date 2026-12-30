// The first-visit tour: one step per tab, then how to contribute and where to ask questions. Pure data and storage helpers, so
// the steps can be tested without a browser; components/Tour.tsx draws them.

export type TourTab = 'trend' | 'queue' | 'prcost' | 'scenariocost' | 'reference';

export interface TourStep {
  id: string;
  title: string;
  body: string[];
  // The tab the step switches to before it is shown (none: stay where the user is).
  tab?: TourTab;
  // The element the step points at: `[data-tour="<target>"]`. Without one the step is a centred card.
  target?: string;
}

export const QUESTIONS_CHANNEL = '#project-sds-sim-compute-strategy';
export const QUESTIONS_URL = 'https://grid-appliedint.enterprise.slack.com/archives/C0CHA8VMTLH';
export const REPO = 'AppliedNeuron/sds-sim-runtime';
export const REPO_URL = `https://github.com/${REPO}`;
// The Reference section on contributing (docs/explainers/pages/architecture.md, "Contributing").
export const CONTRIBUTE_HREF = '#reference/architecture/contributing';
// Bump the version to show a changed tour again to people who finished the old one.
export const TOUR_KEY = 'sds-sim-runtime.tour.v1';
export const MAX_LINE = 160;

export const TOUR_STEPS: TourStep[] = [
  {
    id: 'welcome',
    title: 'Welcome to SDS Sim Runtime',
    body: [
      'Cloud simulation on the trucking Frontier clusters: runtime, PR cost and scenario outcomes.',
      'This short tour visits each tab. Skip it any time; reopen it from Tour in the top bar.',
    ],
  },
  {
    id: 'trend', tab: 'trend', target: 'tab-trend',
    title: 'Trend',
    body: [
      'Sim-to-real runtime ratio over time, by engine and sim type, then per CI population.',
      'Below: simulation counts by day, week or month, plus queued and running sims on Frontier prod OCI.',
    ],
  },
  {
    id: 'queue', tab: 'queue', target: 'tab-queue',
    title: 'Queue',
    body: [
      'See what is waiting or running on Frontier prod OCI, who submitted it and when it might finish.',
      'Compare the last hour with the seven-day history. Estimates assume no new arrivals.',
    ],
  },
  {
    id: 'prcost', tab: 'prcost', target: 'tab-prcost',
    title: 'PR cost',
    body: [
      'What core-stack PRs cost in sims, dollars and wait time. Check "By stack" to group PR stacks.',
      'Find a PR (top of the tab) shows one PR\'s current cost; master and nightly runs are tallied as baseline.',
    ],
  },
  {
    id: 'scenariocost', tab: 'scenariocost', target: 'tab-scenariocost',
    title: 'Scenario cost',
    body: [
      'Starts with scenario flakiness: the same scenario on the same image both passing and failing.',
      'Then failures, errors and the most expensive scenarios by measured runtime, with ADP history links.',
    ],
  },
  {
    id: 'refresh', target: 'refresh',
    title: 'Data freshness',
    body: [
      'Trend and cost data refresh hourly. Queue has its own five-minute clock.',
    ],
  },
  {
    id: 'reference', tab: 'reference', target: 'tab-reference',
    title: 'Reference',
    body: [
      'How every number is computed: the ADP queries, the backend that stores them, and the frontend.',
      'Most "why is this number..." questions are answered here first.',
    ],
  },
  {
    id: 'contribute', target: 'contribute',
    title: 'Want to contribute?',
    body: [
      `The code is in ${REPO} on GitHub: Flask and ADP queries in the backend, React in the frontend.`,
      `No access yet? Ask in ${QUESTIONS_CHANNEL}. Contribute (top bar) explains setup and the PR checks.`,
    ],
  },
  {
    id: 'questions', target: 'questions',
    title: 'Questions or feedback?',
    body: [
      `Ask in ${QUESTIONS_CHANNEL} on Slack; this link stays in the top bar.`,
      'Include the page link: filters and dates are in the URL, so others see what you see.',
    ],
  },
];

interface KeyStore { getItem(k: string): string | null; setItem(k: string, v: string): void }

function storage(): KeyStore | null {
  try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; }
}

// First visit: no record of the tour. A blocked or missing localStorage never shows it (it would
// otherwise reappear on every load).
export function shouldShowTour(store: KeyStore | null = storage()): boolean {
  if (!store) return false;
  try { return store.getItem(TOUR_KEY) === null; } catch { return false; }
}

export function markTourSeen(how: 'done' | 'skipped', store: KeyStore | null = storage()): void {
  try { store?.setItem(TOUR_KEY, how); } catch { /* private mode: the tour simply shows again */ }
}
