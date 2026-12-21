import assert from "node:assert/strict";
import { test } from "node:test";
import { projectPrivateChronicle } from "./chronicle-route.ts";

type Snapshot = Parameters<typeof projectPrivateChronicle>[0];
type Row = Snapshot["entities"][number];
const board = "private-board", layer = "target-layer", other = "other-layer";
const frameId = "76483257-07ce-4b13-95cf-b8bc24ed0647";
const scope = { accountId: "current-member", boardId: board, layerId: layer };
const orderText = "Фаза: planned\nНачало: 2027-01-15T10:00:00+05:00\nАнонс";
const configText = JSON.stringify({ template: "chronicle", frameId, timeZone: "Asia/Yekaterinburg" });
function row(id: string, type: string, title: string, text: string, x: number, y: number, parentId = layer): Row {
  return { id, boardId: board, kind: "node", version: 3, updatedBy: "raw-author",
    payload: { id, graphUid: board, type: "note", parentId, style: { type },
      label: { markdown: title }, content: { markdown: text },
      properties: { nodePosition: { position: { x, y } },
        nodeSize: { size: { width: type === "slide" ? 800 : 100, height: type === "slide" ? 400 : 100 } } },
      rawExtension: "raw-extension" } };
}
const config = row("cfg", "text", "DIM0 Community Page", configText, 50, 50);
const frame = row(frameId, "slide", "Сцена", "raw-frame-text", 0, 0);
const ordinary = row("event", "rectangle", "Ира", orderText, 25, 30);
function snapshot(entities: Row[], patch: Partial<Snapshot> = {}): Snapshot {
  return { board_id: board, role: "viewer", visibility: "private", visibility_version: 1,
    title: "Test board", public_read: false, entities, ...patch };
}
const denied = { status: 403, body: { error: "CHRONICLE_ACCESS_DENIED" } };
const missing = { status: 404, body: { error: "CHRONICLE_UNAVAILABLE" } };

test("only fields of in-frame ordinary records in the authorized layer are returned", () => {
  const values = [config, frame, ordinary,
    row("outside", "rectangle", "out-of-frame", orderText, 1000, 5),
    row("other-layer", "rectangle", "cross-layer", orderText, 25, 30, other),
    row("ordinary-applet", "applet", "applet", "<Widget><div /></Widget>", 10, 10),
    { ...row("sheet-child", "text", "nested", orderText, 25, 30),
      payload: { ...row("sheet-child", "text", "nested", orderText, 25, 30).payload, sheetParentId: "sheet" } },
    { ...row("wrong-board", "text", "other-board", orderText, 25, 30), boardId: "wrong" },
  ];
  assert.deepEqual(projectPrivateChronicle(snapshot(values), scope), {
    status: 200, body: { viewId: config.id, revision: config.version, timeZone: "Asia/Yekaterinburg",
      rows: [{ id: ordinary.id, version: ordinary.version,
        fields: [{ name: "title", value: "Ира" }, { name: "text", value: orderText }] }] },
  });
});

test("even an owner cannot use the private view for a public board or a public-read decision", () => {
  for (const patch of [{ role: "owner", visibility: "public" }, { role: "owner", public_read: true }] as const) {
    assert.deepEqual(projectPrivateChronicle(snapshot([config, frame, ordinary], patch), scope), denied);
  }
  assert.deepEqual(projectPrivateChronicle(snapshot([config, frame, ordinary]), { ...scope, boardId: "another-board" }), denied);
});

test("wrong layer, missing/deleted config or frame, and unusable config fail closed", () => {
  assert.deepEqual(projectPrivateChronicle(snapshot([config, frame, ordinary]), { ...scope, layerId: other }), missing);
  // Canonical snapshot filters tombstones; don't invent a deleted entity payload.
  for (const records of [[frame, ordinary], [config, ordinary],
    [{ ...config, version: 0 }, frame, ordinary],
    [config, { ...config, id: "duplicate", payload: { ...config.payload, id: "duplicate" } }, frame, ordinary],
    [{ ...config, payload: { ...config.payload, content: { markdown: configText.replace("Asia/Yekaterinburg", "Unknown/Zone") } } },
      frame, ordinary]]) {
    assert.deepEqual(projectPrivateChronicle(snapshot(records), scope), missing);
  }
});
