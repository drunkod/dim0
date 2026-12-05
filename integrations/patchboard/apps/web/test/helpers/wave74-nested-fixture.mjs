import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";

export async function nestedFixture({page,board,api,suffix,observer}){
  const parentId=randomUUID(),childId=randomUUID(),siblingId=randomUUID();
  const create=async(id,title,x,parent_id)=>{
    const result=await api(page,"canvas/create-folder",{board_id:board,id,title,x,y:90,...(parent_id?{parent_id}:{})});
    assert.equal(result.status,201);assert.equal(result.body.id,id);
    return result.body;
  };
  const get=async id=>{
    const r=await api(page,"canvas/entity?board_id="+board+"&entity_id="+id);
    assert.equal(r.status,200);return r.body;
  };
  const inventory=async()=>{
    const r=await api(page,"canvas?board_id="+board);
    assert.equal(r.status,200);return r.body.entities;
  };
  const parent=await create(parentId,"Wave74 parent "+suffix,20);
  const original=await create(childId,"Wave74 child "+suffix,20,parentId);
  const sibling=await create(siblingId,"Wave74 unrelated "+suffix,440);
  assert.equal(original.version,1);assert.equal(parent.version,1);assert.equal(sibling.version,1);
  assert.equal(original.payload.parentId,parentId);
  assert.deepEqual(await get(childId),original);
  assert.deepEqual(await get(parentId),parent);
  assert.deepEqual(await get(siblingId),sibling);
  assert.equal((await inventory()).filter(r=>r.payload.parentId===childId).length,0);
  const fixture={parentId,childId,siblingId,parent,original,sibling,get,inventory,command:{entity_id:childId,expected_version:2,request_id:randomUUID()}};
  await observer?.before(fixture);
  const removed=await api(page,"canvas/delete",{board_id:board,entity_id:childId,expected_version:1});
  assert.equal(removed.status,200);assert.deepEqual(removed.body,{id:childId,deleted:true});
  assert.equal(await get(childId),null);
  assert.deepEqual(await get(parentId),parent);assert.deepEqual(await get(siblingId),sibling);
  await observer?.deleted(fixture);
  return fixture;
}
