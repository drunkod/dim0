import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createJazz, sqlite } from "jazz-tools/backend";
import { app } from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with { type: "json" };
import { adoptCapturedBoard, BoardAdoptionConflict, prepareBoardAdoptionSnapshot } from "../src/board-adoption.ts";
import { searchCanvasDocuments,writeCanvasDocument } from "../src/canvas-document.ts";
import { reconcileBoardAdoptionTail,verifyAdoptedDocumentCapture } from "../src/board-adoption-reconcile.ts";
import { readCanvasAsset } from "../src/canvas-assets.ts";
import { CanvasConflict, CanvasInvalid, CanvasPermissionDenied, listCanvasEntities, updateCanvasEntity } from "../src/canvas-entity-service.ts";

process.env.JAZZ_APP_DIR = new URL("../../../packages/jazz-schema", import.meta.url).pathname;
const uid = () => randomUUID();
const note = (boardId, id, patch = {}) => ({
  id, type: "note", version: 44, graphUid: boardId,
  label: { markdown: id }, content: { markdown: "body" },
  properties: { nodePosition: { type: "position", position: { x: 2, y: 3 } } },
  style: { type: "rectangle" }, ...patch,
});

test("atomically adopts a complete folder, nested sheets and same-folder link; replay survives restart", async () => {
  const path = await mkdtemp(join(tmpdir(), "jazz-board-adoption-"));
  const open = () => createJazz({ app, permissions, store: sqlite({ path }), authenticate: () => null }).ready();
  let server = await open();
  const boardId = uid(), actorId = uid(), viewerId = uid();
  const folderId = uid(), sheetId = uid(), childId = uid(), linkId = uid();
  const input = {
    boardId, actorId, title: "  Adopted  ", requestId: "adopt_1", capturedSeq: 13,
    entities: [
      { kind: "node", payload: note(boardId, folderId, { style: { type: "folder" } }) },
      { kind: "node", payload: note(boardId, childId, { parentId: folderId, style:{type:"sheet"} }) },
      { kind: "node", payload: note(boardId, sheetId, { style: { type: "sheet" }, sheetParentId: childId }) },
      { kind: "link", payload: { id: linkId, type: "link", version: 8, graphUid: boardId, source: childId, target: childId,
        parentId: folderId, properties: {}, style: {} } },
    ],
  };
  try {
    const result = await adoptCapturedBoard(server.db, input);
    assert.deepEqual(result, { boardId, adopted: true, replayed: false, capturedSeq: 13, entityCount: 4 });
    const rows = await listCanvasEntities(server.db, boardId, actorId);
    assert.equal(rows.length, 4);
    assert.ok(rows.every(row => row.version === 1 && row.payload.version === 1));
    assert.deepEqual(rows.find(row => row.id === childId).payload.parentId, folderId);
    assert.deepEqual(rows.find(row => row.id === sheetId).payload.sheetParentId, childId);
    assert.deepEqual(rows.find(row => row.id === linkId).payload.parentId, folderId);
    assert.equal((await server.db.one(app.boards.where({ id: boardId }))).titleOrigin, "user");
    await server.db.insert(app.boardMembers, { boardId, userId: viewerId, role: "viewer" }, { id: uid() }).wait({ tier: "global" });
    assert.deepEqual(await adoptCapturedBoard(server.db, input), { ...result, replayed: true });
    await assert.rejects(() => adoptCapturedBoard(server.db, { ...input, requestId: "other" }), BoardAdoptionConflict);
    assert.deepEqual(await listCanvasEntities(server.db, boardId, actorId), rows);
    assert.deepEqual(await listCanvasEntities(server.db, boardId, viewerId), rows);
    await server.close(); server = await open();
    assert.deepEqual(await adoptCapturedBoard(server.db, input), { ...result, replayed: true });
  } finally { await server.close(); await rm(path, { recursive: true, force: true }); }
});

test("rejects missing parents, cycles, canonical aliases, foreign ID collisions and leaves no partial adoption", async () => {
  const path = await mkdtemp(join(tmpdir(), "jazz-board-adoption-invalid-"));
  const server = await createJazz({ app, permissions, store: sqlite({ path }), authenticate: () => null }).ready();
  const actorId = uid(), boardId = uid(), foreignBoard = uid(), collisionId = uid();
  const base = { boardId, actorId, title: "Board", requestId: "invalid", capturedSeq: 0, entities: [] };
  try {
    await server.db.insert(app.boards, { title: "Foreign", ownerId: actorId }, { id: foreignBoard }).wait({ tier: "global" });
    await server.db.insert(app.canvasEntities, { boardId: foreignBoard, kind: "node", version: 1,
      updatedBy: actorId, payload: note(foreignBoard, collisionId) }, { id: collisionId }).wait({ tier: "global" });
    const child = uid(), parent = uid();
    await assert.rejects(() => adoptCapturedBoard(server.db, { ...base, entities: [{ kind: "node", payload: note(boardId, child, { parentId: parent }) }] }), CanvasInvalid);
    await assert.rejects(() => adoptCapturedBoard(server.db, { ...base, entities: [
      { kind: "node", payload: note(boardId, child, { parentId: parent }) },
      { kind: "node", payload: note(boardId, parent, { parentId: child }) },
    ] }), CanvasInvalid);
    await assert.rejects(() => adoptCapturedBoard(server.db, { ...base, entities: [
      { kind: "node", payload: note(boardId, collisionId) },
      { kind: "node", payload: note(boardId, collisionId.replaceAll("-", "")) },
    ] }), CanvasInvalid);
    await assert.rejects(() => adoptCapturedBoard(server.db, { ...base, entities: [{ kind: "node", payload: note(boardId, collisionId) }] }), CanvasConflict);
    assert.equal(await server.db.one(app.boards.where({ id: boardId })), null);
    assert.equal((await server.db.all(app.canvasEntities.where({ boardId }))).length, 0);
    assert.equal(await server.db.one(app.boardAdoptionReceipts.where({ id: boardId })), null);
  } finally { await server.close(); await rm(path, { recursive: true, force: true }); }
});

test("rejects adoption into an existing foreign board", async () => {
  const path = await mkdtemp(join(tmpdir(), "jazz-board-adoption-owner-"));
  const server = await createJazz({ app, permissions, store: sqlite({ path }), authenticate: () => null }).ready();
  const boardId = uid(), actorId = uid();
  try {
    await server.db.insert(app.boards, { title: "Existing", ownerId: uid() }, { id: boardId }).wait({ tier: "global" });
    await assert.rejects(() => adoptCapturedBoard(server.db, {
      boardId, actorId, title: "Changed", requestId: "request", capturedSeq: 0, entities: [],
    }), CanvasPermissionDenied);
    assert.equal((await server.db.one(app.boards.where({ id: boardId }))).title, "Existing");
  } finally { await server.close(); await rm(path, { recursive: true, force: true }); }
});

test("reconciles an exact note tail by canonical baseline and replays its domain receipt", async () => {
  const path = await mkdtemp(join(tmpdir(), "jazz-board-adoption-tail-"));
  const server = await createJazz({ app, permissions, store: sqlite({ path }), authenticate: () => null }).ready();
  const boardId = uid(), actorId = uid(), id = uid();
  const original = note(boardId, id, {style:{type:"sheet"}});
  const adoption = { boardId, actorId, title: "Board", requestId: "initial", capturedSeq: 4,
    entities: [{ kind: "node", payload: original }] };
  try {
    await adoptCapturedBoard(server.db, adoption);
    const baseline = [{ kind: "node", version: 1, payload: { ...original, version: 1 } }];
    const desired = { ...original, label: { markdown: "changed" }, content:{markdown:"Changed root Sheet body"} };
    const command = { initial:adoption, previousCapturedSeq:4, previous: baseline,
      capturedSeq: 6, requestId: "tail-1", entities: [{ kind: "node", payload: desired }] };
    const first = await reconcileBoardAdoptionTail(server.db, command);
    assert.equal(first.replayed, false);
    assert.equal((await reconcileBoardAdoptionTail(server.db, command)).replayed, true);
    const rows = await listCanvasEntities(server.db, boardId, actorId);
    assert.equal(rows[0].version, 2);
    assert.equal(rows[0].payload.label.markdown, "changed");
    assert.equal(rows[0].payload.content.markdown, "Changed root Sheet body");
    await assert.rejects(() => reconcileBoardAdoptionTail(server.db,{...command,requestId:"nested",entities:[{kind:"node",payload:desired},{kind:"node",payload:note(boardId,uid(),{style:{type:"sheet"},sheetParentId:id})}]}), CanvasInvalid);
    await assert.rejects(() => reconcileBoardAdoptionTail(server.db, { ...command, requestId: "tail-2" }), CanvasConflict);
    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...command,initial:{...adoption,requestId:"forged"},requestId:"forged-tail"}),CanvasConflict);
    const secondBaseline=rows.map(({kind,version,payload})=>({kind,version,payload}));
    const second=await reconcileBoardAdoptionTail(server.db,{...command,previousCapturedSeq:6,previous:secondBaseline,capturedSeq:7,requestId:"tail-2",
      entities:[{kind:"node",payload:desired},{kind:"node",payload:note(boardId,uid())}]});
    assert.equal(second.capturedSeq,7);
    const after=await listCanvasEntities(server.db,boardId,actorId);
    assert.equal(after.length,2);
    assert.equal(after.find(row=>row.id===id).version,2);
    assert.equal((await server.db.one(app.boardAdoptionReceipts.where({id:boardId}))).capturedSeq, 4);
  } finally { await server.close(); await rm(path, { recursive: true, force: true }); }
});

test("document text and canvas metadata are adopted together and preserve original citations",async()=>{
  const path=await mkdtemp(join(tmpdir(),"jazz-document-adoption-"));
  const open=()=>createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();
  let server=await open();
  const boardId=uid(),actorId=uid(),viewerId=uid(),docId=uid(),ordinary=uid();
  const title="fixture.md",passage="A quasar marker proves exact passage preservation.";
  const documents=[{id:docId,title,pages:1,chunks:[{index:0,text:passage},{index:1,text:"Second independent passage."}]}];
  const entities=[{kind:"node",payload:note(boardId,ordinary)},{kind:"node",payload:note(boardId,docId,{type:"document",
    label:{markdown:title},properties:{nodePosition:{type:"position",position:{x:2,y:3}},status:{type:"keyword",value:"completed"}}})}];
  const input={boardId,actorId,title:"Document board",requestId:"adopt_document",capturedSeq:5,entities,documents};
  try{
    await assert.rejects(()=>adoptCapturedBoard(server.db,{...input,documents:undefined}),CanvasInvalid);
    await assert.rejects(()=>adoptCapturedBoard(server.db,{...input,documents:[{...documents[0],id:uid()}]}),CanvasInvalid);
    await assert.rejects(()=>adoptCapturedBoard(server.db,{...input,documents:[{...documents[0],chunks:[{index:1,text:passage}]}]}),CanvasInvalid);
    assert.equal(await server.db.one(app.boards.where({id:boardId})),null);
    assert.equal((await server.db.all(app.canvasDocumentTexts.where({boardId}))).length,0);
    const receipt=await adoptCapturedBoard(server.db,input);
    assert.equal(receipt.entityCount,2);
    await server.db.insert(app.boardMembers,{boardId,userId:viewerId,role:"viewer"},{id:uid()}).wait({tier:"global"});
    const hit=await searchCanvasDocuments(server.db,boardId,viewerId,{query:"quasar"});
    assert.equal(hit.results.length,1);
    assert.equal(hit.results[0].docId,docId);assert.equal(hit.results[0].chunkId,docId+"#0");
    assert.equal(hit.results[0].text,passage);assert.equal(hit.results[0].documentVersion,1);
    assert.equal(hit.results[0].entityVersion,1);assert.equal(hit.results[0].page,undefined);
    assert.deepEqual(await adoptCapturedBoard(server.db,input),{...receipt,replayed:true});
    await assert.rejects(()=>adoptCapturedBoard(server.db,{...input,documents:[{...documents[0],chunks:[{index:0,text:"Different text"}]}]}),BoardAdoptionConflict);
    await server.close();server=await open();
    assert.deepEqual(await adoptCapturedBoard(server.db,input),{...receipt,replayed:true});
    assert.deepEqual(await searchCanvasDocuments(server.db,boardId,viewerId,{query:"quasar"}),hit);
    assert.equal((await listCanvasEntities(server.db,boardId,viewerId)).filter(e=>e.payload.type==="document").length,1);
  }finally{await server.close();await rm(path,{recursive:true,force:true});}
});

test("atomically adopts one captured root image and authorizes independent member reads",async()=>{
  const path=await mkdtemp(join(tmpdir(),"jazz-image-adoption-"));
  const open=()=>createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();
  let server=await open();
  const boardId=uid(),actorId=uid(),viewerId=uid(),entityId=uid();
  const bytes=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAIAAAUAAWJVMogAAAAASUVORK5CYII=","base64");
  const {createHash}=await import("node:crypto");
  const sha256=createHash("sha256").update(bytes).digest("hex");
  const hex=createHash("sha256").update(`dim0.canvas-asset.v1:${boardId}:${sha256}`).digest("hex").slice(0,32).split("");
  hex[12]="5";hex[16]=((parseInt(hex[16],16)&3)|8).toString(16);
  const raw=hex.join(""),assetId=`${raw.slice(0,8)}-${raw.slice(8,12)}-${raw.slice(12,16)}-${raw.slice(16,20)}-${raw.slice(20)}`;
  const url=`/patchboard-private/api/assets?board_id=${boardId}&asset_id=${assetId}`;
  const image={entityId,mime:"image/png",base64:bytes.toString("base64"),sha256,assetId};
  const input={boardId,actorId,title:"Image board",requestId:"image_adopt",capturedSeq:2,image,
    entities:[{kind:"node",payload:note(boardId,entityId,{type:"note",style:{type:"image"},properties:{imageUrl:{type:"image",image:{url}}}})}]};
  try{
    await assert.rejects(()=>adoptCapturedBoard(server.db,{...input,image:{...image,sha256:"0".repeat(64)}}),CanvasInvalid);
    await assert.rejects(()=>adoptCapturedBoard(server.db,{...input,entities:[{...input.entities[0],payload:{...input.entities[0].payload,parentId:uid()}}]}),CanvasInvalid);
    await assert.rejects(()=>adoptCapturedBoard(server.db,{...input,image:undefined}),CanvasInvalid);
    await assert.rejects(()=>adoptCapturedBoard(server.db,{...input,image:{...image,base64:"not_base64"}}),CanvasInvalid);
    assert.equal(await server.db.one(app.boards.where({id:boardId})),null);
    assert.equal((await server.db.all(app.canvasAssets.where({boardId}))).length,0);
    const receipt=await adoptCapturedBoard(server.db,input);
    assert.equal(receipt.entityCount,1);
    const legacyFingerprint=createHash("sha256").update(JSON.stringify({title:input.title,capturedSeq:input.capturedSeq,entities:input.entities,image})).digest("hex");
    assert.equal((await server.db.one(app.boardAdoptionReceipts.where({id:boardId}))).fingerprint,legacyFingerprint);
    await server.db.insert(app.boardMembers,{boardId,userId:viewerId,role:"viewer"},{id:uid()}).wait({tier:"global"});
    const read=await readCanvasAsset(server.db,boardId,viewerId,assetId);
    assert.deepEqual(Buffer.from(read.bytes),bytes);
    await assert.rejects(()=>readCanvasAsset(server.db,boardId,uid(),assetId),CanvasPermissionDenied);
    assert.deepEqual(await adoptCapturedBoard(server.db,input),{...receipt,replayed:true});
    await server.close();server=await open();
    assert.deepEqual(await adoptCapturedBoard(server.db,input),{...receipt,replayed:true});
  }finally{await server.close();await rm(path,{recursive:true,force:true});}
});

test("atomically adopts multiple captured images, deduplicates bytes, and rejects invalid lists without partial writes",async()=>{
  const path=await mkdtemp(join(tmpdir(),"jazz-images-adoption-"));
  const open=()=>createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();let server=await open();
  const boardId=uid(),actorId=uid(),viewerId=uid(),ids=[uid(),uid()].sort();
  const {createHash}=await import("node:crypto");
  const makeImage=(entityId,mime,bytes)=>{const sha256=createHash("sha256").update(bytes).digest("hex"),hex=createHash("sha256").update(`dim0.canvas-asset.v1:${boardId}:${sha256}`).digest("hex").slice(0,32).split("");hex[12]="5";hex[16]=((parseInt(hex[16],16)&3)|8).toString(16);const raw=hex.join(""),assetId=`${raw.slice(0,8)}-${raw.slice(8,12)}-${raw.slice(12,16)}-${raw.slice(16,20)}-${raw.slice(20)}`;return{entityId,mime,base64:bytes.toString("base64"),sha256,assetId,url:`/patchboard-private/api/assets?board_id=${boardId}&asset_id=${assetId}`};};
  const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAIAAAUAAWJVMogAAAAASUVORK5CYII=","base64"),jpeg=Buffer.from("/9j/4AAQSkZJRgABAQAAAQABAAD/2Q==","base64");
  const first=makeImage(ids[0],"image/png",png),second=makeImage(ids[1],"image/jpeg",jpeg);
  const node=(image)=>({kind:"node",payload:note(boardId,image.entityId,{type:"note",style:{type:"image"},properties:{imageUrl:{type:"image",image:{url:image.url}}}})});
  const wire=({url,...sidecar})=>sidecar;
  const input={boardId,actorId,title:"Images board",requestId:"images_adopt",capturedSeq:3,images:[wire(first),wire(second)],entities:[node(first),node(second)]};
  try{
    const invalid=[
      {...input,images:[wire(first),{...wire(second),base64:"not_base64"}]},
      {...input,images:[wire(first),{...wire(second),sha256:"0".repeat(64)}]},
      {...input,entities:[input.entities[0],{...input.entities[1],payload:{...input.entities[1].payload,properties:{imageUrl:{type:"image",image:{url:first.url}}}}}]},
      {...input,images:[wire(first),{...wire(second),entityId:first.entityId}]},
      {...input,images:[wire(second),wire(first)]},
      {...input,image:wire(first)},
      {...input,images:[]},
      {...input,images:[wire(first),{...wire(second),base64:"A".repeat(2*1024*1024)}]},
    ];
    for(const value of invalid)await assert.rejects(()=>adoptCapturedBoard(server.db,value),CanvasInvalid);
    assert.equal(await server.db.one(app.boards.where({id:boardId})),null);assert.equal((await server.db.all(app.canvasEntities.where({boardId}))).length,0);
    assert.equal((await server.db.all(app.canvasAssets.where({boardId}))).length,0);assert.equal((await server.db.all(app.canvasAssetChunks.where({boardId}))).length,0);assert.equal(await server.db.one(app.boardAdoptionReceipts.where({id:boardId})),null);
    const receipt=await adoptCapturedBoard(server.db,input);assert.equal(receipt.entityCount,2);
    await server.db.insert(app.boardMembers,{boardId,userId:viewerId,role:"viewer"},{id:uid()}).wait({tier:"global"});
    assert.deepEqual(Buffer.from((await readCanvasAsset(server.db,boardId,viewerId,first.assetId)).bytes),png);
    assert.deepEqual(Buffer.from((await readCanvasAsset(server.db,boardId,viewerId,second.assetId)).bytes),jpeg);
    await assert.rejects(()=>readCanvasAsset(server.db,boardId,uid(),first.assetId),CanvasPermissionDenied);
    assert.deepEqual(await adoptCapturedBoard(server.db,input),{...receipt,replayed:true});
    await assert.rejects(()=>readCanvasAsset(server.db,boardId,uid(),second.assetId),CanvasPermissionDenied);
    const swappedFirst=makeImage(ids[0],"image/jpeg",jpeg),swappedSecond=makeImage(ids[1],"image/png",png);
    await assert.rejects(()=>adoptCapturedBoard(server.db,{...input,images:[wire(swappedFirst),wire(swappedSecond)],entities:[node(swappedFirst),node(swappedSecond)]}),BoardAdoptionConflict);
    assert.equal((await server.db.all(app.canvasAssets.where({boardId}))).length,2);
    assert.equal((await server.db.all(app.canvasEntities.where({boardId}))).length,2);
    await server.close();server=await open();assert.deepEqual(await adoptCapturedBoard(server.db,input),{...receipt,replayed:true});
  }finally{await server.close();await rm(path,{recursive:true,force:true});}
});

test("multiple image nodes may share one identical staged asset",async()=>{
  const path=await mkdtemp(join(tmpdir(),"jazz-images-dedupe-")),server=await createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();
  const boardId=uid(),actorId=uid(),ids=[uid(),uid()].sort(),bytes=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAIAAAUAAWJVMogAAAAASUVORK5CYII=","base64"),{createHash}=await import("node:crypto");
  const sha256=createHash("sha256").update(bytes).digest("hex"),hex=createHash("sha256").update(`dim0.canvas-asset.v1:${boardId}:${sha256}`).digest("hex").slice(0,32).split("");hex[12]="5";hex[16]=((parseInt(hex[16],16)&3)|8).toString(16);const raw=hex.join(""),assetId=`${raw.slice(0,8)}-${raw.slice(8,12)}-${raw.slice(12,16)}-${raw.slice(16,20)}-${raw.slice(20)}`;
  const images=ids.map(entityId=>({entityId,mime:"image/png",base64:bytes.toString("base64"),sha256,assetId})),entities=images.map(image=>({kind:"node",payload:note(boardId,image.entityId,{type:"note",style:{type:"image"},properties:{imageUrl:{type:"image",image:{url:`/patchboard-private/api/assets?board_id=${boardId}&asset_id=${assetId}`}}}})}));
  try{const receipt=await adoptCapturedBoard(server.db,{boardId,actorId,title:"Shared asset",requestId:"shared_asset",capturedSeq:1,entities,images});assert.equal(receipt.entityCount,2);assert.equal((await server.db.all(app.canvasAssets.where({boardId}))).length,1);}
  finally{await server.close();await rm(path,{recursive:true,force:true});}
});

test("atomically adopts mixed documents and images with exact citations, authorized reads, and immutable replay",async()=>{
  const path=await mkdtemp(join(tmpdir(),"jazz-mixed-adoption-"));
  const open=()=>createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();let server=await open();
  const boardId=uid(),actorId=uid(),viewerId=uid(),docId=uid(),ids=[uid(),uid()].sort();
  const {createHash}=await import("node:crypto");
  const makeImage=(entityId,mime,bytes)=>{const sha256=createHash("sha256").update(bytes).digest("hex"),hex=createHash("sha256").update(`dim0.canvas-asset.v1:${boardId}:${sha256}`).digest("hex").slice(0,32).split("");hex[12]="5";hex[16]=((parseInt(hex[16],16)&3)|8).toString(16);const raw=hex.join(""),assetId=`${raw.slice(0,8)}-${raw.slice(8,12)}-${raw.slice(12,16)}-${raw.slice(16,20)}-${raw.slice(20)}`;return{entityId,mime,base64:bytes.toString("base64"),sha256,assetId,url:`/patchboard-private/api/assets?board_id=${boardId}&asset_id=${assetId}`};};
  const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAIAAAUAAWJVMogAAAAASUVORK5CYII=","base64"),jpeg=Buffer.from("/9j/4AAQSkZJRgABAQAAAQABAAD/2Q==","base64");
  const first=makeImage(ids[0],"image/png",png),second=makeImage(ids[1],"image/jpeg",jpeg),title="Mixed research.md",passage="The mixed quasar passage remains reproducible.";
  const images=[first,second].map(({url,...sidecar})=>sidecar),document={id:docId,title,pages:1,chunks:[{index:0,text:passage}]};
  const imageNode=image=>({kind:"node",payload:note(boardId,image.entityId,{type:"note",label:{markdown:image.entityId},style:{type:"image"},properties:{imageUrl:{type:"image",image:{url:image.url}}}})});
  const docNode={kind:"node",payload:note(boardId,docId,{type:"document",label:{markdown:title},properties:{nodePosition:{type:"position",position:{x:2,y:3}},status:{type:"keyword",value:"completed"}}})};
  const input={boardId,actorId,title:"Mixed board",requestId:"mixed_adopt",capturedSeq:8,entities:[docNode,imageNode(first),imageNode(second)],documents:[document],images};
  try{
    const invalid=[
      {...input,images:[images[0],{...images[1],base64:"not_base64"}]},
      {...input,documents:[]},
      {...input,documents:[{...document,chunks:[{index:1,text:passage}]}]},
      {...input,documents:[{...document,chunks:[{index:0,text:""}]}]},
    ];
    const largeDocs=Array.from({length:3},(_,index)=>({id:uid(),title:`extra-${index}.md`,pages:1,chunks:Array.from({length:260},(_,chunk)=>({index:chunk,text:"x".repeat(1352)}))}));
    const largeEntities=largeDocs.map(doc=>({kind:"node",payload:note(boardId,doc.id,{type:"document",label:{markdown:doc.title},properties:{nodePosition:{type:"position",position:{x:2,y:3}},status:{type:"keyword",value:"completed"}}})}));
    const largePng=Buffer.alloc(900_000);png.copy(largePng);
    const largeImage=makeImage(ids[0],"image/png",largePng),largeWire=[largeImage,second].map(({url,...sidecar})=>sidecar);
    const docOnly={...input,images:undefined,entities:[docNode,...largeEntities],documents:[document,...largeDocs]};
    const imageOnly={...input,documents:undefined,entities:[imageNode(largeImage),imageNode(second)],images:largeWire};
    assert.doesNotThrow(()=>prepareBoardAdoptionSnapshot(docOnly));
    assert.doesNotThrow(()=>prepareBoardAdoptionSnapshot(imageOnly));
    const oversized={...input,documents:docOnly.documents,entities:[...docOnly.entities,...imageOnly.entities],images:largeWire};
    await assert.rejects(()=>adoptCapturedBoard(server.db,oversized),error=>error instanceof CanvasInvalid&&error.message.includes("2 MiB"));
    for(const value of invalid)await assert.rejects(()=>adoptCapturedBoard(server.db,value),CanvasInvalid);
    assert.equal(await server.db.one(app.boards.where({id:boardId})),null);
    assert.equal((await server.db.all(app.canvasEntities.where({boardId}))).length,0);
    assert.equal((await server.db.all(app.canvasDocumentTexts.where({boardId}))).length,0);
    assert.equal((await server.db.all(app.canvasAssets.where({boardId}))).length,0);
    assert.equal((await server.db.all(app.canvasAssetChunks.where({boardId}))).length,0);
    assert.equal(await server.db.one(app.boardAdoptionReceipts.where({id:boardId})),null);
    const receipt=await adoptCapturedBoard(server.db,input);assert.equal(receipt.entityCount,3);
    const rows=await listCanvasEntities(server.db,boardId,actorId);assert.equal(rows.length,3);assert.ok(rows.every(row=>row.version===1&&row.payload.version===1));
    await server.db.insert(app.boardMembers,{boardId,userId:viewerId,role:"viewer"},{id:uid()}).wait({tier:"global"});
    const hit=await searchCanvasDocuments(server.db,boardId,viewerId,{query:"quasar"});
    assert.equal(hit.results.length,1);assert.equal(hit.results[0].docId,docId);assert.equal(hit.results[0].chunkId,docId+"#0");assert.equal(hit.results[0].text,passage);assert.equal(hit.results[0].documentVersion,1);assert.equal(hit.results[0].entityVersion,1);
    for(const image of [first,second]){const read=await readCanvasAsset(server.db,boardId,viewerId,image.assetId);assert.equal(read.mime,image.mime);assert.deepEqual(Buffer.from(read.bytes),image===first?png:jpeg);await assert.rejects(()=>readCanvasAsset(server.db,boardId,uid(),image.assetId),CanvasPermissionDenied);}
    assert.deepEqual(await adoptCapturedBoard(server.db,input),{...receipt,replayed:true});
    await assert.rejects(()=>adoptCapturedBoard(server.db,{...input,documents:[{...document,chunks:[{index:0,text:"A changed mixed quasar passage."}]}]}),BoardAdoptionConflict);
    assert.equal((await server.db.all(app.canvasEntities.where({boardId}))).length,3);assert.equal((await server.db.all(app.canvasDocumentTexts.where({boardId}))).length,1);assert.equal((await server.db.all(app.canvasAssets.where({boardId}))).length,2);
    await server.close();server=await open();assert.deepEqual(await adoptCapturedBoard(server.db,input),{...receipt,replayed:true});
  }finally{await server.close();await rm(path,{recursive:true,force:true});}
});

test("reconciles an asset-bearing adoption with two ordinary markdown bodies and immutable assets",async()=>{
  const path=await mkdtemp(join(tmpdir(),"jazz-mixed-adoption-tail-"));
  const open=()=>createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();let server=await open();
  const boardId=uid(),actorId=uid(),docId=uid(),ids=[uid(),uid()].sort(),ordinaryIds=[uid(),uid(),uid()];
  const {createHash}=await import("node:crypto");
  const makeImage=(entityId,mime,bytes)=>{const sha256=createHash("sha256").update(bytes).digest("hex"),hex=createHash("sha256").update(`dim0.canvas-asset.v1:${boardId}:${sha256}`).digest("hex").slice(0,32).split("");hex[12]="5";hex[16]=((parseInt(hex[16],16)&3)|8).toString(16);const raw=hex.join(""),assetId=`${raw.slice(0,8)}-${raw.slice(8,12)}-${raw.slice(12,16)}-${raw.slice(16,20)}-${raw.slice(20)}`;return{entityId,mime,base64:bytes.toString("base64"),sha256,assetId,url:`/patchboard-private/api/assets?board_id=${boardId}&asset_id=${assetId}`};};
  const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAIAAAUAAWJVMogAAAAASUVORK5CYII=","base64"),jpeg=Buffer.from("/9j/4AAQSkZJRgABAQAAAQABAAD/2Q==","base64");
  const first=makeImage(ids[0],"image/png",png),second=makeImage(ids[1],"image/jpeg",jpeg),title="Mixed research.md",passage="The mixed quasar passage remains reproducible.";
  const document={id:docId,title,pages:1,chunks:[{index:0,text:passage}]},images=[first,second].map(({url,...sidecar})=>sidecar);
  const imageNode=image=>({kind:"node",payload:note(boardId,image.entityId,{type:"note",label:{markdown:image.entityId},style:{type:"image"},properties:{imageUrl:{type:"image",image:{url:image.url}}}})});
  const docNode={kind:"node",payload:note(boardId,docId,{type:"document",label:{markdown:title},properties:{nodePosition:{type:"position",position:{x:2,y:3}},status:{type:"keyword",value:"completed"}}})};
  const ordinaryBodies=["First initial body","Second initial body","Third initial body"];
  const ordinary=ordinaryIds.map((id,index)=>note(boardId,id,{content:{markdown:ordinaryBodies[index]}}));
  const initial={boardId,actorId,title:"Mixed tail board",requestId:"mixed_tail_adopt",capturedSeq:4,
    entities:[...ordinary.map(payload=>({kind:"node",payload})),docNode,imageNode(first),imageNode(second)],documents:[document],images};
  const wire=payload=>({kind:"node",version:1,payload:{...payload,version:1}});
  const baseline=[...ordinary,docNode.payload,imageNode(first).payload,imageNode(second).payload].map(wire).sort((a,b)=>a.payload.id.localeCompare(b.payload.id));
  const after=[{...ordinary[0],content:{markdown:"After first mixed tail"}},{...ordinary[1],content:{markdown:"After second mixed tail"}},ordinary[2]];
  const protectedEntities=[docNode.payload,imageNode(first).payload,imageNode(second).payload];
  const command={initial,previousCapturedSeq:4,previous:baseline,capturedSeq:6,requestId:"mixed_tail_6",entities:[...after,...protectedEntities].map(payload=>({kind:"node",payload}))};
  try{
    await adoptCapturedBoard(server.db,initial);
    const originalReceipt=await server.db.one(app.boardAdoptionReceipts.where({id:boardId}));
    const beforeText=await server.db.one(app.canvasDocumentTexts.where({id:docId}));
    const beforeImages=await Promise.all([first,second].map(image=>readCanvasAsset(server.db,boardId,actorId,image.assetId)));
    const committed=await reconcileBoardAdoptionTail(server.db,command);assert.equal(committed.replayed,false);
    assert.deepEqual(await reconcileBoardAdoptionTail(server.db,command),{...committed,replayed:true});
    const rows=await listCanvasEntities(server.db,boardId,actorId);
    for(let index=0;index<2;index++){
      const row=rows.find(row=>row.id===ordinaryIds[index]);
      assert.equal(row.payload.content.markdown,after[index].content.markdown);assert.equal(row.version,2);assert.equal(row.updatedBy,actorId);
      assert.deepEqual(row.payload,{...ordinary[index],content:after[index].content,version:2});
    }
    assert.deepEqual(rows.find(row=>row.id===ordinaryIds[2]).payload,{...ordinary[2],version:1});
    assert.equal(rows.find(row=>row.id===ordinaryIds[2]).version,1);
    const cite=await searchCanvasDocuments(server.db,boardId,actorId,{query:"quasar"});
    assert.deepEqual(cite.results,[{docId,docTitle:title,chunkId:docId+"#0",text:passage,documentVersion:1,entityVersion:1}]);
    assert.ok(rows.filter(row=>!ordinaryIds.slice(0,2).includes(row.id)).every(row=>row.version===1&&row.payload.version===1));
    assert.deepEqual(await server.db.one(app.canvasDocumentTexts.where({id:docId})),beforeText);
    for(let index=0;index<2;index++)assert.deepEqual(Buffer.from((await readCanvasAsset(server.db,boardId,actorId,[first,second][index].assetId)).bytes),Buffer.from(beforeImages[index].bytes));
    assert.deepEqual(await server.db.one(app.boardAdoptionReceipts.where({id:boardId})),originalReceipt);
    const snapshot=async()=>({entities:await server.db.all(app.canvasEntities.where({boardId})),receipts:await server.db.all(app.canvasBatchReceipts.where({boardId})),assets:await server.db.all(app.canvasAssets.where({boardId})),chunks:await server.db.all(app.canvasAssetChunks.where({boardId})),texts:await server.db.all(app.canvasDocumentTexts.where({boardId}))});
    const rejected=[
      {...command,requestId:"protected_change",entities:command.entities.map(entry=>entry.payload.id===docId?{...entry,payload:{...entry.payload,label:{markdown:"Changed title"}}}:entry)},
      {...command,requestId:"added",entities:[...command.entities,{kind:"node",payload:note(boardId,uid())}]},
      {...command,requestId:"deleted",entities:command.entities.slice(1)},
      {...command,requestId:"image_body",entities:command.entities.map(entry=>entry.payload.id===first.entityId?{...entry,payload:{...entry.payload,content:{markdown:"Changed image body"}}}:entry)},
      {...command,requestId:"three_bodies",entities:command.entities.map(entry=>ordinaryIds.includes(entry.payload.id)?{...entry,payload:{...entry.payload,content:{markdown:`Three changed ${ordinaryIds.indexOf(entry.payload.id)}`}}}:entry)},
      {...command,requestId:"invalid_second_body",entities:command.entities.map(entry=>entry.payload.id===ordinaryIds[1]?{...entry,payload:{...entry.payload,content:{markdown:"x".repeat(16001)}}}:entry)},
      {...command,requestId:"asset_second_body",entities:command.entities.map(entry=>entry.payload.id===ordinaryIds[1]?{...entry,payload:{...entry.payload,content:{markdown:`See ${first.url}`}}}:entry)},
      {...command,initial:{...initial,images:[images[0],{...images[1],sha256:"0".repeat(64)}]},requestId:"altered_sidecar"},
    ];
    for(const value of rejected){const before=await snapshot();await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,value),CanvasInvalid);assert.deepEqual(await snapshot(),before);}
    const latest=rows.map(({kind,version,payload})=>({kind,version,payload}));
    const secondCommand={...command,previousCapturedSeq:6,previous:latest,capturedSeq:7,requestId:"second_tail",
      entities:command.entities.map(entry=>entry.payload.id===ordinaryIds[0]?{...entry,payload:{...entry.payload,content:{markdown:"Second tail"}}}:entry)};
    const secondReceipt=await reconcileBoardAdoptionTail(server.db,secondCommand);
    assert.equal(secondReceipt.replayed,false);
    const secondRows=await listCanvasEntities(server.db,boardId,actorId);
    assert.equal(secondRows.find(row=>row.id===ordinaryIds[0]).version,3);
    assert.equal(secondRows.find(row=>row.id===ordinaryIds[1]).version,2);
    assert.equal(secondRows.find(row=>row.id===ordinaryIds[2]).version,1);
    const thirdCommand={...secondCommand,previousCapturedSeq:7,previous:secondRows.map(({kind,version,payload})=>({kind,version,payload})),capturedSeq:8,requestId:"third_tail",
      entities:command.entities.map(entry=>entry.payload.id===ordinaryIds[0]?{...entry,payload:{...entry.payload,content:{markdown:"Third local tail"}}}:entry.payload.id===ordinaryIds[1]?{...entry,payload:{...entry.payload,content:{markdown:"Second local tail"}}}:entry)};
    const remote=await server.db.serializableTransaction(async tx=>{const row=await tx.one(app.canvasEntities.where({id:ordinaryIds[1]}));const version=row.version+1;const payload={...row.payload,version,content:{markdown:"Remote winner"}};tx.update(app.canvasEntities,ordinaryIds[1],{payload,version,updatedBy:actorId});});await remote.wait({tier:"global"});
    const preConflict=await snapshot();
    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,thirdCommand),CanvasConflict);
    assert.deepEqual(await snapshot(),preConflict);
    await server.close();server=await open();
    assert.deepEqual(await reconcileBoardAdoptionTail(server.db,command),{...committed,replayed:true});
  }finally{await server.close();await rm(path,{recursive:true,force:true});}
});


test("reconciles one existing folder-nested note body with immutable parent and exact replay",async()=>{
  const path=await mkdtemp(join(tmpdir(),"jazz-nested-adoption-tail-"));
  const open=()=>createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();let server=await open();
  const boardId=uid(),actorId=uid(),viewer=uid(),folderId=uid(),noteId=uid();
  const folder=note(boardId,folderId,{version:1,style:{type:"folder"}});
  const child=note(boardId,noteId,{version:1,parentId:folderId,style:{type:"sheet"},content:{markdown:"Before nested edit"}});
  const entities=[folder,child].map(payload=>({kind:"node",payload}));
  const initial={boardId,actorId,title:"Nested promotion",requestId:"nested_initial",capturedSeq:4,entities};
  const previous=entities.map(row=>({...row,version:1}));
  const desired=entities.map(row=>row.payload.id===noteId?{...row,payload:{...row.payload,content:{markdown:"After nested edit"}}}:row);
  const command={initial,previousCapturedSeq:4,previous,capturedSeq:5,requestId:"nested_tail",entities:desired};
  const snapshot=async()=>{
    const db=server.db;
    return (await Promise.all([db.all(app.canvasEntities.where({boardId})),db.all(app.canvasBatchReceipts.where({boardId})),
      db.all(app.canvasNoteRevisionHeads.where({boardId})),db.all(app.canvasNoteRevisions.where({boardId})),
      db.all(app.boardAdoptionReceipts.where({boardId}))])).map(rows=>rows.sort((a,b)=>a.id.localeCompare(b.id)));
  };
  try{
    await adoptCapturedBoard(server.db,initial);
    await server.db.insert(app.boardMembers,{boardId,userId:viewer,role:"viewer"}).wait({tier:"global"});
    const original=await listCanvasEntities(server.db,boardId,viewer);
    assert.equal(original.length,2);
    const parent=original.find(row=>row.id===folderId);
    const rejected=[
      {...command,requestId:"changed_folder",entities:desired.map(row=>row.payload.id===folderId?{...row,payload:{...row.payload,label:{markdown:"Changed parent"}}}:row)},
      {...command,requestId:"moved_child",entities:desired.map(row=>row.payload.id===noteId?{...row,payload:{...row.payload,parentId:null}}:row)},
      {...command,requestId:"changed_geometry",entities:desired.map(row=>row.payload.id===noteId?{...row,payload:{...row.payload,properties:{nodePosition:{type:"position",position:{x:99,y:99}}}}}:row)},
      {...command,requestId:"new_child",entities:[...desired,{kind:"node",payload:note(boardId,uid(),{parentId:folderId})}]},
      {...command,requestId:"deleted_child",entities:desired.slice(0,1)},
      {...command,requestId:"asset_body",entities:desired.map(row=>row.payload.id===noteId?{...row,payload:{...row.payload,content:{markdown:"file://missing"}}}:row)}
    ];
    for(const variant of rejected){const before=await snapshot();await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,variant),CanvasInvalid);assert.deepEqual(await snapshot(),before);}
    const beforeDenied=await snapshot();
    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...command,initial:{...initial,actorId:viewer}}),CanvasPermissionDenied);
    assert.deepEqual(await snapshot(),beforeDenied);
    const result=await reconcileBoardAdoptionTail(server.db,command);assert.equal(result.replayed,false);
    const rows=await listCanvasEntities(server.db,boardId,viewer),changed=rows.find(row=>row.id===noteId);
    assert.equal(rows.length,2);assert.deepEqual(rows.find(row=>row.id===folderId),parent);
    assert.equal(changed.version,2);assert.equal(changed.updatedBy,actorId);
    assert.deepEqual(changed.payload,{...child,version:2,content:{markdown:"After nested edit"}});
    const after=await snapshot();
    await server.close();server=await open();
    assert.deepEqual(await reconcileBoardAdoptionTail(server.db,command),{...result,replayed:true});
    assert.deepEqual(await snapshot(),after);
    assert.deepEqual(await listCanvasEntities(server.db,boardId,viewer),rows);
    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...command,requestId:"stale_baseline"}),CanvasConflict);
    assert.deepEqual(await snapshot(),after);
  }finally{await server.close();await rm(path,{recursive:true,force:true});}
});

for(const stale of ["none","source","destination","note"])test("two-folder parent-only promotion tail: "+stale,async()=>{
  const path=await mkdtemp(join(tmpdir(),"jazz-two-folder-tail-"));
  const open=()=>createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();let server=await open();
  const boardId=uid(),actorId=uid(),viewer=uid(),from=uid(),to=uid(),childId=uid();
  const source=note(boardId,from,{version:1,style:{type:"folder"}}),destination=note(boardId,to,{version:1,style:{type:"folder"}});
  const child=note(boardId,childId,{version:1,parentId:from,style:{type:"rectangle"},content:{markdown:"Keep exact content"}});
  const entities=[source,destination,child].map(payload=>({kind:"node",payload}));
  const initial={boardId,actorId,title:"Two folders",requestId:"initial",capturedSeq:4,entities};
  const previous=entities.map(row=>({...row,version:1}));
  const desired=entities.map(row=>row.payload.id===childId?{...row,payload:{...row.payload,parentId:to}}:row);
  const input={initial,previousCapturedSeq:4,previous,capturedSeq:5,requestId:"move_tail",entities:desired};
  const snapshot=async()=>{const db=server.db;return (await Promise.all([
    db.all(app.canvasEntities.where({boardId})),db.all(app.canvasBatchReceipts.where({boardId})),db.all(app.boardAdoptionReceipts.where({boardId})),
    db.all(app.canvasNoteRevisionHeads.where({boardId})),db.all(app.canvasNoteRevisions.where({boardId}))
  ])).map(rows=>rows.sort((a,b)=>a.id.localeCompare(b.id)))};
  try{
    await adoptCapturedBoard(server.db,initial);
    await server.db.insert(app.boardMembers,{boardId,userId:viewer,role:"viewer"}).wait({tier:"global"});
    const original=await listCanvasEntities(server.db,boardId,viewer);
    assert.equal(original.length,3);
    const mutate=(id,patch)=>desired.map(row=>row.payload.id===id?{...row,payload:{...row.payload,...patch}}:row);
    for(const bad of [
      mutate(childId,{parentId:null}),mutate(childId,{parentId:uid()}),mutate(childId,{content:{markdown:"Changed body",other:"unrelated metadata"}}),
      mutate(from,{label:{markdown:"Changed folder"}}),mutate(childId,{properties:{}}),desired.slice(0,2),
      [...desired.slice(0,2),desired[0]],mutate(childId,{style:{type:"rectangle",groupIds:["group"]}})
    ]){const before=await snapshot();await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...input,entities:bad}),CanvasInvalid);assert.deepEqual(await snapshot(),before)}
    if(stale!=="none"){
      const id=stale==="source"?from:stale==="destination"?to:childId,row=original.find(row=>row.id===id);
      await updateCanvasEntity(server.db,{boardId,actorId,id,expectedVersion:row.version,payload:{...row.payload,label:{markdown:"Independent change"}}});
      const before=await snapshot();await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,input),CanvasConflict);
      assert.deepEqual(await snapshot(),before);return;
    }
    const beforeDenied=await snapshot();
    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...input,initial:{...initial,actorId:viewer}}),CanvasPermissionDenied);
    assert.deepEqual(await snapshot(),beforeDenied);
    const result=await reconcileBoardAdoptionTail(server.db,input);assert.equal(result.replayed,false);
    const rows=await listCanvasEntities(server.db,boardId,viewer),moved=rows.find(row=>row.id===childId);
    assert.equal(rows.length,3);assert.equal(moved.version,2);assert.equal(moved.updatedBy,actorId);
    assert.deepEqual(moved.payload,{...child,parentId:to,version:2});
    for(const id of [from,to])assert.deepEqual(rows.find(row=>row.id===id),original.find(row=>row.id===id));
    const after=await snapshot();await server.close();server=await open();
    assert.deepEqual(await reconcileBoardAdoptionTail(server.db,input),{...result,replayed:true});
    assert.deepEqual(await snapshot(),after);assert.deepEqual(await listCanvasEntities(server.db,boardId,viewer),rows);
    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...input,requestId:"stale_again"}),CanvasConflict);
    assert.deepEqual(await snapshot(),after);
  }finally{await server.close();await rm(path,{recursive:true,force:true})}
});

for(const stale of [false,true])test("one folder two ordinary children: atomic body-only tail and replay, stale="+stale,async()=>{
  const path=await mkdtemp(join(tmpdir(),"jazz-two-child-adoption-"));
  const open=()=>createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();let server=await open();
  const boardId=uid(),actorId=uid(),viewer=uid(),folderId=uid(),a=uid(),b=uid();
  const folder=note(boardId,folderId,{version:1,style:{type:"folder"}});
  const first=note(boardId,a,{version:1,parentId:folderId,content:{markdown:"First before"}});
  const second=note(boardId,b,{version:1,parentId:folderId,content:{markdown:"Second before"}});
  const entities=[folder,first,second].map(payload=>({kind:"node",payload}));
  const initial={boardId,actorId,title:"Two children",requestId:"initial",capturedSeq:4,entities};
  const previous=entities.map(row=>({...row,version:1}));
  const desired=entities.map(row=>row.payload.id===folderId?row:{...row,payload:{...row.payload,content:{markdown:row.payload.id===a?"First after":"Second after"}}});
  const command={initial,previousCapturedSeq:4,previous,capturedSeq:5,requestId:"two_child_tail",entities:desired};
  const snapshot=async()=>Promise.all([app.canvasEntities,app.canvasBatchReceipts,app.boardAdoptionReceipts,app.canvasNoteRevisionHeads,app.canvasNoteRevisions].map(async table=>(await server.db.all(table.where({boardId}))).sort((a,b)=>a.id.localeCompare(b.id))));
  try{
    const adopted=await adoptCapturedBoard(server.db,initial);
    await server.db.insert(app.boardMembers,{boardId,userId:viewer,role:"viewer"}).wait({tier:"global"});
    const original=await listCanvasEntities(server.db,boardId,viewer);
    assert.deepEqual(original.map(row=>row.id).sort(),[folderId,a,b].sort());
    const mutate=(id,patch)=>desired.map(row=>row.payload.id===id?{...row,payload:{...row.payload,...patch}}:row);
    for(const bad of [mutate(folderId,{label:{markdown:"Changed folder"}}),mutate(b,{parentId:null}),mutate(a,{properties:{}}),mutate(b,{content:{markdown:"blob:bad"}}),desired.slice(0,2),[desired[0],desired[1],desired[1]]]){
      const before=await snapshot();await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...command,entities:bad}),CanvasInvalid);assert.deepEqual(await snapshot(),before);
    }
    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...command,initial:{...initial,actorId:viewer}}),CanvasPermissionDenied);
    if(stale){
      const row=original.find(row=>row.id===b);
      await updateCanvasEntity(server.db,{boardId,actorId,id:b,expectedVersion:row.version,payload:{...row.payload,content:{markdown:"Independent edit"}}});
      const before=await snapshot();await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,command),CanvasConflict);
      assert.deepEqual(await snapshot(),before);return;
    }
    const result=await reconcileBoardAdoptionTail(server.db,command);assert.equal(result.replayed,false);
    const rows=await listCanvasEntities(server.db,boardId,viewer);
    assert.deepEqual(rows.find(row=>row.id===folderId),original.find(row=>row.id===folderId));
    for(const [id,body] of [[a,"First after"],[b,"Second after"]]){
      const row=rows.find(row=>row.id===id);
      assert.equal(row.version,2);assert.equal(row.payload.parentId,folderId);assert.equal(row.payload.content.markdown,body);assert.equal(row.updatedBy,actorId);
    }
    const after=await snapshot();await server.close();server=await open();
    assert.deepEqual(await adoptCapturedBoard(server.db,initial),{...adopted,replayed:true});
    assert.deepEqual(await reconcileBoardAdoptionTail(server.db,command),{...result,replayed:true});
    assert.deepEqual(await snapshot(),after);assert.deepEqual(await listCanvasEntities(server.db,boardId,viewer),rows);
  }finally{await server.close();await rm(path,{recursive:true,force:true})}
});

test("empty root folder admits sequence-only acknowledgement without rewriting the entity",async()=>{
  const path=await mkdtemp(join(tmpdir(),"jazz-empty-folder-adoption-"));
  const open=()=>createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();let server=await open();
  const boardId=uid(),actorId=uid(),viewer=uid(),folderId=uid();
  const folder=note(boardId,folderId,{version:1,style:{type:"folder"}});
  const entities=[{kind:"node",payload:folder}],initial={boardId,actorId,title:"Empty folder",requestId:"initial",capturedSeq:4,entities};
  const previous=entities.map(row=>({...row,version:1})),command={initial,previousCapturedSeq:4,previous,capturedSeq:5,requestId:"empty_tail",entities};
  const snap=async()=>Promise.all([app.canvasEntities,app.canvasBatchReceipts,app.boardAdoptionReceipts,app.canvasNoteRevisionHeads,app.canvasNoteRevisions].map(async table=>(await server.db.all(table.where({boardId}))).sort((a,b)=>a.id.localeCompare(b.id))));
  try{
    const adopted=await adoptCapturedBoard(server.db,initial);assert.equal(adopted.entityCount,1);
    await server.db.insert(app.boardMembers,{boardId,userId:viewer,role:"viewer"}).wait({tier:"global"});
    const original=await listCanvasEntities(server.db,boardId,viewer);
    assert.deepEqual(original.map(row=>row.id),[folderId]);assert.equal(original[0].version,1);
    for(const bad of [[{kind:"node",payload:{...folder,label:{markdown:"Changed"}}}],[],[...entities,{kind:"node",payload:note(boardId,uid(),{parentId:folderId})}]]){
      const before=await snap();await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...command,entities:bad}),CanvasInvalid);assert.deepEqual(await snap(),before);
    }
    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...command,initial:{...initial,actorId:viewer}}),CanvasPermissionDenied);
    const result=await reconcileBoardAdoptionTail(server.db,command);assert.equal(result.replayed,false);assert.equal(result.capturedSeq,5);
    assert.deepEqual(await listCanvasEntities(server.db,boardId,viewer),original);
    const after=await snap();assert.equal(after[1].length,1);assert.equal(after[3].length,0);assert.equal(after[4].length,0);
    await server.close();server=await open();
    assert.deepEqual(await adoptCapturedBoard(server.db,initial),{...adopted,replayed:true});
    assert.deepEqual(await reconcileBoardAdoptionTail(server.db,command),{...result,replayed:true});
    assert.deepEqual(await snap(),after);assert.deepEqual(await listCanvasEntities(server.db,boardId,viewer),original);
    assert.equal((await server.db.all(app.boards.where({id:boardId}))).length,1);
  }finally{await server.close();await rm(path,{recursive:true,force:true})}
});

for(const stale of [false,true])test("one folder three children: exact body edit and all-row version fence, stale="+stale,async()=>{
  const path=await mkdtemp(join(tmpdir(),"jazz-three-child-adoption-"));
  const open=()=>createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();let server=await open();
  const boardId=uid(),actorId=uid(),viewer=uid(),folderId=uid(),a=uid(),b=uid(),c=uid();
  const folder=note(boardId,folderId,{version:1,style:{type:"folder"}});
  const children=[a,b,c].map((id,i)=>note(boardId,id,{version:1,parentId:folderId,content:{markdown:"Before "+i}}));
  const entities=[folder,...children].map(payload=>({kind:"node",payload}));
  const initial={boardId,actorId,title:"Three children",requestId:"initial",capturedSeq:4,entities};
  const previous=entities.map(row=>({...row,version:1}));
  const desired=entities.map(row=>row.payload.id===a?{...row,payload:{...row.payload,content:{markdown:"First after"}}}:row);
  const command={initial,previousCapturedSeq:4,previous,capturedSeq:5,requestId:"three_child_tail",entities:desired};
  const snapshot=async()=>Promise.all([app.canvasEntities,app.canvasBatchReceipts,app.boardAdoptionReceipts,app.canvasNoteRevisionHeads,app.canvasNoteRevisions].map(async table=>(await server.db.all(table.where({boardId}))).sort((a,b)=>a.id.localeCompare(b.id))));
  try{
    const adopted=await adoptCapturedBoard(server.db,initial);assert.equal(adopted.entityCount,4);
    await server.db.insert(app.boardMembers,{boardId,userId:viewer,role:"viewer"}).wait({tier:"global"});
    const original=await listCanvasEntities(server.db,boardId,viewer);
    assert.deepEqual(original.map(row=>row.id).sort(),[folderId,a,b,c].sort());
    const mutate=(id,patch)=>desired.map(row=>row.payload.id===id?{...row,payload:{...row.payload,...patch}}:row);
    for(const bad of [mutate(folderId,{label:{markdown:"Changed folder"}}),mutate(c,{parentId:null}),mutate(c,{properties:{}}),mutate(c,{content:{markdown:"blob:bad"}}),desired.slice(0,3),[...desired.slice(0,3),desired[2]]]){
      const before=await snapshot();await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...command,entities:bad}),CanvasInvalid);assert.deepEqual(await snapshot(),before);
    }
    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,{...command,initial:{...initial,actorId:viewer}}),CanvasPermissionDenied);
    if(stale){
      const row=original.find(row=>row.id===c);
      await updateCanvasEntity(server.db,{boardId,actorId,id:c,expectedVersion:row.version,payload:{...row.payload,content:{markdown:"Independent third edit"}}});
      const before=await snapshot();await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,command),CanvasConflict);
      assert.deepEqual(await snapshot(),before);return;
    }
    const result=await reconcileBoardAdoptionTail(server.db,command);assert.equal(result.replayed,false);
    const rows=await listCanvasEntities(server.db,boardId,viewer);
    for(const id of [folderId,b,c])assert.deepEqual(rows.find(row=>row.id===id),original.find(row=>row.id===id));
    const changed=rows.find(row=>row.id===a);assert.equal(changed.version,2);assert.equal(changed.payload.parentId,folderId);assert.equal(changed.payload.content.markdown,"First after");assert.equal(changed.updatedBy,actorId);
    const after=await snapshot();await server.close();server=await open();
    assert.deepEqual(await adoptCapturedBoard(server.db,initial),{...adopted,replayed:true});
    assert.deepEqual(await reconcileBoardAdoptionTail(server.db,command),{...result,replayed:true});
    assert.deepEqual(await snapshot(),after);assert.deepEqual(await listCanvasEntities(server.db,boardId,viewer),rows);
  }finally{await server.close();await rm(path,{recursive:true,force:true})}
});

test("Wave117 paged PDF adoption preserves exact page citations, immutable replay and stale canonical fences",async()=>{
  const path=await mkdtemp(join(tmpdir(),"jazz-wave117-pdf-adoption-"));
  const open=()=>createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();
  let server=await open();
  const boardId=uid(),actorId=uid(),viewerId=uid(),docId=uid(),ordinary=uid(),title="Scanned evidence.pdf",passage="The amber lighthouse is ready.";
  const documents=[{id:docId,title,pages:3,chunks:[{index:0,text:passage,page:2},{index:1,text:"Third page context",page:3}]}];
  const entities=[{kind:"node",payload:note(boardId,ordinary)},{kind:"node",payload:note(boardId,docId,{type:"document",
    label:{markdown:title},properties:{nodePosition:{type:"position",position:{x:2,y:3}},status:{type:"keyword",value:"completed"}}})}];
  const input={boardId,actorId,title:"Paged PDF board",requestId:"adopt-paged-pdf",capturedSeq:5,entities,documents};
  try{
    for(const doc of [
      {...documents[0],pages:0},{...documents[0],pages:31},{...documents[0],pages:1.5},
      {...documents[0],chunks:[{index:0,text:passage,page:0}]},
      {...documents[0],chunks:[{index:0,text:passage,page:4}]},
      {...documents[0],chunks:[{index:0,text:passage,page:1.5}]},
      {...documents[0],chunks:[{index:0,text:passage,page:3},{index:1,text:"x",page:2}]},
      {...documents[0],chunks:[{index:1,text:passage,page:2}]},
      {...documents[0],chunks:[{index:0,text:" ",page:2}]},
      {...documents[0],title:"bad.md",pages:1,chunks:[{index:0,text:passage,page:1}]},
    ])await assert.rejects(()=>adoptCapturedBoard(server.db,{...input,documents:[doc]}),CanvasInvalid);
    assert.equal(await server.db.one(app.boards.where({id:boardId})),null);
    assert.equal((await server.db.all(app.canvasEntities.where({boardId}))).length,0);
    assert.equal((await server.db.all(app.canvasDocumentTexts.where({boardId}))).length,0);
    assert.equal(await server.db.one(app.boardAdoptionReceipts.where({id:boardId})),null);
    const receipt=await adoptCapturedBoard(server.db,input);assert.equal(receipt.entityCount,2);
    const read=()=>server.db.one(app.canvasDocumentTexts.where({id:docId}));
    const original=await read();assert.equal(original.pages,3);assert.equal(original.version,1);assert.deepEqual(original.chunks,documents[0].chunks);
    assert.deepEqual(await verifyAdoptedDocumentCapture(server.db,input),{boardId,verified:true,documentCount:1});
    await server.db.insert(app.boardMembers,{boardId,userId:viewerId,role:"viewer"},{id:uid()}).wait({tier:"global"});
    const hit=await searchCanvasDocuments(server.db,boardId,viewerId,{query:"lighthouse"});
    assert.deepEqual(hit,{results:[{chunkId:docId+"#0",docId,docTitle:title,text:passage,page:2,documentVersion:1,entityVersion:1}]});
    await assert.rejects(()=>verifyAdoptedDocumentCapture(server.db,{...input,actorId:viewerId}),CanvasPermissionDenied);
    const changed={...input,documents:[{...documents[0],chunks:[{...documents[0].chunks[0],page:1},documents[0].chunks[1]]}]};
    await assert.rejects(()=>adoptCapturedBoard(server.db,changed),BoardAdoptionConflict);
    await assert.rejects(()=>verifyAdoptedDocumentCapture(server.db,changed),CanvasConflict);
    await server.close();server=await open();
    assert.deepEqual(await adoptCapturedBoard(server.db,input),{...receipt,replayed:true});
    assert.deepEqual(await searchCanvasDocuments(server.db,boardId,viewerId,{query:"lighthouse"}),hit);
    assert.deepEqual(await read(),original);
    const rows=await listCanvasEntities(server.db,boardId,actorId),previous=rows.map(({kind,version,payload})=>({kind,version,payload}));
    const desired=entities.map(row=>row.payload.id===ordinary?{...row,payload:{...row.payload,content:{markdown:"Saved tail"}}}:row);
    const tail={initial:input,previousCapturedSeq:5,previous,capturedSeq:6,requestId:"pdf-tail",entities:desired};
    // Simulate sidecar-only corruption independently of the entity row: exact
    // canonical count, page count and page metadata must be checked, not just
    // entity version or searchability. Restore fixture before the real tail.
    await server.db.update(app.canvasDocumentTexts,docId,{pages:2}).wait({tier:"global"});
    await assert.rejects(()=>verifyAdoptedDocumentCapture(server.db,input),CanvasConflict);
    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,tail),CanvasConflict);
    await server.db.update(app.canvasDocumentTexts,docId,{pages:3,chunks:changed.documents[0].chunks}).wait({tier:"global"});
    await assert.rejects(()=>verifyAdoptedDocumentCapture(server.db,input),CanvasConflict);
    await assert.rejects(()=>reconcileBoardAdoptionTail(server.db,tail),CanvasConflict);
    assert.equal((await server.db.all(app.canvasBatchReceipts.where({boardId}))).length,0);
    await server.db.update(app.canvasDocumentTexts,docId,{chunks:original.chunks}).wait({tier:"global"});
    const reconciled=await reconcileBoardAdoptionTail(server.db,tail);assert.equal(reconciled.capturedSeq,6);
    assert.deepEqual(await reconcileBoardAdoptionTail(server.db,tail),{...reconciled,replayed:true});
    assert.deepEqual(await read(),original);
    const next=await writeCanvasDocument(server.db,boardId,actorId,{id:docId,expected_version:1,request_id:"peer-pdf-replacement",title,
      pages:2,markdown:"New canonical text\n\nNew second page",page_markdown:["New canonical text","New second page"]});
    assert.equal(next.documentVersion,2);
    const changedCanonical=await read();
    // Exact receipt remains replayable; the separate read-only final fence
    // refuses cutover after a real canonical edit and never overwrites it.
    assert.deepEqual(await adoptCapturedBoard(server.db,input),{...receipt,replayed:true});
    await assert.rejects(()=>verifyAdoptedDocumentCapture(server.db,input),CanvasConflict);
    assert.deepEqual(await read(),changedCanonical);
    assert.equal((await listCanvasEntities(server.db,boardId,viewerId)).filter(row=>row.payload.type==="document").length,1);
    console.log("WAVE117_PAGED_ADOPTION_PASS",{page:2,exactReplay:true,stalePageRejected:true,zeroMalformedWrites:true});
  }finally{await server.close();await rm(path,{recursive:true,force:true});}
});
