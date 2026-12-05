import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {randomUUID} from "node:crypto";
import {DatabaseSync} from "node:sqlite";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {navigateStyled} from "./styled-navigation.mjs";

const exec=promisify(execFile),server=fileURLToPath(new URL("../../../server/",import.meta.url));
const worker=fileURLToPath(new URL("../../../server/test/helpers/wave79-service-meter-worker.mjs",import.meta.url));
const root="/patchboard-private/api/",opt={timeout:30000};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const query="Wave79 controlled source",source="https://example.com/wave79",args={language:"python",code:"print(2+2)"};
const readOrigins=page=>page.evaluate(async()=>{
  const db=await new Promise((resolve,reject)=>{
    const r=indexedDB.open("dim0-jazz-managed-turn-origins-v1",1);
    r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
    r.onupgradeneeded=()=>{r.transaction.abort();reject(Error("Origin store missing"))};
  });
  try{return await new Promise((resolve,reject)=>{
    const r=db.transaction("origins","readonly").objectStore("origins").getAll();
    r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
  })}finally{db.close()}
});
export async function serviceRunProof({owner,board,origin,api,save,restartOwner}){
  let page=owner.page,phase="board",round=0,activeRun=null;
  const scope={subjectId:owner.identity.id,accountId:owner.identity.accountId},scopeKey=JSON.stringify([scope.subjectId,scope.accountId]);
  const calls=[],errors=[],results=[],discoveries=[];
  const tmp=await mkdtemp(join(tmpdir(),"wave79-browser-usage-")),file=join(tmp,"usage.sqlite");
  const usage=()=>{
    const db=new DatabaseSync(file,{readOnly:true});
    try{return {units:Number(db.prepare("SELECT count FROM wave77_accepted_units WHERE scope=?").get(scopeKey)?.count??0),
      runs:db.prepare("SELECT run_id AS runId,accepted_at_ms AS acceptedAt,expires_at_ms AS expiresAt FROM wave77_accepted_run WHERE scope=? ORDER BY run_id").all(scopeKey).map(r=>({...r})),
      counters:db.prepare("SELECT window,bucket,count FROM wave77_usage_counter WHERE scope=? ORDER BY window,bucket").all(scopeKey).map(r=>({...r}))}}
    finally{db.close()}
  };
  const accountHeader=async r=>assert.equal(await r.headerValue("x-expected-account-id"),scope.accountId);
  const checkBase=route=>{
    const r=route.request(),h=r.headers();
    assert.equal(new URL(r.url()).origin,origin);assert.equal(h.authorization,undefined);assert.equal(h["x-provider-key"],undefined);return r;
  };
  const admission=async(route,service)=>{
    const r=checkBase(route);assert.equal(r.method(),"POST");await accountHeader(r);
    const runId=await r.headerValue("x-run-id");assert.match(runId,uuid);
    const row=(await readOrigins(page)).find(x=>x.runId===runId);
    assert.ok(row,"origin must be durable before every correlated relay call");assert.equal(row.status,"pending");
    assert.equal(row.subjectId,scope.subjectId);assert.equal(row.accountId,scope.accountId);
    assert.equal(row.boardId,phase==="global"?"global":board);
    assert.ok(row.threadId);assert.match(row.submissionId,uuid);
    if(activeRun===null){assert.equal(service,"model");assert.ok(!calls.some(c=>c.runId===runId));activeRun=runId}
    assert.equal(runId,activeRun);
    const {stdout}=await exec(process.execPath,["--import","tsx",worker,file,JSON.stringify(scope),service,runId],
      {cwd:server,env:{PATH:process.env.PATH??"",HOME:process.env.HOME??"",TMPDIR:process.env.TMPDIR??tmpdir()},timeout:30000});
    const result=JSON.parse(stdout);assert.equal(result.status,200);assert.equal(result.providerCalls,1);
    assert.equal(result.charged,!calls.some(c=>c.runId===runId));
    calls.push({phase,service,runId,threadId:row.threadId,submissionId:row.submissionId,charged:result.charged,providerCalls:1});
    return row;
  };
  const guarded=fn=>async route=>{try{await fn(route)}catch(e){errors.push(String(e));await route.abort().catch(()=>{})}};
  const cap=kind=>guarded(async route=>{
    const r=checkBase(route);assert.equal(r.method(),"GET");assert.equal(await r.headerValue("x-run-id"),null);
    if(kind==="model"){await accountHeader(r);assert.equal(await r.headerValue("x-expected-subject-id"),scope.subjectId)}
    if(kind==="code")assert.equal(new URL(r.url()).searchParams.get("expected_account_id"),scope.accountId);
    discoveries.push(kind);
    await route.fulfill({json:kind==="model"?{...scope,auto:true,models:["fixture-lite"]}:kind==="web"?{search:["tavily"],fetch:true,preview:false}:{managed:true,byok:true}});
  });
  const reply=(route,message)=>route.fulfill({json:{...scope,choices:[{message:{role:"assistant",...message}}]}});
  const toolReply=(route,name,input)=>reply(route,{content:null,tool_calls:[{id:"fixture-"+phase+"-"+round,type:"function",function:{name,arguments:JSON.stringify(input)}}]});
  const handlers=[
    ["**"+root+"assistant-model/capabilities",cap("model")],
    ["**"+root+"assistant-web/capabilities",cap("web")],
    ["**"+root+"assistant-code/capabilities?*",cap("code")],
    ["**"+root+"assistant-model/complete",guarded(async route=>{
      const r=route.request();assert.equal(await r.headerValue("x-expected-subject-id"),scope.subjectId);
      const body=r.postDataJSON();assert.equal(body.model,"auto");
      const offered=(body.tools??[]).map(t=>t.function.name);
      await admission(route,"model");round++;
      if(round===1){
        const name=phase==="global"?"code_interpreter":"web_search";assert.ok(offered.includes(name));
        return toolReply(route,name,phase==="global"?args:{query});
      }
      const last=body.messages.at(-1);assert.equal(last.role,"tool");const result=JSON.parse(last.content);
      if(phase==="board"&&round===2){
        assert.equal(result.results[0].url,source);assert.ok(offered.includes("fetch"));
        return toolReply(route,"fetch",{url:source});
      }
      if(phase==="board"){assert.equal(round,3);assert.equal(result.text,"Controlled page evidence")}
      else if(phase==="denied"){assert.equal(round,2);assert.ok(result.error||result.message)}
      else {assert.equal(round,2);assert.equal(result.stdout,"4");assert.ok(result.ok)}
      return reply(route,{content:"Wave79 "+phase+" final answer"});
    })],
    ["**"+root+"assistant-web/search",guarded(async route=>{
      assert.equal(phase,"board");assert.deepEqual(route.request().postDataJSON(),{query,engine:"tavily"});
      await admission(route,"search");await route.fulfill({json:{answer:"",results:[{url:source,title:"Fixture source",content:"Controlled search evidence"}]}});
    })],
    ["**"+root+"assistant-web/fetch",guarded(async route=>{
      assert.equal(phase,"board");assert.deepEqual(route.request().postDataJSON(),{url:source});
      await admission(route,"fetch");await route.fulfill({json:{url:source,title:"Fixture source",text:"Controlled page evidence"}});
    })],
    ["**"+root+"assistant-code/run?*",guarded(async route=>{
      assert.equal(phase,"global");const r=route.request(),params=new URL(r.url()).searchParams;
      assert.equal(params.get("scope"),"global");assert.equal(params.get("expected_account_id"),scope.accountId);assert.equal(params.has("board_id"),false);
      const threadId=params.get("thread_id"),thread=await api(page,"assistant/threads/read?thread_id="+threadId);
      assert.equal(thread.status,200);assert.equal(thread.body.thread.attachedBoardId??null,null);assert.equal(Number(params.get("expected_version")),thread.body.thread.version);
      assert.deepEqual(r.postDataJSON(),args);
      const row=await admission(route,"code");assert.equal(row.threadId,threadId);
      await route.fulfill({json:{status:"success",stdout:"4",stderr:"",duration_ms:1}});
    })],
  ];
  const install=async()=>{for(const [pattern,handler] of handlers)await page.route(pattern,handler)};
  const button=(name,where=page)=>where.getByRole("button",{name,exact:true});
  const input=()=>page.getByLabel(phase==="global"?"Ask anything...":"Ask this board");
  const decide=async(title,decision,expectedServices)=>{
    const dialog=page.getByRole("alertdialog",{name:title});
    await expect(dialog).toBeVisible(opt);
    assert.equal(calls.filter(c=>c.phase===phase&&c.service!=="model").length,expectedServices);
    await button(decision,dialog).click();
  };
  const send=async()=>{
    round=0;activeRun=null;
    await expect(input()).toBeEnabled(opt);await input().fill("Wave79 "+phase+" question");
    await button("Send").click();
  };
  const settle=async(expectedOrder,expectedUnits)=>{
    await expect(page.getByRole("log")).toContainText("Wave79 "+phase+" final answer",opt);
    await expect(input()).toBeEnabled(opt);
    const own=calls.filter(c=>c.phase===phase);
    assert.deepEqual(own.map(c=>c.service),expectedOrder);assert.equal(new Set(own.map(c=>c.runId)).size,1);
    assert.deepEqual(own.map(c=>c.charged),[true,...own.slice(1).map(()=>false)]);
    assert.equal(usage().units,expectedUnits);
    await expect.poll(async()=> (await readOrigins(page)).find(x=>x.runId===activeRun)?.status,opt).toBe("completed");
    const record=(await readOrigins(page)).find(x=>x.runId===activeRun);
    const transcript=await api(page,"assistant/threads/read?thread_id="+record.threadId);
    assert.equal(transcript.status,200);
    assert.ok(transcript.body.messages.some(m=>m.role==="user"&&m.id===record.submissionId));
    assert.ok(transcript.body.messages.some(m=>m.role==="assistant"&&m.content.markdown==="Wave79 "+phase+" final answer"));
    results.push({phase,runId:activeRun,threadId:record.threadId,providerCalls:own.length,acceptedUnits:1,orderedServices:expectedOrder});
    return {record,transcript:transcript.body,answer:"Wave79 "+phase+" final answer"};
  };
  const restart=async(path,observations)=>{
    const beforeUsage=usage(),beforeCalls=calls.length,beforeOrigins=await readOrigins(page);
    page=await restartOwner();await install();await navigateStyled(page,origin+path);
    await expect(input()).toBeEnabled(opt);
    // Compact answer card deliberately renders only the latest reply. Use the
    // existing full-chat control for historical answer and thread assertions.
    if(path.startsWith("/boards/")){
      const pick=page.getByLabel("Conversation",{exact:true});
      if(!await pick.isVisible())await page.locator('[data-coachmark="ai-island"]').getByRole("button",{name:"Open full chat",exact:true}).click();
      await expect(pick).toHaveValue(observations[0].record.threadId,opt);
    }
    for(const obs of observations)await expect(page.getByRole("log")).toContainText(obs.answer,opt);
    assert.deepEqual(await readOrigins(page),beforeOrigins);
    for(const obs of observations)assert.deepEqual((await api(page,"assistant/threads/read?thread_id="+obs.record.threadId)).body,obs.transcript);
    assert.deepEqual(usage(),beforeUsage);assert.equal(calls.length,beforeCalls);
    return {usageBefore:beforeUsage.units,usageAfter:usage().units,providerCallsBefore:beforeCalls,providerCallsAfter:calls.length,newDispatches:0};
  };
  try{
    await install();await navigateStyled(page,origin+"/boards/"+board);
    await button("Model settings").click();
    const routing=page.getByLabel("Model routing",{exact:true});
    await expect(routing.locator('option[value="auto"]')).toHaveCount(1,opt);await routing.selectOption("auto");
    await button("Web search").click();const search=page.getByLabel("Search provider",{exact:true});
    await expect(search.locator('option[value="tavily"]')).toHaveCount(1,opt);await search.selectOption("tavily");
    await page.getByLabel("Enable URL fetch",{exact:true}).check();await button("Done").click();
    await send();await decide("Allow the assistant to search the web?","Allow once",0);
    await decide("Allow the assistant to fetch a web page?","Allow once",1);
    const first=await settle(["model","search","model","fetch","model"],1);
    phase="denied";await send();await decide("Allow the assistant to search the web?","Don't allow",0);
    const denied=await settle(["model","model"],2);assert.notEqual(first.record.runId,denied.record.runId);
    assert.equal(first.record.threadId,denied.record.threadId);
    await save("wave79-board-before-restart",{results:[...results],calls:[...calls],usage:usage()});
    const boardRestart=await restart("/boards/"+board,[denied]);
    await expect(page.getByRole("log")).toContainText("Wave79 board final answer",opt);
    await expect(page.getByRole("log")).toContainText("Wave79 denied final answer",opt);
    phase="global";await navigateStyled(page,origin+"/chats");
    await button("Model settings").click();
    await expect(page.getByLabel("Model routing",{exact:true})).toHaveValue("auto",opt);
    await expect(page.getByLabel("Enable code interpreter",{exact:true})).toBeEnabled(opt);
    await page.getByLabel("Enable code interpreter",{exact:true}).check();
    await expect(page.getByLabel("Always allow running code",{exact:true})).not.toBeChecked();
    await button("Done").click();
    await send();await decide("Allow the assistant to run this code?","Allow once",0);
    const global=await settle(["model","code","model"],3);
    const globalRestart=await restart("/chats/"+global.record.threadId,[global]);
    const wrongAccount=randomUUID(),badHeaders={origin,"x-expected-account-id":wrongAccount,"x-run-id":global.record.runId};
    const webDenied=await page.request.post(origin+root+"assistant-web/search",{headers:badHeaders,data:{query,engine:"tavily"}});
    assert.equal(webDenied.status(),403);
    const parseDenied=await page.request.post(origin+root+"document-parser?board_id="+board,{headers:{...badHeaders,"content-type":"application/pdf"},data:Buffer.from("%PDF-")});
    assert.equal(parseDenied.status(),403);
    const version=global.transcript.thread.version;
    const codeDenied=await page.request.post(origin+root+"assistant-code/run?scope=global&expected_account_id="+wrongAccount+"&thread_id="+global.record.threadId+"&expected_version="+version,{headers:badHeaders,data:args});
    assert.equal(codeDenied.status(),403);
    const wrongOrigin=await page.request.post(origin+root+"assistant-web/fetch",{headers:{origin:"https://wrong.invalid","x-expected-account-id":scope.accountId,"x-run-id":global.record.runId},data:{url:source}});
    assert.equal(wrongOrigin.status(),403);
    assert.equal(calls.length,10);assert.equal(usage().units,3);assert.equal(new Set(calls.map(c=>c.runId)).size,3);
    assert.deepEqual(errors,[]);assert.ok(["model","web","code"].every(k=>discoveries.includes(k)));
    await save("wave79-service-run-result",{results,calls,usage:usage(),boardRestart,globalRestart,
      deniedServiceRequests:0,capabilitiesHeaderFree:true,wrongAccountRealHttp:[webDenied.status(),parseDenied.status(),codeDenied.status()],
      wrongOriginRealHttp:wrongOrigin.status(),persistentProfileRestart:true,controlledFixtureMeter:true,liveProvider:false});
    console.log("WAVE79_SERVICE_RUN_PASS");
  }finally{await rm(tmp,{recursive:true,force:true})}
}
