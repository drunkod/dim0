import test from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { canvasReparentIdentity, moveCanvasInput } from "../src/canvas-reparent.ts";

const boardId = "813d0ac3-e62e-4e8d-a078-6b4932ef2e5a";
const actorId = "9f4f92e7-5cad-4837-81ff-27907b29211f";
const command = {
  entities: [
    {entity_id:"108b512c-42d2-4068-b692-f8e550795967", expected_version:6},
    {entity_id:"0A4C0460CBC64683ACC2041871437F4D", expected_version:2},
  ],
  parent_id:"E144AEA5BD3A4B23A16F2CA5772D1638",
  request_id:"v1-contract-113",
};
// Record from the V1 engine at dc96714b, not recomputed by the implementation.
const expectedIdentity = {
  tool:"move_canvas_entities",
  boardId,
  actorId,
  requestId:"v1-contract-113",
  receiptId:"544e296a-ac81-5d15-a791-1c77a9a54312",
  fingerprint:"7a80128973ba3ac963049a4fe4754df18aff8463160f77b908b392277e455ea1",
};

test("V1 move receipt identity and MCP advertisement are unchanged", () => {
  assert.deepEqual(moveCanvasInput.parse(command), command);
  assert.deepEqual(canvasReparentIdentity(boardId, actorId, command), expectedIdentity);
  const canonicalAlias = id => id.toLowerCase().replace(/^([a-f0-9]{8})-?([a-f0-9]{4})-?([a-f0-9]{4})-?([a-f0-9]{4})-?([a-f0-9]{12})$/, "$1-$2-$3-$4-$5");
  const equivalent = {
    entities: [...command.entities].reverse().map(e => ({...e, entity_id:canonicalAlias(e.entity_id)})),
    parent_id: canonicalAlias(command.parent_id),
    request_id: command.request_id,
  };
  assert.deepEqual(canvasReparentIdentity(boardId, actorId, equivalent), expectedIdentity);
  const advertised = moveCanvasInput.extend({board_id:z.string().uuid()});
  assert.deepEqual(Object.keys(advertised.shape).sort(), ["board_id","entities","parent_id","request_id"]);
  assert.equal(advertised.safeParse({...command, board_id:boardId}).success, true);
  assert.equal(advertised.safeParse({...command, board_id:boardId, offline_guard:{
    source_id:"51ec4cd1-b2ba-41f0-98ab-dc5e045ec736",
    source_version:1, target_version:2,
  }}).success, false);
});

test("the browser derives the same deterministic receipt ID", async () => {
  const {offlineReparentReceiptId} = await import("@patchboard/jazz-schema/canvas-offline-reparent");
  assert.equal(await offlineReparentReceiptId(boardId, actorId, command.request_id), expectedIdentity.receiptId);
});
