import assert from "node:assert/strict";
import test from "node:test";
import { removeLeadingReference, selectLeadingReference } from "./nested-sheet-selection.mjs";

const node = { type: "node", anchor: 0 };
const gap = { type: "gapcursor", pos: 0 };
const paragraph = { type: "text", anchor: 2, head: 2 };

for (const [label, states, expected] of [
  ["direct selection before React paints", [node], ["ArrowLeft"]],
  ["stale paragraph before direct selection", [paragraph, node], ["ArrowLeft"]],
  ["leading gap", [gap], ["ArrowLeft", "ArrowRight"]],
  ["unrelated node", [{ type: "node", anchor: 3 }, node], ["ArrowLeft"]],
  ["unrelated gap", [{ type: "gapcursor", pos: 3 }, node], ["ArrowLeft"]],
  ["unfocused gap", [gap, node], ["ArrowLeft"]],
]) {
  test(label, async () => {
    const keys = [];
    let index = 0;
    const page = { keyboard: { press: async key => keys.push(key) } };
    const snapshot = async () => ({
      focused: label !== "unfocused gap" || index > 0,
      tiptap: { selection: states[index++] },
      dom: [{ className: "react-renderer node-subpage" }],
    });
    let recorded;
    await selectLeadingReference(page, snapshot, { timeout: 3000 }, async state => {
      recorded = state.tiptap.selection;
    });
    assert.deepEqual(keys, expected);
    assert.deepEqual(recorded, states.at(-1));
  });
}

const left = "nested-sheet-reference-selection-arrow-left";
const diagnostic = "diagnostics/nested-sheet-selection";
const restored = "nested-sheet-reference-selection-restored";

function exercise({ first = node, final = node, blur = false, failAt, failSave } = {}) {
  const events = [], records = [];
  let focused = true;
  const step = name => {
    events.push(name);
    if (name === failAt) throw new Error("failed " + name);
  };
  const action = removeLeadingReference({
    page: { keyboard: { press: async key => {
      assert.ok(focused, "key sent after focus loss: " + key);
      step(key);
    } } },
    snapshot: async label => ({
      label, focused, tiptap: { selection: label === "ArrowLeft" ? first : final },
      dom: [{ className: "node-subpage" }],
    }),
    options: { timeout: 1000 }, parent: "P", child: "C",
    verifyClass: async () => {
      step("verify class");
      await Promise.resolve();
      if (blur) focused = false;
    },
    beforeBackspace: () => step("delete"),
    save: async (name, value) => {
      step(name);
      records.push([name, value]);
      // A slow diagnostics sink permits a focus change before the next key.
      await new Promise(resolve => setImmediate(resolve));
      focused = false;
      if (name === failSave) throw new Error("save failed " + name);
    },
  });
  return { action, events, records };
}

for (const [label, first, keys, selectedLabel] of [
  ["direct", node, ["ArrowLeft"], "ArrowLeft-direct-node"],
  ["gap", gap, ["ArrowLeft", "ArrowRight"], "ArrowRight"],
]) {
  test(label + ": defer all writes through class check and Backspace", async () => {
    const { action, events, records } = exercise({ first });
    await action;
    assert.deepEqual(events, [...keys, "verify class", "delete", "Backspace", left, diagnostic, restored]);
    assert.deepEqual(records[1][1], { focused: true, selection: first, firstClass: "node-subpage" });
    assert.equal(records[0][1].label, "ArrowLeft");
    assert.deepEqual(records[2][1], {
      parent: "P", child: "C", label: selectedLabel, focused: true,
      tiptap: { selection: node }, dom: [{ className: "node-subpage" }],
    });
  });
}

for (const [label, options] of [
  ["focus loss during class check", { blur: true }],
  ["stale paragraph after gap", { first: gap, final: paragraph }],
  ["different anchor", { final: { type: "node", anchor: 2 } }],
  ["missing selection", { final: null }],
]) {
  test(label + ": keep both snapshots without deleting", async () => {
    const { action, events, records } = exercise(options);
    await assert.rejects(action, { code: "ERR_ASSERTION" });
    assert.equal(events.includes("delete"), false);
    assert.equal(events.includes("Backspace"), false);
    assert.deepEqual(records.map(([name]) => name), [left, diagnostic, restored]);
    assert.equal(records[2][1].focused, !options.blur);
  });
}

for (const failAt of ["ArrowRight", "verify class", "Backspace"]) {
  test(failAt + ": preserve the primary failure if the first save fails", async () => {
    const { action, events, records } = exercise({ first: gap, failAt, failSave: left });
    await assert.rejects(action, { message: "failed " + failAt });
    assert.equal(events.includes("Backspace"), failAt === "Backspace");
    assert.deepEqual(records.map(([name]) => name),
      failAt === "Backspace" ? [left, diagnostic, restored] : [left, diagnostic]);
  });
}

test("a successful key still requires all three evidence writes", async () => {
  const { action, events } = exercise({ failSave: left });
  await assert.rejects(action, { message: "save failed " + left });
  assert.deepEqual(events.slice(-4), ["Backspace", left, diagnostic, restored]);
});

test("a stale paragraph at the deadline never falls back to another key", async () => {
  const { action, events, records } = exercise({ first: paragraph, failSave: left });
  await assert.rejects(action, error =>
    /expect|timeout/i.test(String(error)) && !String(error).includes("save failed"));
  assert.deepEqual(events, ["ArrowLeft", left, diagnostic]);
  assert.equal(records[1][1].selection, paragraph);
});
