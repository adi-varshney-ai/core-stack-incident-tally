const fs = require('fs'), assert = require('assert/strict'), path = require('path');
const Module = require('module'), ts = require('typescript');
const file = path.resolve(__dirname, '../src/queue.ts');
const subject = new Module(file);
assert.ok(fs.existsSync(file), 'Queue view model is missing');
subject._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText, file);
const { totals, forecast, backlog, insightSlots, staleAt, pace, eta } = subject.exports;
const snapshot = '2026-12-16T05:05:00+00:00';
const log = { queue_name: 'log-sim', enqueued: 8, starting: 2, running: 2, stalled: 0, rate: 60, drain_s: 600, finish_s: 720 };
const object = { ...log, queue_name: 'object-sim', enqueued: 0, starting: 0, rate: 20, drain_s: 0, finish_s: 360 };
const zero = { ...log, queue_name: 'other', rate: 0, drain_s: null, finish_s: null };
const lanes = [log, object];
assert.equal(totals(lanes).finish_s, 720); // parallel queues finish at the slowest lane
assert.equal(totals(lanes).rate, 80);
assert.equal(totals([...lanes, zero]).finish_s, null);
assert.equal(totals([{ ...log, stalled: 1, finish_s: null }]).finish_s, null);
assert.equal(staleAt(snapshot, Date.parse('2026-12-16T05:21Z')), true);
assert.equal(staleAt(snapshot, Date.parse('2026-12-16T05:15Z')), false);
assert.equal(eta(Date.parse(snapshot), 120, Date.parse('2026-12-16T05:06Z')), '05:07:00');
assert.equal(eta(Date.parse(snapshot), 120, Date.parse('2026-12-16T05:08Z')), 'Due · recheck');
assert.equal(eta(Date.parse(snapshot), null, Date.parse(snapshot)), '—');
assert.equal(eta(Date.parse('2026-12-16T23:59:00Z'), 120, Date.parse(snapshot)), '12-17 00:01:00');
assert.equal(forecast(lanes, 300), 5);
assert.equal(forecast(lanes, 900), 0);
assert.equal(forecast([log, zero], 300), null);
const point = { taken_at: snapshot, queues: { 'log-sim': log, 'object-sim': object, other: zero } };
assert.deepEqual(backlog(point, null), [0, 10, 10]);
assert.deepEqual(backlog(point, 'other'), [0, 0, 10]);
assert.deepEqual(backlog(point, ''), [0, 0, 0]);
assert.equal(pace(zero, 80, 10), 'Keeping up');
assert.equal(pace({ ...zero, starting: 0, running: 0 }, 80, 10), 'Not moving');
assert.equal(pace({ ...log, enqueued: 100 }, 80, 10), 'At full pace');
const data = { start: '2026-12-15', end: '2026-12-17', hours: [
  { hour: '2026-12-15T00:00', n: 12, by_queue: { 'log-sim': 12 }, provisional: false },
  { hour: '2026-12-16T05:00', n: 4, by_queue: { 'object-sim': 4 }, provisional: true },
] };
// A lane seen only in queue observations still had zero exits in covered hours.
const { queueCapacity } = subject.exports;
const history = { ...data, summary: { hours: 1, peak_per_hour: 12, peak_hour: '2026-12-15T00:00', max_load_level: 10, max_load_hours: 1 },
  queue_capacity: { 'log-sim': { peak_per_hour: 12, peak_hour: '2026-12-15T00:00', max_load_level: 10, max_load_hours: 1 } } };
assert.equal(queueCapacity(history, 'old-idle').peak_per_hour, 0);
assert.equal(queueCapacity(history, 'old-idle').max_load_level, null);
assert.equal(queueCapacity({ ...history, summary: { hours: 0 } }, 'old-idle').peak_per_hour, null);
assert.equal(queueCapacity(null, 'old-idle').peak_per_hour, null);
assert.equal(queueCapacity(history, 'log-sim').peak_per_hour, 12);
assert.equal(queueCapacity(history, null).peak_hour, '2026-12-15T00:00');
const state = { '2026-12-15T00:00': { enqueued: 3, running_max: 4, queues: { 'log-sim': { enqueued: 3, running_max: 4 } } } };
const slots = insightSlots(data, state, null, Date.parse(snapshot));
assert.equal(slots.length, 30);
assert.equal(slots[0].count, 12);
assert.equal(slots[0].enqueued, 3);
assert.equal(slots[1].count, null);
assert.equal(slots[1].enqueued, null);
assert.equal(slots[29].partial, true);
const individual = insightSlots(data, state, 'object-sim', Date.parse(snapshot));
assert.equal(individual[0].count, 0);
assert.equal(individual[0].enqueued, 0);
assert.equal(individual[29].count, 4);
assert.equal(individual[29].enqueued, null);
const { peakRunning, queueNames, matches } = subject.exports;
const observed = { ...state, '2026-12-16T05:00': { enqueued: null, running_max: 100, queues: { 'log-sim': { running_max: 90 } } } };
assert.equal(peakRunning(data, observed, null), 4);
assert.equal(peakRunning(data, observed, 'log-sim'), 4);
assert.equal(peakRunning(data, { '2026-12-16T05:00': observed['2026-12-16T05:00'] }, null), null);
assert.equal(pace({ ...log, enqueued: 2000, rate: 0, running: 1 }, 1000, peakRunning(data, observed, 'log-sim')), 'Slower');
assert(queueNames({ snapshot: null, points: [], hourly: state }, { ...data, queue_capacity: {} }, null).includes('log-sim'));
assert.equal(matches({ requester: 'joann', name: 'planning', batch_id: 123 }, '', 'ann'), false);
assert.equal(matches({ requester: 'ann', name: 'planning', batch_id: 123 }, '', 'ann'), true);
assert.equal(matches({ requester: 'joann', name: 'planning', batch_id: 123 }, 'ann', null), true);
console.log('Queue: estimates, stale and partial samples, pace, queue and requester selection and gaps passed.');
