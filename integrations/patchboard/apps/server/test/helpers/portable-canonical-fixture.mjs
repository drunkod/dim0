/** Manual #268 acceptance helper. Only a fresh isolated fixture store is accepted. */
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {join,resolve} from "node:path";
import {createJazz,sqlite} from "jazz-tools/backend";
import {app} from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with {type:"json"};
import {jazzCanvasStorageId,checkAccess,CanvasPermissionDenied} from "../../src/canvas-entity-service.ts";
import {createCanvasLink} from "../../src/canvas-link-create.ts";
import {createAnswerDiagram} from "../../src/canvas-answer-diagram.ts";
import {createTypedCanvasNote} from "../../src/canvas-note-create.ts";
import {createPrototypeAnalyzerStore} from "../../src/portable-analyzer-results.ts";
process.env.JAZZ_APP_DIR=new URL("../../../../packages/jazz-schema",import.meta.url).pathname;
let raw="";for await(const chunk of process.stdin)raw+=chunk;
const config=JSON.parse(raw);
assert.ok(resolve(config.root).includes("dim0-268-canonical-e2e-"));
assert.equal(config.store,join(config.root,"store"));
const server=await createJazz({app,permissions,store:sqlite({path:join(config.store,"jazz")}),authenticate:()=>null}).ready();
const db=server.db,board=config.board;
try{
 if(process.argv[2]==="seed"){
  assert.equal((await db.all(app.boards.where({id:board}))).length,0);
  const plan=JSON.parse(await readFile(join(config.capture,"entity-plan.json"),"utf8"));
  const extras=JSON.parse(await readFile(join(config.capture,"extras-plan.json"),"utf8"));
  assert.equal(plan.board,board);
  assert.equal(plan.entities.filter(x=>x.key.startsWith("service-")).length,38);
  assert.equal(extras.rootLinks.length+extras.diagram.links.length,7);
  const tx=await db.serializableTransaction(async tx=>{
   tx.insert(app.boards,{title:"Portable Pipeline 0.1 — isolated synthetic copy",ownerId:config.owner,visibility:"private"},{id:board});
   // This is a trusted test-only reconstruction of the captured synthetic
   // payloads, not an exposed import or a permission bypass in the product.
   for(const e of plan.entities){
    assert.equal(e.kind,"node");assert.equal(e.payload.graphUid,board);
    tx.insert(app.canvasEntities,{boardId:board,kind:"node",payload:e.payload,version:1,updatedBy:config.owner},{id:jazzCanvasStorageId(e.payload.id)});
   }
  });
  await tx.wait({timeoutMs:10000});
  for(const link of extras.rootLinks)await createCanvasLink(db,board,config.owner,link);
  await createAnswerDiagram(db,board,config.owner,extras.diagram);
  const sheet=await createTypedCanvasNote(db,board,config.owner,{id:config.sheet,title:"Portable Pipeline 0.1 — status",note_type:"sheet",markdown:"# Portable Pipeline 0.1 — not executed in this fixture",x:0,y:0,parent_id:plan.entities.find(x=>x.key==="folder-A").payload.id});
  assert.equal(sheet.payload.style.type,"sheet");
  console.log("FIXTURE_SEEDED 38 cards / 7 links / native Sheet");
 }else if(process.argv[2]==="inspect"){
  const runs=await db.all(app.portableAnalyzerRuns.where({boardId:board}));
  const artifacts=await db.all(app.portableAnalyzerArtifacts.where({boardId:board}));
  const chunks=await db.all(app.portableAnalyzerChunks.where({boardId:board}));
  assert.equal(runs.length,2);assert.equal(artifacts.length,6);assert.ok(chunks.length>=6);
  const store=createPrototypeAnalyzerStore(db,board);
  const proof=[];
  for(const expected of config.results){
   const row=runs.find(x=>x.id===expected.run_id);
   assert.ok(row);assert.equal(row.actorId,expected.actor);assert.equal(row.requestId,expected.request_id);assert.equal(row.executionId,expected.execution_id);
   assert.equal(row.analyzerSha256,"a8c8f87d47bc078357f31e4504ed628b80fc189828a89329ca3a341fcdb39fbd");
   if(row.mode==="run"){assert.equal(row.preparedVersion,1);assert.equal(row.preparedManifestSha256,config.manifestSha);}
   const files=[];
   for(const report of expected.reports){
    const read=await store.read(config.viewer,row.id,report.name);
    assert.equal(read.sha256,report.sha256);assert.equal(read.byteLength,report.bytes);assert.equal(read.id,report.id);
    await assert.rejects(()=>store.read(config.outsider,row.id,report.name),CanvasPermissionDenied);
    files.push({name:report.name,sha256:read.sha256,bytes:read.byteLength});
   }
   proof.push({runId:row.id,mode:row.mode,files});
  }
  await assert.rejects(()=>checkAccess(db,board,config.viewer,true),CanvasPermissionDenied);
  console.log("CANONICAL_ROWS "+JSON.stringify({runs:runs.length,artifacts:artifacts.length,chunks:chunks.length,proof}));
 }else throw Error("unknown fixture command");
}finally{await server.close();}
