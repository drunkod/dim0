import assert from "node:assert/strict";
import {randomUUID as uid} from "node:crypto";
import {expect} from "@playwright/test";
import {fulfillContextSummary} from "./context-summary-fixture.mjs";

/** Actual native composer and OAuth SDK; only the model stream is scripted.
 * The initial state v1 advance is fixture setup, not a canvas edit. */
export async function staleAppletStateProof({owner,viewer,board,origin,api,authorize,connect,success,save,restart}){
 const page=owner.page,readerPage=viewer.page;
 const id=uid(),provider="https://api.openai.com/v1/chat/completions",patchPath="/patchboard-private/api/applet-state";
 const proposal={note_id:id,expected_version:0,value:{count:99}};
 const wire={board_id:board,...proposal};
 let writer,reader,viewerGrant,committed,canvas,modelResult,dispatches=0,modelTurns=0,routeError;
 const patches=[],responses=[];
 const call=async(c,name,args)=>success(await c.callTool({name,arguments:{board_id:board,...args}}));
 const read=()=>call(reader,"get_applet_state",{note_id:id});
 const readCanvas=()=>call(reader,"get_canvas_entity",{entity_id:id});
 const observe=req=>{if(new URL(req.url()).pathname===patchPath&&req.method()==="POST")patches.push(req.postDataJSON());};
 const response=res=>{if(new URL(res.url()).pathname===patchPath&&res.request().method()==="POST")responses.push(res.json().then(body=>({status:res.status(),body})));};
 const model=async route=>{
  try{
   const body=route.request().postDataJSON();if(await fulfillContextSummary(route,body))return;
   assert.ok(body.tools.some(tool=>tool.function.name==="update_applet_state"));
   let delta;
   if(dispatches===0){dispatches++;delta={tool_calls:[{index:0,id:"d57-stale-applet-state",type:"function",function:{name:"update_applet_state",arguments:JSON.stringify(proposal)}}]};}
   else{
    assert.equal(modelResult,undefined);const last=body.messages.at(-1);assert.equal(last.role,"tool");modelResult=JSON.parse(last.content);
    assert.deepEqual(modelResult,{ok:false,error:"tool_rejected",tool:"update_applet_state",message:"VERSION_CONFLICT"});
    delta={content:"The applet state changed. I did not overwrite it."};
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
  writer=await connect(await authorize(owner,board,"board:read board:write","D57 applet state writer"));
  viewerGrant=await authorize(viewer,board,"board:read","D57 applet state independent Viewer");
  reader=await connect(viewerGrant);
  assert.ok(!(await reader.listTools()).tools.some(t=>t.name==="update_applet_state"));
  const seeded=await call(writer,"write_note",{id,title:"Applet state fixture",markdown:'<Widget state={{ count: 0 }} persist><div>{count}</div></Widget>',x:100,y:100,note_type:"applet"});
  assert.equal(seeded.version,1);canvas=await readCanvas();assert.equal(canvas.version,1);assert.equal((await read()).version,0);
  const advanced=await call(writer,"update_applet_state",{note_id:id,expected_version:0,value:{count:7,keep:"unchanged"}});
  assert.equal(advanced.version,1);committed=await read();assert.deepEqual(committed,advanced);assert.deepEqual(committed.value,{count:7,keep:"unchanged"});
  const stale=await writer.callTool({name:"update_applet_state",arguments:wire});
  assert.equal(stale.isError,true);assert.equal(stale.content[0].text,"VERSION_CONFLICT");assert.deepEqual(await read(),committed);
  page.on("request",observe);page.on("response",response);await page.route(provider,model);
  await page.goto(origin+"/boards/"+board);
  await page.getByRole("button",{name:"Model settings",exact:true}).click();
  await page.getByLabel("Model ID",{exact:true}).fill("fixture-model");
  await page.getByLabel("Provider API key").fill("synthetic-test-key");
  await page.getByRole("button",{name:"Done",exact:true}).click();
  await page.getByLabel("Ask this board").fill("Try this stale applet runtime state update once; report the rejection.");
  await page.getByRole("button",{name:"Send",exact:true}).click();
  await expect(page.getByRole("log")).toContainText("The applet state changed. I did not overwrite it.",{timeout:45000});
  if(routeError)throw routeError;
  assert.equal(dispatches,1);assert.equal(modelTurns,2);assert.deepEqual(patches,[wire]);
  assert.deepEqual(await Promise.all(responses),[{status:409,body:{error:"Canvas version conflict"}}]);
  assert.deepEqual(await read(),committed);
  assert.equal((await api(readerPage,"applet-state",{...wire,expected_version:1})).status,403);
  assert.deepEqual(await readCanvas(),canvas);
  assert.deepEqual(await read(),committed);
  await page.unroute(provider,model);await writer.close();writer=undefined;await reader.close();reader=undefined;
  await restart();await readerPage.goto(origin+"/boards/"+board);reader=await connect(viewerGrant);
  assert.deepEqual(await read(),committed);assert.deepEqual(await readCanvas(),canvas);
  await save("d57-stale-applet-state-result",{board,id,stateVersion:1,canvasVersion:1,modelTransportScripted:true,nativeComposer:true,nativeStaleHttp:409,
    nativeModelResult:modelResult,mcpError:"VERSION_CONFLICT",nativeStateRequests:1,independentOAuthViewer:true,backendRestart:true,unchangedCanonical:true,unchangedCanvas:true});
  console.log("D57_STALE_APPLET_STATE_PARITY_PASS");
 }finally{page.off("request",observe);page.off("response",response);await page.unroute(provider,model).catch(()=>{});await writer?.close().catch(()=>{});await reader?.close().catch(()=>{});}
}
