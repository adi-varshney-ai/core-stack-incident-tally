// Checks every explainer page in docs/explainers/pages the way the atlas's build.py does:
// frontmatter, links, paths, flow diagrams, widgets, and Markdown that leaked through unrendered.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const Module = require('module');
const ts = require('typescript');

const SRC = path.resolve(__dirname, '../src');
const REPO = path.resolve(__dirname, '../..');
const PAGES_DIR = path.join(REPO, 'docs/explainers/pages');

// Load a TypeScript module as CommonJS; relative imports of .ts files are compiled the same way.
const loaded = new Map();
function load(file) {
  if (loaded.has(file)) return loaded.get(file).exports;
  const m = new Module(file);
  loaded.set(file, m);
  m.filename = file;
  m.paths = Module._nodeModulePaths(path.dirname(file));
  m.require = (spec) => {
    if (!spec.startsWith('.')) return require(spec);
    const target = path.resolve(path.dirname(file), spec);
    if (target.endsWith('.js')) return require(target); // vendored ES modules (require(esm), node >= 22.12)
    return load(target.endsWith('.ts') ? target : `${target}.ts`);
  };
  const out = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  }).outputText;
  m._compile(out, file);
  return m.exports;
}
const { parsePage, renderMarkdown } = load(path.join(SRC, 'explainers/markdown.ts'));
const { parseFlow } = load(path.join(SRC, 'explainers/flow.ts'));

const PARTS = [...fs.readFileSync(path.join(SRC, 'explainers/content.ts'), 'utf8')
  .match(/PARTS = \[([^\]]*)\]/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
const WIDGETS = [...fs.readFileSync(path.join(SRC, 'explainers/widgets/index.ts'), 'utf8')
  .matchAll(/^\s*'([a-z0-9-]+)':/gm)].map((m) => m[1]);
assert(PARTS.length >= 3, 'PARTS not found in content.ts');
assert(WIDGETS.includes('wait-union'), 'widget registry not found');

const files = fs.readdirSync(PAGES_DIR).filter((f) => f.endsWith('.md')).sort();
assert(files.length >= 5, 'expected the explainer pages');
const pages = files.map((f) => parsePage(f, fs.readFileSync(path.join(PAGES_DIR, f), 'utf8')));
const ids = new Set([...pages.map((p) => p.meta.id), 'method']);
assert.equal(ids.size, pages.length + 1, 'duplicate page ids');
const titles = Object.fromEntries(pages.map((p) => [p.meta.id, p.meta.title]));

function checkPath(where, p) {
  const [file, anchor] = p.split('#');
  const abs = path.join(REPO, file);
  assert(fs.existsSync(abs), `${where}: ${file} does not exist`);
  if (anchor) {
    const m = /^L(\d+)(?:-L(\d+))?$/.exec(anchor);
    assert(m, `${where}: bad line anchor #${anchor}`);
    const lines = fs.readFileSync(abs, 'utf8').split('\n').length;
    assert(Number(m[2] || m[1]) <= lines, `${where}: #${anchor} is past the end of ${file} (${lines} lines)`);
  }
}

for (const { meta, body } of pages) {
  const where = `${meta.id}.md`;
  assert(PARTS.includes(meta.part), `${where}: part "${meta.part}" is not one of ${PARTS.join(', ')}`);
  assert(meta.tagline.length <= 120, `${where}: tagline longer than 120 characters`);
  assert(/^[0-9a-f]{12}$/.test(meta.verified_commit ?? ''), `${where}: verified_commit must be a 12-character sha`);
  assert(/^\d{4}-\d{2}-\d{2}$/.test(meta.updated ?? ''), `${where}: updated must be YYYY-MM-DD`);
  for (const id of meta.related ?? []) assert(ids.has(id), `${where}: related page "${id}" does not exist`);
  for (const f of meta.key_files ?? []) checkPath(`${where} key_files`, f.path);
  for (const m of body.matchAll(/\]\(src:([^)\s]+)\)/g)) checkPath(where, m[1]);

  const { html, state } = renderMarkdown(body, { titles, commit: meta.verified_commit });
  for (const m of html.matchAll(/href="#reference\/([a-z0-9-]+)/g)) assert(ids.has(m[1]), `${where}: link to unknown page "${m[1]}"`);
  for (const m of html.matchAll(/data-widget="([^"]+)"/g)) assert(WIDGETS.includes(m[1]), `${where}: unknown widget "${m[1]}"`);
  for (const src of state.flows) {
    const flow = parseFlow(src);
    assert(flow.nodes.length > 1, `${where}: empty flow diagram`);
    for (const n of flow.nodes) if (n.link) assert(ids.has(n.link), `${where}: flow node links to unknown page "${n.link}"`);
  }
  const text = html.replace(/<pre[\s\S]*?<\/pre>/g, '').replace(/<code>[\s\S]*?<\/code>/g, '');
  for (const leak of ['^[', '[[', ':::', '](src:', '**', '```', '\u27e6']) {
    assert(!text.includes(leak), `${where}: "${leak}" leaked into the rendered page`);
  }
  assert(!/href="src:/.test(html), `${where}: unresolved src: link`);
}

// The renderer itself: sidenotes, page links, src links and asides.
const sample = renderMarkdown('A^[note with `code`] [[pr-wait|wait]] [f](src:app.py#L1-L2)\n\n:::gotcha\nCareful.\n:::\n', { titles, commit: 'abc' }).html;
assert(sample.includes('class="sidenote"') && sample.includes('<code>code</code>'));
assert(sample.includes('href="#reference/pr-wait">wait</a>'));
assert(sample.includes('href="https://github.com/AppliedNeuron/sds-sim-runtime/blob/abc/app.py#L1-L2"'));
assert(sample.includes('<div class="aside gotcha"><p>Careful.</p>'));
console.log(`explainers: ${pages.length} pages ok`);
