import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID as uid} from "node:crypto";
import {mkdtemp,rm} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {createJazz,sqlite} from "jazz-tools/backend";
import {app} from "@patchboard/jazz-schema";
import privatePermissions from "@patchboard/jazz-schema/private.permissions.json" with {type:"json"};
import {createCanvasEntity,deleteCanvasEntity} from "../src/canvas-entity-service.ts";
import {patchCanvasMarkdown} from "../src/canvas-versioned-patch.ts";
import {restoreLatestNoteRevision} from "../src/canvas-note-revisions.ts";
import {createCanvasFolder} from "../src/canvas-note-create.ts";
import {moveCanvasEntities} from "../src/canvas-reparent.ts";
import {importHistoricalNoteRevisions} from "../src/historical-note-revision-import.ts";
import {deletePrivateBoard} from "../src/board-deletion.ts";
import {historicalRevisionHash,planHistoricalNoteRevisions} from "../src/historical-note-revision-plan.ts";
import manifest from "../../../../../backend/test/unit/fixtures/legacy-note-revisions.manifest.json" with {type:"json"};

process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;

/** Use real imports; purge assertions are independent of CLI and restore receipts. */
async function fixture(t){
  const path=await mkdtemp(join(tmpdir(),"dim0-note-import-retention-"));
  const server=await createJazz({app,permissions:privatePermissions,store:sqlite({path}),authenticate:()=>null}).ready();
  t.after(async()=>{await server.close();await rm(path,{recursive:true,force:true});});
  const {db}=server,{graphId:boardId,noteId:id}=manifest,actorId=uid();
  await db.insert(app.boards,{title:"History",ownerId:actorId},{id:boardId}).wait({tier:"global"});
  const payload={id,graphUid:boardId,type:"note",version:1,content:{markdown:"Live"},style:{type:"text"},
    properties:{nodePosition:{type:"position",position:{x:50,y:50}},nodeSize:{type:"size",size:{width:270,height:150}}}};
  const target=await createCanvasEntity(db,{boardId,actorId,kind:"node",payload});
  const editor=uid();
  await db.insert(app.boardMembers,{boardId,userId:editor,role:"editor"}).wait({tier:"global"});
  const [a,b]=manifest.revisions;
  const request={manifest,boardId,noteId:id,actorId,expectedVersion:1,
    sourceHash:historicalRevisionHash(manifest),targetHash:historicalRevisionHash(target.payload),
    authors:{[a.userUid]:actorId,[b.userUid]:editor},previousWriters:{[a.id]:editor,[b.id]:actorId}};
  const {rows,planHash,provenance}=planHistoricalNoteRevisions(request,target);
  const revisionIds=rows.map(row=>row.id);
  const run=mode=>importHistoricalNoteRevisions(db,{...request,mode,expectedPlanHash:planHash});
  assert.equal((await run("apply")).status,"applied");
  const ledger=()=>db.one(app.historicalNoteRevisionImports.where({id}));
  const revisions=async()=>(await db.all(app.canvasNoteRevisions.where({boardId,entityId:id}))).sort((a,b)=>a.sequence-b.sequence);
  const patch=expectedVersion=>patchCanvasMarkdown(db,{boardId,actorId,id,expectedVersion,requestId:uid(),patch:{content_markdown:"edit "+expectedVersion}});
  return {db,boardId,id,actorId,ledger,revisions,revisionIds,patch,provenance,run};
}

test("aging out each imported snapshot also drops exactly its provenance",async t=>{
  const {ledger,revisions,revisionIds,patch,provenance}=await fixture(t);
  for(let i=1;i<=18;i++)await patch(i);
  assert.deepEqual((await ledger()).revisionIds,revisionIds);
  await patch(19);
  assert.deepEqual((await ledger()).revisionIds,revisionIds.slice(1));
  assert.deepEqual((await ledger()).provenance,provenance.slice(1));
  assert.equal((await revisions())[0].id,revisionIds[1]);
  await patch(20);
  assert.equal(await ledger(),null);
  assert.deepEqual((await revisions()).map(r=>r.sequence),Array.from({length:20},(_,i)=>i+3));
});

test("note deletion removes imported history and ledger but preserves undo for the live note",async t=>{
  const {db,boardId,id,actorId,ledger,revisions}=await fixture(t);
  await deleteCanvasEntity(db,{boardId,actorId,id,expectedVersion:1});
  assert.equal(await ledger(),null);
  assert.deepEqual((await revisions()).map(r=>r.sequence),[3]);
  const undo=await restoreLatestNoteRevision(db,{boardId,actorId,id,expectedVersion:2,requestId:uid()});
  assert.equal(undo.entity.payload.content.markdown,"Live");
});

test("board deletion clears only imported rows and never grants another actor cleanup",async t=>{
  const {db,boardId,actorId,ledger,revisions,patch}=await fixture(t);
  await patch(1);
  await assert.rejects(deletePrivateBoard(db,{boardId,actorId:uid(),requestId:uid()}));
  assert.equal((await ledger()).provenance.length,2);
  assert.equal((await revisions()).length,3);
  const remove={boardId,actorId,requestId:uid()};
  await deletePrivateBoard(db,remove);
  assert.equal(await ledger(),null);
  assert.deepEqual((await revisions()).map(r=>r.sequence),[3]);
  assert.equal((await deletePrivateBoard(db,remove)).replayed,true);
});

test("moving an imported root note clears incompatible history and provenance",async t=>{
  const {db,boardId,id,actorId,ledger,revisions}=await fixture(t);
  const folder=await createCanvasFolder(db,boardId,actorId,{id:uid(),title:"Folder",x:20,y:10,parent_id:null});
  await moveCanvasEntities(db,boardId,actorId,{
    parent_id:folder.id,request_id:uid(),entities:[{entity_id:id,expected_version:1}],
  });
  assert.equal(await ledger(),null);
  assert.deepEqual(await revisions(),[]);
});

test("rollback leaves normal edits and undo usable without reusing tombstoned IDs",async t=>{
  const {db,id,boardId,actorId,ledger,revisions,patch,run}=await fixture(t);
  assert.equal((await run("rollback")).status,"rolled_back");
  await patch(1);
  assert.deepEqual((await revisions()).map(r=>r.sequence),[3]);
  const undo=await restoreLatestNoteRevision(db,{boardId,actorId,id,expectedVersion:2,requestId:uid()});
  assert.equal(undo.entity.payload.content.markdown,"Live");
  const before=await revisions();
  assert.equal(before[0].consumed,true);
  await deletePrivateBoard(db,{boardId,actorId,requestId:uid()});
  assert.equal(await ledger(),null);
  assert.deepEqual(await revisions(),before);
});
