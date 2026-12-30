const fs = require('fs');
const path = require('path');
const assert = require('assert');
const Module = require('module');
const ts = require('typescript');
const file = path.resolve(__dirname, '../src/prTimelineWindow.ts');
const subject = new Module(file);
subject._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText, file);
const { fitWindow, zoomWindow, requestColor, activityColor } = subject.exports;
const full = { from: 0, to: 10000 };
assert.deepEqual(zoomWindow(full, full, 0.5), {from:2500,to:7500});
assert.deepEqual(zoomWindow(full, {from:2500,to:7500}, 2), full);
assert.deepEqual(fitWindow(full, {from:8000,to:13000}), {from:5000,to:10000});
assert.deepEqual(fitWindow(full, {from:-2000,to:3000}), {from:0,to:5000});
assert.deepEqual(fitWindow(full, {from:4000,to:4000}), {from:4000,to:5000});
assert.notEqual(requestColor('COMMIT_TEST'), requestColor('ADHOC_ASSESSMENT'));
assert.equal(activityColor([]), '#a6a8ad');
assert(activityColor(['commit_ci','adhoc']).includes('gradient'));
console.log('PR timeline: window clipping, zoom/pan boundaries, request-type colors and mixed activity passed.');
