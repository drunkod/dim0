import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";
const provider="https://api.openai.com/v1/chat/completions",opt={timeout:30000};
const stream=(route,delta,finish="stop")=>{
  const chunk=(delta,finish_reason=null)=>({id:"wave64-attach",object:"chat.completion.chunk",created:0,model:"fixture-model",choices:[{index:0,delta,finish_reason}]});
  return route.fulfill({contentType:"text/event-stream",body:"data: "+JSON.stringify(chunk(delta))+"\n\ndata: "+JSON.stringify(chunk({},finish))+"\n\ndata: [DONE]\n\n"});
};
const call=(name,args)=>({tool_calls:[{index:0,id:"wave64-"+name,type:"function",function:{name,arguments:JSON.stringify(args)}}]});
export async function attachedTraceProof({owner,browser,board,origin,api,authorize,connect,success,save}){
  const p=owner.page,root="assistant/threads",id=randomUUID(),query="Wave64 unique sentinel",body="Wave64 revised note",docQuery="wave64quasar",title="Wave64 source.md";
  const read=async(page,thread)=>{const r=await api(page,root+"/read?thread_id="+thread);assert.equal(r.status,200);return r.body;};
  const writer=await connect(await authorize(owner,board,"board:read board:write","Wave64 attached trace fixture"));
  let second,round=0,handler;
  try{
    await writer.callTool({name:"write_note",arguments:{board_id:board,id,title:query,markdown:query,x:0,y:0,note_type:"rectangle"}}).then(success);
    const get=()=>writer.callTool({name:"get_canvas_entity",arguments:{board_id:board,entity_id:id}}).then(success);
    const before=await get();assert.equal(before.version,1);
    await navigateStyled(p,origin+"/boards/"+board);
    await expect(p.locator("[data-canvas-host]")).toBeVisible(opt);
    await p.getByRole("button",{name:"More actions",exact:true}).click();
    await p.getByRole("menuitem",{name:/^Document/}).click();
    const upload=p.getByRole("dialog",{name:"Upload a document"});
    await upload.locator('input[type="file"]').setInputFiles({name:title,mimeType:"text/markdown",buffer:Buffer.from("# Research\n\n"+docQuery+" is blue.")});
    const saved=p.waitForResponse(r=>r.url().includes("/canvas/write-document")&&r.request().method()==="POST");
    await upload.getByRole("button",{name:"Upload & Parse"}).click();const response=await saved;assert.equal(response.status(),201);
    const document=await response.json(),expectedDoc=await writer.callTool({name:"doc_search",arguments:{board_id:board,query:docQuery}}).then(success);
    assert.equal(expectedDoc.results[0].docId,document.id);const chunk=expectedDoc.results[0].chunkId;
    handler=async route=>{
      const req=route.request().postDataJSON(),names=(req.tools??[]).map(t=>t.function.name).sort();
      assert.deepEqual(names,["doc_search","edit_note","get_canvas_entity","search_notes"]);
      if(round++===0)return stream(route,call("search_notes",{query}),"tool_calls");
      const result=JSON.parse(req.messages.at(-1).content);
      if(round===2){assert.equal(result.matches[0].id,id);return stream(route,call("get_canvas_entity",{entity_id:id}),"tool_calls");}
      if(round===3){assert.equal(result.id,id);assert.equal(result.version,1);return stream(route,call("edit_note",{entity_id:id,expected_version:1,request_id:randomUUID(),markdown:body}),"tool_calls");}
      if(round===4){assert.equal(result.id,id);assert.equal(result.version,2);assert.equal(result.payload.content.markdown,body);return stream(route,call("doc_search",{query:docQuery}),"tool_calls");}
      assert.equal(round,5);assert.deepEqual(result,expectedDoc);
      return stream(route,{content:"Wave64 edit and citation committed: "+chunk});
    };
    await p.route(provider,handler);
    await navigateStyled(p,origin+"/chats");
    await p.getByRole("button",{name:"Model settings",exact:true}).click();
    await p.getByLabel("Model ID",{exact:true}).fill("fixture-model");
    await p.getByLabel("Provider API key",{exact:true}).fill("synthetic-test-key");
    await p.getByRole("button",{name:"Done",exact:true}).click();
    const picker=p.getByRole("combobox",{name:"Attach board",exact:true});
    await expect(picker).toBeEnabled(opt);await picker.selectOption(board);await expect(picker).toHaveValue(board,opt);
    const input=p.getByLabel("Ask anything...");await expect(input).toBeEnabled(opt);await input.fill("Find the note, edit it and cite the source.");
    await p.getByRole("button",{name:"Send",exact:true}).click();
    await expect(p.getByRole("log")).toContainText(chunk,opt);await expect(input).toBeEnabled(opt);
    const thread=new URL(p.url()).pathname.split("/").at(-1),committed=await read(p,thread);
    assert.equal(committed.thread.attachedBoardId,board);assert.equal(round,5);
    assert.deepEqual(committed.messages.flatMap(m=>m.properties.reasoning?.reasoning??[]).map(s=>s.name),["search_notes","get_canvas_entity","edit_note","doc_search"]);
    const revised=await get();assert.equal(revised.version,2);assert.equal(revised.payload.content.markdown,body);
    assert.ok(owner.credential,"Missing disposable fixture passkey");
    second=await browser.newContext({viewport:{width:1192,height:756},ignoreHTTPSErrors:true,serviceWorkers:"block"});
    await second.route("**/*",route=>{const u=new URL(route.request().url());return u.origin===origin||["data:","blob:"].includes(u.protocol)?route.continue():route.abort();});
    const p2=await second.newPage(),cdp=await second.newCDPSession(p2);
    await cdp.send("WebAuthn.enable");const auth=await cdp.send("WebAuthn.addVirtualAuthenticator",{options:{protocol:"ctap2",transport:"internal",hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}});
    // Reuse only the generated test credential in memory, never real credentials/cookies.
    await cdp.send("WebAuthn.addCredential",{...auth,credential:owner.credential});
    await navigateStyled(p2,origin+"/signin?next="+encodeURIComponent("/chats/"+thread));
    await p2.getByRole("button",{name:"Sign in with passkey",exact:true}).click();
    await expect(p2).toHaveURL(origin+"/chats/"+thread,opt);
    const identity=(await api(p2,"me")).body;assert.equal(identity.id,owner.identity.id);assert.equal(identity.accountId,owner.identity.accountId);
    await expect(p2.getByRole("combobox",{name:"Attach board",exact:true})).toHaveValue(board,opt);
    await expect(p2.getByRole("combobox",{name:"Conversation",exact:true})).toHaveValue(thread,opt);
    await expect(p2.getByRole("log")).toContainText(chunk,opt);
    const details=p2.getByRole("log").locator("details").filter({hasText:"doc_search:"});
    await details.locator("summary").click();
    await expect(details).toContainText(body,opt);await expect(details).toContainText(chunk,opt);
    assert.deepEqual(await read(p2,thread),committed);
    p2.once("dialog",d=>d.accept("Wave64 restored attached trace"));
    await p2.getByRole("button",{name:"Rename",exact:true}).click();
    await expect.poll(async()=> (await read(p2,thread)).thread.label,opt).toBe("Wave64 restored attached trace");
    await expect(p2.getByRole("button",{name:"Delete",exact:true})).toBeEnabled(opt);
    p2.once("dialog",d=>d.accept());await p2.getByRole("button",{name:"Delete",exact:true}).click();
    await expect(p2).toHaveURL(origin+"/chats",opt);
    await navigateStyled(p,origin+"/chats/"+thread);
    await expect(p.getByText("Conversation unavailable",{exact:true}).last()).toBeVisible(opt);
    assert.equal((await read(p2,thread)).thread.deleted,true);
    assert.deepEqual(await get(),revised);
    assert.deepEqual(await writer.callTool({name:"doc_search",arguments:{board_id:board,query:docQuery}}).then(success),expectedDoc);
    await save("wave64-attached-trace-result",{threadId:thread,boardId:board,entityId:id,chunkId:chunk,independentPasskey:true,exactAssociation:true,exactMessagesAndTrace:true,searchReadEditDocTrace:true,renameOnSecond:true,deleteOnSecond:true,boardAndDocumentUnchangedByThreadDelete:true,scriptedProvider:true});
    console.log("WAVE64_ATTACHED_TRACE_PASS");
  }finally{if(handler)await p.unroute(provider,handler).catch(()=>{});await second?.close().catch(()=>{});await writer.close()}
}
