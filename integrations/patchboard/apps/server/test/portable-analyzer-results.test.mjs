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
   const editor=randomUUID();
   await db.insert(app.boardMembers,{boardId:board,userId:editor,role:"editor"}).wait({tier:"global"});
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
     for(const actor of [owner,editor]){
      assert.equal((await store.read(actor,result.runId,name)).sha256,artifact.sha256);
      assert.deepEqual(Buffer.from(await (await store.download(actor,result.runId,name)).arrayBuffer()),Buffer.from(artifact.bytes));
     }
     await assert.rejects(()=>store.download(outsider,result.runId,name),CanvasPermissionDenied);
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
   await assert.rejects(()=>store.download(viewer,input.results[0].runId,names[0]),CanvasPermissionDenied);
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

 test("private analyzer checks membership again between consent and dispatch", {skip:process.platform!=="darwin"}, async t=>{
  const path=await mkdtemp(join(tmpdir(),"dim0-analyzer-roles-"));
  const board=randomUUID(),owner=randomUUID(),editor=randomUUID(),viewer=randomUUID(),outsider=randomUUID();
  const origin="http://127.0.0.1:19838";
  const config={PATCHBOARD_PRIVATE_ORIGIN:origin,PATCHBOARD_PRIVATE_ROOT:path,PATCHBOARD_PRIVATE_DEV:"1",
   DIM0_268_PORTABLE_ENABLE:"1",DIM0_268_PORTABLE_BOARD_ID:board,DIM0_268_PORTABLE_SHEET_ID:randomUUID(),
   DIM0_268_PORTABLE_ROOT:join(path,"isolated"),DIM0_268_PORTABLE_STORE:path,
   DIM0_268_PORTABLE_PYTHON:join(path,"no-executor"),DIM0_268_PORTABLE_MANIFEST_SHA256:"0".repeat(64)};
  const previous=new Map([...Object.keys(config),"DIM0_269_RESTRICTED_ANALYZER"].map(key=>[key,process.env[key]]));
  Object.assign(process.env,config);
  const server=await open(path),db=server.db;
  try {
   const {portableMacRequest}=await import("../src/portable-mac-interpreter.ts");
   await db.insert(app.boards,{title:"Synthetic role fixture",ownerId:owner},{id:board}).wait({tier:"global"});
   for(const [userId,role] of [[editor,"editor"],[viewer,"viewer"]]){
    await db.insert(app.boardMembers,{boardId:board,userId,role}).wait({tier:"global"});
   }
   const log=t.mock.method(console,"info",()=>{});
   const invoke=(actor,action,id,ticket="")=>portableMacRequest(new Request(
    origin+"/patchboard-private/api/assistant-code/"+action+"?board_id="+board+"&expected_account_id="+actor,
    {method:"POST",headers:{origin,"x-run-id":id,"x-portable-consent":ticket},
     body:JSON.stringify({language:"python",code:'portable_pipeline("demo")'})}),db,actor);
   process.env.DIM0_269_RESTRICTED_ANALYZER="1";
   for(const action of ["authorize","run"])assert.equal((await invoke(viewer,action,randomUUID())).status,403);
   for(const actor of [owner,editor,viewer]){
    if(actor===viewer)delete process.env.DIM0_269_RESTRICTED_ANALYZER;
    const id=randomUUID();
    const response=await invoke(actor,"authorize",id);
    assert.equal(response.status,200);
    const {ticket}=await response.json();
    assert.ok(ticket);
    assert.equal((await invoke(actor,"run",id)).status,403);
    if(actor===owner)continue;
    const member=await db.one(app.boardMembers.where({boardId:board,userId:actor}));
    await db.delete(app.boardMembers,member.id).wait({tier:"global"});
    assert.equal((await invoke(actor,"run",id,ticket)).status,403);
    assert.equal((await invoke(actor,"authorize",randomUUID())).status,403);
   }
   for(const action of ["authorize","run"])assert.equal((await invoke(outsider,action,randomUUID())).status,403);
   assert.equal(log.mock.calls.filter(call=>call.arguments[0]==="PORTABLE_MAC_EXECUTOR_DISPATCH").length,0);
   for(const table of [app.portableAnalyzerRuns,app.portableAnalyzerArtifacts,app.portableAnalyzerChunks]){
    assert.equal((await db.all(table.where({boardId:board}))).length,0);
   }
  } finally {
   for(const [key,value] of previous)if(value===undefined)delete process.env[key];else process.env[key]=value;
   await server.close();
   await rm(path,{recursive:true,force:true});
  }
 });
}

if (!["publish","read"].includes(process.argv[2])) {
 test("restricted analyzer keeps Viewer downloads but rechecks authority at commit",async()=>{
  const path=await mkdtemp(join(tmpdir(),"dim0-analyzer-candidate-"));
  const server=await open(path),db=server.db;
  const board=randomUUID(),owner=randomUUID(),editor=randomUUID(),viewer=randomUUID(),outsider=randomUUID();
  const store=createPrototypeAnalyzerStore(db,board,"editor");
  try{
   await db.insert(app.boards,{title:"Restricted fixture",ownerId:owner},{id:board}).wait({tier:"global"});
   for(const [userId,role] of [[editor,"editor"],[viewer,"viewer"]])
    await db.insert(app.boardMembers,{boardId:board,userId,role}).wait({tier:"global"});
   const files=names.map(name=>{const bytes=Buffer.from(name);return {name,bytes,sha256:hash(bytes)}});
   const request={requestId:randomUUID(),executionId:randomUUID(),mode:"demo",analyzerVersion:"0.1",
    analyzerSha256:"a".repeat(64),sourceCommit:"b".repeat(40),files};
   for(const actorId of [viewer,outsider])
    await assert.rejects(()=>store.publish({...request,actorId}),CanvasPermissionDenied);
   const completed=[];
   for(const actorId of [owner,editor]){
    const input={...request,actorId,executionId:randomUUID()};
    const result=await store.publish(input);
    assert.deepEqual(await store.publish(input),result);
    completed.push(result);
    for(const file of files){
     const download=await store.download(viewer,result.runId,file.name);
     assert.deepEqual(Buffer.from(await download.arrayBuffer()),file.bytes);
    }
   }
   const member=await db.one(app.boardMembers.where({boardId:board,userId:editor}));
   await db.delete(app.boardMembers,member.id).wait({tier:"global"});
   await assert.rejects(()=>store.publish({...request,actorId:editor,requestId:randomUUID()}),CanvasPermissionDenied);
   await assert.rejects(()=>store.download(editor,completed[1].runId,names[0]),CanvasPermissionDenied);
   assert.equal((await db.all(app.portableAnalyzerRuns.where({boardId:board}))).length,2);
   assert.equal((await db.all(app.portableAnalyzerArtifacts.where({boardId:board}))).length,6);
  }finally{await server.close();await rm(path,{recursive:true,force:true})}
 });
}

if (!["publish","read"].includes(process.argv[2])) {
 for(const order of ["revoke-first","commit-first"]){
  test("restricted analyzer publication order: "+order,{timeout:120000},async()=>{
   const path=await mkdtemp(join(tmpdir(),"dim0-publication-order-"));
   let server=await open(path);
   const board=randomUUID(),owner=randomUUID(),editor=randomUUID(),viewer=randomUUID();
   const files=names.map(name=>{const bytes=Buffer.from("report "+name);return {name,bytes,sha256:hash(bytes)}});
   const request={actorId:editor,requestId:randomUUID(),executionId:randomUUID(),mode:"demo",
    analyzerVersion:"0.1",analyzerSha256:"a".repeat(64),sourceCommit:"b".repeat(40),files};
   const reached=Promise.withResolvers(),release=Promise.withResolvers();
   const barrier=async()=>{reached.resolve();await release.promise};
   try{
    const db=server.db;
    await db.insert(app.boards,{title:"Controlled publication",ownerId:owner},{id:board}).wait({tier:"global"});
    for(const [userId,role] of [[editor,"editor"],[viewer,"viewer"]])
     await db.insert(app.boardMembers,{boardId:board,userId,role}).wait({tier:"global"});
    const member=await db.one(app.boardMembers.where({boardId:board,userId:editor}));
    // Schedule the real Jazz transaction on either side of revocation.
    // In the commit-first case pause after acknowledgement, before readback.
    const scheduled={
     one:q=>db.one(q),
     async serializableTransaction(fn){
      if(order==="revoke-first")await barrier();
      const tx=await db.serializableTransaction(fn);
      return {value:tx.value,async wait(opts){
       await tx.wait(opts);
       if(order==="commit-first")await barrier();
      }};
     }
    };
    const pending=createPrototypeAnalyzerStore(scheduled,board,"editor").publish(request);
    await Promise.race([reached.promise,pending.then(()=>assert.fail("missing publication barrier"))]);
    await db.delete(app.boardMembers,member.id).wait({tier:"global"});
    release.resolve();
    await assert.rejects(pending,CanvasPermissionDenied);
    await server.close();server=await open(path);
    const current=server.db,store=createPrototypeAnalyzerStore(current,board,"editor");
    const inventory=async()=>Promise.all([app.portableAnalyzerRuns,app.portableAnalyzerArtifacts,app.portableAnalyzerChunks]
     .map(t=>current.all(t.where({boardId:board}))));
    const before=await inventory();
    assert.deepEqual(before.map(rows=>rows.length),order==="commit-first"?[1,3,3]:[0,0,0]);
    await assert.rejects(()=>store.publish(request),CanvasPermissionDenied);
    await assert.rejects(()=>store.findCompleted(editor,request.requestId,request),CanvasPermissionDenied);
    if(order==="commit-first"){
     const run=before[0][0];
     assert.equal(run.actorId,editor);assert.equal(run.requestId,request.requestId);
     assert.equal(run.executionId,request.executionId);
     for(const file of files){
      await assert.rejects(()=>store.download(editor,run.id,file.name),CanvasPermissionDenied);
      const response=await store.download(viewer,run.id,file.name);
      assert.deepEqual(Buffer.from(await response.arrayBuffer()),file.bytes);
     }
    }
    assert.deepEqual(await inventory(),before);
   }finally{release.resolve();await server.close();await rm(path,{recursive:true,force:true})}
  });
 }
}
