import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID as uid} from "node:crypto";
import {mkdtemp,rm} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {createJazz,sqlite} from "jazz-tools/backend";
import {app} from "@patchboard/jazz-schema";
import privatePermissions from "@patchboard/jazz-schema/private.permissions.json" with {type:"json"};
import {createCanvasEntity,getCanvasEntity,jazzCanvasStorageId} from "../src/canvas-entity-service.ts";
import {patchCanvasMarkdown} from "../src/canvas-versioned-patch.ts";
import {restoreLatestNoteRevision} from "../src/canvas-note-revisions.ts";

process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;

test("note revision retention keeps the newest twenty snapshots across restart and restore",async()=>{
  const path=await mkdtemp(join(tmpdir(),"dim0-note-revision-retention-"));
  const open=()=>createJazz({app,permissions:privatePermissions,store:sqlite({path}),authenticate:()=>null}).ready();
  let server=await open();
  const boardId=uid(),ownerId=uid(),viewerId=uid(),idA=uid(),idB=uid();
  const note=(id,body)=>({id,graphUid:boardId,type:"note",version:1,label:{markdown:"Label"},content:{markdown:body},style:{type:"rectangle"},properties:{}});
  const readA=()=>getCanvasEntity(server.db,boardId,viewerId,idA);
  const readB=()=>getCanvasEntity(server.db,boardId,viewerId,idB);
  const revisions=async id=>(await server.db.all(app.canvasNoteRevisions.where({boardId,entityId:jazzCanvasStorageId(id)}))).sort((a,b)=>a.sequence-b.sequence);
  const head=id=>server.db.one(app.canvasNoteRevisionHeads.where({id:jazzCanvasStorageId(id)}));
  const patch=(id,expectedVersion,body,requestId=uid())=>patchCanvasMarkdown(server.db,{
    boardId,actorId:ownerId,id,expectedVersion,requestId,patch:{content_markdown:body},
  });
  let beforeBRevisions,beforeBHead,beforeBEntity;

  try{
    await server.db.insert(app.boards,{title:"Revision retention",ownerId},{id:boardId}).wait({tier:"global"});
    await server.db.insert(app.boardMembers,{boardId,userId:viewerId,role:"viewer"}).wait({tier:"global"});
    await createCanvasEntity(server.db,{boardId,actorId:ownerId,kind:"node",payload:note(idA,"A-00")});
    await createCanvasEntity(server.db,{boardId,actorId:ownerId,kind:"node",payload:note(idB,"B-00")});

    const b1=await patch(idB,1,"B-01",uid());
    assert.equal(b1.version,2);
    const b2=await patch(idB,2,"B-02",uid());
    assert.equal(b2.version,3);
    beforeBRevisions=await revisions(idB);
    beforeBHead=await head(idB);
    beforeBEntity=await readB();
    assert.deepEqual(beforeBRevisions.map(row=>({sequence:row.sequence,snapshotVersion:row.snapshotVersion,body:row.snapshot.content.markdown,consumed:row.consumed})),[
      {sequence:1,snapshotVersion:1,body:"B-00",consumed:false},
      {sequence:2,snapshotVersion:2,body:"B-01",consumed:false},
    ]);

    for(let i=1;i<=20;i++){
      const result=await patch(idA,i,`A-${String(i).padStart(2,"0")}`,uid());
      assert.equal(result.version,i+1);
      assert.equal(result.payload.content.markdown,`A-${String(i).padStart(2,"0")}`);
    }
    let rowsA=await revisions(idA);
    assert.deepEqual(rowsA.map(row=>({sequence:row.sequence,snapshotVersion:row.snapshotVersion,body:row.snapshot.content.markdown,consumed:row.consumed})),
      Array.from({length:20},(_,i)=>({sequence:i+1,snapshotVersion:i+1,body:`A-${String(i).padStart(2,"0")}`,consumed:false})));

    const twentyFirst=await patch(idA,21,"A-21",uid());
    assert.equal(twentyFirst.version,22);
    rowsA=await revisions(idA);
    assert.deepEqual(rowsA.map(row=>({sequence:row.sequence,snapshotVersion:row.snapshotVersion,body:row.snapshot.content.markdown,consumed:row.consumed})),
      Array.from({length:20},(_,i)=>({sequence:i+2,snapshotVersion:i+2,body:`A-${String(i+1).padStart(2,"0")}`,consumed:false})));
    assert.equal(rowsA.some(row=>row.sequence===1),false);
    assert.equal(rowsA.some(row=>row.sequence===21),true);
    assert.deepEqual(await revisions(idB),beforeBRevisions);
    assert.deepEqual(await head(idB),beforeBHead);
    assert.deepEqual(await readB(),beforeBEntity);

    await server.close();
    server=await open();
    rowsA=await revisions(idA);
    assert.deepEqual(rowsA.map(row=>({sequence:row.sequence,snapshotVersion:row.snapshotVersion,body:row.snapshot.content.markdown,consumed:row.consumed})),
      Array.from({length:20},(_,i)=>({sequence:i+2,snapshotVersion:i+2,body:`A-${String(i+1).padStart(2,"0")}`,consumed:false})));
    assert.deepEqual(await revisions(idB),beforeBRevisions);
    assert.deepEqual(await head(idB),beforeBHead);
    assert.deepEqual(await readB(),beforeBEntity);

    const restoreRequestId=uid();
    const restored=await restoreLatestNoteRevision(server.db,{boardId,actorId:ownerId,id:idA,expectedVersion:22,requestId:restoreRequestId});
    assert.equal(restored.entity.version,23);
    assert.equal(restored.entity.payload.content.markdown,"A-20");
    assert.equal(restored.replayed,false);
    assert.deepEqual(await readA(),restored.entity);
    const afterRestore=await revisions(idA);
    assert.deepEqual(afterRestore.map(row=>({sequence:row.sequence,snapshotVersion:row.snapshotVersion,body:row.snapshot.content.markdown,consumed:row.consumed})),
      Array.from({length:20},(_,i)=>({sequence:i+2,snapshotVersion:i+2,body:`A-${String(i+1).padStart(2,"0")}`,consumed:i===19})));
    assert.deepEqual(await restoreLatestNoteRevision(server.db,{boardId,actorId:ownerId,id:idA,expectedVersion:22,requestId:restoreRequestId}),{...restored,replayed:true});
    assert.deepEqual(await revisions(idA),afterRestore);
    assert.deepEqual(await readB(),beforeBEntity);
    assert.deepEqual(await revisions(idB),beforeBRevisions);
    assert.deepEqual(await head(idB),beforeBHead);
  }finally{
    await server.close();
    await rm(path,{recursive:true,force:true});
  }
});
