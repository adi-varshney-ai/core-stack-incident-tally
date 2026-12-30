const fs = require('fs');
const path = require('path');
const assert = require('assert');
const Module = require('module');
const ts = require('typescript');
const file = path.resolve(__dirname, '../src/flakinessHeadline.ts');
const subject = new Module(file);
subject._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText, file);
const { headlineBullets, MAX_BULLET } = subject.exports;
const mode = (mean, rated = 10, median = mean) => ({ mean_disagree_pct: mean, median_disagree_pct: median, rated_scenarios: rated });
const h = { top_mode: 'logsim_nondet', min_repeats: 5, top_scenarios: [], modes: {
  logsim_nondet: mode(4.84, 256, 2.11), logsim_det: mode(0, 6), object_nondet: mode(1.12, 77), object_det: mode(0.11, 638) } };
const b = headlineBullets(h);
assert.equal(b.length, 3);
assert.match(b[0], /^Nondeterministic logsims flip most: .* 4\.8% of the time$/);
assert.equal(b[1], 'Others: det. logsims 0.0% · nondet. object sims 1.1% · det. object sims 0.1%');
assert.equal(b[2], 'Mean of 256 scenarios with 5+ repeat sets; median 2.1%');
const huge = { ...h, min_repeats: 123456789, modes: { ...h.modes, logsim_nondet: mode(99999999.99, 123456789012, 99999999.9) } };
for (const s of [...b, ...headlineBullets(huge)]) assert(s.length <= MAX_BULLET, `${s.length}: ${s}`);
assert.equal(headlineBullets({ ...h, top_mode: null }).length, 1);
assert.equal(MAX_BULLET, 100);
console.log('Flakiness headline: three bullets of at most 100 characters passed.');
