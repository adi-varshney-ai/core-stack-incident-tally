const fs = require('fs');
const path = require('path');
const assert = require('assert');
const Module = require('module');
const ts = require('typescript');
const file = path.resolve(__dirname, '../src/tour.ts');
const subject = new Module(file);
subject._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText, file);
const { TOUR_STEPS, TOUR_KEY, MAX_LINE, QUESTIONS_CHANNEL, QUESTIONS_URL, REPO, REPO_URL, CONTRIBUTE_HREF, shouldShowTour, markTourSeen } = subject.exports;
const app = fs.readFileSync(path.resolve(__dirname, '../src/App.tsx'), 'utf8');

// Every tab is visited, in the order of the tab bar, and the tour ends on where to ask questions.
const tabs = [...app.matchAll(/onClick=\{\(\) => chooseTab\('(\w+)'\)\}/g)].map((m) => m[1]);
assert.deepEqual(tabs, ['trend', 'queue', 'prcost', 'scenariocost', 'reference']);
assert.deepEqual(TOUR_STEPS.filter((s) => s.tab).map((s) => s.tab), tabs);
assert.equal(TOUR_STEPS.at(-1).id, 'questions');
assert(TOUR_STEPS.at(-1).body.join(' ').includes(QUESTIONS_CHANNEL));
assert.match(QUESTIONS_URL, /^https:\/\/[\w.-]+\.slack\.com\/archives\/C\w+$/);
// Just before it: how to contribute, naming the repo and where to ask for access, linked from the top bar
// to a Contributing section that exists in the architecture page.
const contribute = TOUR_STEPS.at(-2);
assert.equal(contribute.id, 'contribute');
assert(contribute.body.join(' ').includes(REPO) && contribute.body.join(' ').includes(QUESTIONS_CHANNEL));
assert.equal(REPO_URL, `https://github.com/${REPO}`);
assert.equal(CONTRIBUTE_HREF, '#reference/architecture/contributing');
assert(app.includes('data-tour="contribute" href={CONTRIBUTE_HREF}'));
const arch = fs.readFileSync(path.resolve(__dirname, '../../docs/explainers/pages/architecture.md'), 'utf8');
assert.match(arch, /^## Contributing$/m);
assert(arch.includes(REPO_URL) && arch.includes(QUESTIONS_CHANNEL.slice(1)) && arch.includes(QUESTIONS_URL));
// Each target exists in the app shell, step ids are unique and lines stay short.
for (const s of TOUR_STEPS) {
  if (s.target) assert(app.includes(`data-tour="${s.target}"`), `missing data-tour="${s.target}"`);
  for (const line of s.body) assert(line.length <= MAX_LINE, `${s.id}: ${line.length} chars`);
}
assert.equal(new Set(TOUR_STEPS.map((s) => s.id)).size, TOUR_STEPS.length);
// The questions link is always visible, not only inside the tour.
assert(app.includes('data-tour="questions" href={QUESTIONS_URL}') && app.includes('Questions: <a href={QUESTIONS_URL}'));

// Shown once: first visit only; finishing or skipping records it; no storage means no tour.
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v) }; };
const s = mem();
assert.equal(shouldShowTour(s), true);
markTourSeen('skipped', s);
assert.equal(shouldShowTour(s), false);
assert.equal(s.getItem(TOUR_KEY), 'skipped');
assert.equal(shouldShowTour(null), false);
const broken = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); } };
assert.equal(shouldShowTour(broken), false);
markTourSeen('done', broken);
console.log('Tour: every tab in tab-bar order, targets present, contribute then questions last, both always linked, shown once passed.');
