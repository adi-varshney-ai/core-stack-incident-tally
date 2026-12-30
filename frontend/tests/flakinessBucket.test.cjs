const fs = require('fs');
const path = require('path');
const assert = require('assert');
const Module = require('module');
const ts = require('typescript');
const file = path.resolve(__dirname, '../src/flakinessBucket.ts');
const subject = new Module(file);
subject._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText, file);
const { BUCKET_TABS, bucketView, usd, duration, hours, shortFile, sharedNames } = subject.exports;
const c = { repeat_groups: 10, fail_pass_groups: 2, fail_pass_runs: 3, interface_flip_pct: 20, interface_usd: 0.144,
  error_repeat_groups: 40, error_pass_groups: 8, error_pass_runs: 11, orchestration_flip_pct: 20, orchestration_usd: 1234.4,
  fail_recovery_n: 2, fail_recovery_s: 1200, fail_recovery_mean_s: 600, fail_recovery_max_s: 900,
  error_recovery_n: 8, error_recovery_s: 72000, error_recovery_mean_s: 9000, error_recovery_max_s: null };
assert.deepEqual(BUCKET_TABS.map(t => t.key), ['interface', 'orchestration']);
assert.deepEqual(bucketView(c, 'interface'), { sets: 10, flips: 2, wasted: 3, rate: 20, usd: 0.144,
  recoveryS: 1200, recoveryN: 2, recoveryMean: 600, recoveryMax: 900, noun: 'fails' });
assert.deepEqual(bucketView(c, 'orchestration'), { sets: 40, flips: 8, wasted: 11, rate: 20, usd: 1234.4,
  recoveryS: 72000, recoveryN: 8, recoveryMean: 9000, recoveryMax: null, noun: 'errors' });
assert.equal(usd(0.144), '$0.14');
assert.equal(usd(1234.4), '$1,234');
assert.equal(usd(null), '—');
assert.deepEqual([duration(42), duration(720), duration(12240), duration(181440), duration(null)], ['42s', '12m', '3.4h', '2.1d', '—']);
assert.deepEqual([hours(12240), hours(3600 * 1234.4)], ['3.4 h', '1,234 h']);
assert.equal(shortFile('scenario://workspace/csv2_scenarios/closed_course/x.scn.yaml'), 'csv2_scenarios/closed_course/x.scn.yaml');
assert.equal(shortFile(''), '');
assert.deepEqual([...sharedNames([{ scenario_name: 'a', scenario_uri: 'x' }, { scenario_name: 'a', scenario_uri: 'y' },
  { scenario_name: 'b', scenario_uri: 'x' }, { scenario_name: 'b', scenario_uri: 'x' }])], ['a']);
console.log('Flakiness buckets: interface reads fail -> pass fields, orchestration error -> pass fields; recovery times format; scenario files shorten and same-named files are found.');
