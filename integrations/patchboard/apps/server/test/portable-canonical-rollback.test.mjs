import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID,createHash} from "node:crypto";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createJazz,sqlite} from "jazz-tools/backend";
import {app} from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with {type:"json"};
import {createPrototypeAnalyzerStore} from "../src/portable-analyzer-results.ts";
process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;
const hash=x=>createHash("sha256").update(x).digest("hex");
test("failure within analyzer publication transaction cannot expose any run, artifact or bytes",async()=>{
 const path=await mkdtemp(join(tmpdir(),"portable-analyzer-rollback-"));
 const server=await createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();
 const db=server.db,board=randomUUID(),owner=randomUUID(),viewer=randomUUID(),requestId=randomUUID();
 try{
  await db.insert(app.boards,{title:"rollback",ownerId:owner},{id:board}).wait({tier:"global"});
  await db.insert(app.boardMembers,{boardId:board,userId:viewer,role:"viewer"}).wait({tier:"global"});
  let inserts=0;
  const wrapped=new Proxy(db,{get(target,key){
   if(key==="serializableTransaction")return async callback=>target.serializableTransaction(async tx=>callback(new Proxy(tx,{get(t,k){
    if(k==="insert")return (...args)=>{if(++inserts===3)throw Error("injected partial publication failure");return t.insert(...args);};
    const v=Reflect.get(t,k,t);return typeof v==="function"?v.bind(t):v;
   }})));
   const v=Reflect.get(target,key,target);return typeof v==="function"?v.bind(target):v;
  }});
  const provenance={mode:"demo",analyzerVersion:"0.1",analyzerSha256:"a".repeat(64),sourceCommit:"b".repeat(40)};
  const files=["impact.json","impact-report.html","impact-details.json"].map(name=>{const bytes=Buffer.from(name);return {name,bytes,sha256:hash(bytes)};});
  await assert.rejects(()=>createPrototypeAnalyzerStore(wrapped,board).publish({actorId:viewer,requestId,executionId:randomUUID(),...provenance,files}),/injected partial publication failure/);
  assert.equal(inserts,3);
  assert.equal(await createPrototypeAnalyzerStore(db,board).findCompleted(viewer,requestId,provenance),null);
  for(const table of [app.portableAnalyzerRuns,app.portableAnalyzerArtifacts,app.portableAnalyzerChunks])assert.equal((await db.all(table.where({boardId:board}))).length,0);
  const store=createPrototypeAnalyzerStore(db,board),executionId=randomUUID();
  const committed=await store.publish({actorId:viewer,requestId,executionId,...provenance,files});
  const prior=await store.findCompleted(viewer,requestId,provenance);
  assert.equal(prior.runId,committed.runId);assert.equal(prior.executionId,executionId);assert.equal(prior.artifacts.length,3);
  await assert.rejects(()=>store.findCompleted(viewer,requestId,{...provenance,mode:"run",preparedManifestSha256:"c".repeat(64)}));
  assert.equal((await db.all(app.portableAnalyzerRuns.where({boardId:board}))).length,1);
 }finally{await server.close();await rm(path,{recursive:true,force:true});}
});
