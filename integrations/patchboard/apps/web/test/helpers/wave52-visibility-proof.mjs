import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";

export async function observePrivateBoard({page,api,board,label,role,allowed}){
  const canvas=await api(page,"canvas?board_id="+board);
  const context=await api(page,"canvas/board-context?board_id="+board);
  assert.equal(canvas.status,allowed?200:403,label+" canvas status");
  assert.equal(context.status,allowed?200:403,label+" context status");
  if(allowed){assert.equal(canvas.body.role,role);assert.equal(context.body.board_id,board)}
  return {label,canvasStatus:canvas.status,contextStatus:context.status,role:allowed?canvas.body.role:null,visibilityMetadata:allowed?Object.hasOwn(context.body,"visibility"):null};
}
export async function verifyPrivateWrite({page,api,board,label,allowed}){
  const id=randomUUID();
  const response=await api(page,"canvas/create",{board_id:board,kind:"node",payload:{id,graphUid:board,type:"note",version:1,label:{markdown:"Wave52 "+label},content:{markdown:"Disposable role matrix"},style:{type:"rectangle"},properties:{}}});
  assert.equal(response.status,allowed?201:403);
  return {label,status:response.status};
}
/** Probe the absent original owner-authorized visibility mutation on the
 * disposable board only. No permission widening or direct DB manipulation. */
export async function verifyAbsentVisibilityRoute(page,board){
  const status=await page.evaluate(async board_id=>(await fetch("/patchboard-private/api/boards/"+board_id+"/visibility",{method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify({visibility:"public"}),credentials:"include"})).status,board);
  assert.equal(status,404);
  return status;
}
