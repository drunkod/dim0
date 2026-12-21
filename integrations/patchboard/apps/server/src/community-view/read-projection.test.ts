import { test } from "node:test";
import assert from "node:assert/strict";
import { projectParticipantView, type TrustedDecision } from "./read-projection.ts";

const scope = { accountId: "reader", boardId: "board", layerId: null, viewId: "view" };
const decision: TrustedDecision = { scope, allowed: [{ id: "n", fields: ["title"] }] };
const note = { id: "n", boardId: "board", kind: "node", payload: {
  id: "n", graphUid: "board", type: "note", parentId: null, style: { type: "text" },
  label: { markdown: "Meeting" }, content: { markdown: "withheld" }, updatedBy: "private",
}};
const read = [{ id: "n", fields: ["title", "text"] }] as const;
const snapshot = { scope, revision: 1, records: [note] };

test("intersects configured order with trusted fields, returning exact DTO", () => {
  assert.deepEqual(projectParticipantView(decision, snapshot, read), {
    viewId: "view", revision: 1, rows: [{ id: "n", fields: [{ name: "title", value: "Meeting" }] }],
  });
});
test("fails closed on absent grant and any scope mismatch", () => {
  assert.equal(projectParticipantView(null, snapshot, read), null);
  for (const key of ["accountId", "boardId", "layerId", "viewId"] as const) {
    assert.equal(projectParticipantView(decision, { ...snapshot, scope: { ...scope, [key]: "other" } }, read), null);
  }
  assert.equal(projectParticipantView(decision, { ...snapshot, revision: 0 }, read), null);
});
test("omits ungranted, cross-layer, nested, non-note, config and deleted records", () => {
  const records = [
    { ...note, deleted: true },
    { ...note, payload: { ...note.payload, graphUid: "other" } },
    { ...note, payload: { ...note.payload, parentId: "elsewhere" } },
    { ...note, payload: { ...note.payload, sheetParentId: null } },
    { ...note, payload: { ...note.payload, style: { type: "applet" } } },
    { ...note, payload: { ...note.payload, label: { markdown: "DIM0 Community Page" } } },
    { ...note, id: "unknown", payload: { ...note.payload, id: "unknown" } },
  ];
  for (const input of [records, []]) {
    assert.deepEqual(projectParticipantView(decision, { ...snapshot, records: input }, read)?.rows, []);
  }
});
test("rejects unknown fields and duplicate visible records", () => {
  const invalid = [{ id: "n", fields: ["raw"] }] as unknown as typeof read;
  assert.equal(projectParticipantView(decision, snapshot, invalid), null);
  const malformed = [{ id: "n", fields: "title" }] as unknown as typeof read;
  assert.equal(projectParticipantView(decision, snapshot, malformed), null);
  assert.equal(projectParticipantView(decision, { ...snapshot, records: [note, note] }, read), null);
});
