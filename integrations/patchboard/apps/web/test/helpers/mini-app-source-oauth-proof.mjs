import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";

const initial="function Widget(){return <div>Before source edit</div>}";
const updated="function Widget(){return <div>After source edit</div>}";
const stateValue={count:7,tag:"keep existing state"};
const stable=(entity)=>{const copy=structuredClone(entity);delete copy.updatedBy;delete copy.version;delete copy.payload.version;delete copy.payload.content.markdown;return copy;};
async function setup({owner,viewer,board,origin,api,authorize,connect,success}){
 const page=owner.page,reader=viewer.page;
 await page.goto(origin+"/boards/"+board);
 const invite=await api(page,"invite",{board_id:board,role:"viewer"});assert.equal(invite.status,201);
 const token=new URL(invite.body.invite_url).searchParams.get("invite");assert.ok(token);
 assert.equal((await api(reader,"join",{board_id:board,token})).status,200);
 const writerGrant=await authorize(owner,board,"board:read board:write","Mini-app source writer QA");
 const viewerGrant=await authorize(viewer,board,"board:read","Mini-app source independent Viewer QA");
 const writer=await connect(writerGrant),readOnly=await connect(viewerGrant);
 const args=x=>({board_id:board,...x});
 const call=async(c,name,input)=>success(await c.callTool({name,arguments:args(input)}));
 const note=await call(writer,"write_note",{id:randomUUID(),title:"Peer fixture",markdown:"Peer retained",x:600,y:0,note_type:"rectangle"});
 const id=randomUUID();
 const created=await call(writer,"create_canvas_entity",{kind:"node",payload:{...note.payload,id,version:1,
  label:{markdown:"Existing legacy mini-app"},content:{markdown:initial},style:{...note.payload.style,type:"mini-app"},
  properties:{...note.payload.properties,nodePosition:{type:"position",position:{x:0,y:0}}}}});
 assert.equal(created.id,id);assert.equal(created.board_id,board);assert.equal(created.version,1);
 const edge=await call(writer,"link_notes",{id:randomUUID(),source_id:id,target_id:note.id,label:"Existing connection"});
 await page.goto(origin+"/boards/"+board);
 await reader.goto(origin+"/boards/"+board);
 const statePath="mini-app-state?board_id="+board+"&note_id="+id;
 const stored=await api(page,"mini-app-state",{board_id:board,note_id:id,expected_version:0,value:{mini_app_value:stateValue}});
 assert.equal(stored.status,200);assert.equal(stored.body.version,1);assert.deepEqual(stored.body.value,stateValue);
 const before=await call(readOnly,"get_canvas_entity",{entity_id:id});
 assert.equal(before.version,1);
 assert.equal(before.id,created.id);assert.equal(before.payload.style.type,"mini-app");assert.equal(before.payload.content.markdown,initial);
 const get=()=>call(readOnly,"get_canvas_entity",{entity_id:id});
 const state=async()=>{const r=await api(reader,statePath);assert.equal(r.status,200);return r.body;};
 const verify=async(expectedSource,version)=>{
  const actual=await get();
  assert.equal(actual.id,id);assert.equal(actual.version,version);assert.equal(actual.payload.version,version);
  assert.equal(actual.payload.content.markdown,expectedSource);assert.deepEqual(stable(actual),stable(before));
  assert.deepEqual(await call(readOnly,"get_canvas_entity",{entity_id:edge.id}),edge);
  assert.deepEqual(await call(readOnly,"get_canvas_entity",{entity_id:note.id}),note);
  assert.deepEqual(await state(),stored.body);
  return actual;
 };
 await verify(initial,1);
 const close=()=>Promise.all([writer.close(),readOnly.close()]);
 return {page,reader,writer,readOnly,writerGrant,viewerGrant,call,args,id,before,verify,close,statePath,edge,note};
}

/** Existing passkey fixture, real consent + SDK transport; no direct domain-service mutation. */
export async function miniAppSourceOAuthProof(ctx){
 const {board,owner,viewer,origin,api,authorize,connect,success,save,restart}=ctx;
 const f=await setup(ctx);
 const requestId=randomUUID(),command={entity_id:f.id,expected_version:1,request_id:requestId,field_patch:{mini_app_source:updated}};
 const tools=(await f.writer.listTools()).tools;
 assert.ok(tools.some(t=>t.name==="patch_canvas_entity"&&JSON.stringify(t.inputSchema).includes("mini_app_source")));
 assert.ok(!(await f.readOnly.listTools()).tools.some(t=>t.name==="patch_canvas_entity"));
 const denied=async(c,input,code)=>{
  const reply=await c.callTool({name:"patch_canvas_entity",arguments:f.args(input)});
  assert.equal(reply.isError,true);
  if(code)assert.match(reply.content[0].text,code);
 };
 try{
  // Reject malformed syntax and wrong scope before the valid operation.
  await denied(f.writer,{...command,field_patch:{mini_app_source:"function Widget( {"}},/^MINI_APP_SOURCE_INVALID:/);
  await f.verify(initial,1);
  const committed=await f.call(f.writer,"patch_canvas_entity",command);
  assert.equal(committed.replayed,false);assert.equal(committed.version,2);assert.ok(committed.receiptId);
  assert.equal(committed.updatedBy,owner.identity.accountId);
  const read=await f.verify(updated,2);
  assert.equal(read.payload.content.markdown,updated);
  const replay=await f.call(f.writer,"patch_canvas_entity",command);
  assert.deepEqual(replay,{...committed,replayed:true});
  await denied(f.writer,{...command,request_id:randomUUID()},/^VERSION_CONFLICT$/);
  await denied(f.writer,{...command,field_patch:{mini_app_source:initial}},/^REQUEST_ID_CONFLICT$/);
  // Viewer lacks the write tool; an attempted call must not mutate.
  let viewerDenied=false;
  try{const r=await f.readOnly.callTool({name:"patch_canvas_entity",arguments:f.args({...command,expected_version:2,request_id:randomUUID()})});viewerDenied=r.isError===true;}
  catch(e){viewerDenied=[-32601,-32602].includes(e.code)||/unknown tool|tool.*not found/i.test(String(e));}
  assert.equal(viewerDenied,true);
  // A real session-authenticated Viewer POST also must be denied.
  const viewerWrite=await api(f.reader,"canvas/patch",f.args({...command,expected_version:2,request_id:randomUUID()}));assert.equal(viewerWrite.status,403);
  await f.verify(updated,2);
  await save("miniapp-oauth-before-restart",{board,id:f.id,receiptId:committed.receiptId,version:2,source:updated,state:stateValue,viewerDenied,linkPreserved:true});
  await f.close();
  await restart();
  const writer=await connect(f.writerGrant),reader=await connect(f.viewerGrant);
  try{
   await f.reader.goto(origin+"/boards/"+board);
   const actual=await f.call(reader,"get_canvas_entity",{entity_id:f.id});
   assert.deepEqual(actual,read);
   assert.deepEqual(await f.call(reader,"get_canvas_entity",{entity_id:f.edge.id}),f.edge);
   assert.deepEqual(await f.call(reader,"get_canvas_entity",{entity_id:f.note.id}),f.note);
   const state=await api(f.reader,f.statePath);assert.equal(state.status,200);assert.deepEqual(state.body.value,stateValue);assert.equal(state.body.version,1);
   const again=await f.call(writer,"patch_canvas_entity",command);assert.deepEqual(again,{...committed,replayed:true});
   assert.deepEqual(await f.call(reader,"get_canvas_entity",{entity_id:f.id}),read);
   await save("miniapp-oauth-result",{board,id:f.id,version:2,receiptId:committed.receiptId,source:updated,state:stateValue,realOAuth:true,afterBackendRestart:true,replayed:true,viewerDenied,linksAndGeometryPreserved:true});
   console.log("MINIAPP_OAUTH_SOURCE_EDIT_PASS");
  }finally{await Promise.all([writer.close(),reader.close()]);}
 }finally{await f.close().catch(()=>{});}
}
