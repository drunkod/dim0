import test from "node:test";
import assert from "node:assert/strict";
import {createHash,randomUUID as uid} from "node:crypto";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createJazz,sqlite} from "jazz-tools/backend";
import {app} from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with {type:"json"};
import {adoptCapturedBoard,BoardAdoptionConflict} from "../src/board-adoption.ts";
import {reconcileBoardAdoptionTail,verifyAdoptedDocumentCapture} from "../src/board-adoption-reconcile.ts";
import {canvasAssetId,readCanvasAsset} from "../src/canvas-assets.ts";
import {CanvasConflict,CanvasInvalid,CanvasPermissionDenied,listCanvasEntities} from "../src/canvas-entity-service.ts";
import {fixture,inventory} from "./helpers/wave136-nested-linked-fixture.mjs";

process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;
const originals=[
  ["image/png",Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAIAAAUAAWJVMogAAAAASUVORK5CYII=","base64")],
  ["image/jpeg",Buffer.from("/9j/4AAQSkZJRgABAQAAAQABAAD/2Q==","base64")],
];
/** Freeze two distinct image sidecars, either at root or across both folder levels. */
function mixed(nested){
  const f=fixture();
  const images=originals.map(([mime,bytes])=>{
    const sha256=createHash("sha256").update(bytes).digest("hex");
    return {entityId:uid(),mime,base64:bytes.toString("base64"),sha256,assetId:canvasAssetId(f.boardId,sha256)};
  }).sort((a,b)=>a.entityId.localeCompare(b.entityId));
  const rows=images.map(image=>({kind:"node",payload:{id:image.entityId,graphUid:f.boardId,type:"note",version:7,style:{type:"image",groupIds:[]},label:{markdown:"Root image"},properties:{imageUrl:{type:"image",image:{url:"/patchboard-private/api/assets?board_id="+f.boardId+"&asset_id="+image.assetId}},nodePosition:{type:"position",position:{x:10,y:15}}}}}));
  if(nested){
    rows[0].payload.parentId=f.folder;
    rows[1].payload.parentId=f.outer;
  }
  const initial={...f.initial,entities:[...f.entities,...rows],images};
  const previous=initial.entities.map(row=>({...row,version:1,payload:{...row.payload,version:1}}));
  const command={...f.command,initial,previous,entities:[...f.desired,...rows]};
  return {...f,initial,previous,command,images,rows};
}
test("D112 frozen root PNG/JPEG and nested linked graph: atomic adoption, exact tail, verification, restart",()=>verifyMixed(false));
test("D112 frozen folder PNG/JPEG: exact parents, atomic rejection, tail, replay and restart",()=>verifyMixed(true));

/** Exercise the same receipt and byte invariants for both image placements. */
async function verifyMixed(nested){
  const path=await mkdtemp(join(tmpdir(),"d112-mixed-"));
  const open=()=>createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();
  let server=await open();
  const {boardId,actorId,initial,command,images,leaf,middle,root,folder,outer,secondLink,third}=mixed(nested);
  const viewer=uid(),outsider=uid();
  const db=()=>server.db;
  const current=()=>listCanvasEntities(db(),boardId,actorId);
  const proof=async()=>Promise.all([inventory(db(),boardId),db().all(app.canvasAssets.where({boardId})).then(rows=>rows.sort((a,b)=>a.id.localeCompare(b.id))),db().all(app.canvasAssetChunks.where({boardId})).then(rows=>rows.sort((a,b)=>a.id.localeCompare(b.id)))]);
  const assertBytes=async who=>{
    for(const image of images){
      const asset=await readCanvasAsset(db(),boardId,who,image.assetId);
      assert.equal(asset.mime,image.mime);assert.deepEqual(Buffer.from(asset.bytes),Buffer.from(image.base64,"base64"));
    }
  };
  try{
    // Reject malformed initial input before publishing even the board row.
    const withParent=parentId=>({...initial,entities:initial.entities.map(row=>
      row.payload.id===images[0].entityId?{...row,payload:{...row.payload,parentId}}:row)});
    const alias=folder.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,"$1-$2-$3-$4-$5");
    for(const invalid of [
      {...initial,images:images.map((image,i)=>i===0?{...image,sha256:"0".repeat(64)}:image)},
      {...initial,entities:initial.entities.map(row=>row.payload.id===middle?{...row,payload:{...row.payload,target:images[0].entityId}}:row)},
      withParent(leaf),withParent(alias),withParent(uid()),
      ...(nested?[{...initial,entities:initial.entities.filter(row=>row.kind!=="link")}]:[]),
    ]){
      await assert.rejects(()=>adoptCapturedBoard(db(),invalid),CanvasInvalid);
      assert.equal(await db().one(app.boards.where({id:boardId})),null);
      assert.deepEqual((await proof()).flat(2),[]);
    }
    const receipt=await adoptCapturedBoard(db(),initial);
    assert.deepEqual(receipt,{boardId,adopted:true,replayed:false,capturedSeq:4,entityCount:9});
    const before=await current();assert.equal(before.length,9);assert.ok(before.every(row=>row.version===1));
    assert.equal(before.find(row=>row.id===images[0].entityId).payload.parentId,nested?folder:undefined);
    assert.equal(before.find(row=>row.id===images[1].entityId).payload.parentId,nested?outer:undefined);
    await assertBytes(actorId);
    for(const image of images)await assert.rejects(()=>readCanvasAsset(db(),boardId,outsider,image.assetId),CanvasPermissionDenied);
    assert.deepEqual(await verifyAdoptedDocumentCapture(db(),initial),{boardId,verified:true,documentCount:0});
    const frozen=await proof();
    await assert.rejects(()=>reconcileBoardAdoptionTail(db(),{...command,entities:command.entities.map(row=>row.payload.id===images[0].entityId?{...row,payload:{...row.payload,label:{markdown:"Changed frozen image"}}}:row)}),CanvasInvalid);
    const moved=command.entities.map(row=>row.payload.id===images[0].entityId?
      {...row,payload:{...row.payload,parentId:nested?outer:folder}}:row);
    await assert.rejects(()=>reconcileBoardAdoptionTail(db(),{...command,entities:moved}),CanvasInvalid);
    assert.deepEqual(await proof(),frozen);
    const ack=await reconcileBoardAdoptionTail(db(),command);
    const fence={capturedSeq:ack.capturedSeq,snapshotHash:ack.snapshotHash};
    const after=await current();assert.equal(after.length,9);
    for(const row of before){
      const actual=after.find(next=>next.id===row.id);
      if(row.id===leaf){assert.deepEqual(actual,{...row,version:2,payload:{...row.payload,version:2,content:{...row.payload.content,markdown:"Saved while held"}}});}
      else assert.deepEqual(actual,row);
    }
    for(const [id,source,target] of [[middle,root,leaf],[secondLink,leaf,third]]){
      const row=after.find(r=>r.id===id);assert.equal(row.payload.parentId,folder);assert.equal(row.payload.source,source);assert.equal(row.payload.target,target);
    }
    assert.equal(after.find(r=>r.id===folder).payload.parentId,outer);
    assert.deepEqual(await verifyAdoptedDocumentCapture(db(),initial,fence),{boardId,verified:true,documentCount:0});
    await assert.rejects(()=>verifyAdoptedDocumentCapture(db(),initial),CanvasConflict);
    await db().insert(app.boardMembers,{boardId,userId:viewer,role:"viewer"},{id:uid()}).wait({tier:"global"});
    const persisted=await proof();
    await server.close();server=await open();
    assert.deepEqual(await adoptCapturedBoard(db(),initial),{...receipt,replayed:true});
    assert.deepEqual(await reconcileBoardAdoptionTail(db(),command),{...ack,replayed:true});
    assert.deepEqual(await listCanvasEntities(db(),boardId,viewer),after);
    await assertBytes(viewer);
    assert.deepEqual(await proof(),persisted);
    assert.deepEqual(await verifyAdoptedDocumentCapture(db(),initial,fence),{boardId,verified:true,documentCount:0});
    // A corrupted stored chunk must block final cutover verification even
    // with an authentic committed initial/tail receipt.
    const chunk=(await db().all(app.canvasAssetChunks.where({boardId,assetId:images[0].assetId})))[0];
    assert.ok(chunk);
    await db().update(app.canvasAssetChunks,chunk.id,{data:"AA=="}).wait({tier:"global"});
    const corrupted=await proof();
    await assert.rejects(()=>verifyAdoptedDocumentCapture(db(),initial,fence),CanvasConflict);
    assert.deepEqual(await proof(),corrupted);
  }finally{await server.close();await rm(path,{recursive:true,force:true});}
}
