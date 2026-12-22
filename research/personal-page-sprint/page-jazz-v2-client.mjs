/** Unmounted research bridge for the strict da8d6ae Jazz v2 example. The port owns routing and admission. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REQUEST_ID = /^[A-Za-z0-9_-]{1,128}$/;
const validRequestId = (id) => typeof id === 'string' && !/[^A-Za-z0-9_-]/.test(id) && REQUEST_ID.test(id);
const version = (n) => Number.isSafeInteger(n) && n >= 0 && n <= 2147483647;
const key = (v) => typeof v === 'string' && v.length > 0;
const record = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const exact = (v, keys) => record(v) && Reflect.ownKeys(v).length === keys.length && keys.every((k) => Object.hasOwn(v, k));
const ruleKeys = ['hideOptionalDescription', 'meetingPlace'];
const revoked = new Set(['PAGE_ADMISSION_ENDED', 'PAGE_MEMBERSHIP_CHANGED', 'PAGE_MEMBERSHIP_UNAVAILABLE', 'PAGE_SCOPE_MISMATCH']);
const rejected = new Set(['INVALID_PAGE_COMMAND', 'INVALID_PAGE_RULES', 'PAGE_VERSION_EXHAUSTED', 'PAGE_REQUEST_ID_CONFLICT']);
const errorCode = (error) => [error?.code, error?.message].find((v) => typeof v === 'string' && /^[A-Z0-9_]+$/.test(v)) ?? 'PAGE_TRANSPORT_UNAVAILABLE';
const rulesEqual = (a, b) => a.hideOptionalDescription === b.hideOptionalDescription && a.meetingPlace === b.meetingPlace;

function parseRules(rules) {
  if (!exact(rules, ruleKeys) || typeof rules.hideOptionalDescription !== 'boolean'
      || !['normal', 'first'].includes(rules.meetingPlace)) throw new Error('INVALID_PAGE_RULES');
  return Object.freeze({ hideOptionalDescription: rules.hideOptionalDescription, meetingPlace: rules.meetingPlace });
}
function parseSnapshot(snapshot) {
  if (!exact(snapshot, ['membershipEpoch', 'version', 'rules']) || typeof snapshot.membershipEpoch !== 'string'
      || (snapshot.membershipEpoch.length !== 36 || !UUID.test(snapshot.membershipEpoch)) || !version(snapshot.version)) throw new Error('INVALID_PAGE_SNAPSHOT');
  return Object.freeze({ membershipEpoch: snapshot.membershipEpoch, version: snapshot.version, rules: parseRules(snapshot.rules) });
}
function parseReceipt(value, command, changed) {
  if (!exact(value, ['membershipEpoch', 'requestId', 'version', 'changed']) || value.membershipEpoch !== command.membershipEpoch
      || value.requestId !== command.requestId || value.changed !== changed || !version(value.version)
      || value.version !== command.expectedVersion + Number(changed)) throw new Error('INVALID_PAGE_RECEIPT');
  return Object.freeze({ membershipEpoch: value.membershipEpoch, requestId: value.requestId, version: value.version, changed });
}
async function oneCallback(invoke, validate, missing) {
  let count = 0, value;
  await invoke((next) => {
    count++;
    if (count === 1) value = validate(next);
  });
  if (count !== 1 || !value) throw new Error(missing);
  return value;
}

export function createPageJazzClient({ openPort, onState = () => {} }) {
  let live = null, terminalError = null, terminalOutcome = null;
  const used = new Set();
  let editDrafts = new WeakSet();
  const owns = (lease, link) => live === lease && lease.link === link;
  function authorized(lease) {
    const link = lease?.link;
    if (live !== lease || !lease?.ready || !lease.snapshot || !link?.armed) return false;
    try {
      return link.port.canPersonalize() === true && owns(lease, link) && lease.ready;
    } catch { return false; }
  }
  function state() {
    let lease = live;
    let allowed = authorized(lease);
    if (live !== lease) { lease = live; allowed = false; }
    return Object.freeze({
      scope: lease?.scope ?? null, snapshot: lease?.snapshot ?? null,
      held: lease?.held?.command ?? null, receipt: lease?.receipt ?? null,
      status: lease?.phase ?? 'detached', error: lease?.error ?? terminalError, outcome: lease ? null : terminalOutcome,
      canSave: allowed && !lease.held,
      canRetry: allowed && lease.phase === 'unknown' && lease.held?.command.membershipEpoch === lease.epoch,
    });
  }
  function emit() {
    const current = state();
    try { onState(current); } catch { /* an observer cannot decide admission or write outcome */ }
    return current;
  }

  function stopLink(lease, forgetHistory = false) {
    if (!lease) return;
    const old = lease.link;
    lease.link = null;
    lease.readSeq++;
    lease.ready = false;
    lease.snapshot = null;
    if (forgetHistory) lease.lastRead = null;
    lease.receipt = null;
    lease.attempt = null;
    lease.phase = lease.held ? 'unknown' : 'unavailable';
    old?.abort.abort();
    try { old?.close?.(); } catch { /* local teardown cannot undo a write */ }
  }
  function retire(code = null) {
    const old = live;
    live = null;
    editDrafts = new WeakSet();
    terminalError = code;
    terminalOutcome = old?.held?.sent ? 'unknown' : null;
    stopLink(old, true);
    return emit();
  }
  function readFailed(lease, link, code) {
    if (!owns(lease, link)) return state();
    if (revoked.has(code)) return retire(code);
    lease.ready = false;
    if (!lease.held) lease.phase = 'unavailable';
    lease.error = code;
    return emit();
  }

  async function pull(lease, link) {
    if (!link?.armed || !owns(lease, link)) return state();
    const seq = ++lease.readSeq;
    const current = () => owns(lease, link) && seq === lease.readSeq;
    lease.ready = false;
    emit();
    if (!current()) return state();
    try {
      const expected = lease.epoch;
      const snapshot = await oneCallback((emitSnapshot) => link.port.readOwnPage(emitSnapshot, expected),
        parseSnapshot, 'INVALID_PAGE_SNAPSHOT');
      if (!current()) return state();
      if (expected !== undefined && snapshot.membershipEpoch !== expected) return retire('PAGE_MEMBERSHIP_CHANGED');
      if (snapshot.version < lease.minVersion || (lease.lastRead?.version === snapshot.version
          && !rulesEqual(lease.lastRead.rules, snapshot.rules))) return readFailed(lease, link, 'PAGE_OLDER_OR_INCONSISTENT_READ');
      lease.epoch = snapshot.membershipEpoch;
      lease.minVersion = snapshot.version;
      lease.lastRead = snapshot;
      lease.snapshot = snapshot;
      lease.ready = true;
      if (lease.phase === 'connecting' || lease.phase === 'unavailable') {
        lease.phase = 'ready';
        lease.error = null;
      }
    } catch (error) {
      return current() ? readFailed(lease, link, errorCode(error)) : state();
    }
    return emit();
  }

  async function reconnect() {
    const lease = live;
    if (!lease) return state();
    stopLink(lease);
    const link = { abort: new AbortController(), armed: false };
    lease.link = link;
    if (!lease.held) lease.phase = 'connecting';
    emit();
    if (!owns(lease, link)) return state();
    try {
      link.port = openPort(lease.scope);
      if (!owns(lease, link)) return state();
      const close = await link.port.watchOwnPage(link.abort.signal,
        (...args) => { if (!args.length && link.armed && owns(lease, link)) void pull(lease, link); },
        () => {
          if (!owns(lease, link)) return;
          stopLink(lease);
          lease.error = 'PAGE_WATCH_ENDED';
          emit();
        });
      if (typeof close !== 'function') throw new Error('INVALID_PAGE_WATCH');
      if (!owns(lease, link)) { close(); return state(); }
      link.close = close;
      link.armed = true;
    } catch (error) {
      if (!owns(lease, link)) return state();
      stopLink(lease);
      return readFailed(lease, null, errorCode(error));
    }
    // A wake during handshake may be redundant; the first read starts only after registration.
    return pull(lease, link);
  }

  function bind(scope) {
    if (scope === null) return Promise.resolve(retire());
    const old = live;
    live = null;
    editDrafts = new WeakSet();
    terminalError = null;
    terminalOutcome = null;
    stopLink(old, true);
    if (!exact(scope, ['accountId', 'boardId', 'pageId']) || ![scope.accountId, scope.boardId, scope.pageId].every(key))
      return Promise.resolve(retire('INVALID_PAGE_SCOPE'));
    live = { scope: Object.freeze({ accountId: scope.accountId, boardId: scope.boardId, pageId: scope.pageId }),
      link: null, readSeq: 0, minVersion: -1, lastRead: null, phase: 'connecting', error: null, ready: false };
    return reconnect();
  }

  async function submit(lease, draft) {
    const link = lease.link;
    const attempt = {};
    lease.attempt = attempt;
    lease.held = draft;
    lease.phase = 'saving';
    lease.error = null;
    lease.receipt = null;
    const current = () => owns(lease, link) && lease.attempt === attempt;
    emit();
    if (!current()) return state();
    const allowed = authorized(lease);
    if (!current()) return state();
    if (!allowed) {
      lease.attempt = null;
      lease.phase = draft.sent ? 'unknown' : 'rejected';
      if (!draft.sent) lease.held = null;
      lease.error = 'PAGE_WRITE_NOT_CURRENTLY_ADMITTED';
      return emit();
    }
    draft.sent = true;
    try {
      const receipt = await oneCallback((ack) => link.port.saveOwnPage(draft.command, ack),
        (value) => parseReceipt(value, draft.command, draft.changed), 'INVALID_PAGE_RECEIPT');
      if (!current()) return state();
      // A receipt confirms a revision, not view contents. Wait for an authoritative read at or above it.
      lease.minVersion = Math.max(lease.minVersion, receipt.version);
      lease.receipt = receipt;
      lease.held = null;
      lease.phase = 'confirmed';
      lease.error = null;
    } catch (error) {
      if (!current()) return state();
      const code = errorCode(error);
      if (revoked.has(code)) return retire(code); // May have committed; the retired context cannot confirm it.
      lease.error = code;
      if (code === 'PAGE_STALE_VERSION' || rejected.has(code)) {
        lease.held = null;
        lease.phase = code === 'PAGE_STALE_VERSION' ? 'stale' : 'rejected';
      } else {
        lease.phase = 'unknown'; // Includes role/transport/timeout/malformed or missing receipt.
      }
    }
    lease.attempt = null;
    return pull(lease, link);
  }

  function saveAgainst(lease, basis, edits, requestId, handle) {
    const { link, snapshot } = lease;
    const mayContinue = () => owns(lease, link) && lease.ready && lease.snapshot === snapshot
      && !lease.held && (!handle || editDrafts.has(handle));
    let full;
    try {
      const keys = record(edits) ? Reflect.ownKeys(edits) : [];
      if (!keys.length || keys.some((k) => !ruleKeys.includes(k))) throw new Error('INVALID_PAGE_RULES');
      if (!validRequestId(requestId) || used.has(requestId)) throw new Error('INVALID_OR_USED_REQUEST_ID');
      const fields = {};
      for (const k of keys) {
        const descriptor = Object.getOwnPropertyDescriptor(edits, k);
        if (!descriptor?.enumerable || !Object.hasOwn(descriptor, 'value')) throw new Error('INVALID_PAGE_RULES');
        fields[k] = descriptor.value;
      }
      full = parseRules({ ...basis.rules, ...fields });
    } catch (error) {
      if (!mayContinue()) return Promise.resolve(state());
      lease.phase = 'rejected';
      lease.error = errorCode(error);
      return Promise.resolve(emit());
    }
    if (!mayContinue() || used.has(requestId)) return Promise.resolve(state());
    used.add(requestId);
    if (handle) editDrafts.delete(handle);
    const command = Object.freeze({ membershipEpoch: basis.membershipEpoch, expectedVersion: basis.version, requestId, rules: full });
    return submit(lease, { command, changed: !rulesEqual(full, basis.rules) });
  }

  function save(edits, requestId) {
    const lease = live;
    if (!authorized(lease) || lease.held) return Promise.resolve(state());
    return saveAgainst(lease, lease.snapshot, edits, requestId);
  }

  function beginEdit() {
    const lease = live;
    if (!authorized(lease) || lease.held) return null;
    const { membershipEpoch, version, rules } = lease.snapshot;
    const draft = Object.freeze({ scope: lease.scope, membershipEpoch, expectedVersion: version, rules });
    editDrafts.add(draft);
    return draft;
  }

  function submitDraft(draft, edits, requestId) {
    const lease = live;
    if (!editDrafts.has(draft) || !authorized(lease) || lease.held || !editDrafts.has(draft))
      return Promise.resolve(state());
    const snapshot = lease.snapshot;
    if (snapshot.membershipEpoch !== draft.membershipEpoch || snapshot.version !== draft.expectedVersion
        || !rulesEqual(snapshot.rules, draft.rules)) {
      // The token remains an immutable edit basis for review, but cannot be submitted again.
      editDrafts.delete(draft);
      if (validRequestId(requestId)) used.add(requestId);
      lease.receipt = null;
      lease.phase = 'stale';
      lease.error = 'PAGE_EDIT_STALE';
      return Promise.resolve(emit());
    }
    const basis = { membershipEpoch: draft.membershipEpoch, version: draft.expectedVersion, rules: draft.rules };
    return saveAgainst(lease, basis, edits, requestId, draft);
  }

  function retry() {
    const lease = live;
    return state().canRetry ? submit(lease, lease.held) : Promise.resolve(state());
  }

  return Object.freeze({ bind, reconnect, refresh: () => live ? pull(live, live.link) : Promise.resolve(state()),
    save, beginEdit, submitDraft, retry, state });
}
