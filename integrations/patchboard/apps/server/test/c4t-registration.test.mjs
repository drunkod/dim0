// Registration checks only; these do not simulate an approval adapter.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const contract = new URL('./c4t-two-stage-approval-contract.mjs', import.meta.url);
const standalone = fileURLToPath(new URL('./c4t-two-stage-approval-contract.test.mjs', import.meta.url));

function run(...args) {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const result = spawnSync(process.execPath, ['--test-reporter=tap', ...args], { encoding: 'utf8', env });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  return result.stdout;
}

test('standalone registers exactly eight explicitly skipped cases', () => {
  const output = run('--test', standalone);
  assert.equal((output.match(/# SKIP supported harness not supplied/g) || []).length, 8);
  assert.match(output, /# tests 8\b/);
  assert.match(output, /# pass 0\b/);
  assert.match(output, /# skipped 8\b/);
});

test('import alone registers no cases; explicit registration adds exactly eight', () => {
  const url = JSON.stringify(contract.href);
  const imported = run('--input-type=module', '-e', `await import(${url})`);
  assert.equal(imported, '');
  const registered = run('--input-type=module', '-e', `const m = await import(${url}); m.registerC4TContract(undefined)`);
  assert.equal((registered.match(/# SKIP supported harness not supplied/g) || []).length, 8);
  assert.match(registered, /# tests 8\b/);
  assert.match(registered, /# skipped 8\b/);
});
