import assert from "node:assert/strict";
import {fork} from "node:child_process";
import {fileURLToPath} from "node:url";
export const fixtureRunId=i=>"00000000-0000-4000-8000-"+i.toString(16).padStart(12,"0");
export const fixtureClock=Date.UTC(2026,11,5,12);
export const fixtureScope={subjectId:"subject-a",accountId:"account-a"};
export const otherScope={subjectId:"subject-b",accountId:"account-b"};
const script=fileURLToPath(new URL("./wave77-usage-worker.mjs",import.meta.url));
const sensitive=/^(PATCHBOARD_|DIM0_|VITE_|JAZZ_|BETTER_AUTH_|STRIPE_|OPENAI_|OPENROUTER_|MISTRAL_|TAVILY_|DAYTONA_|NEWSFEED_|DATABASE_URL$|APP_BASE_URL$)/;
export async function runUsageWorkers(file,jobs,now=fixtureClock){
  const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!sensitive.test(k)));
  const children=[];let timer;
  try{
    const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error("usage worker fixture deadline")),25000)});
    // Start both workers and wait until each independently opened the store.
    const handles=jobs.map(({scope,runId})=>{
      const proc=fork(script,[file,scope.subjectId,scope.accountId,runId,String(now)],{env,execArgv:["--import","tsx"],stdio:["ignore","ignore","pipe","ipc"]});
      children.push(proc);
      let readyResolve,resultResolve,errorReject,stderr="";
      const ready=new Promise(r=>readyResolve=r),result=new Promise(r=>resultResolve=r);
      const error=new Promise((_,reject)=>errorReject=reject);
      // Avoid unhandled rejection if a child fails during the ready phase.
      void error.catch(()=>{});
      const exited=new Promise(r=>proc.once("exit",(code,signal)=>r({code,signal})));
      proc.stderr.on("data",chunk=>{stderr=(stderr+String(chunk)).slice(-2000)});
      proc.on("error",errorReject);
      proc.on("message",msg=>{
        if(msg.kind==="ready")readyResolve(msg);
        else if(msg.kind==="result")resultResolve(msg);
        else if(msg.kind==="error")errorReject(Error(msg.message));
      });
      proc.once("exit",(code,signal)=>{if(code!==0||signal)errorReject(Error("usage worker failed "+code+" "+signal+": "+stderr))});
      return {proc,ready:Promise.race([ready,error]),result:Promise.race([result,error]),exited};
    });
    for(const h of handles)void h.result.catch(()=>{});
    const ready=await Promise.race([Promise.all(handles.map(h=>h.ready)),deadline]);
    assert.equal(new Set(ready.map(x=>x.pid)).size,jobs.length);
    for(const h of handles)h.proc.send("go");
    const results=await Promise.race([Promise.all(handles.map(h=>h.result)),deadline]);
    const exits=await Promise.race([Promise.all(handles.map(h=>h.exited)),deadline]);
    assert.ok(exits.every(e=>e.code===0&&e.signal===null));
    return results;
  }finally{
    clearTimeout(timer);
    for(const proc of children)if(proc.exitCode===null&&proc.signalCode===null)proc.kill("SIGKILL");
    await Promise.all(children.map(proc=>proc.exitCode!==null||proc.signalCode!==null?Promise.resolve():new Promise(r=>proc.once("exit",r))));
  }
}
