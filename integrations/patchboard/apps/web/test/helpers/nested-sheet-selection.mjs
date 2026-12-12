import { expect } from "@playwright/test";

// The first atom starts at 0. Its React decoration can lag the editor state.
// Only a leading gap needs a second key. Do not send it to a stale selection.
export async function selectLeadingReference(page, snapshot, options, record) {
  await page.keyboard.press("ArrowLeft");
  let current;
  try {
    await expect.poll(async () => {
      current = await snapshot("ArrowLeft");
      const selection = current.tiptap?.selection;
      return current.focused && (
        (selection?.type === "node" && selection.anchor === 0) ||
        (selection?.type === "gapcursor" && selection.pos === 0)
      );
    }, options).toBe(true);
  } finally {
    if (current) await record(current);
  }
  if (current.tiptap.selection.type === "node") return "ArrowLeft-direct-node";
  await page.keyboard.press("ArrowRight");
  return "ArrowRight";
}
