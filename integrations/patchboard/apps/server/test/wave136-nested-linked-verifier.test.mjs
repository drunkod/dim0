import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID as uid} from "node:crypto";
import {mkdtemp,rm} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {createJazz,sqlite} from "jazz-tools/backend";
import {app} from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with {type:"json"};
import {adoptCapturedBoard} from "../src/board-adoption.ts";
import {reconcileBoardAdoptionTail,verifyAdoptedDocumentCapture} from "../src/board-adoption-reconcile.ts";
import {CanvasConflict,CanvasInvalid,CanvasPermissionDenied,listCanvasEntities,jazzCanvasStorageId} from "../src/canvas-entity-service.ts";
import {patchCanvasMarkdown} from "../src/canvas-versioned-patch.ts";
import {fixture,inventory} from "./helpers/wave136-nested-linked-fixture.mjs";
process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;

test("Wave136 nested-folder two-note atomic reconciliation, cold replay and fixed participant set",async()=>{
  const path=await mkdtemp(join(tmpdir(),"wave136-nested-linked-"));
  const open=()=>createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();
  let server=await open();
  const {boardId,actorId,outer,folder,root,middle,leaf,third,secondLink,initial,previous,entities,desired,change,command}=fixture();
  const verify=tail=>verifyAdoptedDocumentCapture(server.db,initial,tail);
  const current=()=>listCanvasEntities(server.db,boardId,actorId);
  const baseline=rows=>rows.map(({kind,version,payload})=>({kind,version,payload}));
  try{
    const initialReceipt=await adoptCapturedBoard(server.db,initial);
    assert.deepEqual(initialReceipt,{boardId,adopted:true,replayed:false,capturedSeq:4,entityCount:7});
    const original=await current(),before=await inventory(server.db,boardId);
    assert.equal(original.length,7);
    assert.equal(original.find(r=>r.id===outer).payload.parentId??null,null);
    assert.equal(original.find(r=>r.id===folder).payload.parentId,outer);
    assert.deepEqual(await verify(),{boardId,verified:true,documentCount:0});
    const viewer=uid();await server.db.insert(app.boardMembers,{boardId,userId:viewer,role:"viewer"},{id:uid()}).wait({tier:"global"});
    await assert.rejects(()=>verifyAdoptedDocumentCapture(server.db,{...initial,actorId:viewer}),CanvasPermissionDenied);
    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...command,initial:{...initial,actorId:viewer}}),CanvasPermissionDenied);
    const both=desired.map(r=>r.payload.id===root?{...r,payload:{...r.payload,content:{markdown:"Second edit",language:"plain"}}}:r);
    const pairCommand={...command,entities:both};
    const allThree=both.map(r=>r.payload.id===third?{...r,payload:{...r.payload,content:{markdown:"Third edit",language:"plain"}}}:r);
    for(const invalid of [allThree,change(secondLink,{source:leaf,target:root}),change(secondLink,{source:root,target:leaf}),change(secondLink,{target:uid()}),change(secondLink,{parentId:root}),change(secondLink,{style:{groupIds:[],strokeColor:"#abcdef"}}),both.map(r=>r.payload.id===third?{...r,payload:{...r.payload,content:{markdown:"Third participant",language:"plain"}}}:r),change(middle,{source:leaf,target:root}),change(middle,{target:uid()}),change(middle,{label:{markdown:"Renamed"}}),
      change(middle,{style:{groupIds:[],strokeColor:"#123456"}}),change(middle,{parentId:null}),
      change(leaf,{label:{markdown:"Renamed"}}),change(leaf,{parentId:null}),change(root,{parentId:leaf}),change(middle,{parentId:root}),
      change(outer,{label:{markdown:"Renamed outer"}}),change(outer,{parentId:folder}),change(folder,{parentId:null}),change(root,{parentId:outer}),change(secondLink,{parentId:outer}),change(folder,{label:{markdown:"Renamed folder"}}),change(folder,{parentId:root}),change(folder,{content:{markdown:"Folder edit"}}),[...desired,{kind:"node",payload:{...desired[0].payload,id:uid()}}]]){
      await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...command,entities:invalid}),CanvasInvalid);
      assert.deepEqual(await inventory(server.db,boardId),before);
    }
    const receiptRow=await server.db.one(app.boardAdoptionReceipts.where({id:boardId}));
    await server.db.update(app.boardAdoptionReceipts,boardId,{entityCount:6}).wait({tier:"global"});
    const badCount=await inventory(server.db,boardId);
    await assert.rejects(()=>verify(),CanvasConflict);
    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,pairCommand),CanvasConflict);
    assert.deepEqual(await inventory(server.db,boardId),badCount);
    await server.db.update(app.boardAdoptionReceipts,boardId,{entityCount:receiptRow.entityCount}).wait({tier:"global"});
    assert.deepEqual(await inventory(server.db,boardId),before);
    const ack=await reconcileBoardAdoptionTail(server.db,pairCommand);
    assert.equal(ack.replayed,false);
    const fence={capturedSeq:ack.capturedSeq,snapshotHash:ack.snapshotHash};
    const after=await current(),committed=await inventory(server.db,boardId);
    for(const id of [outer,folder,middle,third,secondLink])assert.deepEqual(after.find(r=>r.id===id),original.find(r=>r.id===id));
    assert.equal(after.length,7);
    assert.equal(after.find(r=>r.id===outer).payload.parentId??null,null);
    assert.equal(after.find(r=>r.id===folder).payload.parentId,outer);
    assert.equal(after.find(r=>r.id===middle).payload.source,root);
    assert.equal(after.find(r=>r.id===middle).payload.target,leaf);
    assert.equal(after.find(r=>r.id===secondLink).payload.source,leaf);
    assert.equal(after.find(r=>r.id===secondLink).payload.target,third);
    for(const id of [root,leaf,middle,third,secondLink])assert.equal(after.find(r=>r.id===id).payload.parentId,folder);
    assert.deepEqual(after.find(r=>r.id===leaf),{...original.find(r=>r.id===leaf),version:2,payload:{...desired[0].payload,version:2}});
    assert.deepEqual(after.find(r=>r.id===root),{...original.find(r=>r.id===root),version:2,payload:{...both.find(r=>r.payload.id===root).payload,version:2}});
    assert.equal(committed[1].length,before[1].length+1);
    // Existing revision policy excludes Sheet-style notes. Do not invent
    // restore history during adoption; all version and receipt fences remain.
    assert.deepEqual(committed[3],before[3]);
    assert.deepEqual(committed[4],before[4]);
    assert.deepEqual(await verify(fence),{boardId,verified:true,documentCount:0});
    await assert.rejects(()=>verify(),CanvasConflict);
    await assert.rejects(()=>verify({...fence,snapshotHash:"0".repeat(64)}),CanvasConflict);
    await server.close();server=await open();
    assert.deepEqual(await adoptCapturedBoard(server.db,initial),{...initialReceipt,replayed:true});
    assert.deepEqual(await reconcileBoardAdoptionTail(server.db,pairCommand),{...ack,replayed:true});
    assert.deepEqual(await current(),after);
    assert.deepEqual(await inventory(server.db,boardId),committed);
    assert.deepEqual(await listCanvasEntities(server.db,boardId,viewer),after);
    const lateA={...pairCommand,previousCapturedSeq:5,previous:baseline(after),capturedSeq:6,requestId:"late-a",entities:both.map(r=>r.payload.id===leaf?{...r,payload:{...r.payload,content:{markdown:"Later first edit",language:"plain"}}}:r)};
    const ackA=await reconcileBoardAdoptionTail(server.db,lateA),stateA=await current();
    assert.equal(stateA.find(r=>r.id===leaf).version,3);
    assert.deepEqual(stateA.find(r=>r.id===root),after.find(r=>r.id===root));
    assert.deepEqual(await verify({capturedSeq:6,snapshotHash:ackA.snapshotHash}),{boardId,verified:true,documentCount:0});
    const lateB={...lateA,previousCapturedSeq:6,previous:baseline(stateA),capturedSeq:7,requestId:"late-b",entities:lateA.entities.map(r=>r.payload.id===root?{...r,payload:{...r.payload,content:{markdown:"Later second edit",language:"plain"}}}:r)};
    const ackB=await reconcileBoardAdoptionTail(server.db,lateB),stateB=await current();
    assert.equal(stateB.find(r=>r.id===root).version,3);
    assert.deepEqual(stateB.find(r=>r.id===leaf),stateA.find(r=>r.id===leaf));
    assert.deepEqual(await verify({capturedSeq:7,snapshotHash:ackB.snapshotHash}),{boardId,verified:true,documentCount:0});
    const restore={...pairCommand,previousCapturedSeq:7,previous:baseline(stateB),capturedSeq:8,requestId:"restore-both",entities};
    const restoredReceipt=await reconcileBoardAdoptionTail(server.db,restore);
    const restored=await current(),restoredInventory=await inventory(server.db,boardId);
    for(const id of [root,leaf])assert.deepEqual(restored.find(r=>r.id===id),{...original.find(r=>r.id===id),version:4,payload:{...original.find(r=>r.id===id).payload,version:4}});
    for(const id of [outer,folder,middle,third,secondLink])assert.deepEqual(restored.find(r=>r.id===id),original.find(r=>r.id===id));
    const restoredFence={capturedSeq:8,snapshotHash:restoredReceipt.snapshotHash};
    await assert.rejects(()=>verify(fence),CanvasConflict);
    assert.deepEqual(await verify(restoredFence),{boardId,verified:true,documentCount:0});
    const switchLeaf={...pairCommand,previousCapturedSeq:8,previous:baseline(restored),capturedSeq:9,requestId:"switch",entities:change(third,{content:{markdown:"Switch",language:"plain"}})};
    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,switchLeaf),CanvasInvalid);
    assert.deepEqual(await inventory(server.db,boardId),restoredInventory);
    const seqOnly={...switchLeaf,requestId:"seq-only",entities};
    const next=await reconcileBoardAdoptionTail(server.db,seqOnly);
    assert.equal(next.snapshotHash,restoredReceipt.snapshotHash);assert.deepEqual(await current(),restored);
    await assert.rejects(()=>verify(restoredFence),CanvasConflict);
    const finalFence={capturedSeq:9,snapshotHash:next.snapshotHash};
    assert.deepEqual(await verify(finalFence),{boardId,verified:true,documentCount:0});
    // A later peer edit of the untouched sibling blocks verification but not
    // historical exact replay of the already committed first tail.
    await patchCanvasMarkdown(server.db,{boardId,actorId,id:third,expectedVersion:1,requestId:"later-note",patch:{content_markdown:"Later peer sibling"}});
    const changed=await inventory(server.db,boardId);
    await assert.rejects(()=>verify(finalFence),CanvasConflict);
    assert.deepEqual(await reconcileBoardAdoptionTail(server.db,pairCommand),{...ack,replayed:true});
    assert.deepEqual(await inventory(server.db,boardId),changed);
    console.log("WAVE136_NESTED_LINKED_REPLAY_PASS",JSON.stringify({outerVersion:1,folderVersion:1,thirdVersion:1,connectorVersion:1,secondConnectorVersion:1,editedVersions:[2,2],restoredVersions:[4,4],participantFixed:true,exactReplay:true}));
  }finally{await server.close();await rm(path,{recursive:true,force:true})}
});
