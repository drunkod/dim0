import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";
import {wave55PdfAvailabilityProof} from "./wave55-pdf-availability-proof.mjs";

const provider="https://api.openai.com/v1/chat/completions",root="assistant/threads",opt={timeout:30000};
const stream=async(route,delta,finish="stop")=>{
  const chunk=(delta,finish_reason=null)=>({id:"wave55",object:"chat.completion.chunk",created:0,model:"fixture-model",choices:[{index:0,delta,finish_reason}]});
  await route.fulfill({contentType:"text/event-stream",body:"data: "+JSON.stringify(chunk(delta))+"\n\ndata: "+JSON.stringify(chunk({},finish))+"\n\ndata: [DONE]\n\n"});
};
const callDelta=(name,args)=>({tool_calls:[{index:0,id:"wave55-"+name,type:"function",function:{name,arguments:JSON.stringify(args)}}]});
const toolNames=req=>(req.tools??[]).map(t=>t.function.name).sort();
const send=async(p,text)=>{await p.getByLabel("Ask anything...").fill(text);await p.getByRole("button",{name:"Send",exact:true}).click();};
const read=async(api,p,id)=>{const r=await api(p,root+"/read?thread_id="+id);assert.equal(r.status,200);return r.body;};
const currentThread=p=>new URL(p.url()).pathname.split("/").at(-1);

export async function wave55GlobalEditProof({owner,editor,viewer,board,origin,api,authorize,connect,success,save,readDenials}){
  const op=owner.page,ep=editor.page,vp=viewer.page,note=randomUUID(),unrelatedNote=randomUUID(),requestId=randomUUID();
  const original="Wave55 initial "+randomUUID(),body="Wave55 committed "+randomUUID();
  const seed=async(boardId,id,markdown)=>api(op,"canvas/create",{board_id:boardId,kind:"node",payload:{id,graphUid:boardId,type:"note",version:1,label:{markdown:"Wave55 note"},content:{markdown},style:{type:"rectangle"},properties:{nodePosition:{type:"position",position:{x:0,y:0}},nodeSize:{type:"size",size:{width:320,height:240}}}}});
  assert.equal((await seed(board,note,original)).status,201);
  const created=await api(op,"boards",{title:"Wave55 unrelated board"});assert.equal(created.status,201);
  const unrelated=created.body.board_id;
  assert.equal((await seed(unrelated,unrelatedNote,"Unrelated unchanged")).status,201);
  const snapshot=async b=>{const r=await api(op,"canvas?board_id="+b);assert.equal(r.status,200);return r.body.entities;};
  const untouched=await snapshot(unrelated);
  for(const [person,role] of [[editor,"editor"],[viewer,"viewer"]]){
    const invite=await api(op,"invite",{board_id:board,role});assert.equal(invite.status,201);
    const link=new URL(invite.body.invite_url);
    const token=new URLSearchParams(link.hash.slice(1)).get("invite")??link.searchParams.get("invite");
    assert.ok(token);assert.equal((await api(person.page,"join",{board_id:board,token})).status,200);
  }
  const reader=await connect(await authorize(viewer,board,"board:read","Wave55 independent reader"));
  const get=()=>reader.callTool({name:"get_canvas_entity",arguments:{board_id:board,entity_id:note}}).then(success);
  const before=await get();assert.equal(before.version,1);assert.equal(before.payload.content.markdown,original);
  let patches=0,mode="edit",round=0,release,arrive,sibling;
  const gate=new Promise(resolve=>{release=resolve}),started=new Promise(resolve=>{arrive=resolve});
  const requests=[];
  const attach=async p=>{
    await navigateStyled(p,origin+"/chats");
    await p.getByRole("button",{name:"Model settings",exact:true}).click();
    await p.getByLabel("Model ID",{exact:true}).fill("fixture-model");
    await p.getByLabel("Provider API key",{exact:true}).fill("synthetic-test-key");
    await p.getByRole("button",{name:"Done",exact:true}).click();
    const picker=p.getByRole("combobox",{name:"Attach board",exact:true});
    await expect(picker).toBeEnabled(opt);await picker.selectOption(board);
    await expect(picker).toHaveValue(board,opt);
    await expect(p.getByLabel("Ask anything...")).toBeEnabled(opt);
  };
  ep.on("request",r=>{if(new URL(r.url()).pathname==="/patchboard-private/api/canvas/patch"&&r.method()==="POST")patches++});
  await ep.route(provider,async route=>{
    const req=route.request().postDataJSON();requests.push({mode,tools:toolNames(req)});
    if(mode==="held"){
      assert.deepEqual(toolNames(req),["doc_search","edit_note","get_canvas_entity","search_notes"]);
      arrive();await gate;
      return stream(route,callDelta("edit_note",{entity_id:note,expected_version:2,request_id:randomUUID(),markdown:"Must not commit"}),"tool_calls");
    }
    assert.equal(mode,"edit");
    assert.deepEqual(toolNames(req),["doc_search","edit_note","get_canvas_entity","search_notes"]);
    if(round===0){
      assert.ok(req.messages.at(-1).content.includes(board)&&req.messages.at(-1).content.includes(original));
      round++;return stream(route,callDelta("get_canvas_entity",{entity_id:note}),"tool_calls");
    }
    const result=JSON.parse(req.messages.at(-1).content);
    if(round===1){
      assert.equal(result.id,note);assert.equal(result.version,1);
      assert.deepEqual(result,before);
      round++;return stream(route,callDelta("edit_note",{entity_id:note,expected_version:1,request_id:requestId,markdown:body}),"tool_calls");
    }
    assert.equal(round++,2);assert.equal(result.id,note);assert.equal(result.version,2);
    assert.equal(result.payload.content.markdown,body);assert.equal(result.updatedBy,editor.identity.accountId);
    return stream(route,{content:"Wave55 note edit committed"});
  });
  let viewerRound=0;
  await vp.route(provider,async route=>{
    const req=route.request().postDataJSON();requests.push({mode:"viewer",tools:toolNames(req)});
    assert.deepEqual(toolNames(req),["doc_search","get_canvas_entity","search_notes"]);
    if(viewerRound++===0)return stream(route,callDelta("get_canvas_entity",{entity_id:note}),"tool_calls");
    const result=JSON.parse(req.messages.at(-1).content);
    assert.equal(result.id,note);assert.equal(result.version,2);assert.equal(result.payload.content.markdown,body);
    return stream(route,{content:"Wave55 viewer read only"});
  });
  try{
    await attach(ep);
    await send(ep,"Read and edit the Wave55 note.");
    await expect(ep.getByRole("log")).toContainText("Wave55 note edit committed",opt);
    const edited=await get();assert.equal(edited.id,note);assert.equal(edited.version,2);
    assert.equal(edited.updatedBy,editor.identity.accountId);assert.equal(edited.payload.content.markdown,body);
    assert.equal(patches,1);
    const thread=currentThread(ep),history=await read(api,ep,thread);
    assert.equal(history.thread.attachedBoardId,board);
    assert.ok(history.messages.some(m=>m.properties.reasoning?.reasoning.some(step=>step.name==="edit_note"&&JSON.stringify(step.output).includes(body))));
    await attach(vp);await send(vp,"Read the Wave55 note.");
    await expect(vp.getByRole("log")).toContainText("Wave55 viewer read only",opt);
    assert.deepEqual(await get(),edited);
    // A second tab changes the originating durable association while the first
    // tab's model response is held. The UI itself disables detach while busy.
    mode="held";await send(ep,"Attempt the delayed edit.");
    await Promise.race([started,new Promise((_,no)=>setTimeout(()=>no(Error("Held model did not start")),30000))]);
    sibling=await editor.context.newPage();
    await navigateStyled(sibling,origin+"/chats/"+thread);
    const pending=await read(api,sibling,thread);
    assert.equal(pending.thread.attachedBoardId,board);
    const detached=await api(sibling,root+"/mutate",{threadId:thread,expectedVersion:pending.thread.version,requestId:randomUUID(),change:{kind:"attach",boardId:null}});
    assert.equal(detached.status,200);
    release();
    // Require canonical detachment hydration and the terminal notice together.
    // Previously a successful background read cleared the notice while blocked.
    const picker=ep.getByRole("combobox",{name:"Attach board",exact:true});
    await expect(picker).toHaveValue("",opt);
    await expect(picker).toBeDisabled(opt);
    await expect(ep.getByText("Turn interrupted. Reload to reconcile a saved conversation command before retrying.",{exact:true})).toBeVisible(opt);
    assert.equal(patches,1,"Delayed edit must not reach the canvas service");
    assert.equal((await read(api,sibling,thread)).thread.attachedBoardId,null);
    assert.deepEqual(await get(),edited);
    assert.deepEqual(await snapshot(unrelated),untouched);
    await save("wave55-global-edit-result",{boardId:board,entityId:note,versionBefore:before.version,versionAfter:edited.version,writerMatches:true,bodyMatches:true,patches,independentMcp:true,viewerReadOnly:true,detachedBeforeDispatch:true,unrelatedUnchanged:true,scriptedProvider:true,requests});
    console.log("WAVE55_GLOBAL_EDIT_PASS");
    await wave55PdfAvailabilityProof({editor,board,origin,api,save});
    // Real Settings disconnect of an independently authorized writer. Its
    // previously allowed MCP patch must now be rejected at HTTP admission.
    const grant=await authorize(editor,board,"board:read board:write","Wave55 revoked writer");
    const writer=await connect(grant);
    try{
      assert.ok((await writer.listTools()).tools.some(tool=>tool.name==="patch_canvas_entity"));
      assert.deepEqual(await writer.callTool({name:"get_canvas_entity",arguments:{board_id:board,entity_id:note}}).then(success),edited);
      const row=ep.getByRole("listitem").filter({hasText:"Client "+grant.clientId});
      const disconnect=row.getByRole("button",{name:"Disconnect",exact:true});
      await expect(disconnect).toBeEnabled(opt);
      ep.once("dialog",dialog=>dialog.accept());
      const disconnected=ep.waitForResponse(response=>response.url().endsWith("/account/connected-apps/revoke")&&response.request().method()==="POST");
      await disconnect.click();
      assert.equal((await disconnected).status(),200);
      await expect(row.getByRole("button",{name:"Disconnected",exact:true})).toBeDisabled(opt);
      const denied=await fetch(origin+"/patchboard-private-mcp",{method:"POST",headers:{Authorization:"Bearer "+grant.token,
        "Content-Type":"application/json",Accept:"application/json, text/event-stream","X-Request-Id":"untrusted-caller-id"},
        body:JSON.stringify({jsonrpc:"2.0",id:55,method:"tools/call",params:{name:"patch_canvas_entity",arguments:{
          board_id:board,entity_id:note,expected_version:2,request_id:randomUUID(),field_patch:{content_markdown:"Must not commit after disconnect"}
        }}})});
      assert.equal(denied.status,401);
      const requestId=denied.headers.get("x-request-id");
      assert.match(requestId,/^[0-9a-f-]{36}$/i);assert.notEqual(requestId,"untrusted-caller-id");
      await denied.body?.cancel();
      const correlated={requestId,route:"/patchboard-private-mcp",method:"POST",status:401};
      await expect.poll(()=>readDenials().filter(entry=>entry.requestId===requestId),opt).toEqual([correlated]);
      assert.deepEqual(await get(),edited);
      assert.deepEqual(await snapshot(unrelated),untouched);
      await save("wave55-mcp-denial-result",{...correlated,disconnectStatus:200,serverMatched:true,callerIdIgnored:true,entityUnchanged:true,independentMcp:true});
      console.log("WAVE55_MCP_DENIAL_PASS");
    }finally{await writer.close().catch(()=>{});}
  }finally{release();await sibling?.close().catch(()=>{});await ep.unroute(provider).catch(()=>{});await vp.unroute(provider).catch(()=>{});await reader.close();}
}
