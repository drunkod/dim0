import assert from "node:assert/strict";

export async function restoreHttpReplay({page,board,api,fixture,result}){
  const response=await api(page,"canvas/restore-latest",{board_id:board,...fixture.command});
  assert.equal(response.status,200);
  assert.deepEqual(response.body,{...result,replayed:true});
  assert.deepEqual(await fixture.get(fixture.childId),result.entity);
  assert.deepEqual(await fixture.get(fixture.parentId),fixture.parent);
  assert.deepEqual(await fixture.get(fixture.siblingId),fixture.sibling);
  const rows=await fixture.inventory();
  assert.equal(rows.filter(r=>r.id===fixture.childId).length,1);
  assert.equal(rows.filter(r=>r.payload.parentId===fixture.childId).length,0);
}
