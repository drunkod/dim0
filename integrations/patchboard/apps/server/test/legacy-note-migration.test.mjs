import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createJazz,sqlite} from "jazz-tools/backend";
import {Effect} from "effect";
import {app} from "@patchboard/jazz-schema";
import privatePermissions from "@patchboard/jazz-schema/private.permissions.json" with {type:"json"};
import guestPermissions from "@patchboard/jazz-schema/jazz.permissions.json" with {type:"json"};
import {createMcpNote,readBoard,changePrivateNote} from "../src/board-service.ts";
import {migrateLegacyCanvasNotes,legacyCollisionId} from "../src/legacy-note-migration.ts";
import {getCanvasEntity,createCanvasEntity,CanvasInvalid,CanvasPermissionDenied} from "../src/canvas-entity-service.ts";
import {patchCanvasMarkdown} from "../src/canvas-versioned-patch.ts";
import {createCanvasLink} from "../src/canvas-link-create.ts";

process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;
test("reversible legacy notes migration preserves source, identities, provenance, receipt replays and collisions",async()=>{
  for(const policy of [privatePermissions,guestPermissions])
    assert.deepEqual(policy.tables.legacyCanvasNoteMigrations,{read:"false",insert:"false",update:"false",delete:"false"});
  const path=await mkdtemp(join(tmpdir(),"sashai-legacy-notes-"));
  const open=()=>createJazz({app,permissions:privatePermissions,store:sqlite({path}),authenticate:()=>null}).ready();
  let server=await open();
  const boardId=randomUUID(),foreignBoard=randomUUID(),owner=randomUUID(),editor=randomUUID();
  const ownerInput={boardId,actorId:editor,authorName:"Verified editor",text:"Original authenticated text",requestId:"auth-note"};
  const guestInput={boardId,text:"Guest text",requestId:"guest-note"};
  const run=(mode,expectedPlanHash)=>migrateLegacyCanvasNotes(server.db,{mode,boardId,actorId:owner,expectedPlanHash});
  const read=id=>getCanvasEntity(server.db,boardId,owner,id);
  try{
    let db=server.db;
    await db.insert(app.boards,{title:"Legacy board",ownerId:owner},{id:boardId}).wait({tier:"global"});
    await db.insert(app.boards,{title:"Foreign board",ownerId:owner},{id:foreignBoard}).wait({tier:"global"});
    await db.insert(app.boardMembers,{boardId,userId:editor,role:"editor"}).wait({tier:"global"});
    const verified=await Effect.runPromise(createMcpNote(db,ownerInput));
    const guest=await Effect.runPromise(createMcpNote(db,guestInput));
    const third=await Effect.runPromise(createMcpNote(db,{boardId,text:"Will be linked",requestId:"guest-linked"}));
    const fourth=await Effect.runPromise(createMcpNote(db,{boardId,text:"Will drift at source",requestId:"guest-drift"}));
    const fifth=await Effect.runPromise(createMcpNote(db,{boardId,text:"Both candidate IDs occupied",requestId:"guest-blocked"}));
    const initial=await Effect.runPromise(readBoard(db,boardId));
    const receipts=await db.all(app.mcpRequests.where({boardId}));
    const original=await db.one(app.shapes.where({id:verified.note_id}));
    // A real canonical UUID collision on a DIFFERENT board cannot be overwritten.
    const raw=(id,board)=>({id,graphUid:board,type:"note",version:1,content:{markdown:"Unrelated canonical entity"}});
    const foreign=await createCanvasEntity(db,{boardId:foreignBoard,actorId:owner,kind:"node",payload:raw(guest.note_id,foreignBoard)});
    const blocked=await createCanvasEntity(db,{boardId,actorId:owner,kind:"node",payload:raw(fifth.note_id,boardId)});
    const blockedFallback=await createCanvasEntity(db,{boardId,actorId:owner,kind:"node",payload:raw(legacyCollisionId(boardId,fifth.note_id),boardId)});
    const before=(await db.all(app.canvasEntities.where({boardId}))).length;
    await assert.rejects(()=>migrateLegacyCanvasNotes(db,{mode:"plan",boardId,actorId:editor}),CanvasPermissionDenied);
    const plan=await run("plan");
    assert.equal(plan.sourceCount,5);assert.equal(plan.created,0);assert.equal(plan.counts.create,4);
    assert.equal(plan.collisions,2);assert.equal(plan.counts.blocked_collision,1);
    assert.equal(plan.entries.find(e=>e.sourceId===guest.note_id).canvasId,legacyCollisionId(boardId,guest.note_id));
    assert.equal((await db.all(app.legacyCanvasNoteMigrations.where({boardId}))).length,0);
    await assert.rejects(()=>run("apply","0".repeat(64)),CanvasInvalid);
    const applied=await run("apply",plan.planHash);
    assert.equal(applied.created,4);assert.equal(applied.canvasCountAfter,before+4);
    assert.deepEqual(await Effect.runPromise(readBoard(db,boardId)),initial);
    assert.deepEqual(await Effect.runPromise(createMcpNote(db,ownerInput)),verified);
    assert.deepEqual(await Effect.runPromise(createMcpNote(db,guestInput)),guest);
    const imported=await read(verified.note_id);
    assert.equal(imported.id,verified.note_id);assert.equal(imported.updatedBy,owner);
    assert.equal(imported.payload.content.markdown,original.text);
    assert.deepEqual(imported.payload.properties.nodePosition.position,{x:original.x,y:original.y});
    assert.deepEqual(imported.payload.properties.nodeSize.size,{width:original.width,height:original.height});
    assert.equal(imported.payload.properties.nodeZIndex.number,original.zIndex);
    assert.equal(imported.payload.style.backgroundColor,original.fill);
    const verifiedLedger=await db.one(app.legacyCanvasNoteMigrations.where({id:verified.note_id}));
    assert.equal(verifiedLedger.sourceSnapshot.authorId,editor);
    assert.equal(verifiedLedger.sourceSnapshot.authorName,"Verified editor");
    assert.equal(verifiedLedger.migratedBy,owner);
    assert.deepEqual(verifiedLedger.sourceReceiptIds,receipts.filter(r=>r.noteId===verified.note_id).map(r=>r.id));
    const guestLedger=await db.one(app.legacyCanvasNoteMigrations.where({id:guest.note_id}));
    assert.equal(guestLedger.sourceSnapshot.authorId,null);
    assert.equal(guestLedger.sourceSnapshot.authorName,null);
    assert.equal((await read(guestLedger.canvasId)).payload.content.markdown,"Guest text");
    assert.deepEqual(await getCanvasEntity(db,foreignBoard,owner,guest.note_id),foreign);
    assert.deepEqual(await read(blocked.id),blocked);
    assert.deepEqual(await read(blockedFallback.id),blockedFallback);
    // Persisted ledger survives a separate Jazz connection.
    await server.close();server=await open();db=server.db;
    const secondPlan=await run("plan");
    const second=await run("apply",secondPlan.planHash);
    assert.equal(second.created,0);assert.equal(second.counts.already_imported,4);
    assert.equal(second.canvasCountAfter,before+4);
    assert.equal((await db.all(app.legacyCanvasNoteMigrations.where({boardId}))).length,4);
    assert.deepEqual(await read(verified.note_id),imported);
    // Safe rollback does not erase a later edit, reference or source divergence.
    await patchCanvasMarkdown(db,{boardId,actorId:editor,id:verified.note_id,
      expectedVersion:1,requestId:"edit-import",patch:{content_markdown:"Later canonical edit"}});
    await createCanvasLink(db,boardId,owner,{id:randomUUID(),source_id:third.note_id,target_id:verified.note_id});
    await changePrivateNote(db,{noteId:fourth.note_id,actorId:owner,fields:{text:"Legacy source diverged"}});
    const rollback=await run("rollback-plan");
    assert.equal(rollback.counts.rollback,1);assert.equal(rollback.counts.target_changed,1);
    assert.equal(rollback.counts.target_referenced,1);assert.equal(rollback.counts.source_changed,1);
    const undone=await run("rollback",rollback.planHash);
    assert.equal(undone.removed,1);
    assert.equal(await db.one(app.canvasEntities.where({id:guestLedger.canvasId})),null);
    assert.equal((await db.one(app.legacyCanvasNoteMigrations.where({id:guest.note_id}))).state,"rolled_back");
    assert.deepEqual(await Effect.runPromise(createMcpNote(db,guestInput)),guest);
    assert.equal((await read(verified.note_id)).version,2);
    assert.equal((await read(third.note_id)).version,1);
    assert.equal((await read(fourth.note_id)).payload.content.markdown,"Will drift at source");
    assert.equal((await db.all(app.shapes.where({boardId,kind:"note"}))).length,5);
    assert.deepEqual((await db.all(app.mcpRequests.where({boardId}))).sort((a,b)=>a.id.localeCompare(b.id)),receipts.sort((a,b)=>a.id.localeCompare(b.id)));
    const afterRollback=await run("plan");
    assert.equal((await run("apply",afterRollback.planHash)).created,0,"rolled-back notes are not silently resurrected");
    console.log("LEGACY_CANVAS_MIGRATION_PASS",JSON.stringify({sources:5,created:4,collisions:2,blockedCollision:1,secondRunDuplicates:0,rolledBack:1,changedPreserved:1,linkedPreserved:1,sourceDriftPreserved:1,legacyReceiptsPreserved:5,restart:true}));
  }finally{await server.close();await rm(path,{recursive:true,force:true});}
});

test("legacy note reconciliation protects a damaged historical author snapshot from rollback",async()=>{
  const path=await mkdtemp(join(tmpdir(),"sashai-legacy-provenance-"));
  const server=await createJazz({app,permissions:privatePermissions,store:sqlite({path}),authenticate:()=>null}).ready();
  const {db}=server,boardId=randomUUID(),owner=randomUUID(),editor=randomUUID();
  const run=(mode,expectedPlanHash)=>migrateLegacyCanvasNotes(db,{mode,boardId,actorId:owner,expectedPlanHash});
  try{
    await db.insert(app.boards,{title:"Rehearsal",ownerId:owner},{id:boardId}).wait({tier:"global"});
    await db.insert(app.boardMembers,{boardId,userId:editor,role:"editor"}).wait({tier:"global"});
    const {note_id:id}=await Effect.runPromise(createMcpNote(db,{
      boardId,actorId:editor,authorName:"Historical editor",text:"Keep the canonical copy",requestId:"provenance-copy",
    }));
    assert.equal((await run("apply",(await run("plan")).planHash)).created,1);
    const approved=await run("rollback-plan");
    assert.equal(approved.counts.rollback,1);
    const ledger=await db.one(app.legacyCanvasNoteMigrations.where({id}));
    assert.equal(ledger.sourceSnapshot.authorId,editor);
    // Simulate damage in the rehearsal ledger alone; leave the original
    // shape, receipt IDs, stored sourceHash and canonical copy untouched.
    await db.update(app.legacyCanvasNoteMigrations,id,{
      sourceSnapshot:{...ledger.sourceSnapshot,authorId:owner,authorName:"Incorrect attribution"},
    }).wait({tier:"global"});
    const inventory=()=>Promise.all([app.shapes,app.mcpRequests,app.canvasEntities,app.legacyCanvasNoteMigrations]
      .map(table=>db.all(table.where({boardId}))));
    const before=await inventory();
    const rollback=await run("rollback-plan");
    assert.equal(rollback.entries[0].status,"provenance_mismatch");
    assert.notEqual(rollback.planHash,approved.planHash);
    assert.equal(JSON.stringify(rollback).includes("Incorrect attribution"),false);
    await assert.rejects(()=>run("rollback",approved.planHash),CanvasInvalid);
    assert.equal((await run("rollback",rollback.planHash)).removed,0);
    const plan=await run("plan");
    assert.equal(plan.entries[0].status,"provenance_mismatch");
    assert.equal((await run("apply",plan.planHash)).created,0);
    assert.deepEqual(await inventory(),before);
  }finally{await server.close();await rm(path,{recursive:true,force:true});}
});

test("dry plan reports only this board's unattached legacy note receipts without guessing a destination",async()=>{
  const path=await mkdtemp(join(tmpdir(),"sashai-legacy-receipts-"));
  const server=await createJazz({app,permissions:privatePermissions,store:sqlite({path}),authenticate:()=>null}).ready();
  const {db}=server,boardId=randomUUID(),other=randomUUID(),actorId=randomUUID(),noteId=randomUUID();
  const plan=(mode="plan")=>migrateLegacyCanvasNotes(db,{mode,boardId,actorId});
  const inventory=()=>Promise.all([app.shapes,app.mcpRequests,app.canvasBatchReceipts,app.canvasEntities,app.legacyCanvasNoteMigrations]
    .map(async table=>(await db.all(table)).sort((a,b)=>a.id.localeCompare(b.id))));
  try{
    // Fixture only. Neither a same-board diagram nor a foreign-board note
    // receipt is a legacy note on this board, even with matching IDs.
    for(const id of [boardId,other])
      await db.insert(app.boards,{title:"Rehearsal",ownerId:actorId},{id}).wait({tier:"global"});
    const requestId="synthetic-request",textHash="a".repeat(64);
    await db.insert(app.canvasBatchReceipts,{boardId,actorId,requestId,operation:"answer_diagram",
      fingerprint:"b".repeat(64),committedEntities:[{id:noteId,version:1}]}).wait({tier:"global"});
    await db.insert(app.mcpRequests,{boardId:other,requestId,noteId,textHash}).wait({tier:"global"});
    const empty=await plan(),rollback=await plan("rollback-plan");
    assert.deepEqual(empty.entries,[]);
    const receiptIds=[randomUUID(),randomUUID()].sort();
    for(const [index,id] of [...receiptIds].reverse().entries())
      await db.insert(app.mcpRequests,{boardId,noteId,requestId:requestId+index,textHash},{id}).wait({tier:"global"});
    const before=await inventory(),report=await plan();
    assert.equal(report.sourceCount,0);
    assert.deepEqual(report.counts,{source_missing:1});
    assert.deepEqual(report.entries,[{sourceId:noteId,sourceHash:null,canvasId:null,collision:false,receiptIds,status:"source_missing"}]);
    assert.notEqual(report.planHash,empty.planHash);
    assert.equal(JSON.stringify(report).includes(requestId),false);
    assert.equal(JSON.stringify(report).includes(textHash),false);
    assert.deepEqual(await plan(),report);
    assert.deepEqual(await plan("rollback-plan"),rollback);
    assert.deepEqual(await inventory(),before);
  }finally{await server.close();await rm(path,{recursive:true,force:true});}
});

test("a historical head protects an unchanged legacy target from copy rollback",async()=>{
  const path=await mkdtemp(join(tmpdir(),"dim0-legacy-history-head-"));
  const server=await createJazz({app,permissions:privatePermissions,store:sqlite({path}),authenticate:()=>null}).ready();
  const {db}=server,boardId=randomUUID(),actorId=randomUUID();
  const run=(mode,expectedPlanHash)=>migrateLegacyCanvasNotes(db,{mode,boardId,actorId,expectedPlanHash});
  try{
    await db.insert(app.boards,{title:"History",ownerId:actorId},{id:boardId}).wait({tier:"global"});
    const {note_id:id}=await Effect.runPromise(createMcpNote(db,{boardId,text:"Live",requestId:"head-fence"}));
    assert.equal((await run("apply",(await run("plan")).planHash)).created,1);
    const approved=await run("rollback-plan");
    assert.equal(approved.counts.rollback,1);
    await db.insert(app.canvasNoteRevisionHeads,{boardId,entityId:id,lastVersion:1,nextSequence:3,deleted:false},{id}).wait({tier:"global"});
    await assert.rejects(run("rollback",approved.planHash),CanvasInvalid);
    const current=await run("rollback-plan");
    assert.equal(current.counts.target_referenced,1);
    assert.equal((await run("rollback",current.planHash)).removed,0);
    assert.equal((await db.one(app.canvasEntities.where({id}))).payload.content.markdown,"Live");
  }finally{await server.close();await rm(path,{recursive:true,force:true});}
});
