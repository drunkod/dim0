import assert from "node:assert/strict";
import test from "node:test";
import { canvasBatchIdentity } from "../canvas-batch-command.ts";
import {
  interpretPageFirstCreateReceipt, pageFirstCreateIdentity, projectPageFirstCreateReceipt,
} from "./personal-page-first-create-receipt.ts";

const id = (n: number) => "10000000-0000-4000-8000-" + n.toString().padStart(12, "0");
const actor = id(1), otherActor = id(4), pageId = "a".repeat(32), layerId = "b".repeat(32);
const input = { board_id:id(2), request_id:"exact-001", layer_id:layerId, markdown:"{\n  \"blocks\": []\n}" };
const identity = pageFirstCreateIdentity(actor, pageId, input);
const birth = { id:pageId, updatedBy:actor, version:1, layerId, lifetimeId:id(3) };

test("same first-create command derives the same identity in the existing Board receipt namespace", () => {
  const same = pageFirstCreateIdentity(actor, pageId, { ...input });
  assert.deepEqual(same, identity);
  const otherOperation = canvasBatchIdentity("create_code_sandbox", input.board_id, actor, input.request_id, {});
  assert.equal(identity.receiptId, otherOperation.receiptId);
  assert.notEqual(identity.fingerprint, otherOperation.fingerprint);
  assert.notEqual(identity.fingerprint, pageFirstCreateIdentity(actor, pageId, { ...input, layer_id:null }).fingerprint);
  assert.notEqual(identity.fingerprint, pageFirstCreateIdentity(actor, pageId, { ...input, markdown:input.markdown+" " }).fingerprint);
  assert.notEqual(identity.receiptId, pageFirstCreateIdentity(otherActor, pageId, input).receiptId);
  assert.throws(() => pageFirstCreateIdentity(actor, pageId, { ...input, actorId:otherActor }));
});

test("matching immutable receipt means historical commit only, never current access", () => {
  const receipt = projectPageFirstCreateReceipt(identity, birth);
  assert.equal(Object.hasOwn(receipt, "markdown"), false);
  assert.deepEqual(interpretPageFirstCreateReceipt(identity, receipt), {
    kind:"historical_commit", receiptId:identity.receiptId, pageId, bornLifetimeId:birth.lifetimeId,
  });
  assert.deepEqual(interpretPageFirstCreateReceipt(identity, { ...receipt, operation:"create_code_sandbox" }),
    { kind:"receipt_mismatch" });
  assert.deepEqual(interpretPageFirstCreateReceipt(pageFirstCreateIdentity(actor, pageId, { ...input, layer_id:null }), receipt),
    { kind:"receipt_mismatch" });
  assert.deepEqual(interpretPageFirstCreateReceipt(identity, null), { kind:"outcome_unknown" });
  assert.deepEqual(interpretPageFirstCreateReceipt(identity, { ...receipt, committedEntities:[{ ...birth, layerId:null }] }),
    { kind:"outcome_unknown" });
});
