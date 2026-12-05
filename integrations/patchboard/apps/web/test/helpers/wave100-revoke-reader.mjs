import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";

export async function deniedOldWrite({origin,grant,board,payload}){
  const id=randomUUID();
  const response=await fetch(origin+"/patchboard-private-mcp",{method:"POST",
    headers:{Authorization:"Bearer "+grant.token,"Content-Type":"application/json",Accept:"application/json, text/event-stream"},
    body:JSON.stringify({jsonrpc:"2.0",id:100,method:"tools/call",params:{name:"create_canvas_entity",arguments:{board_id:board,kind:"node",payload:{...payload,id}}}})});
  assert.equal(response.status,401);await response.body?.cancel();
  return {status:response.status,id};
}

export async function reconnectRead({editor,board,api,authorize,connect,success,oldGrant,committed,origin,deniedIds,payload}){
  const fresh=await authorize(editor,board,"board:read board:write","Wave100 explicit reconnect");
  assert.notEqual(fresh.grant.id,oldGrant.grant.id);assert.notEqual(fresh.clientId,oldGrant.clientId);
  const current=(await api(editor.page,"account/connected-apps")).body.grants;
  const old=current.find(g=>g.id===oldGrant.grant.id),next=current.find(g=>g.id===fresh.grant.id);
  assert.equal(old.grantVersion,2);assert.ok(Number.isFinite(old.revokedAtMs));assert.equal(old.pendingDisconnect,null);
  assert.equal(next.grantVersion,1);assert.equal(next.revokedAtMs,null);
  const deniedAgain=await deniedOldWrite({origin,grant:oldGrant,board,payload});deniedIds.push(deniedAgain.id);
  const client=await connect(fresh);
  try{
    assert.ok((await client.listTools()).tools.some(tool=>tool.name==="get_canvas_entity"));
    const canonical=success(await client.callTool({name:"get_canvas_entity",arguments:{board_id:board,entity_id:committed.id}}));
    assert.deepEqual(canonical,committed);
    const inventory=success(await client.callTool({name:"list_canvas_entities",arguments:{board_id:board,limit:500}}));
    assert.equal(inventory.board_id,board);assert.equal(inventory.next_offset,null);assert.deepEqual(inventory.entities,[committed]);
    assert.ok(deniedIds.every(id=>!inventory.entities.some(row=>row.id===id)));
    return {oldGrantStillDenied:deniedAgain.status===401,explicitNewGrant:true,canonical,inventoryCount:inventory.entities.length};
  }finally{await client.close()}
}
