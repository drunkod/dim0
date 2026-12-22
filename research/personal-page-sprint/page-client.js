const $ = (id) => document.getElementById(id);
let state;
let generation = 0;
let readState = 'checking';
let notice;
let savingPersonal = false;
let held;
let active;
let channel;
const requestDeadline = () => typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
  ? { signal: AbortSignal.timeout(6000) } : {};

function updateControls() {
  const draft = state && held;
  const ready = readState === 'ready';
  const page = $('page');
  const layout = $('layout');
  const append = $('append');
  page.hidden = !state;
  layout.hidden = !state?.canPersonalize;
  layout.disabled = !ready || !state?.canPersonalize || savingPersonal;
  layout.textContent = draft?.unknown ? 'Retry same save'
    : state?.preference.mode === 'reverse' ? 'Restore queue view' : 'Reverse my Page';
  append.hidden = state?.actor !== 'O';
  for (const control of Array.from(append.elements ?? [])) control.disabled = !ready || append.hidden;

  const version = ready && state ? 'Current Page layout version ' + state.preference.version + '.' : null;
  const readMessage = version ?? (readState === 'checking' ? 'Checking the current Page.' : 'Current Page unavailable.');
  if (readState === 'unauthorized') $('status').textContent = 'Choose a synthetic identity.';
  else if (draft?.unknown) {
    $('status').textContent = 'Save not confirmed. ' + readMessage + (version ? ' This read is not a save receipt.' : '');
  } else if (state && notice?.actor === state.actor) {
    $('status').textContent = notice.text + ' ' + readMessage;
  } else {
    $('status').textContent = ready && state
      ? 'Signed in as ' + state.actor + ' in the fixture; layout version ' + state.preference.version
      : readMessage;
  }
}

async function refresh() {
  const lease = active;
  if (!lease) return;
  const request = ++generation;
  const current = () => active === lease && request === generation;
  readState = 'checking';
  updateControls();
  try {
    const response = await fetch('/page', { cache: 'no-store', ...requestDeadline() });
    if (!current()) return;
    if (response.status === 401 || response.status === 403) {
      changeContext(null);
      return;
    }
    if (!response.ok) throw new Error('Page unavailable');
    const next = await response.json();
    if (!current()) return;
    if (typeof next?.actor === 'string' && lease.account !== null && next.actor !== lease.account) {
      changeContext(null);
      return;
    }
    if (!validKey(next?.actor) || typeof next.canPersonalize !== 'boolean'
        || !['queue', 'reverse'].includes(next.preference?.mode)
        || !Number.isSafeInteger(next.preference?.version) || next.preference.version < 0
        || !Array.isArray(next.shared) || typeof next.applet?.title !== 'string'
        || (state?.actor === next.actor && next.preference.version < state.preference.version))
      throw new Error('Invalid or older Page');
    const items = next.preference.mode === 'reverse' ? next.shared.toReversed() : next.shared;
    const rows = items.map((item) => {
      const node = document.createElement('li');
      node.textContent = item.listOrder + '. ' + item.title;
      return node;
    });
    lease.account ??= next.actor; // Fixed-page standalone fixture binds its first authorized actor.
    state = next;
    readState = 'ready';
    $('applet').textContent = next.applet.title;
    $('queue').replaceChildren(...rows);
  } catch {
    // Network/5xx/invalid reads cannot replace the last authoritative projection or grant write access.
    if (current()) readState = 'unavailable';
  } finally {
    if (current()) updateControls();
  }
}

const send = (route, data) => fetch(route, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(data), ...requestDeadline(),
});
function exactReceipt(receipt, request) {
  return receipt?.requestId === request.requestId && receipt.mode === request.mode
    && receipt.version === request.version + 1;
}

$('layout').onclick = async () => {
  if (savingPersonal || readState !== 'ready' || !state?.canPersonalize) return;
  const lease = active;
  const { actor, preference: { mode, version } } = state;
  const draft = held ?? {
    input: { mode: mode === 'queue' ? 'reverse' : 'queue', version, requestId: crypto.randomUUID() },
    unknown: false,
  };
  held = draft;
  savingPersonal = true;
  notice = null;
  updateControls();
  try {
    const response = await send('/page', draft.input);
    if (active !== lease) return;
    if (response.status >= 500) {
      draft.unknown = true;
    } else {
      const value = await response.json();
      if (active !== lease) return;
      if (response.ok && exactReceipt(value, draft.input)) {
        held = undefined;
        notice = { actor, text: 'Save confirmed.' };
      } else if (response.status === 409 && value?.error === 'personal version conflict') {
        held = undefined;
        notice = { actor, text: 'Not saved: personal version conflict. Review the current Page before saving again.' };
      } else if (!draft.unknown && response.status >= 400) {
        held = undefined;
        notice = { actor, text: 'Not saved: ' + (value?.error || 'request rejected') + '.' };
      } else {
        draft.unknown = true;
      }
    }
  } catch {
    if (active !== lease) return;
    draft.unknown = true;
  }
  // An authoritative read is an observation, never a successful receipt or an instruction to rebase.
  try { await refresh(); }
  finally {
    if (active === lease) {
      savingPersonal = false;
      updateControls();
    }
  }
};

$('append').onsubmit = async (event) => {
  event.preventDefault();
  if (readState !== 'ready' || state?.actor !== 'O') return;
  const lease = active;
  const form = event.currentTarget;
  try {
    const response = await send('/shared', { title: new FormData(form).get('title') });
    if (active !== lease) return;
    if (response.ok) form.reset();
    else notice = { actor: 'O', text: response.status < 500 ? 'Shared item not saved.' : 'Shared save not confirmed.' };
  } catch {
    if (active !== lease) return;
    notice = { actor: 'O', text: 'Shared save not confirmed.' };
  }
  await refresh();
};

function validKey(value) { return typeof value === 'string' && value.length > 0; }

function changeContext(candidate, standalone = false) {
  const { account, board, page } = candidate ?? {};
  const next = validKey(board) && validKey(page) && (validKey(account) || (standalone && account === null))
    ? { account, board, page } : null;
  if (active && next && account === active.account && board === active.board && page === active.page) return;

  // Retire the object identity even when a later lease has the very same scope tuple.
  ++generation;
  const old = channel;
  channel = undefined;
  active = next;
  state = undefined;
  held = undefined;
  notice = undefined;
  savingPersonal = false;
  readState = next ? 'checking' : 'unauthorized';
  $('queue').replaceChildren();
  $('applet').textContent = '';
  updateControls();
  old?.close();
  if (!next) return;

  // This is a local fixture lease only; host/transport owns routing and real admission.
  const source = new EventSource('/events');
  channel = source;
  const current = () => active === next && channel === source;
  const read = () => { if (current()) void refresh(); };
  source.onopen = read;
  source.onerror = () => {
    if (!current()) return;
    ++generation; // A read begun before this disconnect cannot re-enable writes.
    readState = 'unavailable';
    updateControls();
  };
  for (const name of ['personal', 'shared']) source.addEventListener(name, read);
  read();
}

const host = globalThis.dim0FixtureContext;
if (host === undefined) {
  changeContext({ account: null, board: 'fixture-board', page: 'personal-page' }, true);
} else {
  try {
    changeContext(host.current());
    host.subscribe((scope) => changeContext(scope));
  } catch { changeContext(null); }
}
