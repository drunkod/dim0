import assert from "node:assert/strict";
import {nestedFixture} from "./wave74-nested-fixture.mjs";
import {restoreTurn} from "./wave74-restore-turn.mjs";

export async function changedParentProof({page,board,api}){
  const fixture=await nestedFixture({page,board,api,suffix:"conflict"});
  const edited=await api(page,"canvas/update",{board_id:board,entity_id:fixture.parentId,expected_version:1,payload:{...fixture.parent.payload,label:{markdown:"Wave74 edited parent"}}});
  assert.equal(edited.status,200);assert.equal(edited.body.version,2);
  const fixed=await fixture.get(fixture.parentId);
  assert.deepEqual(fixed,edited.body);
  const before=(await fixture.inventory()).sort((a,b)=>a.id.localeCompare(b.id));
  await restoreTurn({page,board,command:fixture.command,decision:"allow",label:"conflict",expectedStatus:409});
  assert.equal(await fixture.get(fixture.childId),null);
  assert.deepEqual(await fixture.get(fixture.parentId),fixed);
  assert.deepEqual(await fixture.get(fixture.siblingId),fixture.sibling);
  assert.deepEqual((await fixture.inventory()).sort((a,b)=>a.id.localeCompare(b.id)),before);
  return {refused409:true,parentEditPreserved:true,childAbsent:true,inventoryUnchanged:true};
}
