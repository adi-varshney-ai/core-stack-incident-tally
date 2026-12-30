const fs = require('fs');
const path = require('path');
const assert = require('assert');
const Module = require('module');
const ts = require('typescript');
const file = path.resolve(__dirname, '../src/prCostScope.ts');
const output = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const subject = new Module(file);
subject._compile(output, file);
const { scopedCostRows, costSummary, scopedHistogram } = subject.exports;
const core = 'AppliedNeuron/core-stack';
const row = (key, cost, repo = core) => ({
  pr_key: key, pr_kind: 'pr', pr_number: 7, pr_repo: repo, branch: 'a/topic',
  cost_usd: cost, n_sims: cost * 10, repo_scope: 'included',
});
const data = {
  prs: [row('a', 10)],
  pending_prs: [row('b', 20), row('workspace', 1000, 'Ext-Applied-Frontier/frontier_scenarios_workspace'),
    row('unavailable', 500), row('excluded', 800)],
  scope: { excluded_rows: 0 },
};
const authors = {
  b: { owner_source: 'github', owner: 'author', pr_repo: core, pr_number: 8,
    pr_url: 'https://github.com/AppliedNeuron/core-stack/pull/8' },
  unavailable: { owner_source: 'unavailable' },
  excluded: { owner_source: 'excluded' },
};
const scoped = scopedCostRows(data, authors);
assert.equal(scoped.rows.length, 2);
assert.equal(scoped.pending, 1);
assert.equal(scoped.excluded, 2);
assert.deepEqual(costSummary(scoped.rows), {
  prs: 2, total_usd: 30, median_usd: 15, p90_usd: 20, p99_usd: 20, max_usd: 20,
  total_sims: 300, mean_sims: 150,
});
const bins = scopedHistogram(scoped.rows, [{ lo: 0, hi: 15 }, { lo: 15, hi: null }], 'cost_usd');
assert.equal(bins[0].prs, 1);
assert.equal(bins[1].prs, 1);
assert.equal(bins.reduce((sum, bin) => sum + bin.cost_usd, 0), 30);
assert.equal(scopedCostRows({ prs: [row('bad', 999, 'other/repo')], pending_prs: [], scope: {} }, {}).rows.length, 0);
assert.equal(costSummary([]).total_usd, 0);
assert.equal(costSummary([]).mean_sims, 0);
console.log('Core-only scope, pending/excluded costs, quantiles and histogram totals passed.');
