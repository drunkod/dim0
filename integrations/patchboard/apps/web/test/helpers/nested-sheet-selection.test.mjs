import assert from "node:assert/strict";
import test from "node:test";
import { selectLeadingReference } from "./nested-sheet-selection.mjs";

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
