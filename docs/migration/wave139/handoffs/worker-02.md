TYPEWRITER ONLY; exact architect-authored packet 02; pinned main e3266f4054f976414bbbbcbf5ba75716fb425767.
References https://github.com/drunkod/dim0/issues/110#issuecomment-7454387166 ; https://github.com/drunkod/dim0/issues/112#issuecomment-7454386502 ; https://github.com/drunkod/dim0/blob/e3266f40/integrations/patchboard/apps/web/test/helpers/image-asset-proof.mjs ; https://github.com/drunkod/dim0/blob/e3266f40/integrations/patchboard/apps/server/test/wave109-asset-profile-ingress.test.mjs ; https://github.com/drunkod/dim0/blob/e3266f40/docs/migration/wave120/acceptance.md .
Standalone V1 qualification only, not a new dependent candidate: real authenticated privateBoardRequest fixture, valid RGB PNGs, exact actual Jazz transaction and cold replay, atomic failure, account-private transcript, aggregate and HTTP caps. No production changes.
Apply ONLY this literal patch using apply_patch. Do not design, independently edit, read external files, use git, test, build, install or spawn agents. Stop on failure; never improvise. Integrator independently verifies baseline, output bytes, SHA-256, mode, inventory and actual runtime.
Manifest {"task_id": "wave139-02", "base_revision": "e3266f4054f976414bbbbcbf5ba75716fb425767", "files": [{"path": "integrations/patchboard/apps/server/test/wave139-adoption-endpoint.test.mjs", "operation": "create", "baseline_sha256": null, "expected_sha256": "94d7f88030cf5234cb07f27cdfb2be8e106a64e250675b484bd7f68501bea2e0", "mode": "0644"}], "deletions": []}
*** Begin Patch
*** Add File: integrations/patchboard/apps/server/test/wave139-adoption-endpoint.test.mjs
+import test from "node:test";
+import assert from "node:assert/strict";
+import {createHash,randomUUID as uid} from "node:crypto";
+import {deflateSync,inflateSync,crc32} from "node:zlib";
+import {mkdtemp,rm} from "node:fs/promises";
+import {tmpdir} from "node:os";
+import {join} from "node:path";
+import {getMigrations} from "better-auth/db/migration";
+import {makeSignature} from "better-auth/crypto";
+import {createJazz,sqlite} from "jazz-tools/backend";
+import {app} from "@patchboard/jazz-schema";
+import permissions from "@patchboard/jazz-schema/private.permissions.json" with {type:"json"};
+import {rememberJazzMemberIdentity} from "../src/private-auth/member-directory.ts";
+import {canvasAssetId} from "../src/canvas-assets.ts";
+
+process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;
+const sha=bytes=>createHash("sha256").update(bytes).digest("hex");
+// A complete valid RGB PNG (IHDR, zlib-compressed filter-0 rows, IEND,
+// lengths and CRCs). Level 0 gives predictable sizes near wire limits.
+function png(width,height,seed=0){
+  const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(width,0);ihdr.writeUInt32BE(height,4);ihdr[8]=8;ihdr[9]=2;
+  const stride=width*3+1,rows=Buffer.alloc(stride*height);
+  for(let y=0;y<height;y++)for(let x=1;x<stride;x++)rows[y*stride+x]=(x*13+y*17+seed)%256;
+  const data=deflateSync(rows,{level:0});
+  assert.deepEqual(inflateSync(data),rows);
+  const chunk=(type,bytes)=>{
+    const label=Buffer.from(type),length=Buffer.alloc(4),crc=Buffer.alloc(4);
+    length.writeUInt32BE(bytes.length);crc.writeUInt32BE(crc32(Buffer.concat([label,bytes])));
+    return Buffer.concat([length,label,bytes,crc]);
+  };
+  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk("IHDR",ihdr),chunk("IDAT",data),chunk("IEND",Buffer.alloc(0))]);
+}
+function capture(actorId,bytesList,transcript){
+  const boardId=uid(),ids=bytesList.map(()=>uid()).sort();
+  const images=bytesList.map((bytes,index)=>{
+    const sha256=sha(bytes);
+    return {entityId:ids[index],mime:"image/png",base64:bytes.toString("base64"),sha256,assetId:canvasAssetId(boardId,sha256)};
+  });
+  const entities=images.map((image,index)=>({kind:"node",payload:{
+    id:image.entityId,type:"note",version:1,graphUid:boardId,
+    label:{markdown:"Image "+index},content:{markdown:""},
+    style:{type:"image"},
+    properties:{imageUrl:{type:"image",image:{url:"/patchboard-private/api/assets?board_id="+boardId+"&asset_id="+image.assetId}},
+      nodePosition:{type:"position",position:{x:index*80,y:0}},nodeSize:{type:"size",size:{width:160,height:160}}}
+  }}));
+  return {boardId,actorId,title:"Wave139 real PNG admission",requestId:uid(),capturedSeq:1,entities,images,...(transcript?{transcript}:{})};
+}
+
+test("V1 authenticated adoption endpoint: real PNG limits, privacy, atomic rejection and replay",{timeout:90000},async()=>{
+  const root=await mkdtemp(join(tmpdir(),"wave139-adoption-endpoint-"));
+  process.env.PATCHBOARD_PRIVATE_ROOT=join(root,"auth-fixture");
+  process.env.PATCHBOARD_PRIVATE_ORIGIN="https://wave139-adoption.localhost";
+  process.env.PATCHBOARD_PRIVATE_DIM0_ONLY="1";
+  const {auth}=await import("../src/private-auth/auth.ts");
+  const {privateAuthDatabase,closePrivateAuthDatabase}=await import("../src/private-auth/db.ts");
+  const {privateBoardRequest}=await import("../src/private-board-routes.ts");
+  const ctx=await auth.$context;
+  await (await getMigrations(auth.options)).runMigrations();
+  const sql=privateAuthDatabase();
+  const open=()=>createJazz({app,permissions,store:sqlite({path:join(root,"jazz")}),authenticate:()=>null}).ready();
+  let server=await open();
+  const origin=process.env.PATCHBOARD_PRIVATE_ORIGIN,a=uid(),b=uid(),sa=uid(),sb=uid();
+  const headers=new Map(),accounts=new Map([[sa,a],[sb,b]]);
+  const resolve=async subject=>{assert.ok(accounts.has(subject));return accounts.get(subject)};
+  const request=(subject,path,method="GET",body)=>{
+    const h=new Headers(subject?headers.get(subject):{origin});
+    if(body!==undefined)h.set("content-type","application/json");
+    return new Request(origin+"/patchboard-private/api/"+path,{method,headers:h,...(body===undefined?{}:{body:JSON.stringify(body)})});
+  };
+  const dispatch=(subject,path,method,body)=>privateBoardRequest(request(subject,path,method,body),server.db,resolve);
+  const post=(subject,command)=>dispatch(subject,"boards/adopt","POST",command);
+  const read=async(subject,path,status=200)=>{
+    const r=await dispatch(subject,path);assert.equal(r.status,status,path);return r.json();
+  };
+  const inventory=async boardId=>{
+    const result={};
+    for(const name of ["boards","boardAdoptionReceipts","canvasEntities","canvasAssets","canvasAssetChunks"]){
+      const predicate=name==="boards"||name==="boardAdoptionReceipts"?{id:boardId}:{boardId};
+      result[name]=(await server.db.all(app[name].where(predicate))).sort((x,y)=>x.id.localeCompare(y.id));
+    }
+    result.threads=(await server.db.all(app.assistantChatThreads.where({accountId:a,scopeKey:boardId}))).sort((x,y)=>x.id.localeCompare(y.id));
+    return result;
+  };
+  const noWrites=async boardId=>assert.ok(Object.values(await inventory(boardId)).every(rows=>rows.length===0),boardId);
+  const rejected=[];
+  const reject=async(name,command,status,subject=sa)=>{
+    const r=await post(subject,command);
+    assert.equal(r.status,status,name+" "+JSON.stringify(await r.json()));
+    await noWrites(command.boardId);
+    rejected.push({name,status,wireBytes:Buffer.byteLength(JSON.stringify(command)),zeroBoardGraphAssetReceiptThreadRows:true});
+  };
+  try{
+    for(const [subject,account,name] of [[sa,a,"Owner A"],[sb,b,"Viewer B"]]){
+      await ctx.internalAdapter.createUser({id:subject,name,email:undefined,emailVerified:false},{method:"passkey"});
+      const session=await ctx.internalAdapter.createSession(subject);assert.ok(session);
+      const cookie=ctx.authCookies.sessionToken.name+"="+session.token+"."+await makeSignature(session.token,ctx.secret);
+      headers.set(subject,new Headers({cookie,origin}));
+      assert.equal((await auth.api.getSession({headers:headers.get(subject)})).user.id,subject);
+      rememberJazzMemberIdentity(sql,account,subject);
+    }
+    const small=png(64,48),near=png(710,710),oversize=png(740,740),aggregate=png(520,520);
+    const valid=capture(a,[small,small]);
+    await reject("anonymous",valid,401,null);
+    await reject("actor scope mismatch",valid,403,sb);
+    const bad=capture(a,[small,png(65,49,1)]);
+    bad.images[1].sha256="0".repeat(64);
+    await reject("second sidecar digest mismatch",bad,400);
+    const mixed=capture(a,[small]),folder=uid();
+    mixed.entities.push({kind:"node",payload:{id:folder,graphUid:mixed.boardId,type:"note",version:1,label:{markdown:"Folder"},content:{markdown:""},style:{type:"folder"},properties:{}}});
+    mixed.entities[0].payload.parentId=folder;
+    await reject("V1 nested image unsupported",mixed,400);
+    await reject("17 sidecars",capture(a,Array.from({length:17},()=>small)),400);
+    const above=capture(a,[oversize]);
+    assert.ok(above.images[0].base64.length>2*1024*1024);
+    assert.ok(Buffer.byteLength(JSON.stringify(above))<2300000);
+    await reject("per-sidecar base64 limit",above,400);
+    const overAggregate=capture(a,[aggregate,aggregate]);
+    assert.ok(overAggregate.images.every(image=>image.base64.length<2*1024*1024));
+    assert.ok(Buffer.byteLength(JSON.stringify({entities:overAggregate.entities,images:overAggregate.images}))>2*1024*1024);
+    assert.ok(Buffer.byteLength(JSON.stringify(overAggregate))<2300000);
+    await reject("2 MiB aggregate snapshot limit",overAggregate,400);
+    const overHttp=capture(a,[png(780,780)]);
+    assert.ok(Buffer.byteLength(JSON.stringify(overHttp))>2300000);
+    await reject("HTTP request cap",overHttp,413);
+    const threadId=uid();
+    const messages=[
+      {id:"local-1800000000000-9",role:"user",content:{markdown:"Private question"},chatUid:threadId,createdAt:"2026-12-01T10:00:00Z",properties:{}},
+      {id:"local-1800000000000-8",role:"assistant",content:{markdown:"Private answer"},chatUid:threadId,createdAt:"2026-12-01T10:00:01Z",properties:{}}
+    ];
+    const transcript={sourceChatId:threadId.replace(/-/g,""),threadId,label:"Private local conversation",createdAtEpochMs:1000,updatedAtEpochMs:2000,messages};
+    const command=capture(a,[small,small],transcript),assetId=command.images[0].assetId,boardId=command.boardId;
+    assert.equal(command.images[1].assetId,assetId);
+    const first=await post(sa,command);assert.equal(first.status,200);const receipt=await first.json();
+    assert.deepEqual(receipt,{boardId,adopted:true,replayed:false,capturedSeq:1,entityCount:2});
+    const before=await inventory(boardId);
+    assert.equal(before.boards.length,1);assert.equal(before.canvasEntities.length,2);
+    assert.equal(before.canvasAssets.length,1);assert.equal(before.canvasAssetChunks.length,1);
+    assert.equal(before.boardAdoptionReceipts.length,1);assert.equal(before.threads.length,1);
+    const threadPath="assistant/threads/read?thread_id="+threadId;
+    assert.deepEqual((await read(sa,threadPath)).messages,messages);
+    const assetPath="assets?board_id="+boardId+"&asset_id="+assetId;
+    assert.equal((await dispatch(sb,assetPath)).status,403);
+    await server.db.insert(app.boardMembers,{boardId,userId:b,role:"viewer"},{id:uid()}).wait({tier:"global"});
+    const asset=await dispatch(sb,assetPath);assert.equal(asset.status,200);
+    assert.equal(asset.headers.get("content-type"),"image/png");
+    assert.deepEqual(Buffer.from(await asset.arrayBuffer()),small);
+    assert.equal((await dispatch(sb,threadPath)).status,404);
+    assert.deepEqual((await read(sb,"assistant/threads?scope_key="+boardId)).threads,[]);
+    const conflict=await post(sa,{...command,title:"Changed immutable capture"});
+    assert.equal(conflict.status,409);
+    assert.deepEqual(await inventory(boardId),before);
+    const threadCollision=capture(a,[png(66,50)],transcript);
+    await reject("private transcript collision rolls back new image graph",threadCollision,409);
+    assert.deepEqual((await read(sa,threadPath)).messages,messages);
+    const large=capture(a,[near]);
+    const snapshotBytes=Buffer.byteLength(JSON.stringify({entities:large.entities,images:large.images}));
+    assert.ok(snapshotBytes<2*1024*1024&&snapshotBytes>1900000);
+    const largeResponse=await post(sa,large);assert.equal(largeResponse.status,200);
+    const largeReceipt=await largeResponse.json();assert.equal(largeReceipt.entityCount,1);
+    const largeBefore=await inventory(large.boardId);
+    assert.equal(largeBefore.canvasAssets.length,1);
+    assert.equal(largeBefore.canvasAssetChunks.length,Math.ceil(near.length/32768));
+    await server.close();server=await open();
+    const replay=await post(sa,command);assert.equal(replay.status,200);
+    assert.deepEqual(await replay.json(),{...receipt,replayed:true});
+    const largeReplay=await post(sa,large);assert.equal(largeReplay.status,200);
+    assert.deepEqual(await largeReplay.json(),{...largeReceipt,replayed:true});
+    assert.deepEqual(await inventory(boardId),before);
+    assert.deepEqual(await inventory(large.boardId),largeBefore);
+    assert.deepEqual((await read(sa,threadPath)).messages,messages);
+    assert.equal((await dispatch(sb,threadPath)).status,404);
+    const largeAsset=await dispatch(sa,"assets?board_id="+large.boardId+"&asset_id="+large.images[0].assetId);
+    assert.equal(largeAsset.status,200);
+    assert.deepEqual(Buffer.from(await largeAsset.arrayBuffer()),near);
+    console.log("WAVE139_ADOPTION_ENDPOINT_PASS",JSON.stringify({validPng:true,nearLimitAssetBytes:near.length,snapshotBytes,nearLimitChunks:largeBefore.canvasAssetChunks.length,sharedAssetDeduplicated:true,privateTranscriptViewerDenied:true,exactColdReplay:true,rejected,scope:"V1 authenticated Request handler and actual persisted local Jazz; not V2 or desktop qualification"}));
+  }finally{await server.close();closePrivateAuthDatabase();await rm(root,{recursive:true,force:true})}
+});
*** End Patch
