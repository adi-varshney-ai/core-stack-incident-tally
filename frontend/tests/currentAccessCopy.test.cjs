const fs = require('fs');
const path = require('path');
const assert = require('assert');

const sourceRoot = path.resolve(__dirname, '../src');
function checkCopy(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) checkCopy(file);
    else if (/\.(tsx?|json)$/.test(entry.name)) {
      assert.doesNotMatch(fs.readFileSync(file, 'utf8'),
        /frontier_scenarios_workspace|scenario[- ]workspace|workspace (?:PRs|credential|coverage)/i,
        `${path.relative(sourceRoot, file)} must not advertise unsupported repositories`);
    }
  }
}
checkCopy(sourceRoot);

const app = fs.readFileSync(path.join(sourceRoot, 'App.tsx'), 'utf8');
assert.match(app, /<main>\s*<p[^>]*>Current access: ADP clusters for simulation data; core-stack only for GitHub PR metadata\.<\/p>/,
  'All tabs must share the current-access note');
const prCost = fs.readFileSync(path.join(sourceRoot, 'components/PrCostTab.tsx'), 'utf8');
assert.match(prCost, /repos\.filter\(\(repo\) => repo\.enabled\)\.map/,
  'The repository list must also hide disabled entries from older API responses');
assert.doesNotMatch(prCost, /excluded for now|GitHub repository registry/);
console.log('All pages describe only ADP cluster and core-stack access; disabled repositories stay hidden.');
