import assert from "node:assert/strict";
import {randomUUID as uid} from "node:crypto";
import {expect} from "@playwright/test";
import {fulfillContextSummary} from "./context-summary-fixture.mjs";

/** Actual native composer and OAuth SDK; only the model stream is scripted.
 * The initial v2 advance is fixture setup, not a second ordinary edit proof. */
export async function staleOrdinaryNoteProof({owner,viewer,board,origin,api,authorize,connect,success,save,restart}){
 const page=owner.page,readerPage=viewer.page;
 const id=uid(),provider="https://api.openai.com/v1/chat/completions",patchPath="/patchboard-private/api/canvas/patch";
 const proposal={entity_id:id,expected_version:1,request_id:uid(),title:"Stale title",markdown:"Stale body"};
 const wire={board_id:board,entity_id:id,expected_version:1,request_id:proposal.request_id,field_patch:{label_markdown:proposal.title,content_markdown:proposal.markdown}};
 let writer,reader,viewerGrant,committed,modelResult,dispatches=0,modelTurns=0,routeError;
 const patches=[],responses=[];
 const call=async(c,name,args)=>success(await c.callTool({name,arguments:{board_id:board,...args}}));
 const read=()=>call(reader,"get_canvas_entity",{entity_id:id});
 const observe=req=>{if(new URL(req.url()).pathname===patchPath&&req.method()==="POST")patches.push(req.postDataJSON());};
 const response=res=>{if(new URL(res.url()).pathname===patchPath&&res.request().method()==="POST")responses.push(res.json().then(body=>({status:res.status(),body})));};
 const model=async route=>{
  try{
   const body=route.request().postDataJSON();if(await fulfillContextSummary(route,body))return;
   assert.ok(body.tools.some(tool=>tool.function.name==="edit_note"));
   let delta;
   if(dispatches===0){dispatches++;delta={tool_calls:[{index:0,id:"d57-stale-ordinary-note",type:"function",function:{name:"edit_note",arguments:JSON.stringify(proposal)}}]};}
   else{
    assert.equal(modelResult,undefined);const last=body.messages.at(-1);assert.equal(last.role,"tool");modelResult=JSON.parse(last.content);
    assert.deepEqual(modelResult,{ok:false,error:"tool_rejected",tool:"edit_note",message:"VERSION_CONFLICT"});
    delta={content:"The note changed. I did not overwrite it."};
   }
   modelTurns++;
   await route.fulfill({contentType:"text/event-stream",body:"data: "+JSON.stringify({choices:[{delta}]})+"\n\ndata: [DONE]\n\n"});
  }catch(error){routeError=error;await route.abort().catch(()=>{});}
 };
 try{
  assert.notEqual(owner.identity.accountId,viewer.identity.accountId);
  await page.goto(origin+"/boards/"+board);
  const invite=await api(page,"invite",{board_id:board,role:"viewer"});assert.equal(invite.status,201);
  const token=new URL(invite.body.invite_url).searchParams.get("invite");assert.ok(token);
  assert.equal((await api(readerPage,"join",{board_id:board,token})).status,200);
  writer=await connect(await authorize(owner,board,"board:read board:write","D57 stale ordinary writer"));
  viewerGrant=await authorize(viewer,board,"board:read","D57 stale independent Viewer");
  reader=await connect(viewerGrant);
  assert.ok(!(await reader.listTools()).tools.some(t=>t.name==="patch_canvas_entity"));
  const seeded=await call(writer,"write_note",{id,title:"Initial title",markdown:"Initial body",x:100,y:100,note_type:"rectangle"});
  assert.equal(seeded.version,1);assert.equal((await read()).version,1);
  const advanced=await call(writer,"patch_canvas_entity",{entity_id:id,expected_version:1,request_id:uid(),field_patch:{label_markdown:"Current title",content_markdown:"Current body"}});
  assert.equal(advanced.version,2);committed=await read();assert.equal(committed.version,2);assert.equal(committed.payload.content.markdown,"Current body");
  const stale=await writer.callTool({name:"patch_canvas_entity",arguments:{...wire,request_id:uid()}});
  assert.equal(stale.isError,true);assert.equal(stale.content[0].text,"VERSION_CONFLICT");assert.deepEqual(await read(),committed);
  page.on("request",observe);page.on("response",response);await page.route(provider,model);
  await page.goto(origin+"/boards/"+board);
  await page.getByRole("button",{name:"Model settings",exact:true}).click();
  await page.getByLabel("Model ID",{exact:true}).fill("fixture-model");
  await page.getByLabel("Provider API key").fill("synthetic-test-key");
  await page.getByRole("button",{name:"Done",exact:true}).click();
  await page.getByLabel("Ask this board").fill("Try this stale ordinary-note edit once; report the rejection.");
  await page.getByRole("button",{name:"Send",exact:true}).click();
  await expect(page.getByRole("log")).toContainText("The note changed. I did not overwrite it.",{timeout:45000});
  if(routeError)throw routeError;
  assert.equal(dispatches,1);assert.equal(modelTurns,2);assert.deepEqual(patches,[wire]);
  assert.deepEqual(await Promise.all(responses),[{status:409,body:{error:"Canvas version conflict"}}]);
  assert.deepEqual(await read(),committed);
  assert.equal((await api(readerPage,"canvas/patch",{...wire,expected_version:2,request_id:uid()})).status,403);
  assert.deepEqual(await read(),committed);
  await page.unroute(provider,model);await writer.close();writer=undefined;await reader.close();reader=undefined;
  await restart();await readerPage.goto(origin+"/boards/"+board);reader=await connect(viewerGrant);
  assert.deepEqual(await read(),committed);
  await save("d57-stale-ordinary-note-result",{board,id,version:2,modelTransportScripted:true,nativeComposer:true,nativeStaleHttp:409,
    nativeModelResult:modelResult,mcpError:"VERSION_CONFLICT",nativePatchRequests:1,independentOAuthViewer:true,backendRestart:true,unchangedCanonical:true});
  console.log("D57_STALE_ORDINARY_NOTE_PARITY_PASS");
 }finally{page.off("request",observe);page.off("response",response);await page.unroute(provider,model).catch(()=>{});await writer?.close().catch(()=>{});await reader?.close().catch(()=>{});}
}
