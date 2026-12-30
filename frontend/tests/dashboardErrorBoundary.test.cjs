const fs = require('fs');
const path = require('path');
const assert = require('assert');
const Module = require('module');
const ts = require('typescript');
const file = path.resolve(__dirname, '../src/components/DashboardErrorBoundary.tsx');
const subject = new Module(file);
subject.paths = Module._nodeModulePaths(path.dirname(file));
subject._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020,
    jsx: ts.JsxEmit.ReactJSX,
  },
}).outputText, file);
const Boundary = subject.exports.default;
const boundary = new Boundary({ children: 'working dashboard' });
assert.equal(boundary.render(), 'working dashboard');
global.location = {
  pathname: '/', search: '?range=30d', hash: '#prcost',
  reload() { this.reloaded = true; },
};
boundary.state = Boundary.getDerivedStateFromError(new Error('test rendering failure'));
const fallback = boundary.render();
assert.equal(fallback.type, 'main');
const elements = [];
function visit(node) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) return node.forEach(visit);
  elements.push(node);
  visit(node.props?.children);
}
visit(fallback);
assert(elements.some(e => e.props?.role === 'alert'));
assert(elements.some(e => e.type === 'a' && e.props.href === '/#prcost'));
assert(elements.some(e => e.type === 'a' && e.props.href === '/'));
assert(JSON.stringify(fallback).includes('test rendering failure'));
assert(elements.some(e => e.type === 'p'
  && Array.isArray(e.props.children)
  && e.props.children.join('').includes('/?range=30d#prcost')));
elements.find(e => e.type === 'button').props.onClick();
assert.equal(location.reloaded, true);
location.reloaded = false;
global.history = { replaceState(_state, _title, url) { this.url = url; } };
let prevented = false;
elements.find(e => e.type === 'a' && e.props.href === '/#prcost').props.onClick({
  button: 0, preventDefault() { prevented = true; },
  currentTarget: { getAttribute() { return '/#prcost'; } },
});
assert(prevented);
assert.equal(history.url, '/#prcost');
assert(location.reloaded, 'Clean-view links must reload even for same-document/hash navigation');
delete global.history;
delete global.location;
console.log('Dashboard error boundary: normal render, diagnostic fallback, clean-view links and reload passed.');
