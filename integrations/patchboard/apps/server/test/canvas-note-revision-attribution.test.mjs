import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID as uid} from "node:crypto";
import {mkdtemp,rm} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {createJazz,sqlite} from "jazz-tools/backend";
import {app} from "@patchboard/jazz-schema";
import privatePermissions from "@patchboard/jazz-schema/private.permissions.json" with {type:"json"};
import {createCanvasEntity,getCanvasEntity,jazzCanvasStorageId,CanvasConflict} from "../src/canvas-entity-service.ts";
import {patchCanvasMarkdown} from "../src/canvas-versioned-patch.ts";
import {noteRestoreOperationIdentity,restoreLatestNoteRevision} from "../src/canvas-note-revisions.ts";

process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;

test("revision attribution follows the writer, survives restore replay, and fences stale receipts",async()=>{
  const path=await mkdtemp(join(tmpdir(),"dim0-note-revision-attribution-"));
  const server=await createJazz({app,permissions:privatePermissions,store:sqlite({path}),authenticate:()=>null}).ready();
  const boardId=uid(),owner=uid(),editor=uid(),viewer=uid(),id=uid();
  const original={id,graphUid:boardId,type:"note",version:1,label:{markdown:"Original label"},
    content:{markdown:"Original body"},
    style:{type:"rectangle"},properties:{nodePosition:{type:"position",position:{x:120,y:240}},nodeSize:{type:"size",size:{width:320,height:180}}}};
  const entityId=jazzCanvasStorageId(id);
  const revisions=async()=>(await server.db.all(app.canvasNoteRevisions.where({boardId,entityId}))).sort((a,b)=>a.sequence-b.sequence);
  const heads=()=>server.db.all(app.canvasNoteRevisionHeads.where({boardId,entityId}));
  const receipts=()=>server.db.all(app.canvasNoteRestoreReceipts.where({boardId,entityId}));
  const read=()=>getCanvasEntity(server.db,boardId,viewer,id);
  try{
    await server.db.insert(app.boards,{title:"Attribution",ownerId:owner},{id:boardId}).wait({tier:"global"});
    await server.db.insert(app.boardMembers,{boardId,userId:editor,role:"editor"}).wait({tier:"global"});
    await server.db.insert(app.boardMembers,{boardId,userId:viewer,role:"viewer"}).wait({tier:"global"});

    const created=await createCanvasEntity(server.db,{boardId,actorId:owner,kind:"node",payload:original});
    assert.equal(created.version,1);
    assert.equal(created.updatedBy,owner);
    assert.deepEqual(await read(),created);

    const patched=await patchCanvasMarkdown(server.db,{boardId,actorId:editor,id,expectedVersion:1,
      requestId:"editor-content-edit",patch:{content_markdown:"B edit"}});
    assert.equal(patched.version,2);
    assert.equal(patched.updatedBy,editor);
    assert.deepEqual(patched.payload.properties.nodePosition,original.properties.nodePosition);
    assert.deepEqual(patched.payload.properties.nodeSize,original.properties.nodeSize);
    const afterEdit=await read();
    assert.equal(afterEdit.payload.content.markdown,"B edit");
    assert.deepEqual(afterEdit.payload.properties.nodePosition,original.properties.nodePosition);
    assert.deepEqual(afterEdit.payload.properties.nodeSize,original.properties.nodeSize);

    const beforeRestoreRevision=await revisions();
    assert.equal(beforeRestoreRevision.length,1);
    const revision=beforeRestoreRevision[0];
    assert.equal(revision.sequence,1);
    assert.equal(revision.snapshotVersion,1);
    assert.deepEqual(revision.snapshot,created.payload);
    assert.equal(revision.previousWriter,owner);
    assert.equal(revision.savedBy,editor);
    assert.equal(revision.consumed,false);

    const requestId="owner-restore-original";
    const restoreInput={boardId,actorId:owner,id,expectedVersion:2,requestId};
    const restored=await restoreLatestNoteRevision(server.db,restoreInput);
    assert.equal(restored.entity.version,3);
    assert.equal(restored.entity.updatedBy,owner);
    assert.deepEqual(restored.entity.payload,{...created.payload,version:3});
    assert.deepEqual(await read(),restored.entity);

    const consumedRevision=await revisions();
    assert.equal(consumedRevision.length,1);
    assert.deepEqual(consumedRevision[0],{...revision,consumed:true});
    assert.equal(consumedRevision[0].previousWriter,owner);
    assert.equal(consumedRevision[0].savedBy,editor);
    const headAfterRestore=await heads();
    assert.equal(headAfterRestore.length,1);
    assert.deepEqual(headAfterRestore[0],{
      id:entityId,boardId,entityId,lastVersion:3,nextSequence:2,deleted:false,
    });
    const identity=noteRestoreOperationIdentity(restoreInput);
    const expectedReceipt={id:identity.receiptId,boardId,entityId,actorId:owner,requestId,
      fingerprint:identity.fingerprint,committedVersion:3};
    const storedReceipts=await receipts();
    assert.deepEqual(storedReceipts,[expectedReceipt]);

    const beforeReplayEntity=await read();
    const beforeReplayRevisions=await revisions();
    const beforeReplayHeads=await heads();
    const beforeReplayReceipts=await receipts();
    const replay=await restoreLatestNoteRevision(server.db,restoreInput);
    assert.deepEqual(replay,{...restored,replayed:true});
    const afterReplayEntity=await read();
    const afterReplayRevisions=await revisions();
    const afterReplayHeads=await heads();
    const afterReplayReceipts=await receipts();
    assert.deepEqual(afterReplayEntity,beforeReplayEntity);
    assert.deepEqual(afterReplayRevisions,beforeReplayRevisions);
    assert.deepEqual(afterReplayHeads,beforeReplayHeads);
    assert.deepEqual(afterReplayReceipts,beforeReplayReceipts);

    const editedAgain=await patchCanvasMarkdown(server.db,{boardId,actorId:editor,id,expectedVersion:3,
      requestId:"editor-content-edit-again",patch:{content_markdown:"B edit after restore"}});
    assert.equal(editedAgain.version,4);
    const entityBeforeRejectedReplay=await read();
    await assert.rejects(()=>restoreLatestNoteRevision(server.db,restoreInput),CanvasConflict);
    const entityAfterRejectedReplay=await read();
    assert.deepEqual(entityAfterRejectedReplay,entityBeforeRejectedReplay);
    assert.equal(entityAfterRejectedReplay.version,4);
    assert.equal(entityAfterRejectedReplay.updatedBy,editor);
    assert.equal(entityAfterRejectedReplay.payload.content.markdown,"B edit after restore");
    const finalRevisions=await revisions();
    assert.equal(finalRevisions.length,2);
    assert.equal(finalRevisions[1].sequence,2);
    assert.equal(finalRevisions[1].previousWriter,owner);
    assert.equal(finalRevisions[1].savedBy,editor);
    assert.equal(finalRevisions[1].consumed,false);
  }finally{
    await server.close();
    await rm(path,{recursive:true,force:true});
  }
});
