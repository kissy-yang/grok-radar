import {createEventStore} from './event-store.mjs';
import {tr} from './i18n.mjs';

function sessionFor(key) {
  return {key, store: createEventStore(), ready: false, loading: null, tail: Promise.resolve(), unsaved: new Map()};
}

export function createLedgerSession(request, defaultBindings = () => ({})) {
  let current = sessionFor(null);
  let revision = 0;

  function selectAccount(key) {
    if (key === current.key) return false;
    current = sessionFor(key);
    revision++;
    return true;
  }

  async function persist(session, candidate) {
    const saved = await request({op: 'save', accountKey: session.key, data: candidate.serialize()});
    if (!saved?.ok) throw new Error(saved?.error || tr('本机事件账本保存失败。', 'Could not save the local event ledger.'));
  }

  async function restore(session) {
    const state = await request({op: 'load', accountKey: session.key});
    if (session !== current) return false;
    if (!state?.ok) throw new Error(state?.error || tr('读取本机事件账本失败。', 'Could not read the local event ledger.'));
    const candidate = createEventStore(state.data);
    if (!candidate.hasBindings()) {
      const bindings = defaultBindings();
      if (Object.keys(bindings).length) {
        candidate.setBindings(bindings);
        await persist(session, candidate);
        if (session !== current) return false;
      }
    }
    session.store = candidate;
    session.ready = true;
    return true;
  }

  function load() {
    const session = current;
    if (!session.key || session.ready) return Promise.resolve(session.ready);
    session.loading ??= restore(session).finally(() => { session.loading = null; });
    return session.loading;
  }

  function edit(update, save = persist) {
    const session = current;
    if (!session.ready) return Promise.reject(new Error(tr('请等事件账本加载完成。', 'Wait for the event ledger to load.')));
    function checkSession() {
      if (session !== current) {
        throw new Error(tr('Grok Bot 连接已变化，请重新打开事件。', 'The Grok Bot connection changed. Reopen the event.'));
      }
    }
    const result = session.tail.then(async () => {
      checkSession();
      const candidate = session.store.fork();
      const changed = update(candidate);
      if (changed === false) return false;
      await save(session, candidate);
      checkSession();
      session.store = candidate;
      return changed;
    });
    // A failed operation rejects its caller, without poisoning the next edit.
    session.tail = result.catch(() => {});
    return result;
  }

  // Only replay a local write. The client has already been contacted.
  function recordHandoff(id, receipt) {
    const receivedAt = Date.now();
    const apply = store => receipt?.uncertain || typeof receipt?.ok !== 'boolean'
      ? store.markUncertain(id)
      : store.complete(id, receipt, receivedAt);
    return edit(apply, async (session, candidate) => {
      try {
        await persist(session, candidate);
        return;
      } catch (failure) {
        if (session !== current) throw failure;
      }
      try {
        await persist(session, candidate);
      } catch (failure) {
        session.unsaved.set(id, apply);
        throw new Error(tr('交接结果未能保存。请点「刷新」重试保存，无需重新交接。',
          'Could not save the handoff result. Click Refresh to retry saving it without sending again.'), {cause: failure});
      }
    });
  }

  function retryHandoffs() {
    if (!current.unsaved.size) return Promise.resolve(false);
    return edit(store => {
      if (!current.unsaved.size) return false;
      for (const apply of current.unsaved.values()) apply(store);
      return true;
    }, async (session, candidate) => {
      await persist(session, candidate);
      session.unsaved.clear();
    });
  }

  return {
    selectAccount, load, edit, recordHandoff, retryHandoffs,
    get revision() { return revision; },
    get ready() { return current.ready; },
    get loading() { return !!current.loading; },
    get account() { return current.key; },
    events: () => current.store.events(),
    getBindings: () => current.store.getBindings(),
  };
}
