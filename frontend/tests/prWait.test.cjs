const fs = require('fs');
const path = require('path');
const assert = require('assert');
const Module = require('module');
const ts = require('typescript');
const file = path.resolve(__dirname, '../src/prWait.ts');
const subject = new Module(file);
subject._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText, file);
const { duration, waitLabel, waitDescription, percentileLabel, waitHistogram } = subject.exports;
assert.equal(duration(5400), '1h 30m');
assert.equal(duration(90000), '1d 1h');
assert.equal(duration(0), '0s');
assert.equal(waitLabel(), '—');
assert.equal(waitLabel({seconds: null}), '—');
assert.equal(waitLabel({seconds: 0, complete: true, provisional: false}), '0s');
assert.equal(waitLabel({seconds: 5400, complete: true, provisional: false}), '1h 30m');
assert.equal(waitLabel({seconds: 5400, complete: false, provisional: false}), '≥ 1h 30m');
assert.equal(waitLabel({seconds: 5400, complete: true, provisional: true}), '≥ 1h 30m');
assert(waitDescription({clusters: []}).includes('No OCI cluster selected'));
assert.equal(percentileLabel(null), '—');
assert.equal(percentileLabel(undefined), '—');
assert.equal(percentileLabel(0), '0s');
assert.equal(percentileLabel(5400), '1h 30m');
const row = (pr_number, seconds, overrides = {}) => ({
  pr_number, pr_kind: 'pr', pr_repo: 'AppliedNeuron/core-stack', repo_scope: 'included',
  wait_time: { seconds, complete: true, provisional: false, requests: 1, ...overrides },
});
const distribution = waitHistogram([
  row(1, 0), row(1, 0), // Aliases must not duplicate the observation, including genuine zero.
  ...[899, 900, 1800, 3600, 7200, 21600, 43200, 86400, 172800, 999999].map((s, i) => row(i + 2, s)),
  row(20, null), row(21, 200, { complete: false }), row(22, 200, { provisional: true }),
  row(23, 0, { requests: 0 }), row(24, NaN), row(25, Infinity), row(26, -1),
  { ...row(27, 100), wait_time: undefined },
  { ...row(28, 100), pr_repo: 'other/repo' },
  { ...row(29, 100), pr_kind: 'master' },
  { ...row(30, 100), repo_scope: 'pending' },
]);
assert.equal(distribution.included, 11);
assert.equal(distribution.total, 19);
assert.deepEqual(distribution.buckets.map(b => b.prs), [2, 1, 1, 1, 1, 1, 1, 1, 2]);
assert.deepEqual(distribution.excluded, { unknown: 5, incomplete: 1, ongoing: 1, no_requests: 1 });
assert.equal(distribution.buckets.reduce((sum, b) => sum + b.wait_seconds, 0),
  [0, 899, 900, 1800, 3600, 7200, 21600, 43200, 86400, 172800, 999999].reduce((a, b) => a + b, 0));
assert.equal(waitHistogram([]).included, 0);
assert.equal(waitHistogram([row(1, null)]).buckets.reduce((sum, b) => sum + b.prs, 0), 0);
console.log('Wait formatting: unknown vs zero, duration, partial/ongoing, OCI-only descriptions passed.');
console.log('Wait histogram: boundaries, tail, deduplicated PRs, zero, exclusions and empty selections passed.');
