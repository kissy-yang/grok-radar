import assert from 'node:assert/strict';
import test from 'node:test';
import {createLedgerSession} from './ledger-session.mjs';

const ledgerData = key => JSON.stringify({version: 1, events: [], bindings: {WRITER: key}});

test('a manual retry recovers a failed load and joins the in-flight read', async () => {
  let reads = 0;
  const ledger = createLedgerSession(async () => {
    reads++;
    if (reads === 1) return {ok: false, error: 'read failed'};
    return {ok: true, data: ledgerData('restored')};
  });
  ledger.selectAccount('a');
  await assert.rejects(ledger.load(), /read failed/);
  assert.equal(ledger.ready, false);
  await assert.rejects(ledger.edit(store => store.setBindings({WRITER: 'too-early'})));
  await Promise.all([ledger.load(), ledger.load()]);
  assert.equal(reads, 2);
  assert.equal(ledger.ready, true);
  assert.deepEqual(ledger.getBindings(), {WRITER: 'restored'});
});

test('a delayed load cannot revive a previous session, even after switching back', async () => {
  let finish;
  const slowRead = new Promise(resolve => { finish = resolve; });
  let reads = 0;
  const ledger = createLedgerSession(() => ++reads === 1 ? slowRead : {ok: true, data: ledgerData('new')});
  ledger.selectAccount('a');
  const earlier = ledger.load();
  ledger.selectAccount('b');
  ledger.selectAccount('a');
  await ledger.load();
  finish({ok: true, data: ledgerData('old')});
  assert.equal(await earlier, false);
  assert.deepEqual(ledger.getBindings(), {WRITER: 'new'});
});

test('failed default binding persistence leaves the ledger unavailable until retry', async () => {
  let saves = 0;
  const ledger = createLedgerSession(async ({op}) => {
    if (op === 'load') return {ok: true, data: null};
    return {ok: ++saves > 1};
  }, () => ({TRIAGE: 'local'}));
  ledger.selectAccount('a');
  await assert.rejects(ledger.load());
  assert.equal(ledger.ready, false);
  assert.deepEqual(ledger.getBindings(), {});
  await ledger.load();
  assert.deepEqual(ledger.getBindings(), {TRIAGE: 'local'});
});

test('edits are serialized, failed writes stay invisible and the queue recovers', async () => {
  const changes = [];
  const ledger = createLedgerSession(async ({op, data}) => {
    if (op === 'load') return {ok: true, data: null};
    changes.push(JSON.parse(data).bindings.WRITER);
    return {ok: changes.length !== 2};
  });
  ledger.selectAccount('a');
  await ledger.load();
  const first = ledger.edit(store => store.setBindings({WRITER: 'one'}));
  const failed = ledger.edit(store => store.setBindings({WRITER: 'two'}));
  await first;
  await assert.rejects(failed);
  assert.equal(ledger.getBindings().WRITER, 'one');
  await ledger.edit(store => store.setBindings({WRITER: 'three'}));
  assert.deepEqual(changes, ['one', 'two', 'three']);
  assert.equal(ledger.getBindings().WRITER, 'three');
});

test('an old save and queued edit cannot affect the next account', async () => {
  let finish;
  const writing = new Promise(resolve => { finish = resolve; });
  const writes = [];
  const ledger = createLedgerSession(({op, accountKey}) => {
    if (op === 'load') return {ok: true, data: ledgerData(accountKey)};
    writes.push(accountKey);
    return writing;
  });
  ledger.selectAccount('a');
  await ledger.load();
  const save = ledger.edit(store => store.setBindings({WRITER: 'old'}));
  const queued = ledger.edit(store => store.setBindings({WRITER: 'pending'}));
  await Promise.resolve();
  ledger.selectAccount('b');
  await ledger.load();
  finish({ok: true});
  await Promise.all([assert.rejects(save), assert.rejects(queued)]);
  assert.deepEqual(writes, ['a']);
  assert.equal(ledger.getBindings().WRITER, 'b');
});

async function reservedEvent(failures) {
  const attempts = [];
  const ledger = createLedgerSession(async ({op, data}) => {
    if (op === 'load') return {ok: true, data: null};
    if (JSON.parse(data).events[0].status === 'dispatching') return {ok: true};
    attempts.push(data);
    return {ok: attempts.length > failures};
  });
  ledger.selectAccount('a');
  await ledger.load();
  const event = await ledger.edit(store => {
    const row = store.add('pr-opened', {title: 'Review'});
    return store.reserve(row.id, {targetKey: 'bot', targetName: 'Reviewer'});
  });
  return {ledger, event, attempts};
}

test('a single local retry saves an identical handoff outcome', async () => {
  for (const [receipt, status] of [[{ok: false}, 'draft'], [{ok: true}, 'handed-off'], [{uncertain: true}, 'handed-off']]) {
    const {ledger, event, attempts} = await reservedEvent(1);
    await ledger.recordHandoff(event.id, receipt);
    assert.equal(ledger.events()[0].status, status);
    assert.equal(attempts.length, 2);
    assert.equal(attempts[0], attempts[1]);
    assert.equal(await ledger.retryHandoffs(), false);
  }
});

test('a later refresh can save an outcome without overwriting newer edits', async () => {
  const {ledger, event, attempts} = await reservedEvent(2);
  await assert.rejects(ledger.recordHandoff(event.id, {ok: false}));
  assert.equal(attempts.length, 2);
  assert.equal(ledger.events()[0].status, 'dispatching');
  await ledger.edit(store => store.setBindings({REVIEWER: 'new'}));
  assert.equal(await ledger.retryHandoffs(), true);
  assert.equal(ledger.events()[0].status, 'draft');
  assert.equal(ledger.getBindings().REVIEWER, 'new');
  assert.equal(await ledger.retryHandoffs(), false);
  assert.equal(attempts.length, 3);
});

test('unrecorded handoff results stay in the session that issued them', async () => {
  const {ledger, event, attempts} = await reservedEvent(2);
  await assert.rejects(ledger.recordHandoff(event.id, {ok: true}));
  ledger.selectAccount('b');
  await ledger.load();
  assert.equal(await ledger.retryHandoffs(), false);
  assert.equal(attempts.length, 2);
  assert.deepEqual(ledger.events(), []);
});

test('a new account cancels the automatic retry of an in-flight save', async () => {
  const {ledger, event, attempts} = await reservedEvent(1);
  const result = ledger.recordHandoff(event.id, {ok: false});
  await Promise.resolve();
  assert.equal(attempts.length, 1);
  ledger.selectAccount('b');
  await ledger.load();
  await assert.rejects(result);
  assert.equal(attempts.length, 1);
  assert.equal(await ledger.retryHandoffs(), false);
});

test('a late local retry cannot undo a matching mirror confirmation', async () => {
  const {ledger, event} = await reservedEvent(2);
  await assert.rejects(ledger.recordHandoff(event.id, {ok: false}));
  const receipt = {id: 'mirror', agentKey: 'bot', handoffId: event.id, at: event.reservedAt};
  assert.equal(await ledger.edit(store => store.reconcile([receipt])), true);
  await ledger.retryHandoffs();
  assert.equal(ledger.events()[0].status, 'confirmed');
  assert.equal(ledger.events()[0].observedId, receipt.id);
});

test('manual retry preserves when the client opened, including a delayed refresh', async t => {
  const openedAt = Date.now();
  let now = openedAt;
  t.mock.method(Date, 'now', () => now);
  const {ledger, event, attempts} = await reservedEvent(2);
  await assert.rejects(ledger.recordHandoff(event.id, {ok: true}));
  now += 60000;
  await ledger.retryHandoffs();
  assert.equal(ledger.events()[0].openedAt, new Date(openedAt).toISOString());
  assert.equal(attempts[2], attempts[0]);
});
