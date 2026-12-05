import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {navigateStyled} from "./styled-navigation.mjs";

const root="/patchboard-private/api/assistant-model/",opt={timeout:30000};
const accessNotice="Managed model access denied. Reload to reconcile the conversation before retrying.";
const quotaNotice="Managed model allowance exhausted. Reload to reconcile the conversation before retrying.";
export async function managedDenialProof({owner,board,origin,api,save}){
  const page=owner.page,scope={subjectId:owner.identity.id,accountId:owner.identity.accountId};
  const calls=[],errors=[],fallback=[],runIds=[];
  let mode="board";
  const request=route=>{
    const r=route.request(),headers=r.headers();
    assert.equal(new URL(r.url()).origin,origin);
    assert.equal(headers["x-expected-account-id"],scope.accountId);assert.equal(headers["x-expected-subject-id"],scope.subjectId);
    assert.equal(headers.authorization,undefined);assert.equal(headers["x-provider-key"],undefined);
    return r;
  };
  const discover=async route=>{
    try{const r=request(route);assert.equal(r.method(),"GET");assert.equal(r.headers()["x-run-id"],undefined);
      await route.fulfill({json:{...scope,auto:true,models:["fixture-lite","fixture-pro"]}});
    }catch(error){errors.push(String(error));await route.abort().catch(()=>{});}
  };
  const deny=async route=>{
    try{
      const r=request(route),body=r.postDataJSON();
      assert.equal(r.method(),"POST");
      const runId=r.headers()["x-run-id"];
      assert.match(runId,/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
      runIds.push(runId);
      assert.equal(body.model,mode==="board"?"fixture-pro":"auto");
      assert.ok(body.messages.some(m=>m.role==="user"&&typeof m.content==="string"&&m.content.includes("Wave76 "+mode+" denial")));
      assert.ok(!JSON.stringify(body).includes("synthetic-wave76-byok-key"));
      const status=mode==="board"?403:429;calls.push({mode,model:body.model,status});
      // Controlled denial occurs before any provider dispatch; no real
      // provider adapter is bound to the fixture or production server.
      await route.fulfill({status,json:{error:"MANAGED_MODEL_UNAVAILABLE"}});
    }catch(error){errors.push(String(error));await route.abort().catch(()=>{});}
  };
  const forbidden=async route=>{fallback.push(new URL(route.request().url()).hostname);await route.abort()};
  const capUrl="**"+root+"capabilities",completeUrl="**"+root+"complete";
  const providerUrls=["https://api.openai.com/**","https://openrouter.ai/**"];
  const settings=()=>page.getByRole("button",{name:"Model settings",exact:true});
  const routing=()=>page.getByLabel("Model routing",{exact:true});
  const options=()=>routing().evaluate(el=>Array.from(el.options,o=>o.value));
  const done=()=>page.getByRole("button",{name:"Done",exact:true}).click();
  const snapshot=async()=>{const r=await api(page,"canvas?board_id="+board);assert.equal(r.status,200);return r.body.entities.sort((a,b)=>a.id.localeCompare(b.id))};
  const before=await snapshot();
  try{
    await page.route(capUrl,discover);await page.route(completeUrl,deny);
    for(const url of providerUrls)await page.route(url,forbidden);
    await navigateStyled(page,origin+"/boards/"+board);
    await settings().click();await expect.poll(options,opt).toEqual(["","auto","fixture-lite","fixture-pro"]);
    // Store synthetic BYOK preferences to prove explicit managed denial
    // cannot silently use an existing key. All external traffic is blocked.
    await page.getByLabel("Provider",{exact:true}).selectOption("openai");
    await page.getByLabel("Model ID",{exact:true}).fill("fixture-byok-model");
    await page.getByLabel("Provider API key",{exact:true}).fill("synthetic-wave76-byok-key");
    await page.getByLabel("Remember provider keys on this device",{exact:true}).check();
    await routing().selectOption("fixture-pro");await done();
    const boardInput=page.getByLabel("Ask this board");
    await expect(boardInput).toBeEnabled(opt);await boardInput.fill("Wave76 board denial");
    await page.getByRole("button",{name:"Send",exact:true}).click();
    await expect(page.getByText(accessNotice,{exact:true}).first()).toBeVisible(opt);
    assert.deepEqual(calls,[{mode:"board",model:"fixture-pro",status:403}]);
    assert.deepEqual(await snapshot(),before);assert.deepEqual(fallback,[]);
    mode="global";
    await navigateStyled(page,origin+"/chats");
    await expect(page.getByLabel("Attach board",{exact:true})).toHaveValue("",opt);
    await settings().click();await expect.poll(options,opt).toEqual(["","auto","fixture-lite","fixture-pro"]);
    await expect(routing()).toHaveValue("fixture-pro",opt);
    await routing().selectOption("");
    await expect(page.getByLabel("Model ID",{exact:true})).toHaveValue("fixture-byok-model",opt);
    await expect(page.getByLabel("Provider API key",{exact:true})).toHaveValue("synthetic-wave76-byok-key",opt);
    await routing().selectOption("auto");await done();
    const input=page.getByLabel("Ask anything...");
    await expect(input).toBeEnabled(opt);await input.fill("Wave76 global denial");
    await page.getByRole("button",{name:"Send",exact:true}).click();
    await expect(page.getByText(quotaNotice,{exact:true}).first()).toBeVisible(opt);
    await expect(input).toBeDisabled(opt);
    const id=new URL(page.url()).pathname.split("/").at(-1);
    const thread=await api(page,"assistant/threads/read?thread_id="+id);
    assert.equal(thread.status,200);assert.equal(thread.body.thread.scopeKey,"global");
    assert.equal(thread.body.thread.attachedBoardId??null,null);
    assert.ok(thread.body.messages.some(m=>m.role==="user"&&m.content.markdown==="Wave76 global denial"));
    assert.ok(!thread.body.messages.some(m=>m.role==="assistant"&&m.content.markdown.trim()));
    assert.deepEqual(await snapshot(),before);
    assert.deepEqual(calls,[{mode:"board",model:"fixture-pro",status:403},{mode:"global",model:"auto",status:429}]);
    assert.deepEqual(fallback,[]);assert.deepEqual(errors,[]);
    assert.equal(runIds.length,2);assert.equal(new Set(runIds).size,2);
    await save("wave76-managed-denial-result",{boardTierDenied:true,globalQuotaDenied:true,explicitManagedSelection:true,
      rememberedSyntheticByokRetained:true,byokFallbackCalls:0,controlledPreDispatchDenial:true,liveProvider:false,
      unchangedBoard:true,globalThreadId:id,globalUserPersisted:true,globalAssistantNotFabricated:true,reconciliationPreserved:true,distinctOriginRunIds:true,runIds,calls});
    console.log("WAVE76_MANAGED_DENIAL_PASS");
  }finally{
    await page.unroute(capUrl,discover).catch(()=>{});await page.unroute(completeUrl,deny).catch(()=>{});
    for(const url of providerUrls)await page.unroute(url,forbidden).catch(()=>{});
  }
}
