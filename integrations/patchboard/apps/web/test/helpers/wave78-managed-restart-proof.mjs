import assert from "node:assert/strict";
import {expect} from "@playwright/test";
import {DatabaseSync} from "node:sqlite";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {navigateStyled} from "./styled-navigation.mjs";

const exec=promisify(execFile),server=fileURLToPath(new URL("../../../server/",import.meta.url));
const root="/patchboard-private/api/assistant-model/",opt={timeout:30000};
const notice="A previous managed turn may be incomplete. Reloading does not retry it.";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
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
export async function managedRestartProof({owner,board,origin,api,save,restartOwner}){
  let page=owner.page,mode="board",lose=false;
  const scope={subjectId:owner.identity.id,accountId:owner.identity.accountId},calls=[],errors=[],results=[];
  const tmp=await mkdtemp(join(tmpdir(),"wave78-browser-usage-")),file=join(tmp,"usage.sqlite");
  const scopeKey=JSON.stringify([scope.subjectId,scope.accountId]);
  const workerModule=new URL("../../../server/test/helpers/wave77-usage-race.mjs",import.meta.url).href;
  const childCode=`
    const [moduleUrl,file,scope,runId]=process.argv.slice(1);
    const {runUsageWorkers}=await import(moduleUrl);
    const [result]=await runUsageWorkers(file,[{scope:JSON.parse(scope),runId}]);
    console.log(JSON.stringify(result));
  `;
  const runMeter=async runId=>{
    const {stdout}=await exec(process.execPath,["--import","tsx","--input-type=module","-e",childCode,workerModule,file,JSON.stringify(scope),runId],
      {cwd:server,env:{PATH:process.env.PATH??"",HOME:process.env.HOME??"",TMPDIR:process.env.TMPDIR??tmpdir()},timeout:30000});
    return JSON.parse(stdout);
  };
  const usage=()=>{
    const db=new DatabaseSync(file,{readOnly:true});
    try{return {units:Number(db.prepare("SELECT count FROM wave77_accepted_units WHERE scope=?").get(scopeKey)?.count??0),
      runs:db.prepare("SELECT run_id AS runId,accepted_at_ms AS acceptedAt,expires_at_ms AS expiresAt FROM wave77_accepted_run WHERE scope=? ORDER BY run_id").all(scopeKey).map(r=>({...r})),
      counters:db.prepare("SELECT window,bucket,count FROM wave77_usage_counter WHERE scope=? ORDER BY window,bucket").all(scopeKey).map(r=>({...r}))}}
    finally{db.close()}
  };
  const check=route=>{
    const r=route.request(),h=r.headers();
    assert.equal(new URL(r.url()).origin,origin);assert.equal(h["x-expected-subject-id"],scope.subjectId);assert.equal(h["x-expected-account-id"],scope.accountId);
    assert.equal(h.authorization,undefined);assert.equal(h["x-provider-key"],undefined);return r;
  };
  const discover=async route=>{try{
    const r=check(route);assert.equal(r.method(),"GET");assert.equal(r.headers()["x-run-id"],undefined);
    await route.fulfill({json:{...scope,auto:true,models:["fixture-lite"]}});
  }catch(e){errors.push(String(e));await route.abort().catch(()=>{})}};
  const complete=async route=>{try{
    const r=check(route),runId=r.headers()["x-run-id"];assert.equal(r.method(),"POST");assert.match(runId,uuid);
    const rows=await readOrigins(page),row=rows.find(x=>x.runId===runId);
    assert.ok(row,"origin must already be durable before transport");assert.equal(row.status,"pending");
    assert.equal(row.subjectId,scope.subjectId);assert.equal(row.accountId,scope.accountId);assert.equal(row.boardId,mode==="board"?board:"global");
    assert.match(row.submissionId,uuid);assert.ok(row.threadId);assert.deepEqual(Object.keys(row).sort(),["accountId","boardId","createdAt","key","runId","status","subjectId","submissionId","threadId"]);
    const admitted=await runMeter(runId);assert.equal(admitted.status,200);assert.equal(admitted.providerCalls,1);
    calls.push({mode,runId,submissionId:row.submissionId,threadId:row.threadId,lost:lose,providerCalls:admitted.providerCalls});
    if(lose)await route.abort("failed");else await route.fulfill({json:{...scope,choices:[{message:{role:"assistant",content:"Wave78 "+mode+" completed answer"}}]}});
  }catch(e){errors.push(String(e));await route.abort().catch(()=>{})}};
  const install=async()=>{await page.route("**"+root+"capabilities",discover);await page.route("**"+root+"complete",complete)};
  const openSettings=()=>page.getByRole("button",{name:"Model settings",exact:true});
  const routing=()=>page.getByLabel("Model routing",{exact:true});
  const input=()=>page.getByLabel(mode==="board"?"Ask this board":"Ask anything...");
  const selectManaged=async()=>{
    await openSettings().click();
    await expect.poll(()=>routing().evaluate(el=>Array.from(el.options,x=>x.value)),opt).toEqual(["","auto","fixture-lite"]);
    await routing().selectOption("auto");await page.getByRole("button",{name:"Done",exact:true}).click();
    await expect(input()).toBeEnabled(opt);
  };
  const send=async text=>{
    await expect(input()).toBeEnabled(opt);await input().fill(text);
    await page.getByRole("button",{name:"Send",exact:true}).click();
  };
  const readThread=async call=>{
    const response=await api(page,"assistant/threads/read?thread_id="+call.threadId);
    assert.equal(response.status,200);assert.ok(response.body.messages.some(m=>m.id===call.submissionId&&m.role==="user"));
    return response.body;
  };
  try{
    await install();
    await navigateStyled(page,origin+"/boards/"+board);
    await selectManaged();
    for(const surface of ["board","global"]){
      mode=surface;lose=false;
      if(mode==="global"){await navigateStyled(page,origin+"/chats");await selectManaged()}
      const initialCalls=calls.length;
      await send("Wave78 "+mode+" completed turn");
      await expect(page.getByRole("log")).toContainText("Wave78 "+mode+" completed answer",opt);
      await expect(input()).toBeEnabled(opt);
      await expect.poll(()=>calls.length,opt).toBe(initialCalls+1);
      const completedCall=calls.at(-1);
      await expect.poll(async()=> (await readOrigins(page)).find(x=>x.runId===completedCall.runId)?.status,opt).toBe("completed");
      const completedRecord=(await readOrigins(page)).find(x=>x.runId===completedCall.runId);
      assert.ok((await readThread(completedCall)).messages.some(m=>m.role==="assistant"&&m.content.markdown==="Wave78 "+mode+" completed answer"));
      lose=true;
      await send("Wave78 "+mode+" lost acknowledgement");
      await expect.poll(()=>calls.length,opt).toBe(initialCalls+2);
      const lostCall=calls.at(-1);assert.notEqual(lostCall.runId,completedCall.runId);assert.equal(lostCall.threadId,completedCall.threadId);
      await expect(page.getByText("Turn interrupted. Reload to reconcile a saved conversation command before retrying.",{exact:true}).first()).toBeVisible(opt);
      const before=(await readOrigins(page)).filter(x=>x.boardId===(mode==="board"?board:"global"));
      assert.deepEqual(before.find(x=>x.runId===completedCall.runId),completedRecord);
      const lostRecord=before.find(x=>x.runId===lostCall.runId);assert.equal(lostRecord.status,"pending");
      const transcript=await readThread(lostCall);
      assert.ok(!transcript.messages.some(m=>m.role==="assistant"&&m.content.markdown==="Wave78 "+mode+" lost acknowledgement answer"));
      const admitted=usage();assert.equal(admitted.units,initialCalls+2);assert.equal(admitted.runs.length,initialCalls+2);
      const route=mode==="board"?"/boards/"+board:"/chats/"+lostCall.threadId;
      page=await restartOwner();await install();
      await navigateStyled(page,origin+route);
      await expect(page.getByText(notice,{exact:true}).first()).toBeVisible(opt);
      await expect(input()).toBeEnabled(opt);
      const after=(await readOrigins(page)).filter(x=>x.boardId===(mode==="board"?board:"global"));
      assert.deepEqual(after,before);assert.deepEqual(await readThread(lostCall),transcript);
      assert.deepEqual(usage(),admitted);assert.equal(calls.length,initialCalls+2);
      results.push({surface,threadId:lostCall.threadId,completedRunId:completedCall.runId,recoveredRunId:lostCall.runId,recoveredStatus:lostRecord.status,
        completedStatus:completedRecord.status,usageBeforeRestart:admitted.units,usageAfterRestart:usage().units,
        providerCallsBeforeRestart:calls.reduce((n,x)=>n+x.providerCalls,0),providerCallsAfterRestart:calls.reduce((n,x)=>n+x.providerCalls,0),
        newInferenceRequestsOnRecovery:0,originalTranscriptUnchanged:true});
    }
    await navigateStyled(page,origin+"/chats");
    await expect(input()).toBeEnabled(opt);await expect(page.getByText(notice,{exact:true})).toHaveCount(0,opt);
    assert.equal(calls.length,4);assert.deepEqual(errors,[]);
    await save("wave78-managed-restart-result",{results,calls,usage:usage(),persistentProfileRestart:true,controlledFixtureMeter:true,liveProvider:false,otherThreadNoticeAbsent:true});
    console.log("WAVE78_MANAGED_RESTART_PASS");
  }finally{await rm(tmp,{recursive:true,force:true})}
}
