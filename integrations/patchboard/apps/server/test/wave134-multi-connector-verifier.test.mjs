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
import {fixture,inventory} from "./helpers/wave134-multi-connector-fixture.mjs";
process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;

test("Wave134 exact multi-connector capture, immutable connector replay and fixed participant",async()=>{
  const path=await mkdtemp(join(tmpdir(),"wave134-linked-folder-"));
  const open=()=>createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();
  let server=await open();
  const {boardId,actorId,folder,root,middle,leaf,third,secondLink,initial,previous,entities,desired,change,command}=fixture();
  const verify=tail=>verifyAdoptedDocumentCapture(server.db,initial,tail);
  const current=()=>listCanvasEntities(server.db,boardId,actorId);
  const baseline=rows=>rows.map(({kind,version,payload})=>({kind,version,payload}));
  try{
    const initialReceipt=await adoptCapturedBoard(server.db,initial);
    assert.deepEqual(initialReceipt,{boardId,adopted:true,replayed:false,capturedSeq:4,entityCount:6});
    const original=await current(),before=await inventory(server.db,boardId);
    assert.deepEqual(await verify(),{boardId,verified:true,documentCount:0});
    const viewer=uid();await server.db.insert(app.boardMembers,{boardId,userId:viewer,role:"viewer"},{id:uid()}).wait({tier:"global"});
    await assert.rejects(()=>verifyAdoptedDocumentCapture(server.db,{...initial,actorId:viewer}),CanvasPermissionDenied);
    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...command,initial:{...initial,actorId:viewer}}),CanvasPermissionDenied);
    const both=desired.map(r=>r.payload.id===root?{...r,payload:{...r.payload,content:{markdown:"Second edit",language:"plain"}}}:r);
    const allThree=both.map(r=>r.payload.id===third?{...r,payload:{...r.payload,content:{markdown:"Third edit",language:"plain"}}}:r);
    for(const invalid of [allThree,change(secondLink,{source:leaf,target:root}),change(secondLink,{source:root,target:leaf}),change(secondLink,{target:uid()}),change(secondLink,{parentId:root}),change(secondLink,{style:{groupIds:[],strokeColor:"#abcdef"}}),change(third,{content:{markdown:"Third participant"}}).map(r=>r.payload.id===leaf?desired[0]:r.payload.id===root?both.find(x=>x.payload.id===root):r),change(middle,{source:leaf,target:root}),change(middle,{target:uid()}),change(middle,{label:{markdown:"Renamed"}}),
      change(middle,{style:{groupIds:[],strokeColor:"#123456"}}),change(middle,{parentId:null}),
      change(leaf,{label:{markdown:"Renamed"}}),change(leaf,{parentId:null}),change(root,{parentId:leaf}),change(middle,{parentId:root}),
      change(folder,{label:{markdown:"Renamed folder"}}),change(folder,{parentId:root}),change(folder,{content:{markdown:"Folder edit"}}),[...desired,{kind:"node",payload:{...desired[0].payload,id:uid()}}]]){
      await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...command,entities:invalid}),CanvasInvalid);
      assert.deepEqual(await inventory(server.db,boardId),before);
    }
    const receiptRow=await server.db.one(app.boardAdoptionReceipts.where({id:boardId}));
    await server.db.update(app.boardAdoptionReceipts,boardId,{entityCount:5}).wait({tier:"global"});
    const badCount=await inventory(server.db,boardId);
    await assert.rejects(()=>verify(),CanvasConflict);
    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,command),CanvasConflict);
    assert.deepEqual(await inventory(server.db,boardId),badCount);
    await server.db.update(app.boardAdoptionReceipts,boardId,{entityCount:receiptRow.entityCount}).wait({tier:"global"});
    assert.deepEqual(await inventory(server.db,boardId),before);
    const ack=await reconcileBoardAdoptionTail(server.db,command);
    assert.equal(ack.replayed,false);
    const fence={capturedSeq:ack.capturedSeq,snapshotHash:ack.snapshotHash};
    const after=await current(),committed=await inventory(server.db,boardId);
    for(const id of [folder,root,middle,third,secondLink])assert.deepEqual(after.find(r=>r.id===id),original.find(r=>r.id===id));
    assert.equal(after.find(r=>r.id===middle).payload.source,root);
    assert.equal(after.find(r=>r.id===middle).payload.target,leaf);
    assert.equal(after.find(r=>r.id===secondLink).payload.source,leaf);
    assert.equal(after.find(r=>r.id===secondLink).payload.target,third);
    for(const id of [root,leaf,middle,third,secondLink])assert.equal(after.find(r=>r.id===id).payload.parentId,folder);
    assert.deepEqual(after.find(r=>r.id===leaf),{...original.find(r=>r.id===leaf),version:2,payload:{...desired[0].payload,version:2}});
    assert.equal(committed[1].length,before[1].length+1);
    assert.deepEqual(await verify(fence),{boardId,verified:true,documentCount:0});
    await assert.rejects(()=>verify(),CanvasConflict);
    await assert.rejects(()=>verify({...fence,snapshotHash:"0".repeat(64)}),CanvasConflict);
    await server.close();server=await open();
    assert.deepEqual(await adoptCapturedBoard(server.db,initial),{...initialReceipt,replayed:true});
    assert.deepEqual(await reconcileBoardAdoptionTail(server.db,command),{...ack,replayed:true});
    assert.deepEqual(await current(),after);
    assert.deepEqual(await inventory(server.db,boardId),committed);
    assert.deepEqual(await listCanvasEntities(server.db,boardId,viewer),after);
    // Reverting the participant's body does not release the identity fence.
    const restore={...command,previousCapturedSeq:5,previous:baseline(after),capturedSeq:6,requestId:"restore",entities};
    const restoredReceipt=await reconcileBoardAdoptionTail(server.db,restore);
    const restored=await current(),restoredInventory=await inventory(server.db,boardId);
    assert.equal(restored.find(r=>r.id===leaf).version,3);
    assert.deepEqual(restored.find(r=>r.id===leaf).payload,{...original.find(r=>r.id===leaf).payload,version:3});
    for(const id of [folder,root,middle,third,secondLink])assert.deepEqual(restored.find(r=>r.id===id),original.find(r=>r.id===id));
    const restoredFence={capturedSeq:6,snapshotHash:restoredReceipt.snapshotHash};
    await assert.rejects(()=>verify(fence),CanvasConflict);
    assert.deepEqual(await verify(restoredFence),{boardId,verified:true,documentCount:0});
    const switchLeaf={...command,previousCapturedSeq:6,previous:baseline(restored),capturedSeq:7,requestId:"switch",entities:change(root,{content:{markdown:"Switch",language:"plain"}})};
    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,switchLeaf),CanvasInvalid);
    assert.deepEqual(await inventory(server.db,boardId),restoredInventory);
    // A sequence-only receipt uses the same canonical hash and retains the participant.
    const seqOnly={...switchLeaf,requestId:"seq-only",entities};
    const next=await reconcileBoardAdoptionTail(server.db,seqOnly);
    assert.equal(next.snapshotHash,restoredReceipt.snapshotHash);assert.deepEqual(await current(),restored);
    await assert.rejects(()=>verify(restoredFence),CanvasConflict);
    const finalFence={capturedSeq:7,snapshotHash:next.snapshotHash};
    assert.deepEqual(await verify(finalFence),{boardId,verified:true,documentCount:0});
    // A later peer edit of the untouched sibling blocks verification but not
    // historical exact replay of the already committed first tail.
    await patchCanvasMarkdown(server.db,{boardId,actorId,id:root,expectedVersion:1,requestId:"later-note",patch:{content_markdown:"Later peer sibling"}});
    const changed=await inventory(server.db,boardId);
    await assert.rejects(()=>verify(finalFence),CanvasConflict);
    assert.deepEqual(await reconcileBoardAdoptionTail(server.db,command),{...ack,replayed:true});
    assert.deepEqual(await inventory(server.db,boardId),changed);
    console.log("WAVE134_MULTI_CONNECTOR_REPLAY_PASS",JSON.stringify({folderVersion:1,untouchedVersion:1,thirdVersion:1,connectorVersion:1,secondConnectorVersion:1,editedVersion:2,restoredVersion:3,participantFixed:true,exactReplay:true}));
  }finally{await server.close();await rm(path,{recursive:true,force:true})}
});
