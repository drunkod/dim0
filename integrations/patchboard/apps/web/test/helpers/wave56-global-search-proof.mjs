import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

const provider="https://api.openai.com/v1/chat/completions",opt={timeout:30000};
const stream=async(route,delta,finish="stop")=>{
  const chunk=(delta,finish_reason=null)=>({id:"wave56",object:"chat.completion.chunk",created:0,model:"fixture-model",choices:[{index:0,delta,finish_reason}]});
  await route.fulfill({contentType:"text/event-stream",body:"data: "+JSON.stringify(chunk(delta))+"\n\ndata: "+JSON.stringify(chunk({},finish))+"\n\ndata: [DONE]\n\n"});
};
const callDelta=(name,args)=>({tool_calls:[{index:0,id:"wave56-"+name,type:"function",function:{name,arguments:JSON.stringify(args)}}]});
const names=req=>(req.tools??[]).map(t=>t.function.name).sort();

export async function wave56GlobalSearchProof({owner,editor,viewer,board,origin,api,authorize,connect,success,save}){
  const op=owner.page,ep=editor.page,vp=viewer.page,note=randomUUID(),otherNote=randomUUID(),requestId=randomUUID();
  const query="Wave56 sentinel "+randomUUID(),initial="x".repeat(1950)+" "+query,updated="Wave56 confirmed update "+randomUUID(),title="Same note title";
  const seed=async(boardId,id)=>api(op,"canvas/write-note",{board_id:boardId,id,title,markdown:initial,x:0,y:0,note_type:"rectangle"});
  assert.equal((await seed(board,note)).status,201);
  const created=await api(op,"boards",{title:"Wave56 second accessible board"});assert.equal(created.status,201);
  const other=created.body.board_id;
  assert.equal((await seed(other,otherNote)).status,201);
  const join=async(person,b,role)=>{
    const invite=await api(op,"invite",{board_id:b,role});assert.equal(invite.status,201);
    const link=new URL(invite.body.invite_url);
    const token=new URLSearchParams(link.hash.slice(1)).get("invite")??link.searchParams.get("invite");assert.ok(token);
    assert.equal((await api(person.page,"join",{board_id:b,token})).status,200);
  };
  await join(editor,board,"editor");await join(editor,other,"editor");await join(viewer,board,"viewer");
  const readSearch=async(b)=>{const r=await api(ep,"canvas/search",{board_id:b,query});assert.equal(r.status,200);return r.body;};
  const attachedSearch=await readSearch(board),otherSearch=await readSearch(other);
  assert.deepEqual(attachedSearch.matches.map(m=>m.id),[note]);assert.deepEqual(otherSearch.matches.map(m=>m.id),[otherNote]);
  const snapshot=async b=>{const r=await api(op,"canvas?board_id="+b);assert.equal(r.status,200);return r.body.entities;};
  const untouched=await snapshot(other);
  const reader=await connect(await authorize(viewer,board,"board:read","Wave56 independent reader"));
  const call=(name,args)=>reader.callTool({name,arguments:{board_id:board,...args}}).then(success);
  const before=await call("get_canvas_entity",{entity_id:note});
  assert.equal(before.version,1);assert.equal(before.payload.content.markdown,initial);
  const mcpSearch=await call("search_notes",{query});assert.deepEqual(mcpSearch,attachedSearch);
  let round=0,viewerRound=0,searches=0,patches=0,dispatchedId=null;
  const transport=[],calls=[];
  const observed=request=>{
    const url=new URL(request.url());
    if(url.origin!==origin)return;
    if(url.pathname==="/patchboard-private/api/canvas/search"&&request.method()==="POST"){searches++;transport.push({kind:"search",body:request.postDataJSON()});}
    if(url.pathname==="/patchboard-private/api/canvas/patch"&&request.method()==="POST"){patches++;transport.push({kind:"patch",body:request.postDataJSON()});}
  };
  const attach=async p=>{
    await navigateStyled(p,origin+"/chats");
    await p.getByRole("button",{name:"Model settings",exact:true}).click();
    await p.getByLabel("Model ID",{exact:true}).fill("fixture-model");
    await p.getByLabel("Provider API key",{exact:true}).fill("synthetic-test-key");
    await p.getByRole("button",{name:"Done",exact:true}).click();
    const picker=p.getByRole("combobox",{name:"Attach board",exact:true});
    await expect(picker).toBeEnabled(opt);await picker.selectOption(board);await expect(picker).toHaveValue(board,opt);
    await expect(p.getByLabel("Ask anything...")).toBeEnabled(opt);
  };
  const send=async(p,text)=>{await p.getByLabel("Ask anything...").fill(text);await p.getByRole("button",{name:"Send",exact:true}).click();};
  ep.on("request",observed);
  await ep.route(provider,async route=>{
    const req=route.request().postDataJSON();calls.push({role:"editor",round,tools:names(req)});
    assert.deepEqual(names(req),["doc_search","edit_note","get_canvas_entity","search_notes"]);
    if(round===0){
      const message=req.messages.at(-1).content;
      const snapshot=message.split("<attached_board>")[1]?.split("</attached_board>")[0];assert.ok(snapshot);
      assert.ok(message.split("<attached_board>")[0].includes(query));assert.ok(!message.split("<attached_board>")[0].includes(note));
      assert.ok(!snapshot.includes(query),"Search term must be outside the bounded snapshot");
      assert.ok(!snapshot.includes(otherNote));
      round++;return stream(route,callDelta("search_notes",{query}),"tool_calls");
    }
    const result=JSON.parse(req.messages.at(-1).content);
    if(round===1){
      assert.deepEqual(result,mcpSearch);assert.equal(result.next_offset,null);assert.equal(result.matches.length,1);
      dispatchedId=result.matches[0].id;assert.equal(dispatchedId,note);assert.notEqual(dispatchedId,otherNote);
      round++;return stream(route,callDelta("get_canvas_entity",{entity_id:dispatchedId}),"tool_calls");
    }
    if(round===2){
      assert.deepEqual(result,before);
      round++;return stream(route,callDelta("edit_note",{entity_id:result.id,expected_version:result.version,request_id:requestId,markdown:updated}),"tool_calls");
    }
    assert.equal(round++,3);assert.equal(result.id,dispatchedId);assert.equal(result.version,2);assert.equal(result.payload.content.markdown,updated);
    return stream(route,{content:"Wave56 search and edit committed"});
  });
  await vp.route(provider,async route=>{
    const req=route.request().postDataJSON();calls.push({role:"viewer",round:viewerRound,tools:names(req)});
    assert.deepEqual(names(req),["doc_search","get_canvas_entity","search_notes"]);
    if(viewerRound++===0)return stream(route,callDelta("search_notes",{query:"Wave56 confirmed update"}),"tool_calls");
    const result=JSON.parse(req.messages.at(-1).content);
    assert.deepEqual(result.matches.map(m=>m.id),[note]);assert.equal(result.matches[0].version,2);
    return stream(route,{content:"Wave56 Viewer search complete"});
  });
  try{
    await attach(ep);
    await send(ep,"Find the note containing "+query+" and replace its body with the confirmed update.");
    await expect(ep.getByRole("log")).toContainText("Wave56 search and edit committed",opt);
    const edited=await call("get_canvas_entity",{entity_id:note});
    assert.equal(edited.id,note);assert.equal(edited.version,2);assert.equal(edited.payload.content.markdown,updated);
    assert.equal(edited.updatedBy,editor.identity.accountId);assert.equal(searches,1);assert.equal(patches,1);
    assert.deepEqual(transport,[{kind:"search",body:{board_id:board,query}},{kind:"patch",body:{board_id:board,entity_id:note,expected_version:1,request_id:requestId,field_patch:{content_markdown:updated}}}]);
    assert.deepEqual(await snapshot(other),untouched);
    await attach(vp);await send(vp,"Find the confirmed update.");
    await expect(vp.getByRole("log")).toContainText("Wave56 Viewer search complete",opt);
    const thread=new URL(ep.url()).pathname.split("/").at(-1);
    const history=await api(ep,"assistant/threads/read?thread_id="+thread);assert.equal(history.status,200);
    const steps=history.body.messages.flatMap(m=>m.properties.reasoning?.reasoning??[]);
    assert.deepEqual(steps.map(s=>s.name),["search_notes","get_canvas_entity","edit_note"]);
    // Verify native hydration via the real server response, not a Sheet-only
    // editor locator. Forward the complete upstream response unmodified.
    await ep.bringToFront();
    const boardUrl=origin+"/boards/"+board;
    await navigateStyled(ep,boardUrl);
    const host=ep.locator("[data-canvas-host]");
    await expect(host).toBeVisible(opt);
    const hydrationUrl=u=>u.origin===origin&&u.pathname==="/patchboard-private/api/canvas"&&u.searchParams.get("board_id")===board;
    let capture=false;
    const records=[];
    const captureHydration=async route=>{
      if(!capture||route.request().method()!=="GET")return route.fallback();
      const response=await route.fetch();
      if(response.status()===200){
        const record=(await response.json()).entities.find(e=>e.id===note);
        if(record)records.push(record);
      }
      await route.fulfill({response});
    };
    await ep.route(hydrationUrl,captureHydration);
    try{
      // Navigate away first so a preceding hydration cannot satisfy the
      // assertion. Then mount the board, clear observations and reload it.
      await ep.goto("about:blank");
      capture=true;await navigateStyled(ep,boardUrl);
      await expect.poll(()=>records.length,opt).toBeGreaterThan(0);
      assert.deepEqual(records.at(-1),edited);
      capture=false;records.length=0;
      // The first complete mount has no pending initial hydration. A reload
      // obtains a fresh snapshot through the browser's real Jazz request.
      capture=true;await ep.reload({waitUntil:"load"});
      await expect(host).toBeVisible(opt);
      await expect.poll(()=>records.length,opt).toBeGreaterThan(0);
      assert.deepEqual(records.at(-1),edited);assert.equal(records.at(-1).payload.label.markdown,title);
    }finally{capture=false;await ep.unroute(hydrationUrl,captureHydration);}
    const afterReload=await api(ep,"canvas?board_id="+board);assert.equal(afterReload.status,200);
    assert.deepEqual(afterReload.body.entities.find(e=>e.id===note),edited);
    assert.deepEqual(await call("get_canvas_entity",{entity_id:note}),edited);
    assert.deepEqual(await snapshot(other),untouched);
    await save("wave56-global-search-result",{boardId:board,otherBoardId:other,entityId:note,otherEntityId:otherNote,versionBefore:before.version,versionAfter:edited.version,searches,patches,writerMatches:true,bodyMatches:true,sameTextOtherBoardUnchanged:true,bothBoardsAccessible:true,searchOutsideSnapshot:true,viewerSearch:true,privateTrace:true,rehydrationMatchesMcp:true,nativeHydrationResponseForwardedUnmodified:true,scriptedProvider:true,calls});
    console.log("WAVE56_GLOBAL_SEARCH_PASS");
  }finally{ep.off("request",observed);await ep.unroute(provider).catch(()=>{});await vp.unroute(provider).catch(()=>{});await reader.close();}
}
