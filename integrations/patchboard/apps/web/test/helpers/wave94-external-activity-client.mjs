import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {mkdir,readFile,writeFile,rm} from "node:fs/promises";
import {join} from "node:path";
import {expect} from "@playwright/test";

const opt={timeout:6000};
/** A separate disposable Editor with real OAuth consent, real HTTP MCP and
 * actual Jazz callbacks. Create/update do not accept public request_id; the
 * local barrier correlation ID is not a server receipt or an invented ID. */
export async function externalActivityClient({owner,editor,board,api,authorize,connect,success,root}){
  assert.notEqual(owner.identity.accountId,editor.identity.accountId);
  const invitation=await api(owner.page,"invite",{board_id:board,role:"editor"});assert.equal(invitation.status,201);
  const token=new URL(invitation.body.invite_url).searchParams.get("invite");assert.ok(token);
  const joined=await api(editor.page,"join",{board_id:board,token});assert.equal(joined.status,200);
  assert.equal((await api(editor.page,"canvas?board_id="+board)).body.role,"member");
  const client=await connect(await authorize(editor,board,"board:read board:write","Wave94 independent activity editor"));
  const id=randomUUID(),gates=join(root,"wave94-activity-gates");
  await mkdir(gates,{mode:0o700});
  const get=async()=>success(await client.callTool({name:"get_canvas_entity",arguments:{board_id:board,entity_id:id}}));
  // Same complete Sheet template and canonical builder fields as Wave82.
  // A minimal rectangle is not a native Sheet title/editor DOM fixture.
  const templates=JSON.parse(await readFile(new URL("../../../../packages/jazz-schema/canvas-note-templates.json",import.meta.url),"utf8"));
  const template=structuredClone(templates.sheet);
  const baseline={...template,id,graphUid:board,createdAt:new Date().toISOString(),
    roughSeed:Array.from(id).reduce((hash,c)=>(hash*31+c.charCodeAt(0))>>>0,0),
    label:{markdown:"Wave94 external create"},content:{markdown:"Wave94 created body"},
    properties:{...template.properties,nodePosition:{type:"position",position:{x:0,y:0}}}};
  let completed=0,canonical;
  const rows=[];
  const held=async({active,recent,read},version)=>{
    assert.equal(version,completed+1);
    const tool=version===1?"create_canvas_entity":"update_canvas_entity";
    const payload=version===1?baseline:{...canonical.payload,version:2,label:{markdown:"Wave94 external update"},content:{markdown:"Wave94 updated body"}};
    const args=version===1?{board_id:board,kind:"node",payload}:{board_id:board,entity_id:id,expected_version:1,payload};
    const gate={id:randomUUID(),boardId:board,entityId:id,version,accountId:editor.identity.accountId};
    const path=join(gates,"gate.json");
    await writeFile(path,JSON.stringify(gate),{flag:"wx",mode:0o600});
    const call=client.callTool({name:tool,arguments:args});
    void call.catch(()=>{});
    let activeSnapshot,during;
    try{
      await expect.poll(async()=>{try{return JSON.parse(await readFile(join(gates,gate.id+".ready"),"utf8"))}catch{return null}},opt).toEqual(gate);
      during=await read(id);
      assert.equal(during.version,version);assert.equal(during.updatedBy,editor.identity.accountId);
      assert.deepEqual(during.payload,payload);
      activeSnapshot=await active(tool);
      assert.equal(activeSnapshot.active_count,1);
    }finally{
      await writeFile(join(gates,gate.id+".release"),"",{flag:"wx",mode:0o600});
    }
    try{
      const reply=success(await call);
      assert.deepEqual(reply,{id,board_id:board,version});
      const recentSnapshot=await recent(tool);
      canonical=await get();
      assert.deepEqual(canonical,during);assert.deepEqual(await read(id),canonical);
      rows.push({tool,boardId:board,entityId:id,version,localCorrelationId:gate.id,publicRequestId:null,active:activeSnapshot,recent:recentSnapshot,canonical});
      completed++;
    }finally{
      await rm(path,{force:true});await rm(join(gates,gate.id+".ready"),{force:true});await rm(join(gates,gate.id+".release"),{force:true});
    }
  };
  return {id,rows,get,held,close:()=>client.close()};
}
