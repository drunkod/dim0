import assert from "node:assert/strict";
import test from "node:test";
import {
  isDirectFolderImageCapture,
  assertFrozenDirectFolderImageCapture,
} from "../canvas-adoption-nested-tail.ts";

const boardId = "10000000-0000-4000-8000-000000000001";
const folderId = "20000000-0000-4000-8000-000000000001";
const png = {
  entityId: "aaaaaaaa000040008000000000000001",
  assetId: "aaaaaaaa-0000-4000-8000-000000000002",
  mime: "image/png",
};
const jpeg = {
  entityId: "bbbbbbbb-0000-4000-8000-000000000001",
  assetId: "bbbbbbbb-0000-4000-8000-000000000002",
  mime: "image/jpeg",
};
const images = [png, jpeg];

/** Raw entity order is immaterial; sidecar order is part of the wire contract. */
function capture(sidecars = images) {
  const folder = {
    kind: "node",
    payload: { type: "note", id: folderId, graphUid: boardId, style: { type: "folder" } },
  };
  return [folder, ...sidecars.map(({ entityId, assetId }) => ({
    kind: "node",
    payload: {
      type: "note", id: entityId, graphUid: boardId, parentId: folderId, style: { type: "image" },
      properties: { imageUrl: { type: "image", image: {
        url: `/patchboard-private/api/assets?board_id=${boardId}&asset_id=${assetId}`,
      } } },
    },
  }))];
}

const baseline = rows => rows.map(({ kind, payload }) => ({ kind, version: 1, payload: { ...payload, version: 1 } }));

test("admit one or two distinct direct images, independent of canvas order", () => {
  for (const pair of [[png], [jpeg], images, [png, { ...jpeg, mime: png.mime }]]) {
    const rows = capture(pair).reverse();
    assert.equal(isDirectFolderImageCapture(rows, boardId, pair), true);
    assertFrozenDirectFolderImageCapture(rows, baseline(rows).reverse(), rows, boardId, pair);
  }
});

test("require unique sorted sidecars, each matching exactly one direct image", () => {
  const rows = capture();
  const third = { ...jpeg, entityId: "c".repeat(32), assetId: "d".repeat(32) };
  for (const invalid of [
    [], [...images, third], [png, png], [png, { ...jpeg, assetId: png.assetId }],
    [png, { ...jpeg, assetId: png.assetId.toUpperCase() }],
    [png, { ...jpeg, entityId: "aaaaaaaa-0000-4000-8000-000000000001" }].reverse(),
    [{ ...png, entityId: folderId.replaceAll("-", "") }, jpeg],
    [png, { ...jpeg, mime: "image/gif" }], [png, { ...jpeg, assetId: "invalid" }],
  ]) assert.equal(isDirectFolderImageCapture(capture(invalid), boardId, invalid), false);
  assert.equal(isDirectFolderImageCapture(rows, boardId, [jpeg, png]), false);
  assert.equal(isDirectFolderImageCapture(rows, boardId, [png]), false);
  assert.equal(isDirectFolderImageCapture(capture([png]), boardId, images), false);
  assert.equal(isDirectFolderImageCapture([rows[0], rows[1], rows[1]], boardId, images), false);
});

test("never admit links, unrelated rows, other parents, or extra asset references", () => {
  for (const edit of [
    row => { row.kind = "link"; },
    row => { row.payload.type = "document"; },
    row => { row.payload.style.type = "folder"; },
    row => { row.payload.style.groupIds = ["group"]; },
    row => { row.payload.sheetParentId = folderId; },
    row => { row.payload.deletedAt = "2026-01-01"; },
    row => { row.payload.graphUid = folderId; },
    row => { row.payload.id = jpeg.entityId.replaceAll("-", ""); },
    row => { row.payload.parentId = folderId.replaceAll("-", ""); },
    row => { row.payload.parentId = png.entityId; },
    row => { row.payload.parentId = null; },
    row => { row.payload.properties.imageUrl.image.url += "&extra=1"; },
    row => { row.payload.content = { markdown: "blob:unrelated" }; },
  ]) {
    const rows = capture();
    edit(rows[2]);
    assert.equal(isDirectFolderImageCapture(rows, boardId, images), false);
  }
  const rows = capture();
  rows[0].payload.parentId = jpeg.entityId;
  assert.equal(isDirectFolderImageCapture(rows, boardId, images), false);
});

test("freeze both images and their folder across acknowledged and proposed snapshots", () => {
  const rows = capture();
  for (const index of [0, 1, 2]) {
    const edited = capture();
    edited[index].payload.label = { markdown: "changed" };
    assert.throws(() => assertFrozenDirectFolderImageCapture(rows, baseline(rows), edited, boardId, images));
    assert.throws(() => assertFrozenDirectFolderImageCapture(rows, baseline(edited), rows, boardId, images));
    const prior = baseline(rows);
    prior[index].version = prior[index].payload.version = 2;
    assert.throws(() => assertFrozenDirectFolderImageCapture(rows, prior, rows, boardId, images));
  }
});

/** Text notes serialized by nodeToNote include empty URL/image/icon slots. */
function sibling(fields = {}) {
  return {
    kind: "node",
    payload: {
      type: "note", id: "c".repeat(32), graphUid: boardId, parentId: folderId,
      style: { type: "text", groupIds: [] }, label: { markdown: "Legend" },
      content: { markdown: "**Photo**\n- One\n- Two" },
      properties: {
        url: { type: "url" }, imageUrl: { type: "image" }, iconData: { type: "icon" },
        emoji: { type: "icon", icon: { type: "emoji", emoji: "" } },
        nodePosition: { type: "position", position: { x: 8, y: 12 } },
      },
      ...fields,
    },
  };
}

test("admit exactly one direct plain text sibling alongside one or two images", () => {
  for (const pair of [[png], [jpeg], images]) {
    const rows = [sibling(), ...capture(pair).reverse()];
    assert.equal(isDirectFolderImageCapture(rows, boardId, pair), true);
    assertFrozenDirectFolderImageCapture(rows, baseline(rows).reverse(), [...rows].reverse(), boardId, pair);
    assert.equal(isDirectFolderImageCapture([...rows, sibling({ id: "d".repeat(32) })], boardId, pair), false);
    assert.equal(isDirectFolderImageCapture([sibling(), ...capture([])], boardId, []), false);
  }
});

test("reject non-direct, non-text, linked, asset-bearing or aliased siblings", () => {
  for (const fields of [
    { type: "link" }, { id: png.entityId }, { id: jpeg.entityId.replaceAll("-", "").toUpperCase() },
    { id: folderId.replaceAll("-", "") }, { graphUid: folderId }, { deletedAt: "yesterday" },
    { parentId: null }, { parentId: png.entityId }, { parentId: folderId.replaceAll("-", "") },
    { sheetParentId: folderId }, { style: { type: "text", groupIds: ["group"] } },
    { style: { type: "rectangle" } }, { style: { type: "svg" } }, { style: { type: "folder" } },
    { content: { markdown: 42 } }, { content: { markdown: "x".repeat(16001) } },
    { content: { markdown: "body", image: {} } }, { label: { markdown: "[photo](relative)" } },
    { properties: { imageUrl: { type: "image", image: { url: "photo.png" } } } },
    { properties: { url: { type: "url", url: "https://example.test/" } } },
    { properties: { iconData: { type: "icon", icon: { type: "image", url: "x" } } } },
    ...[":::page child", "![a](x)", "asset:abc", "blob:x", "data:image/svg+xml,test",
      "<svg></svg>", "[ref]: x", "https://example.test/", "file:///x"].map(markdown => ({ content: { markdown } })),
  ]) assert.equal(isDirectFolderImageCapture([...capture(), sibling(fields)], boardId, images), false);
  assert.equal(isDirectFolderImageCapture([...capture(), { ...sibling(), kind: "link" }], boardId, images), false);
});

test("sequence-only acknowledgement cannot add, drop, replace or edit the text sibling", () => {
  const rows = [...capture(), sibling()];
  for (const edited of [
    capture(), [...capture(), sibling({ id: "d".repeat(32) })],
    [...capture(), sibling({ content: { markdown: "new" } })],
    [...capture(), sibling({ label: { markdown: "new" } })],
    [...capture(), sibling({ minWidth: 42 })],
  ]) {
    assert.throws(() => assertFrozenDirectFolderImageCapture(rows, baseline(rows), edited, boardId, images));
    assert.throws(() => assertFrozenDirectFolderImageCapture(rows, baseline(edited), rows, boardId, images));
  }
  assert.throws(() => assertFrozenDirectFolderImageCapture(capture(), baseline(capture()), rows, boardId, images));
  assert.throws(() => assertFrozenDirectFolderImageCapture(capture(), baseline(rows), capture(), boardId, images));
  const prior = baseline(rows);
  prior.at(-1).version = prior.at(-1).payload.version = 2;
  assert.throws(() => assertFrozenDirectFolderImageCapture(rows, prior, rows, boardId, images));
});
