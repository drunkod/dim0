import assert from "node:assert/strict";

export async function restoreAcrossMcp({writer,viewer,fixture,command,result,native,gate,capture,success}){
  const tools=(await writer.listTools()).tools.map(t=>t.name);
  assert.ok(tools.includes("restore_latest_note_revision"));
  assert.notEqual(viewer.identity.accountId,gate.actorId);
  const expectedId=fixture.childId;
  assert.equal(command.entity_id,expectedId);assert.equal(command.expected_version,2);assert.equal(command.request_id,gate.requestId);
  // Same verified actor, board, immutable command; receipt replay must not
  // consume another saved revision or mint a second receipt.
  const reply=success(await writer.callTool({name:"restore_latest_note_revision",arguments:command}));
  assert.deepEqual(reply,{...result,replayed:true});
  const mcp=await capture("mcp");
  assert.deepEqual(mcp.gate,gate);assert.deepEqual(mcp.result,reply);
  assert.deepEqual(mcp.inventory,native.inventory);
  const [entities,heads,revisions,receipts]=native.inventory;
  assert.equal(entities.filter(r=>r.id===expectedId&&r.deleted===false&&r.version===3).length,1);
  assert.equal(heads.filter(r=>r.id===expectedId&&r.lastVersion===3&&r.deleted===false).length,1);
  const saved=revisions.filter(r=>r.entityId===expectedId);
  assert.equal(saved.length,1);assert.equal(saved[0].consumed,true);
  const ownReceipts=receipts.filter(r=>r.entityId===expectedId);
  assert.equal(ownReceipts.length,1);assert.equal(ownReceipts[0].requestId,command.request_id);assert.equal(ownReceipts[0].committedVersion,3);
  assert.equal(ownReceipts[0].actorId,gate.actorId);assert.equal(ownReceipts[0].boardId,gate.boardId);
  const get=id=>writer.callTool({name:"get_canvas_entity",arguments:{board_id:command.board_id,entity_id:id}}).then(success);
  assert.deepEqual(await get(expectedId),result.entity);assert.deepEqual(await get(fixture.parentId),fixture.parent);assert.deepEqual(await get(fixture.siblingId),fixture.sibling);
  assert.deepEqual(await fixture.get(expectedId),result.entity);assert.deepEqual(await fixture.get(fixture.parentId),fixture.parent);assert.deepEqual(await fixture.get(fixture.siblingId),fixture.sibling);
  return {result:reply,revisionCounts:{entities:entities.length,heads:heads.length,revisions:revisions.length,receipts:receipts.length}};
}
