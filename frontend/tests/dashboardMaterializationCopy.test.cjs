const fs = require('fs');
const path = require('path');
const assert = require('assert');

const source = fs.readFileSync(path.resolve(__dirname, '../src/components/DashboardInfo.tsx'), 'utf8');
const section = source.match(/<h3>(Materialization strategy)<\/h3>\s*<p>([^<]+)<\/p>/);
assert.ok(section, 'Info dialog must include a dedicated materialization section');
assert.ok(`${section[1]} ${section[2]}`.length <= 300, 'Section including heading must be at most 300 characters');
console.log('Info materialization section stays within 300 characters, including its heading.');
