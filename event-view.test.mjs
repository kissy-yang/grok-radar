import assert from 'node:assert/strict';
import test from 'node:test';
import {eventMetrics, eventsInPeriod, matchesStatus, statusFor, timeBuckets, timeRange} from './event-view.mjs';

const observed = {origin: 'grok', id: 'run'};
const managed = {origin: 'workbench', id: 'task', observedId: 'run', targetKey: 'a', status: 'confirmed'};
const run = {agentKey: 'a', handoffId: 'task', status: 'waiting-input'};

test('pending metrics and the filter use the same live run, including waiting for input', () => {
  const byRun = new Map();
  for (const status of ['running', 'waiting-input', 'completion-unconfirmed', null]) {
    if (status) byRun.set('run', {...run, status});
    else byRun.clear();
    for (const row of [managed, observed]) {
      assert.equal(matchesStatus(row, 'waiting-input', byRun), status === 'waiting-input');
      assert.equal(eventMetrics([row], byRun).pending.length, ['running', 'waiting-input'].includes(status) ? 1 : 0);
    }
  }
  assert.equal(statusFor(observed, byRun), 'observed');
  assert.equal(statusFor(managed, byRun), 'confirmed');
});

test('unrelated targets, handoffs and imported IDs cannot inherit live status', () => {
  const byRun = new Map([['run', run]]);
  const rows = [{...managed, targetKey: 'b'}, {...managed, id: 'other'}, {...observed, origin: 'import'}];
  assert.deepEqual(eventMetrics(rows, byRun).pending, []);
  assert.equal(matchesStatus({status: 'handed-off'}, 'awaiting', byRun), true);
  assert.equal(matchesStatus({status: 'dispatching'}, 'awaiting', byRun), true);
});

test('periods include both endpoints and sparse charts share a single axis', () => {
  const now = Date.UTC(2026, 11, 14);
  const samples = [-25, -24, -21, -6, 0, 1].map(hours => ({at: new Date(now + hours * 3600000).toISOString()}));
  const rows = eventsInPeriod([...samples, {at: 'unknown'}], 1, now);
  assert.deepEqual(rows, samples.slice(1, 5));
  assert.deepEqual(timeBuckets(rows, timeRange(rows), 4), [2, 0, 0, 2]);
  assert.deepEqual(timeBuckets([rows[1]], timeRange(rows), 4), [1, 0, 0, 0]);
  assert.equal(timeRange([]), null);
  assert.deepEqual(timeBuckets([rows[0]], timeRange([rows[0]]), 2), [0, 1]);
});
