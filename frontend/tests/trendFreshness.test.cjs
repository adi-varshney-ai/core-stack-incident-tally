const fs = require('fs');
const path = require('path');
const assert = require('assert');
const Module = require('module');
const ts = require('typescript');
const file = path.resolve(__dirname, '../src/trendFreshness.ts');
const subject = new Module(file);
subject._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText, file);
const { recentRange, trendFreshness } = subject.exports;
const now = new Date('2026-11-19T17:00:00Z');
assert.deepEqual(recentRange(now), { start: '2026-10-21', end: '2026-11-20' });
assert.equal(trendFreshness([], '2026-11-20', now).stale, true);
assert.equal(trendFreshness([{ bucket: '2026-10-19', sampled_at: '2026-10-19 10:00:00' }], '2026-11-20', now).stale, true);
assert.equal(trendFreshness([{ bucket: '2026-11-19', sampled_at: '2026-11-19 16:00:00' }], '2026-11-20', now).stale, false);
assert.equal(trendFreshness([{ bucket: '2026-11-18', sampled_at: '2026-11-18 08:00:00' }], '2026-11-20', now).stale, false);
assert.equal(trendFreshness([{ bucket: '2026-10-19', sampled_at: '2026-10-19 10:00:00' }], '2026-10-20', now).stale, false);
assert.equal(trendFreshness([{ bucket: '2026-11-18' }, { bucket: '2026-11-19' }], '2026-11-20', now).newestBucket, '2026-11-19');
console.log('Recent UTC range, freshness, historical windows, newest bucket passed.');
