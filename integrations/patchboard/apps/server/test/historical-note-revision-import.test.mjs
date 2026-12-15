import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createJazz,sqlite} from "jazz-tools/backend";
import {app} from "@patchboard/jazz-schema";
import privatePermissions from "@patchboard/jazz-schema/private.permissions.json" with {type:"json"};
import guestPermissions from "@patchboard/jazz-schema/jazz.permissions.json" with {type:"json"};

import manifest from "../../../../../backend/test/unit/fixtures/legacy-note-revisions.manifest.json" with {type:"json"};
import {CanvasPermissionDenied, CanvasConflict, CanvasInvalid, createCanvasEntity} from "../src/canvas-entity-service.ts";
import {restoreLatestNoteRevision} from "../src/canvas-note-revisions.ts";
import {historicalRevisionHash as hash, planHistoricalNoteRevisions} from "../src/historical-note-revision-plan.ts";
import {importHistoricalNoteRevisions} from "../src/historical-note-revision-import.ts";

process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;

test("the historical note import ledger is inaccessible in both direct client policies",()=>{
  for(const policy of [privatePermissions,guestPermissions])
    assert.deepEqual(policy.tables.historicalNoteRevisionImports,{read:"false",insert:"false",update:"false",delete:"false"});
});

async function fixture(t){
  const path=await mkdtemp(join(tmpdir(),"dim0-history-import-"));
  const server=await createJazz({app,permissions:privatePermissions,store:sqlite({path}),authenticate:()=>null}).ready();
  t.after(async()=>{ await server.close(); await rm(path,{recursive:true,force:true}); });
  const {db}=server, {graphId:boardId,noteId,revisions}=manifest;
  const actorId=randomUUID(), editor=randomUUID();
  await db.insert(app.boards,{title:"History fixture",ownerId:actorId},{id:boardId}).wait({tier:"global"});
  await db.insert(app.boardMembers,{boardId,userId:editor,role:"editor"}).wait({tier:"global"});
  const payload={id:noteId,graphUid:boardId,type:"note",version:1,content:{markdown:"Live"},
    style:{type:"text"},properties:{nodePosition:{type:"position",position:{x:1,y:2}},nodeSize:{type:"size",size:{width:70,height:90}}}};
  const target=await createCanvasEntity(db,{actorId,boardId,kind:"node",payload});
  const input={manifest,boardId,noteId,actorId,expectedVersion:1,sourceHash:hash(manifest),targetHash:hash(target.payload),
    authors:{[revisions[0].userUid]:actorId,[revisions[1].userUid]:editor},
    previousWriters:{[revisions[0].id]:editor,[revisions[1].id]:actorId}};
  const plan=planHistoricalNoteRevisions(input,target);
  const run=(mode,overrides={})=>importHistoricalNoteRevisions(db,{...input,mode,
    ...(mode!=="dry-run"&&{expectedPlanHash:plan.planHash}),...overrides});
  const state=async()=>({
    board:await db.one(app.boards.where({id:boardId})),members:await db.all(app.boardMembers.where({boardId})),
    note:await db.one(app.canvasEntities.where({id:noteId})), ledger:await db.all(app.historicalNoteRevisionImports.where({boardId})),
    heads:await db.all(app.canvasNoteRevisionHeads.where({boardId})),receipts:await db.all(app.canvasNoteRestoreReceipts.where({boardId})),
    rows:(await db.all(app.canvasNoteRevisions.where({boardId}))).sort((a,b)=>a.sequence-b.sequence),
  });
  const denied=async(fn,kind)=>{
    const before=await state();
    await assert.rejects(fn,kind);
    assert.deepEqual(await state(),before);
  };
  return {db,plan,input,editor,run,state,denied};
}

test("two rows, one durable receipt; exact rollback keeps an empty sequence fence and audit receipt",async t=>{
  const {db,plan,input,editor,run,state,denied}=await fixture(t);
  const before=await state();
  const dry=await run("dry-run");
  assert.equal(dry.status,"ready");
  assert.equal(dry.planHash,plan.planHash);
  assert.deepEqual(await state(),before);
  await denied(()=>run("apply",{actorId:editor}),CanvasPermissionDenied);
  await denied(()=>run("apply",{expectedPlanHash:"0".repeat(64)}),CanvasInvalid);
  assert.equal((await run("apply")).status,"applied");
  const applied=await state();
  assert.deepEqual(applied.note,before.note);
  assert.deepEqual(applied.board,before.board);
  assert.deepEqual(applied.members,before.members);
  assert.deepEqual(applied.rows,plan.rows);
  assert.deepEqual(applied.heads,[plan.head]);
  assert.equal(applied.ledger.length,1);
  assert.deepEqual(applied.ledger[0].provenance,plan.provenance);
  assert.equal((await run("apply")).status,"replayed");
  assert.deepEqual(await state(),applied);
  await denied(()=>run("apply",{previousWriters:{...input.previousWriters,[manifest.revisions[1].id]:editor}}),CanvasConflict);
  await db.update(app.boards,input.boardId,{ownerId:editor}).wait({tier:"global"});
  await denied(()=>run("apply"),CanvasPermissionDenied);
  await denied(()=>run("rollback"),CanvasPermissionDenied);
  await db.update(app.boards,input.boardId,{ownerId:input.actorId}).wait({tier:"global"});
  assert.equal((await run("rollback")).status,"rolled_back");
  const {ledger,...rest}=await state();
  assert.deepEqual({...rest,ledger:[]},{...before,heads:[plan.head]});
  assert.deepEqual(ledger,[{...applied.ledger[0],provenance:[],state:"rolled_back"}]);
  await denied(()=>run("apply"),CanvasConflict);
});

test("reject malformed existing history, foreign revision IDs, and wrong-board target without changing rows",async t=>{
  const {db,plan,input,run,denied}=await fixture(t);
  const boardId=randomUUID();
  await db.insert(app.boards,{title:"Other",ownerId:input.actorId},{id:boardId}).wait({tier:"global"});
  await denied(()=>run("apply",{boardId}),CanvasConflict);
  const {id,...row}=plan.rows[0];
  const other={...row,boardId,entityId:randomUUID()};
  await db.insert(app.canvasNoteRevisions,other,{id}).wait({tier:"global"});
  await denied(()=>run("apply"),CanvasConflict);
  assert.deepEqual(await db.one(app.canvasNoteRevisions.where({id})),{...other,id});
  await db.delete(app.canvasNoteRevisions,id).wait({tier:"global"});
  await db.insert(app.canvasNoteRevisions,row).wait({tier:"global"});
  await denied(()=>run("dry-run"),CanvasConflict);
});

test("partial or tampered import is never repaired, replayed or rolled back",async t=>{
  const {db,input,plan,run,denied}=await fixture(t);
  await run("apply");
  const key=plan.head.id;
  await db.update(app.historicalNoteRevisionImports,key,{provenance:[]}).wait({tier:"global"});
  await denied(()=>run("apply"),CanvasConflict);
  await denied(()=>run("rollback"),CanvasConflict);
  await db.update(app.historicalNoteRevisionImports,key,{provenance:plan.provenance}).wait({tier:"global"});
  await db.update(app.canvasNoteRevisionHeads,key,{nextSequence:4}).wait({tier:"global"});
  await denied(()=>run("rollback"),CanvasConflict);
  await db.update(app.canvasNoteRevisionHeads,key,{nextSequence:3}).wait({tier:"global"});
  await db.update(app.canvasEntities,key,{updatedBy:randomUUID()}).wait({tier:"global"});
  await denied(()=>run("rollback"),CanvasConflict);
  await db.update(app.canvasEntities,key,{updatedBy:input.actorId}).wait({tier:"global"});
  await db.delete(app.canvasNoteRevisions,plan.rows[0].id).wait({tier:"global"});
  await denied(()=>run("apply"),CanvasConflict);
  await denied(()=>run("rollback"),CanvasConflict);
});

test("two restores consume newest first; exact import replay never recreates consumed revisions",async t=>{
  const {db,plan,input,editor,run,state,denied}=await fixture(t);
  await run("apply");
  for(const [index,row] of plan.rows.slice().reverse().entries()){
    const result=await restoreLatestNoteRevision(db,{actorId:editor,boardId:input.boardId,id:input.noteId,
      expectedVersion:index+1,requestId:randomUUID()});
    assert.deepEqual(result.entity.payload,{...row.snapshot,version:index+2});
    const before=await state();
    assert.equal((await run("apply")).status,"replayed");
    assert.deepEqual(await state(),before);
    await denied(()=>run("rollback"),CanvasConflict);
  }
});

test("CAS and sidecar mismatches are rejected before creating history",async t=>{
  const {db,input,run,denied}=await fixture(t);
  await denied(()=>run("apply",{expectedVersion:2}),CanvasConflict);
  await denied(()=>run("apply",{targetHash:"0".repeat(64)}),CanvasConflict);
  const unknown={...input.previousWriters,[manifest.revisions[1].id]:randomUUID()};
  await denied(()=>run("dry-run",{previousWriters:unknown}),CanvasPermissionDenied);
  const {boardId,noteId,actorId}=input;
  await db.insert(app.canvasDocumentTexts,{boardId,updatedBy:actorId,version:1,chunks:[],pages:1},{id:noteId}).wait({tier:"global"});
  await denied(()=>run("apply"),CanvasConflict);
  await db.delete(app.canvasDocumentTexts,noteId).wait({tier:"global"});
  await db.insert(app.canvasNoteRestoreReceipts,{boardId,entityId:noteId,actorId,committedVersion:1,
    requestId:"preexisting",fingerprint:"closed"}).wait({tier:"global"});
  await denied(()=>run("apply"),CanvasConflict);
});

test("injected abort after all staged writes cannot leave partial history or rollback",async t=>{
  const {db,input,plan,run,denied}=await fixture(t);
  const injected=new Error("fixture abort before commit");
  // Exercise the real Jazz transaction, including all staged writes; throw
  // from its callback before commit rather than mocking the persistence layer.
  const interrupted={serializableTransaction:callback=>db.serializableTransaction(async tx=>{
    await callback(tx);
    throw injected;
  })};
  const execute=mode=>importHistoricalNoteRevisions(interrupted,{...input,mode,expectedPlanHash:plan.planHash});
  await denied(()=>execute("apply"),injected);
  await run("apply");
  await denied(()=>execute("rollback"),injected);
  assert.equal((await run("apply")).status,"replayed");
});

test("racing identical applies never append a second history",async t=>{
  const {plan,run,state}=await fixture(t);
  const results=await Promise.allSettled([run("apply"),run("apply")]);
  assert.ok(results.some(result=>result.status==="fulfilled"&&result.value.status==="applied"));
  for(const result of results){
    if(result.status==="rejected")assert.ok(result.reason instanceof CanvasConflict, String(result.reason));
  }
  assert.equal((await run("apply")).status,"replayed");
  const after=await state();
  assert.deepEqual(after.rows,plan.rows);
  assert.deepEqual(after.heads,[plan.head]);
  assert.equal(after.ledger.length,1);
});
