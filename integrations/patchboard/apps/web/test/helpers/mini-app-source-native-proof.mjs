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

import {expect} from "@playwright/test";
import {fulfillContextSummary} from "./context-summary-fixture.mjs";

/** Script ONLY model transport; the shipped composer, native typed agent, HTTP
 * domain mutation and OAuth Viewer are the actual application paths. */
export async function miniAppSourceNativeProof(ctx){
 const {board,owner,origin,api,connect,save,restart}=ctx,f=await setup(ctx);
 const requestId=randomUUID(),base={entity_id:f.id,expected_version:1,request_id:requestId,mini_app_source:updated};
 const steps=[base,base,{...base,request_id:randomUUID()}],outcomes=[],patches=[],responses=[];
 const provider="https://api.openai.com/v1/chat/completions";
 let turn=0,dispatch=0;
 const observe=req=>{if(new URL(req.url()).pathname==="/patchboard-private/api/canvas/patch"&&req.method()==="POST")patches.push(req.postDataJSON());};
 const observeResponse=res=>{if(new URL(res.url()).pathname==="/patchboard-private/api/canvas/patch"&&res.request().method()==="POST")responses.push(res.json().then(body=>({status:res.status(),body})));};
 f.page.on("request",observe);f.page.on("response",observeResponse);
 const routeHandler=async route=>{
  const body=route.request().postDataJSON();if(await fulfillContextSummary(route,body))return;
  const tool=body.tools.find(t=>t.function.name==="edit_note");
  assert.ok(tool&&JSON.stringify(tool.function.parameters).includes("mini_app_source"));
  if(dispatch>outcomes.length){
   const message=body.messages.at(-1);assert.equal(message.role,"tool");const result=JSON.parse(message.content);outcomes.push(result);
   if(outcomes.length===1){assert.equal(result.version,2);assert.equal(result.replayed,false);}
   if(outcomes.length===2){assert.equal(result.version,2);assert.equal(result.replayed,true);assert.equal(result.receiptId,outcomes[0].receiptId);}
   if(outcomes.length===3){assert.equal(result.ok,false);assert.equal(result.error,"tool_error");}
  }
  const step=steps[dispatch++];
  let delta;
  if(step)delta={tool_calls:[{index:0,id:"mini-app-source-"+dispatch,type:"function",function:{name:"edit_note",arguments:JSON.stringify(step)}}]};
  else{dispatch--;delta={content:"Mini-app source edit complete."};}
  turn++;
  await route.fulfill({contentType:"text/event-stream",body:"data: "+JSON.stringify({choices:[{delta}]})+"\n\ndata: [DONE]\n\n"});
 };
 try{
  await f.page.route(provider,routeHandler);
  await f.page.goto(origin+"/boards/"+board);
  await f.page.getByRole("button",{name:"Model settings",exact:true}).click();
  await f.page.getByLabel("Model ID",{exact:true}).fill("fixture-model");
  await f.page.getByLabel("Provider API key").fill("synthetic-test-key");
  await f.page.getByRole("button",{name:"Done",exact:true}).click();
  await f.page.getByLabel("Ask this board").fill("Edit the existing mini-app source, replay the same request and verify stale version is denied.");
  await f.page.getByRole("button",{name:"Send",exact:true}).click();
  await expect(f.page.getByRole("log")).toContainText("Mini-app source edit complete.",{timeout:45000});
  assert.equal(outcomes.length,3);assert.equal(turn,4);
  const replies=await Promise.all(responses);assert.deepEqual(replies.map(r=>r.status),[200,200,409]);assert.equal(replies[2].body.error,"Canvas version conflict");
  assert.deepEqual(patches,steps.map(s=>({board_id:board,entity_id:s.entity_id,expected_version:s.expected_version,request_id:s.request_id,field_patch:{mini_app_source:s.mini_app_source}})));
  const read=await f.verify(updated,2);assert.equal(read.updatedBy,owner.identity.accountId);
  const viewerWrite=await api(f.reader,"canvas/patch",{board_id:board,entity_id:f.id,expected_version:2,request_id:randomUUID(),field_patch:{mini_app_source:initial}});
  assert.equal(viewerWrite.status,403);
  await f.verify(updated,2);
  await save("miniapp-native-before-restart",{board,id:f.id,version:2,receiptId:outcomes[0].receiptId,patches:patches.length,modelTransportScripted:true,source:updated,state:stateValue});
  await f.page.unroute(provider,routeHandler);await f.close();
  await restart();
  await f.page.goto(origin+"/boards/"+board);
  await f.reader.goto(origin+"/boards/"+board);
  const c=await connect(f.viewerGrant);
  try{
   assert.deepEqual(await f.call(c,"get_canvas_entity",{entity_id:f.id}),read);
   assert.deepEqual(await f.call(c,"get_canvas_entity",{entity_id:f.edge.id}),f.edge);
   assert.deepEqual(await f.call(c,"get_canvas_entity",{entity_id:f.note.id}),f.note);
   const state=await api(f.reader,f.statePath);assert.equal(state.status,200);assert.deepEqual(state.body.value,stateValue);assert.equal(state.body.version,1);
   await save("miniapp-native-result",{board,id:f.id,version:2,receiptId:outcomes[0].receiptId,modelTransportScripted:true,nativeComposer:true,realHttpPatches:3,independentOAuthViewer:true,backendRestart:true,source:updated,state:stateValue,linkAndGeometryPreserved:true,staleDenied:true,viewerDenied:true});
   console.log("MINIAPP_NATIVE_SOURCE_EDIT_PASS");
  }finally{await c.close();}
 }finally{f.page.off("request",observe);f.page.off("response",observeResponse);await f.page.unroute(provider,routeHandler).catch(()=>{});await f.close().catch(()=>{});}
}
