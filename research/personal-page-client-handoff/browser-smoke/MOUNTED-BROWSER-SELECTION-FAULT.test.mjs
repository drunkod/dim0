import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash, webcrypto } from 'node:crypto';
import { createContext, runInContext } from 'node:vm';
import { setImmediate } from 'node:timers/promises';

const file = process.env.MOUNTED_FIXTURE_HTML;
if (!file) throw Error('Set MOUNTED_FIXTURE_HTML to a built standalone lab HTML');
const html = await readFile(file, 'utf8');
const embedding = html.split('/* BEGIN EXACT SHIPPED PAGE BRIDGE */\n')[1].split('/* END EXACT SHIPPED PAGE BRIDGE */')[0];
assert.equal(createHash('sha256').update(embedding).digest('hex'),
  '3bd3b3bdc503801f5d3a9c3c74906f211a67728d8fe8941f57319fb883c83cea');
const inline = html.split('<script type="module">')[1].split('</script>')[0];
// Only the inline module's export marker is adapted for Node vm. The mount calls the real embedded bridge.
const run = inline.replace(/^export function createPageJazzClient/m, 'function createPageJazzClient');
const prefix = 'dim0-mounted-synthetic-a7166636-v1:';

async function mount() {
  const values = new Map(), nodes = new Map();
  const element = () => ({
    hidden: false, disabled: false, value: '', textContent: '', checked: false, children: [],
    append(...children) { this.children.push(...children); },
    replaceChildren(...children) { this.children = children; },
  });
  const $ = (id) => {
    if (!nodes.has(id)) nodes.set(id, element());
    return nodes.get(id);
  };
  $('board-select').value = 'cycling';
  $('viewer-select').value = 'A';
  const failure = { selection: false, preference: false };
  const ctx = createContext({
    AbortController, crypto: webcrypto, queueMicrotask, addEventListener() {},
    document: { getElementById: $, createElement: element, createTextNode: (text) => text },
    localStorage: {
      getItem: (key) => values.get(key) ?? null,
      removeItem: (key) => { values.delete(key); },
      setItem(key, value) {
        if ((key === prefix + 'last-view' && failure.selection) || (key.startsWith(prefix + '[') && failure.preference))
          throw new DOMException('Synthetic storage quota failure', 'QuotaExceededError');
        values.set(key, value);
      },
    },
  });
  ctx.DOMException = DOMException;
  runInContext(run, ctx, { filename: file });
  await setImmediate();
  assert.equal($('board-title').textContent, 'Canal Cycling Club');
  assert.match($('status').textContent, /Page ready/);
  return { $, failure, values, open: () => runInContext('openPage()', ctx) };
}

test('auxiliary last-view storage failure does not block the new binding or keep old draft', async () => {
  const { $, failure, values, open } = await mount();
  $('edit').onclick();
  $('hide-description').checked = true;
  assert.equal($('editor').hidden, false);
  failure.selection = true;
  $('board-select').value = 'guitar';
  const error = await open().then(() => null, (err) => err.name);
  assert.deepEqual({
    error, selectedBoard: $('board-select').value, renderedBoard: $('board-title').textContent,
    editorHidden: $('editor').hidden, status: $('status').textContent,
  }, { error: null, selectedBoard: 'guitar', renderedBoard: 'Studio Guitar Jam',
    editorHidden: true, status: 'Page ready · personal revision 0' });
  assert.match($('storage-mode').textContent, /could not be remembered/);
  assert.equal(values.get(prefix + 'last-view'), '{"board":"cycling","viewer":"A"}', 'does not claim the new selector was remembered');
  assert.equal([...values.keys()].filter((k) => k.startsWith(prefix + '[')).length, 0, 'switch does not save personal preferences');
});

test('preference storage failure still has no receipt or fake durable Save', async () => {
  const { $, failure, values } = await mount();
  $('edit').onclick();
  $('hide-description').checked = true;
  failure.preference = true;
  await $('editor').onsubmit({ preventDefault() {} });
  assert.match($('status').textContent, /Save not confirmed/);
  assert.match($('rules-summary').textContent, /Personal revision 0 · description shown/);
  assert.equal($('retry').hidden, false);
  assert.equal([...values.keys()].filter((k) => k.startsWith(prefix + '[')).length, 0);
});
