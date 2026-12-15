import test from "node:test";
import assert from "node:assert/strict";
import {createHash,randomUUID as uid} from "node:crypto";
import {deflateSync,inflateSync,crc32} from "node:zlib";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {getMigrations} from "better-auth/db/migration";
import {makeSignature} from "better-auth/crypto";
import {createJazz,sqlite} from "jazz-tools/backend";
import {app} from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with {type:"json"};
import {rememberJazzMemberIdentity} from "../src/private-auth/member-directory.ts";
import {canvasAssetId} from "../src/canvas-assets.ts";
import {fixture as nestedLinkedFixture} from "./helpers/wave136-nested-linked-fixture.mjs";

process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;
const sha=bytes=>createHash("sha256").update(bytes).digest("hex");
// A complete valid RGB PNG (IHDR, zlib-compressed filter-0 rows, IEND,
// lengths and CRCs). Level 0 gives predictable sizes near wire limits.
function png(width,height,seed=0){
  const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(width,0);ihdr.writeUInt32BE(height,4);ihdr[8]=8;ihdr[9]=2;
  const stride=width*3+1,rows=Buffer.alloc(stride*height);
  for(let y=0;y<height;y++)for(let x=1;x<stride;x++)rows[y*stride+x]=(x*13+y*17+seed)%256;
  const data=deflateSync(rows,{level:0});
  assert.deepEqual(inflateSync(data),rows);
  const chunk=(type,bytes)=>{
    const label=Buffer.from(type),length=Buffer.alloc(4),crc=Buffer.alloc(4);
    length.writeUInt32BE(bytes.length);crc.writeUInt32BE(crc32(Buffer.concat([label,bytes])));
    return Buffer.concat([length,label,bytes,crc]);
  };
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk("IHDR",ihdr),chunk("IDAT",data),chunk("IEND",Buffer.alloc(0))]);
}
function capture(actorId,bytesList,transcript){
  const boardId=uid(),ids=bytesList.map(()=>uid()).sort();
  const images=bytesList.map((bytes,index)=>{
    const sha256=sha(bytes);
    return {entityId:ids[index],mime:"image/png",base64:bytes.toString("base64"),sha256,assetId:canvasAssetId(boardId,sha256)};
  });
  const entities=images.map((image,index)=>({kind:"node",payload:{
    id:image.entityId,type:"note",version:1,graphUid:boardId,
    label:{markdown:"Image "+index},content:{markdown:""},
    style:{type:"image"},
    properties:{imageUrl:{type:"image",image:{url:"/patchboard-private/api/assets?board_id="+boardId+"&asset_id="+image.assetId}},
      nodePosition:{type:"position",position:{x:index*80,y:0}},nodeSize:{type:"size",size:{width:160,height:160}}}
  }}));
  return {boardId,actorId,title:"Wave139 real PNG admission",requestId:uid(),capturedSeq:1,entities,images,...(transcript?{transcript}:{})};
}

test("V1 authenticated adoption endpoint: real PNG limits, privacy, atomic rejection and replay",{timeout:90000},async()=>{
  const root=await mkdtemp(join(tmpdir(),"wave139-adoption-endpoint-"));
  process.env.PATCHBOARD_PRIVATE_ROOT=join(root,"auth-fixture");
  process.env.PATCHBOARD_PRIVATE_ORIGIN="https://wave139-adoption.localhost";
  process.env.PATCHBOARD_PRIVATE_DIM0_ONLY="1";
  const {auth}=await import("../src/private-auth/auth.ts");
  const {privateAuthDatabase,closePrivateAuthDatabase}=await import("../src/private-auth/db.ts");
  const {privateBoardRequest}=await import("../src/private-board-routes.ts");
  const ctx=await auth.$context;
  await (await getMigrations(auth.options)).runMigrations();
  const sql=privateAuthDatabase();
  const open=()=>createJazz({app,permissions,store:sqlite({path:join(root,"jazz")}),authenticate:()=>null}).ready();
  let server=await open();
  const origin=process.env.PATCHBOARD_PRIVATE_ORIGIN,a=uid(),b=uid(),sa=uid(),sb=uid();
  const headers=new Map(),accounts=new Map([[sa,a],[sb,b]]);
  const resolve=async subject=>{assert.ok(accounts.has(subject));return accounts.get(subject)};
  const request=(subject,path,method="GET",body)=>{
    const h=new Headers(subject?headers.get(subject):{origin});
    if(body!==undefined)h.set("content-type","application/json");
    return new Request(origin+"/patchboard-private/api/"+path,{method,headers:h,...(body===undefined?{}:{body:JSON.stringify(body)})});
  };
  const dispatch=(subject,path,method,body)=>privateBoardRequest(request(subject,path,method,body),server.db,resolve);
  const post=(subject,command)=>dispatch(subject,"boards/adopt","POST",command);
  const read=async(subject,path,status=200)=>{
    const r=await dispatch(subject,path);assert.equal(r.status,status,path);return r.json();
  };
  const inventory=async boardId=>{
    const result={};
    for(const name of ["boards","boardAdoptionReceipts","canvasEntities","canvasAssets","canvasAssetChunks"]){
      const predicate=name==="boards"||name==="boardAdoptionReceipts"?{id:boardId}:{boardId};
      result[name]=(await server.db.all(app[name].where(predicate))).sort((x,y)=>x.id.localeCompare(y.id));
    }
    result.threads=(await server.db.all(app.assistantChatThreads.where({accountId:a,scopeKey:boardId}))).sort((x,y)=>x.id.localeCompare(y.id));
    return result;
  };
  const noWrites=async boardId=>assert.ok(Object.values(await inventory(boardId)).every(rows=>rows.length===0),boardId);
  const rejected=[];
  const reject=async(name,command,status,subject=sa)=>{
    const r=await post(subject,command);
    assert.equal(r.status,status,name+" "+JSON.stringify(await r.json()));
    await noWrites(command.boardId);
    rejected.push({name,status,wireBytes:Buffer.byteLength(JSON.stringify(command)),zeroBoardGraphAssetReceiptThreadRows:true});
  };
  try{
    for(const [subject,account,name] of [[sa,a,"Owner A"],[sb,b,"Viewer B"]]){
      await ctx.internalAdapter.createUser({id:subject,name,email:undefined,emailVerified:false},{method:"passkey"});
      const session=await ctx.internalAdapter.createSession(subject);assert.ok(session);
      const cookie=ctx.authCookies.sessionToken.name+"="+session.token+"."+await makeSignature(session.token,ctx.secret);
      headers.set(subject,new Headers({cookie,origin}));
      assert.equal((await auth.api.getSession({headers:headers.get(subject)})).user.id,subject);
      rememberJazzMemberIdentity(sql,account,subject);
    }
    const small=png(64,48),near=png(710,710),oversize=png(740,740),aggregate=png(520,520);
    const valid=capture(a,[small,small]);
    await reject("anonymous",valid,401,null);
    await reject("actor scope mismatch",valid,403,sb);
    const bad=capture(a,[small,png(65,49,1)]);
    bad.images[1].sha256="0".repeat(64);
    await reject("second sidecar digest mismatch",bad,400);

    // D112: one ordinary root folder, with one or two distinct direct images.
    const direct = (...items) => {
      const command = capture(a, items.map(item => item.bytes));
      const folder = uid();
      for (const [i, item] of items.entries()) {
        command.images[i].mime = item.mime;
        command.entities[i].payload.parentId = folder;
      }
      // Children first: no accidental dependence on insertion order.
      command.entities.push({kind:"node", payload:{
        id:folder, graphUid:command.boardId, type:"note", version:1,
        label:{markdown:"Folder"}, style:{type:"folder"}, properties:{}
      }});
      return command;
    };
    const pngItem = {bytes:small, mime:"image/png"};
    const pair = direct(pngItem);
    const [image, folder] = pair.entities;
    const child = patch => ({...image, payload:{...image.payload, ...patch}});
    const extra = {...folder, payload:{...folder.payload, id:uid()}};
    const nested = {...folder, payload:{...folder.payload, parentId:extra.payload.id}};
    const sidecar = pair.images[0];
    const {images, ...legacy} = pair;
    await reject("nested legacy image", {...legacy, image:images[0]}, 400);
    await reject("changed bytes with original digest", {...pair, images:[{...sidecar, base64:png(64,48,1).toString("base64")}]}, 400);
    await reject("missing direct parent", {...pair, entities:[child({parentId:uid()}), folder]}, 400);
    await reject("parent ID alias", {...pair, entities:[child({parentId:folder.payload.id.replaceAll("-", "")}), folder]}, 400);
    await reject("grouped image", {...pair, entities:[child({style:{type:"image", groupIds:[uid()]}}), folder]}, 400);
    await reject("sheet parent", {...pair, entities:[child({sheetParentId:folder.payload.id}), folder]}, 400);
    await reject("multi-level image", {...pair, entities:[image, nested, extra]}, 400);
    await reject("extra unlinked folder", {...pair, entities:[image, folder, extra]}, 400);
    await reject("missing sidecar", legacy, 400);

    const jpeg = Buffer.from("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAIDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAABAb/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCSAKwN/9k=", "base64");
    const jpegItem = {bytes:jpeg, mime:"image/jpeg"};
    const siblings = direct(pngItem, jpegItem);
    const changedJpeg = Buffer.from(jpeg);
    changedJpeg[changedJpeg.length - 3] ^= 1; // same MIME signature and length, different bytes
    const mutateSecond = async (reason, mutate) => {
      const invalid = structuredClone(siblings);
      mutate(invalid.images[1], invalid.entities[1].payload);
      await reject("second direct image: " + reason, invalid, 400);
    };
    await mutateSecond("digest mismatch", asset => {asset.sha256 = "0".repeat(64)});
    await mutateSecond("changed bytes", asset => {asset.base64 = changedJpeg.toString("base64")});
    await mutateSecond("wrong parent", (_, node) => {node.parentId = uid()});
    await mutateSecond("missing parent", (_, node) => {delete node.parentId});
    await reject("reversed direct sidecars", {...siblings, images:[...siblings.images].reverse()}, 400);
    await reject("missing second direct sidecar", {...siblings, images:siblings.images.slice(0, 1)}, 400);
    await reject("shared asset in one folder", direct(pngItem, pngItem), 400);
    await reject("three direct images", direct(pngItem, jpegItem, {...pngItem, bytes:png(65,49,1)}), 400);

    const withText = (...items) => {
      const input = direct(...items);
      input.entities.unshift({kind:"node", payload:{
        id:uid(), graphUid:input.boardId, parentId:input.entities.at(-1).payload.id,
        type:"note", version:1, style:{type:"text"}, properties:{},
        label:{markdown:"Caption"}, content:{markdown:"До встречи!\n**One** ordinary note."}
      }});
      return input;
    };
    const captioned = withText(pngItem, jpegItem);
    const rejectText = async (reason, mutate) => {
      const invalid = structuredClone(captioned);
      mutate(invalid.entities[0].payload, invalid);
      await reject("direct text: " + reason, invalid, 400);
    };
    await rejectText("wrong board", note => {note.graphUid = uid()});
    await rejectText("missing parent", note => {delete note.parentId});
    await rejectText("parent alias", note => {note.parentId = note.parentId.replaceAll("-", "")});
    await rejectText("second note", (note, input) => {input.entities.push({kind:"node", payload:{...note, id:uid()}})});
    await rejectText("asset reference", note => {note.content.markdown = "blob:local"});
    await rejectText("malformed body", note => {note.content.markdown = {}});
    await rejectText("oversize body", note => {note.content.markdown = "a".repeat(16001)});
    await rejectText("bad second image", (_, input) => {input.images[1].sha256 = "0".repeat(64)});

    for (const input of [pair, direct(jpegItem), siblings, withText(pngItem), captioned]) {
      const {boardId, entities, images:assets} = input;
      const note = entities.find(row => row.payload.style.type === "text")?.payload;
      const adopted = await post(sa, input);
      assert.equal(adopted.status, 200, (note ? "text + " : "direct ") + assets.map(asset => asset.mime).join(" + "));
      const ack = await adopted.json();
      assert.deepEqual(ack, {boardId, adopted:true, replayed:false, capturedSeq:1, entityCount:entities.length});
      const saved = await inventory(boardId);
      assert.equal(saved.boards.length, 1);
      assert.equal(saved.boardAdoptionReceipts.length, 1);
      assert.equal(saved.canvasEntities.length, entities.length);
      assert.equal(saved.canvasAssets.length, assets.length);
      assert.equal(saved.canvasAssetChunks.length, assets.length);
      const canvasPath = "canvas?board_id=" + boardId;
      const canvas = await read(sa, canvasPath);
      if (note) {
        assert.deepEqual(canvas.entities.find(row => row.id === note.id)?.payload, note);
        assert.equal((await dispatch(sb, canvasPath)).status, 403);
      }
      const checkAsset = async (subject, asset) => {
        const path = "assets?board_id=" + boardId + "&asset_id=" + asset.assetId;
        const bytes = await dispatch(subject, path);
        assert.equal(bytes.status, 200);
        assert.equal(bytes.headers.get("content-type"), asset.mime);
        assert.equal(Buffer.from(await bytes.arrayBuffer()).toString("base64"), asset.base64);
      };
      for (const asset of assets) {
        const node = canvas.entities.find(row => row.id === asset.entityId);
        assert.equal(node.payload.parentId, entities.at(-1).payload.id);
        const path = "assets?board_id=" + boardId + "&asset_id=" + asset.assetId;
        assert.equal(node.payload.properties.imageUrl.image.url, "/patchboard-private/api/" + path);
        assert.equal((await dispatch(sb, path)).status, 403);
        await checkAsset(sa, asset);
      }
      const verify = () => dispatch(sa, "boards/adopt/verify-capture", "POST", input);
      assert.equal((await verify()).status, 200);
      if (input === siblings || note) {
        await server.close();
        server = await open();
      }
      const replay = await post(sa, input);
      assert.equal(replay.status, 200);
      assert.deepEqual(await replay.json(), {...ack, replayed:true});
      if (note) {
        await server.db.insert(app.boardMembers, {boardId,userId:b,role:"viewer"}, {id:uid()}).wait({tier:"global"});
        const viewer = await read(sb, canvasPath);
        assert.equal(viewer.entities.length, entities.length);
        for (const {payload} of entities) {
          assert.deepEqual(viewer.entities.find(row => row.id === payload.id)?.payload, payload);
        }
        for (const asset of assets) await checkAsset(sb, asset);
        assert.equal((await post(sb, input)).status, 403);
      }
      const replaced = structuredClone(input);
      const newParent = uid();
      replaced.entities.at(-1).payload.id = newParent;
      for (const row of replaced.entities.slice(0, -1)) row.payload.parentId = newParent;
      assert.equal((await post(sa, replaced)).status, 409);
      const tail = {
        initial:input, previousCapturedSeq:1, previous:entities.map(row => ({...row, version:1})),
        capturedSeq:2, requestId:uid(), entities:replaced.entities
      };
      assert.equal((await dispatch(sa, "boards/adopt/reconcile", "POST", tail)).status, 400);
      if (input === siblings || note) {
        const changed = structuredClone(entities);
        if (note) changed.find(row => row.payload.id === note.id).payload.content.markdown = "Changed text";
        else changed[1].payload.label.markdown = "Changed second image";
        assert.equal((await post(sa, {...input, entities:changed})).status, 409);
        assert.equal((await dispatch(sa, "boards/adopt/reconcile", "POST", {...tail, entities:changed})).status, 400);
      }
      assert.deepEqual(await inventory(boardId), saved);
      // Only a sequence bump is allowed; its receipt must fence final verification.
      const unchanged = {...tail, entities};
      const reconcile = () => dispatch(sa, "boards/adopt/reconcile", "POST", unchanged);
      const ackTail = await reconcile();
      assert.equal(ackTail.status, 200);
      const fence = await ackTail.json();
      assert.equal(fence.capturedSeq, 2);
      assert.equal(fence.replayed, false);
      assert.deepEqual(await (await reconcile()).json(), {...fence, replayed:true});
      const verifyTail = hash => {
        const req = request(sa, "boards/adopt/verify-capture", "POST", input);
        req.headers.set("x-adoption-captured-seq", "2");
        req.headers.set("x-adoption-snapshot-hash", hash);
        return privateBoardRequest(req, server.db, resolve);
      };
      assert.equal((await verify()).status, 409);
      assert.equal((await verifyTail("0".repeat(64))).status, 409);
      assert.equal((await verifyTail(fence.snapshotHash)).status, 200);
      assert.deepEqual(await inventory(boardId), saved);
      // A receipt alone must not permit cutover if stored bytes or same-version text drifted.
      if (note) {
        const row = saved.canvasEntities.find(row => row.payload.id === note.id);
        const payload = {...row.payload, content:{markdown:"Changed after ACK"}};
        await server.db.update(app.canvasEntities, row.id, {payload}).wait({tier:"global"});
      } else {
        const chunk = saved.canvasAssetChunks.find(row => row.assetId === assets.at(-1).assetId);
        const data = input === siblings ? changedJpeg.toString("base64") : "AA==";
        await server.db.update(app.canvasAssetChunks, chunk.id, {data}).wait({tier:"global"});
      }
      const drifted = await inventory(boardId);
      if (note) {
        const row = drifted.canvasEntities.find(row => row.payload.id === note.id);
        assert.equal(row.version, 1);
        assert.equal(row.payload.content.markdown, "Changed after ACK");
      }
      assert.equal((await verifyTail(fence.snapshotHash)).status, 409);
      const next = {...unchanged, requestId:uid(), previousCapturedSeq:2, capturedSeq:3};
      assert.equal((await dispatch(sa, "boards/adopt/reconcile", "POST", next)).status, 409);
      assert.equal((await server.db.all(app.canvasBatchReceipts.where({boardId}))).length, 1);
      assert.deepEqual(await inventory(boardId), drifted);
    }

    // Existing linked graph plus one root PNG: exact supported composition.
    const linked=nestedLinkedFixture(),linkedCapture=capture(a,[small]);
    const linkedBoard=linkedCapture.boardId;
    linkedCapture.entities.push(...linked.entities.map(row=>({...row,payload:{...row.payload,graphUid:linkedBoard}})));
    const badLink={...linkedCapture,entities:linkedCapture.entities.map(row=>row.payload.id===linked.middle?{...row,payload:{...row.payload,target:linkedCapture.images[0].entityId}}:row)};
    await reject("linked image cannot be an endpoint",badLink,400);
    const linkedResponse=await post(sa,linkedCapture);assert.equal(linkedResponse.status,200);const linkedReceipt=await linkedResponse.json();
    assert.equal(linkedReceipt.boardId,linkedBoard);assert.equal(linkedReceipt.entityCount,8);
    const linkedBefore=await inventory(linkedBoard);assert.equal(linkedBefore.canvasEntities.length,8);assert.equal(linkedBefore.canvasAssets.length,1);
    const linkedVerify=await dispatch(sa,"boards/adopt/verify-capture","POST",linkedCapture);
    assert.equal(linkedVerify.status,200);assert.deepEqual(await linkedVerify.json(),{boardId:linkedBoard,verified:true,documentCount:0});
    const linkedReplay=await post(sa,linkedCapture);assert.equal(linkedReplay.status,200);assert.deepEqual(await linkedReplay.json(),{...linkedReceipt,replayed:true});
    assert.deepEqual(await inventory(linkedBoard),linkedBefore);
    await reject("17 sidecars",capture(a,Array.from({length:17},()=>small)),400);
    const above=capture(a,[oversize]);
    assert.ok(above.images[0].base64.length>2*1024*1024);
    assert.ok(Buffer.byteLength(JSON.stringify(above))<2300000);
    await reject("per-sidecar base64 limit",above,400);
    const overAggregate=capture(a,[aggregate,aggregate]);
    assert.ok(overAggregate.images.every(image=>image.base64.length<2*1024*1024));
    assert.ok(Buffer.byteLength(JSON.stringify({entities:overAggregate.entities,images:overAggregate.images}))>2*1024*1024);
    assert.ok(Buffer.byteLength(JSON.stringify(overAggregate))<2300000);
    await reject("2 MiB aggregate snapshot limit",overAggregate,400);
    const overHttp=capture(a,[png(780,780)]);
    assert.ok(Buffer.byteLength(JSON.stringify(overHttp))>2300000);
    await reject("HTTP request cap",overHttp,413);
    const threadId=uid();
    const messages=[
      {id:"local-1800000000000-9",role:"user",content:{markdown:"Private question"},chatUid:threadId,createdAt:"2026-12-01T10:00:00Z",properties:{}},
      {id:"local-1800000000000-8",role:"assistant",content:{markdown:"Private answer"},chatUid:threadId,createdAt:"2026-12-01T10:00:01Z",properties:{}}
    ];
    const transcript={sourceChatId:threadId.replace(/-/g,""),threadId,label:"Private local conversation",createdAtEpochMs:1000,updatedAtEpochMs:2000,messages};
    const command=capture(a,[small,small],transcript),assetId=command.images[0].assetId,boardId=command.boardId;
    assert.equal(command.images[1].assetId,assetId);
    const first=await post(sa,command);assert.equal(first.status,200);const receipt=await first.json();
    assert.deepEqual(receipt,{boardId,adopted:true,replayed:false,capturedSeq:1,entityCount:2});
    const before=await inventory(boardId);
    assert.equal(before.boards.length,1);assert.equal(before.canvasEntities.length,2);
    assert.equal(before.canvasAssets.length,1);assert.equal(before.canvasAssetChunks.length,1);
    assert.equal(before.boardAdoptionReceipts.length,1);assert.equal(before.threads.length,1);
    const threadPath="assistant/threads/read?thread_id="+threadId;
    assert.deepEqual((await read(sa,threadPath)).messages,messages);
    const assetPath="assets?board_id="+boardId+"&asset_id="+assetId;
    assert.equal((await dispatch(sb,assetPath)).status,403);
    await server.db.insert(app.boardMembers,{boardId,userId:b,role:"viewer"},{id:uid()}).wait({tier:"global"});
    const asset=await dispatch(sb,assetPath);assert.equal(asset.status,200);
    assert.equal(asset.headers.get("content-type"),"image/png");
    assert.deepEqual(Buffer.from(await asset.arrayBuffer()),small);
    assert.equal((await dispatch(sb,threadPath)).status,404);
    assert.deepEqual((await read(sb,"assistant/threads?scope_key="+boardId)).threads,[]);
    const conflict=await post(sa,{...command,title:"Changed immutable capture"});
    assert.equal(conflict.status,409);
    assert.deepEqual(await inventory(boardId),before);
    const threadCollision=capture(a,[png(66,50)],transcript);
    await reject("private transcript collision rolls back new image graph",threadCollision,409);
    assert.deepEqual((await read(sa,threadPath)).messages,messages);
    const large=capture(a,[near]);
    const snapshotBytes=Buffer.byteLength(JSON.stringify({entities:large.entities,images:large.images}));
    assert.ok(snapshotBytes<2*1024*1024&&snapshotBytes>1900000);
    const largeResponse=await post(sa,large);assert.equal(largeResponse.status,200);
    const largeReceipt=await largeResponse.json();assert.equal(largeReceipt.entityCount,1);
    const largeBefore=await inventory(large.boardId);
    assert.equal(largeBefore.canvasAssets.length,1);
    assert.equal(largeBefore.canvasAssetChunks.length,Math.ceil(near.length/32768));
    await server.close();server=await open();
    const replay=await post(sa,command);assert.equal(replay.status,200);
    assert.deepEqual(await replay.json(),{...receipt,replayed:true});
    const largeReplay=await post(sa,large);assert.equal(largeReplay.status,200);
    assert.deepEqual(await largeReplay.json(),{...largeReceipt,replayed:true});
    assert.deepEqual(await inventory(boardId),before);
    assert.deepEqual(await inventory(large.boardId),largeBefore);
    assert.deepEqual((await read(sa,threadPath)).messages,messages);
    assert.equal((await dispatch(sb,threadPath)).status,404);
    const largeAsset=await dispatch(sa,"assets?board_id="+large.boardId+"&asset_id="+large.images[0].assetId);
    assert.equal(largeAsset.status,200);
    assert.deepEqual(Buffer.from(await largeAsset.arrayBuffer()),near);
    console.log("WAVE139_ADOPTION_ENDPOINT_PASS",JSON.stringify({validPng:true,directPngJpegColdReplay:true,directTextColdReplay:true,viewerTextAndAssets:true,textDriftBlocked:true,secondChunkDriftBlocked:true,nearLimitAssetBytes:near.length,snapshotBytes,nearLimitChunks:largeBefore.canvasAssetChunks.length,sharedAssetDeduplicated:true,privateTranscriptViewerDenied:true,exactColdReplay:true,rejected,scope:"V1 authenticated Request handler and actual persisted local Jazz; not V2 or desktop qualification"}));
  }finally{await server.close();closePrivateAuthDatabase();await rm(root,{recursive:true,force:true})}
});
