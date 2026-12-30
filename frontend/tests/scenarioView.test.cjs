const fs = require('fs'), path = require('path'), assert = require('assert');
const Module = require('module'), ts = require('typescript');
function load(name, imports = {}) {
  const file = path.resolve(__dirname, '../src/' + name + '.ts');
  const mod = new Module(file);
  mod.paths = Module._nodeModulePaths(path.dirname(file));
  const original = mod.require.bind(mod);
  mod.require = name => imports[name] ?? original(name);
  mod._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText, file);
  return mod.exports;
}
const ranges = load('prCostUrl');
const { defaultScenarioView, readScenarioView, writeScenarioView } = load('scenarioView', { './prCostUrl': ranges });
const defaults = defaultScenarioView();
assert.deepEqual(defaults.kinds, ['pr', 'master', 'branch']);
assert.equal(defaults.range, '7d');
assert.equal(writeScenarioView(defaults), '');
for (const view of [
  { ...defaults, lookup: 'truck_810 + & /' },
  { ...defaults, scenarioTag: 'capability merge + /日本 &x=1' },
  { ...defaults, range: 'custom', start: '2026-11-20', end: '2026-11-27', clusters: ['frontier_staging'], kinds: ['master'] },
  { ...defaults, range: '30d', ...ranges.presetRange('30d'), clusters: [], kinds: [] },
]) assert.deepEqual(readScenarioView('?' + writeScenarioView(view)), view);
assert.deepEqual(readScenarioView('?range=1d').start, ranges.presetRange('1d').start);
assert.deepEqual(readScenarioView('?kinds=unknown,pr').kinds, ['pr']);
assert.equal(writeScenarioView(readScenarioView('?sort=cost_usd&hist=n_sims&all=1')), '');
// Shared range parsing (prCostUrl.ts): malformed custom dates fall back, unknown presets are ignored,
// and both views decode the same query identically.
assert.equal(readScenarioView('?start=2026-13&end=2026-11-27').start, defaults.start);
assert.equal(readScenarioView('?start=2026-13&end=2026-11-27').end, '2026-11-27');
assert.equal(readScenarioView('?range=toString').range, '7d');
const prView = ranges.readPrCostView('?start=2026-11-01&end=2026-11-08&kinds=master,bogus&clusters=frontier_oci',
  { range: '7d', ...ranges.presetRange('7d'), kinds: ['pr'], clusters: null, sort: 'cost_usd', histMetric: 'cost_usd', showAll: false, pr: '' });
const scView = readScenarioView('?start=2026-11-01&end=2026-11-08&kinds=master,bogus&clusters=frontier_oci');
for (const k of ['range', 'start', 'end', 'kinds', 'clusters']) assert.deepEqual(scView[k], prView[k], k);
assert.deepEqual(Object.keys(ranges.KIND_LABEL), ranges.KINDS);
// The PR cost view keeps a searched PR in the URL so a lookup can be shared; absent means none.
const prDefaults = { range: '7d', ...ranges.presetRange('7d'), kinds: ['pr'], clusters: null, sort: 'cost_usd',
  histMetric: 'cost_usd', showAll: false, pr: '' };
assert.equal(ranges.readPrCostView('?pr=%23123', prDefaults).pr, '#123');
assert.equal(ranges.writePrCostView({ ...prDefaults, pr: '#123' }, prDefaults), 'pr=%23123');
assert.equal(ranges.readPrCostView('', prDefaults).pr, '');
assert.equal(ranges.readPrCostView('?stacks=1', prDefaults).stacks, true);
assert.equal(ranges.writePrCostView({ ...prDefaults, stacks: true }, { ...prDefaults, stacks: false }), 'stacks=1');
assert.equal(ranges.readPrCostView('?range=all', prDefaults).start, ranges.presetRange('all').start);
const pr = fs.readFileSync(path.resolve(__dirname, '../src/components/PrCostTab.tsx'), 'utf8');
assert.doesNotMatch(pr, /ScenarioAnalysis|ScenarioCostTab/);
const app = fs.readFileSync(path.resolve(__dirname, '../src/App.tsx'), 'utf8');
assert.match(app, />Scenario cost<\/button>/);
assert.match(app, /history\.pushState/);
assert.match(app, /addEventListener\('popstate'/, 'pushState back/forward must update the active tab');
assert.doesNotMatch(app, /location\.hash\s*=/, 'do not race browser navigation with a state-to-hash effect');
console.log('Scenario view: separate tab, independent defaults, deep-link dates/clusters/cohorts/exact tag round trips, empty selections.');
