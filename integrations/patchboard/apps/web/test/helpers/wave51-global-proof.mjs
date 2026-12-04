import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

const provider="https://api.openai.com/v1/chat/completions",root="assistant/threads",opt={timeout:30000};
const stream=async(route,delta,finish="stop")=>{
  const chunk=(delta,finish_reason=null)=>({id:"wave51",object:"chat.completion.chunk",created:0,model:"fixture-model",choices:[{index:0,delta,finish_reason}]});
  await route.fulfill({contentType:"text/event-stream",body:"data: "+JSON.stringify(chunk(delta))+"\n\ndata: "+JSON.stringify(chunk({},finish))+"\n\ndata: [DONE]\n\n"});
};
const modelSettings=async p=>{
  await p.getByRole("button",{name:"Model settings",exact:true}).click();
  await p.getByLabel("Model ID",{exact:true}).fill("fixture-model");
  await p.getByLabel("Provider API key").fill("synthetic-test-key");
};
const read=async(api,p,id)=>{const r=await api(p,root+"/read?thread_id="+id);assert.equal(r.status,200);return r.body;};
const send=async(p,text)=>{await p.getByLabel("Ask anything...").fill(text);await p.getByRole("button",{name:"Send",exact:true}).click();};

export async function wave51GlobalProof({owner,board,origin,api,authorize,connect,success,save}){
  const p=owner.page,context=owner.context;
  const writer=await connect(await authorize(owner,board,"board:read board:write","Wave 51 explicit attachment seed"));
  const body="ATTACHMENT_ONLY_51_"+randomUUID(),id=randomUUID(),url="https://example.com/wave51";
  await writer.callTool({name:"write_note",arguments:{board_id:board,id,title:"Attachment sentinel",markdown:body,x:0,y:0,note_type:"rectangle"}}).then(success);
  const canvas=async()=> (await api(p,"canvas?board_id="+board)).body.entities;
  const before=await canvas();
  const calls=[];let fetchCalls=0,mode="plain",round=0,release,arrive;
  const gate=new Promise(resolve=>{release=resolve}),started=new Promise(resolve=>{arrive=resolve});
  const caps="**/patchboard-private/api/assistant-web/capabilities",fetchRoute="**/patchboard-private/api/assistant-web/fetch";
  await p.route(caps,route=>route.fulfill({contentType:"application/json",body:JSON.stringify({search:[],fetch:true,preview:false})}));
  await p.route(fetchRoute,async route=>{
    fetchCalls++;assert.deepEqual(route.request().postDataJSON(),{url});
    await route.fulfill({contentType:"application/json",body:JSON.stringify({url,title:"Controlled page",text:"Controlled fetch result"})});
  });
  await p.route(provider,async route=>{
    const req=route.request().postDataJSON();
    const tools=(req.tools??[]).map(t=>t.function.name);
    const messages=JSON.stringify(req.messages),last=req.messages.at(-1);
    calls.push({mode,tools,containsAttachment:messages.includes(body),containsBoard:messages.includes(board),lastRole:last.role});
    if(mode==="plain"||mode==="removed"||mode==="swap"){
      assert.equal(messages.includes(body),false);assert.equal(messages.includes(board),false);assert.deepEqual(tools,[]);
    }
    if(mode==="attached"){assert.deepEqual([...tools].sort(),["doc_search","edit_note","get_canvas_entity","search_notes"]);assert.ok(messages.includes(body)&&messages.includes(board)&&messages.includes(id));}
    if(mode==="swap"){arrive();await gate;return stream(route,{content:"Late account A answer"}).catch(()=>{});}
    if(mode==="deny"||mode==="allow"){
      assert.deepEqual(tools,["fetch"]);assert.ok(!messages.includes(body)&&!messages.includes(board));
      if(round++===0)return stream(route,{tool_calls:[{index:0,id:"fetch-"+mode,type:"function",function:{name:"fetch",arguments:JSON.stringify({url})}}]},"tool_calls");
      assert.equal(last.role,"tool");assert.match(last.content,mode==="deny"?/declin|denied/i:/Controlled fetch result/);
    }
    return stream(route,{role:"assistant",content:"Wave 51 "+mode+" answer"});
  });
  let sibling;
  const hydrationRoute="**/patchboard-private/api/assistant/threads/read?thread_id=*";
  let holdHydration=true,releaseHydration,heldHydrations=0,readsInFlight=0;
  const hydrationGate=new Promise(resolve=>{releaseHydration=resolve});
  const hydrationHandler=async route=>{
    if(!holdHydration)return route.continue();
    readsInFlight++;
    const response=await route.fetch();
    try{
      if(response.status()===200){
        const body=await response.json();
        if(body.thread.version===3&&body.messages.some(m=>m.role==="assistant"&&m.content.markdown==="Wave 51 plain answer")){
          heldHydrations++;await hydrationGate;
        }
      }
      await route.fulfill({response});
    }finally{readsInFlight--;await response.dispose();}
  };
  await p.route(hydrationRoute,hydrationHandler);
  try{
    await navigateStyled(p,origin+"/chats");
    await modelSettings(p);await p.getByRole("button",{name:"Done",exact:true}).click();
    const log=p.getByRole("log");
    const attach=p.getByRole("combobox",{name:"Attach board",exact:true});
    await send(p,"Plain global prompt");await expect(log).toContainText("Wave 51 plain answer",opt);
    const thread=new URL(p.url()).pathname.split("/").at(-1);
    // Actual committed read response, held unmodified. Visible streamed text
    // cannot unlock attachment while canonical v3 hydration is outstanding.
    await expect.poll(()=>heldHydrations,opt).toBeGreaterThan(0);
    await expect(attach).toBeDisabled(opt);
    holdHydration=false;releaseHydration();
    await expect(attach).toBeEnabled(opt);await attach.selectOption(board);
    await expect(p).toHaveURL(u=>u.searchParams.get("board_id")===board,opt);
    const attachedThread=await read(api,p,thread);
    assert.equal(attachedThread.thread.attachedBoardId,board);assert.equal(attachedThread.thread.version,4);
    await expect.poll(()=>readsInFlight,opt).toBe(0);await p.unroute(hydrationRoute,hydrationHandler);
    mode="attached";await send(p,"Read explicit board");await expect(log).toContainText("Wave 51 attached answer",opt);
    await p.getByRole("button",{name:"Remove attachment",exact:true}).click();
    await expect(p).toHaveURL(u=>!u.searchParams.has("board_id"),opt);
    const detachedThread=await read(api,p,thread);
    assert.equal(detachedThread.thread.attachedBoardId,null);assert.equal(detachedThread.thread.version,7);
    mode="removed";await send(p,"Detached prompt");await expect(log).toContainText("Wave 51 removed answer",opt);
    const detached=await read(api,p,thread);assert.ok(!JSON.stringify(detached).includes(body));
    assert.deepEqual(await canvas(),before);
    await modelSettings(p);
    const fetch=p.getByLabel("Enable URL fetch",{exact:true});
    await expect(fetch).toBeEnabled(opt);await fetch.check();await p.getByRole("button",{name:"Done",exact:true}).click();
    mode="deny";round=0;await send(p,"Fetch the controlled page, deny this time");
    const confirm=p.getByRole("alertdialog",{name:"Allow the assistant to fetch a web page?"});
    await expect(confirm).toContainText(url,opt);assert.equal(fetchCalls,0);
    await confirm.getByRole("button",{name:"Don't allow",exact:true}).click();
    await expect(log).toContainText("Wave 51 deny answer",opt);assert.equal(fetchCalls,0);
    mode="allow";round=0;await send(p,"Fetch the controlled page, allow this time");
    await expect(confirm).toContainText(url,opt);await confirm.getByRole("button",{name:"Allow once",exact:true}).click();
    await expect(log).toContainText("Wave 51 allow answer",opt);assert.equal(fetchCalls,1);
    const persisted=await read(api,p,thread);
    assert.ok(persisted.messages.some(m=>m.properties.reasoning?.reasoning.some(step=>step.name==="fetch"&&JSON.stringify(step.output).includes("Controlled fetch result"))));
    assert.deepEqual(await canvas(),before);
    await modelSettings(p);await expect(fetch).toBeEnabled(opt);await fetch.uncheck();await p.getByRole("button",{name:"Done",exact:true}).click();
    // Real session replacement in the same browser context while original tab stays mounted.
    // Use the ordinary sign-out + passkey registration UI in a sibling tab; no cookie copying.
    const draftMarker="Draft A only";
    const picker=p.getByRole("combobox",{name:"Conversation",exact:true});
    await picker.selectOption("");
    await p.getByLabel("Ask anything...").fill(draftMarker);
    await picker.selectOption(thread);
    await expect(p.getByLabel("Ask anything...")).toBeEnabled(opt);
    mode="swap";await send(p,"Account A held prompt");
    await Promise.race([started,new Promise((_,no)=>setTimeout(()=>no(Error("Held model did not start")),30000))]);
    const frozen=await read(api,p,thread);assert.equal(frozen.messages.at(-1).content.markdown,"Account A held prompt");
    await picker.selectOption("");
    await expect(p.getByLabel("Ask anything...")).toHaveValue(draftMarker,opt);
    // The existing draft is visible in A before the session changes, even while
    // the composer is disabled by the held turn. B must receive a clean state.
    assert.ok(owner.credential);
    sibling=await context.newPage();
    await navigateStyled(sibling,origin+"/boards");
    await sibling.getByRole("button",{name:"Toggle Sidebar",exact:true}).click();
    await sibling.locator('[data-sidebar="sidebar"]').getByRole("button",{name:"Sign out",exact:true}).click();
    await expect(sibling).toHaveURL(origin+"/signin",opt);
    const cdp=await context.newCDPSession(sibling);
    await cdp.send("WebAuthn.enable");
    const auth=await cdp.send("WebAuthn.addVirtualAuthenticator",{options:{protocol:"ctap2",transport:"internal",hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}});
    await navigateStyled(sibling,origin+"/signup");
    await sibling.getByRole("button",{name:"Create account with passkey",exact:true}).click();
    await expect(sibling).toHaveURL(origin+"/boards",opt);
    const b=(await api(sibling,"me")).body;assert.notEqual(b.accountId,owner.identity.accountId);
    await p.bringToFront();
    await expect.poll(async()=> (await api(p,"me")).body.accountId,opt).toBe(b.accountId);
    await expect(p.getByRole("combobox",{name:"Conversation",exact:true}).locator("option")).toHaveCount(1,opt);
    await expect(p.getByLabel("Ask anything...")).toBeDisabled(opt);
    release();
    await expect(log).not.toContainText("Late account A answer");
    await expect(log).not.toContainText("Account A held prompt");
    await expect(p.getByLabel("Ask anything...")).toHaveValue("",opt);
    assert.equal((await api(p,root+"/read?thread_id="+thread)).status,404);
    assert.deepEqual((await api(p,root+"?scope_key=global")).body.threads,[]);
    await sibling.bringToFront();await sibling.getByRole("button",{name:"Toggle Sidebar",exact:true}).click();
    await sibling.locator('[data-sidebar="sidebar"]').getByRole("button",{name:"Sign out",exact:true}).click();await expect(sibling).toHaveURL(origin+"/signin",opt);
    await cdp.send("WebAuthn.removeVirtualAuthenticator",auth);
    const authA=await cdp.send("WebAuthn.addVirtualAuthenticator",{options:{protocol:"ctap2",transport:"internal",hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}});
    await cdp.send("WebAuthn.addCredential",{...authA,credential:owner.credential});
    await sibling.getByRole("button",{name:"Sign in with passkey",exact:true}).click();
    await expect(sibling).toHaveURL(origin+"/boards",opt);
    await p.bringToFront();
    await expect.poll(async()=> (await api(p,"me")).body.accountId,opt).toBe(owner.identity.accountId);
    await expect(p.getByRole("combobox",{name:"Conversation",exact:true}).locator('option[value="'+thread+'"]')).toHaveCount(1,opt);
    await p.getByRole("combobox",{name:"Conversation",exact:true}).selectOption(thread);
    await expect(log).toContainText("Account A held prompt",opt);
    assert.deepEqual(await read(api,p,thread),frozen);
    await expect(log).not.toContainText("Late account A answer");
    await save("wave51-global-result",{attachmentExplicit:true,delayedCommittedHydration:true,heldHydrations,attachmentVersion:4,detachmentVersion:7,detachedNextPrompt:true,boardUnchanged:true,configuredFetchOnly:true,deniedRequests:0,allowedRequests:1,durableToolTrace:true,sameTabSessionReplacement:true,draftIsolation:true,originalThreadUnchangedAfterSwitch:true,scriptedProvider:true,controlledFetch:true,calls});
    console.log("WAVE51_GLOBAL_PASS");
  }finally{holdHydration=false;releaseHydration();release();await p.unroute(hydrationRoute,hydrationHandler).catch(()=>{});await sibling?.close().catch(()=>{});await p.unroute(provider).catch(()=>{});await p.unroute(caps).catch(()=>{});await p.unroute(fetchRoute).catch(()=>{});await writer.close();}
}
