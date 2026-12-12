import assert from "node:assert/strict";
import { expect } from "@playwright/test";

// Defer disk I/O, not snapshots. Always attempt every diagnostic, but don't
// replace the original selection/keyboard failure with a secondary save error.
async function withEvidence(action) {
  const writes = [];
  let failed = false;
  try {
    return await action(write => writes.push(write));
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    const errors = [];
    for (const write of writes) {
      try { await write(); } catch (error) { errors.push(error); }
    }
    if (errors.length) {
      if (!failed) throw errors[0];
      console.warn("NESTED_SHEET_SELECTION_DIAGNOSTICS_WRITE_FAILED", errors.length);
    }
  }
}

// The first atom starts at 0. Its React decoration can lag the editor state.
// Only a leading gap needs a second key. Do not send it to a stale selection.
export async function selectLeadingReference(page, snapshot, options, record) {
  await page.keyboard.press("ArrowLeft");
  return withEvidence(async defer => {
    let current;
    defer(() => current && record(current));
    await expect.poll(async () => {
      current = await snapshot("ArrowLeft");
      const selection = current.tiptap?.selection;
      return current.focused && (
        (selection?.type === "node" && selection.anchor === 0) ||
        (selection?.type === "gapcursor" && selection.pos === 0)
      );
    }, options).toBe(true);
    if (current.tiptap.selection.type === "node") return "ArrowLeft-direct-node";
    await page.keyboard.press("ArrowRight");
    return "ArrowRight";
  });
}

// The ArrowLeft writes are also deferred until after Backspace. Even a
// direct selection can lose focus during I/O before the final node check.
export function removeLeadingReference({
  page, snapshot, options, parent, child, save, verifyClass, beforeBackspace,
}) {
  return withEvidence(async defer => {
    const key = await selectLeadingReference(page, snapshot, options, state => {
      defer(() => save("nested-sheet-reference-selection-arrow-left", { parent, child, ...state }));
      defer(() => save("diagnostics/nested-sheet-selection", {
        focused: state.focused, selection: state.tiptap?.selection, firstClass: state.dom[0]?.className,
      }));
    });
    await verifyClass();
    const selected = await snapshot(key);
    defer(() => save("nested-sheet-reference-selection-restored", { parent, child, ...selected }));
    assert.equal(selected.tiptap?.selection?.type, "node");
    assert.equal(selected.tiptap.selection.anchor, 0);
    assert.ok(selected.focused);
    beforeBackspace();
    await page.keyboard.press("Backspace");
  });
}
