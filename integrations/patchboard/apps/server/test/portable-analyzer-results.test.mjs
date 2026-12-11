import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID,createHash} from "node:crypto";
import {mkdtemp,rm,readFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {spawnSync} from "node:child_process";
import {createJazz,sqlite} from "jazz-tools/backend";
import {app} from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with {type:"json"};
import {createPrototypeAnalyzerStore} from "../src/portable-analyzer-results.ts";
import {checkAccess,CanvasPermissionDenied,CanvasConflict} from "../src/canvas-entity-service.ts";
import {deletePrivateBoard} from "../src/board-deletion.ts";
process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;
const names=["impact.json","impact-report.html","impact-details.json"];
const hash=b=>createHash("sha256").update(b).digest("hex");
const readInput=async()=>{let raw="";for await(const chunk of process.stdin)raw+=chunk;return JSON.parse(raw);};
const open=path=>createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();

async function child(phase){
 const input=await readInput(),server=await open(input.path),db=server.db;
 try{
  const {board,other,owner,viewer,outsider}=input;
  const store=createPrototypeAnalyzerStore(db,board);
  if(phase==="publish"){
   await db.insert(app.boards,{title:"Synthetic private analyzer",ownerId:owner},{id:board}).wait({tier:"global"});
   await db.insert(app.boards,{title:"Other private board",ownerId:outsider},{id:other}).wait({tier:"global"});
   await db.insert(app.boardMembers,{boardId:board,userId:viewer,role:"viewer"}).wait({tier:"global"});
   const results=[];
   for(const raw of input.runs){
    const request={...raw,files:raw.files.map(f=>({...f,bytes:Buffer.from(f.bytes,"base64")}))};
    const before=(await db.all(app.portableAnalyzerRuns.where({boardId:board}))).length;
    await assert.rejects(()=>store.publish({...request,actorId:outsider}),CanvasPermissionDenied);
    const invalid={...request,files:request.files.slice(0,2)};
    await assert.rejects(()=>store.publish(invalid));assert.equal((await db.all(app.portableAnalyzerRuns.where({boardId:board}))).length,before);
    const result=await store.publish(request);
    assert.deepEqual(await store.publish(request),result);
    await assert.rejects(()=>store.publish({...request,executionId:randomUUID()}),CanvasConflict);
    results.push(result);
   }
   assert.equal((await db.all(app.portableAnalyzerRuns.where({boardId:board}))).length,2);
   assert.equal((await db.all(app.portableAnalyzerArtifacts.where({boardId:board}))).length,6);
   await assert.rejects(()=>checkAccess(db,board,viewer,true),CanvasPermissionDenied);
   console.log("RESULT "+JSON.stringify(results));
  }else if(phase==="read"){
   assert.equal((await db.all(app.portableAnalyzerRuns.where({boardId:board}))).length,2);
   const recovered=[];
   for(const result of input.results){
    const files=[];
    for(const name of names){
     const artifact=await store.read(viewer,result.runId,name);
     const download=await store.download(viewer,result.runId,name);
     assert.equal(download.headers.get("content-type"),"application/octet-stream");
     assert.equal(download.headers.get("content-disposition"),'attachment; filename="'+name+'"');
     assert.equal(download.headers.get("x-content-type-options"),"nosniff");
     assert.deepEqual(Buffer.from(await download.arrayBuffer()),Buffer.from(artifact.bytes));
     await assert.rejects(()=>store.read(outsider,result.runId,name),CanvasPermissionDenied);
     await assert.rejects(()=>createPrototypeAnalyzerStore(db,other).read(outsider,result.runId,name),CanvasPermissionDenied);
     files.push({name,sha256:artifact.sha256,bytes:Buffer.from(artifact.bytes).toString("base64")});
    }
    const row=await db.one(app.portableAnalyzerRuns.where({id:result.runId}));
    assert.equal(row.executionId,result.executionId);assert.equal(row.actorId,viewer);
    recovered.push({runId:result.runId,files});
   }
   const member=await db.one(app.boardMembers.where({boardId:board,userId:viewer}));
   await db.delete(app.boardMembers,member.id).wait({tier:"global"});
   await assert.rejects(()=>store.read(viewer,input.results[0].runId,names[0]),CanvasPermissionDenied);
   await deletePrivateBoard(db,{boardId:board,actorId:owner,requestId:randomUUID()});
   for(const table of [app.portableAnalyzerChunks,app.portableAnalyzerArtifacts,app.portableAnalyzerRuns])assert.equal((await db.all(table.where({boardId:board}))).length,0);
   console.log("RESULT "+JSON.stringify(recovered));
  }
 }finally{await server.close();}
}
if(process.argv[2]==="publish"||process.argv[2]==="read"){
 await child(process.argv[2]);
}else{
 const evidence=process.env.PORTABLE_ANALYZER_EVIDENCE;
 test((evidence?"six original report files":"generated synthetic reports")+": atomic publish, scoped replay, independent process restart and byte-exact download",async()=>{
  const path=await mkdtemp(join(tmpdir(),"portable-analyzer-jazz-"));
  const board=randomUUID(),other=randomUUID(),owner=randomUUID(),viewer=randomUUID(),outsider=randomUUID();
  const common={path,board,other,owner,viewer,outsider};
  const acceptance=evidence?JSON.parse(await readFile(join(evidence,"acceptance.json"),"utf8")):null;
  const runs=await Promise.all(["Demo","Prepared"].map(async mode=>{
   const proof=acceptance?.results.find(x=>x.mode===mode);
   if(evidence)assert.ok(proof);
   const executionId=proof?.runId??randomUUID();
   const files=await Promise.all(names.map(async name=>{
    const bytes=evidence?await readFile(join(evidence,"viewer-"+mode+"-verified-"+name)):Buffer.from(JSON.stringify({mode,name,data:"x".repeat(33000)}));
    if(proof){const f=proof.reports.find(x=>x.name===name);assert.equal(bytes.length,f.bytes);assert.equal(hash(bytes),f.sha256);}
    return {name,sha256:hash(bytes),bytes:bytes.toString("base64")};
   }));
   return {actorId:viewer,requestId:executionId,executionId,mode:mode==="Demo"?"demo":"run",analyzerVersion:"0.1",
    analyzerSha256:"a8c8f87d47bc078357f31e4504ed628b80fc189828a89329ca3a341fcdb39fbd",sourceCommit:"dc63c2a00199b90820018b5ba90b00961004a02a",
    ...(mode==="Prepared"?{prepared:{fixtureId:"synthetic-prepared-48f6965db21f1dfe74e69ed3822fe5a590864ecab3970062ecb8409013303aad",version:1,manifestSha256:"48f6965db21f1dfe74e69ed3822fe5a590864ecab3970062ecb8409013303aad"}}:{}),files};
  }));
  function invoke(phase,input){
   const env={...process.env};delete env.PORTABLE_ANALYZER_EVIDENCE;
   const result=spawnSync(process.execPath,["--import","tsx",fileURLToPath(import.meta.url),phase],{input:JSON.stringify(input),encoding:"utf8",env,maxBuffer:2*1024*1024,timeout:60000});
   assert.equal(result.status,0,result.stderr+"\\n"+result.stdout);
   const line=result.stdout.split("\n").find(x=>x.startsWith("RESULT "));assert.ok(line,result.stdout);
   return JSON.parse(line.slice(7));
  }
  try{
   const committed=invoke("publish",{...common,runs});
   const recovered=invoke("read",{...common,results:committed});
   assert.deepEqual(recovered.map(r=>r.files),runs.map(r=>r.files));
   console.log("PORTABLE_JAZZ_RESTART_PASS",JSON.stringify({runs:2,files:6,independentProcesses:true,sourceReadsInSecondProcess:0,source:evidence?"verified-originals":"generated-synthetic"}));
  }finally{await rm(path,{recursive:true,force:true});}
 });
}
