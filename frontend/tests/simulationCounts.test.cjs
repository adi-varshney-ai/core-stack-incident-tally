const fs = require('fs'), assert = require('assert/strict'), path = require('path');
const Module = require('module'), ts = require('typescript');
const file = path.resolve(__dirname, '../src/simulationCounts.ts');
const subject = new Module(file);
assert.ok(fs.existsSync(file), 'Simulation counts view model is missing');
subject._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText, file);
const { buckets, dayCount } = subject.exports;
const day = (n, sampled_at = '2026-02-05') => ({ sampled_at, by_outcome: { finished: n }, by_sim_type: { logsim: n } });
const data = { start: '2026-01-31', end: '2026-02-04', days: {
  '2026-01-31': day(0), '2026-02-01': day(3), '2026-02-03': day(8, '2026-02-03 12:00:00'),
}, snapshot: { running: 999 } };
assert.equal(dayCount(data), 4);
const daily = buckets(data, 'Daily');
assert.deepEqual(daily.map(b => [b.n, b.sampled, b.partial]), [[0,1,false], [3,1,false], [0,0,true], [8,1,true]]);
const weekly = buckets(data, 'Weekly');
assert.deepEqual(weekly.map(b => [b.start, b.n, b.partial]), [['2026-01-31',3,true], ['2026-02-02',8,true]]);
const monthly = buckets(data, 'Monthly');
assert.deepEqual(monthly.map(b => [b.start, b.n, b.sampled]), [['2026-01-31',0,1], ['2026-02-01',11,2]]);
assert.equal(monthly[1].by_sim_type.logsim, 11);
assert.equal(monthly[1].by_outcome.finished, 11);
