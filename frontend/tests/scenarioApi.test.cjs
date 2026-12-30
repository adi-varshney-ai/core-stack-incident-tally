const fs = require('fs'), path = require('path'), assert = require('assert');
const Module = require('module'), ts = require('typescript');
function load(name, imports = {}) {
  const file = path.resolve(__dirname, '../src/' + name + '.ts');
  const subject = new Module(file);
  subject.paths = Module._nodeModulePaths(path.dirname(file));
  const original = subject.require.bind(subject);
  subject.require = name => imports[name] ?? original(name);
  subject._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText, file);
  return subject.exports;
}
const api = load('api');
const { fetchScenarios, fetchScenarioTimeline, scenarioQuery } = load('scenarioApi', { './api': api });
const payload = { coverage: {}, summary: {}, thresholds: {}, scope: {},
  most_failing: [], most_erroring: [], consistent: [], slowest: [] };
(async () => {
  const original = global.fetch, signal = new AbortController().signal;
  try {
    const query = new URLSearchParams(scenarioQuery({ start: '2026-11-20', end: '2026-11-21',
      clusters: ['frontier_oci'], kinds: [], scenarioTag: 'merge + /日本&tag=exact' }));
    assert.equal(query.get('scenario_tag'), 'merge + /日本&tag=exact');
    assert.equal(query.get('kinds'), '');
    assert.equal(query.get('program'), null); // 'all' is the server default, as in prCostQuery
    assert.equal(new URLSearchParams(scenarioQuery({ start: 'a', end: 'b', clusters: [], kinds: ['pr'], program: 'trucking' })).get('program'), 'trucking');
    global.fetch = async (url, options) => {
      assert.equal(url, '/api/scenarios?start=2026-11-20&min_runs=5');
      assert.equal(options.signal, signal);
      return new Response(JSON.stringify(payload), { status: 200 });
    };
    assert.deepEqual(await fetchScenarios('start=2026-11-20&min_runs=5', signal), payload);
    global.fetch = async () => new Response('<html>sign in</html>', { status: 200 });
    await assert.rejects(fetchScenarios('', signal), /not returned as JSON/);
    global.fetch = async () => new Response(JSON.stringify({ error: 'access denied' }), { status: 403 });
    await assert.rejects(fetchScenarios('', signal), /access denied/);
    for (const bad of [null, {}, { ...payload, most_failing: undefined }]) {
      global.fetch = async () => new Response(JSON.stringify(bad), { status: 200 });
      await assert.rejects(fetchScenarios('', signal), /response is incomplete/);
    }
    const aborted = Object.assign(new Error('cancelled'), { name: 'AbortError' });
    global.fetch = async () => { throw aborted; };
    await assert.rejects(fetchScenarios('', signal), e => e === aborted);
    const timelineQuery = 'scenario_ref=abc&request_types=COMMIT_TEST';
    const timeline = { series: [], coverage: {} };
    global.fetch = async (url, options) => {
      assert.equal(url, '/api/scenarios/timeline?' + timelineQuery);
      assert.equal(options.signal, signal);
      return new Response(JSON.stringify(timeline), { status: 200 });
    };
    assert.deepEqual(await fetchScenarioTimeline(timelineQuery, signal), timeline);
    global.fetch = async () => new Response(JSON.stringify({ error: 'no observations' }), { status: 404 });
    await assert.rejects(fetchScenarioTimeline('', signal), /no observations/);
    global.fetch = async () => new Response('<html>', { status: 200 });
    await assert.rejects(fetchScenarioTimeline('', signal), /not returned as JSON/);
    global.fetch = async () => new Response('{}', { status: 200 });
    await assert.rejects(fetchScenarioTimeline('', signal), /incomplete/);
    global.fetch = async () => { throw aborted; };
    await assert.rejects(fetchScenarioTimeline('', signal), e => e === aborted);
  } finally { global.fetch = original; }
  console.log('Scenario API: selection query, abort signal, valid data, auth/HTML/error/incomplete responses passed.');
})().catch(e => { console.error(e); process.exitCode = 1; });
