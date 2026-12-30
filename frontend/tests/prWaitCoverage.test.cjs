const fs = require('fs');
const path = require('path');
const assert = require('assert');
const Module = require('module');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const file = path.resolve(__dirname, '../src/components/PrWaitCoverage.tsx');
const subject = new Module(file);
subject.paths = Module._nodeModulePaths(path.dirname(file));
subject._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX,
  },
}).outputText, file);
const Coverage = subject.exports.default;
const render = wait => renderToStaticMarkup(React.createElement(Coverage, { wait }));
const wait = {
  percentile_prs: 485, percentile_excluded_prs: 14,
  coverage: { clusters: ['frontier_oci', 'frontier_staging'], sampled_days: 14, expected_days: 14, complete: true },
};
const html = render(wait);
assert.equal((html.match(/<li>/g) || []).length, 2);
assert(html.includes('485 PRs · 14 excluded.'));
assert(html.includes('14/14 selected cluster-days.'));
assert(!html.includes('(partial)'));
for (const methodology of ['Overlaps count', 'engineering dollars', 'Running requests', 'setup + queue']) {
  assert(!html.includes(methodology), 'Methodology belongs in Reference, not the live-data bullets');
}
assert(render({ ...wait, percentile_prs: 0, percentile_excluded_prs: 0 }).includes('0 PRs · 0 excluded.'));
assert(render({ ...wait, percentile_excluded_prs: undefined }).includes('485 PRs · — excluded.'));
assert(render({ ...wait, coverage: { ...wait.coverage, sampled_days: 7, complete: false } }).includes('7/14 selected cluster-days (partial).'));
assert(render({ coverage: { clusters: [] } }).includes('No OCI timing clusters selected.'));
assert(render(undefined).includes('Timing coverage unavailable.'));
assert(render(undefined).includes('sample counts unavailable.'));
assert(!render(undefined).includes('0/0'));
const reference = fs.readFileSync(path.resolve(__dirname, '../src/components/DashboardInfo.tsx'), 'utf8');
for (const phrase of ['p50/p99', 'nearest rank', 'Row values prefixed ≥', 'no completed simulations',
  'full observed lifetimes', 'not converted to engineering dollars']) {
  assert(reference.includes(phrase), `${phrase} should be explained in Reference`);
}
console.log('Sim wait coverage: two live-data bullets; real zero vs unavailable; partial/no OCI coverage; methodology in Reference passed.');
