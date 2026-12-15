import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createJazz, sqlite } from "jazz-tools/backend";
import { app } from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with { type: "json" };
import guestPermissions from "@patchboard/jazz-schema/jazz.permissions.json" with { type: "json" };
import { createCanvasFolder, createTypedCanvasNote } from "../src/canvas-note-create.ts";
import { createCanvasEntity, getCanvasEntity, CanvasConflict, CanvasPermissionDenied, CanvasInvalid } from "../src/canvas-entity-service.ts";
import { moveCanvasEntities, canvasReparentIdentity } from "../src/canvas-reparent.ts";
import { CanvasPatchRequestConflict } from "../src/canvas-versioned-patch.ts";
import { getSharedAppletState, saveSharedAppletState } from "../src/applet-state-service.ts";
import { installGrantAdmissionLedger, admitVerifiedMcpGrant } from "../src/account-adapters/grant-admission.ts";
import { beginProtectedMcpWriteLease, reconcileTerminatedCanvasWriteLease } from "../src/account-adapters/grant-write-drain.ts";

process.env.JAZZ_APP_DIR = new URL("../../../packages/jazz-schema", import.meta.url).pathname;
test("atomic reparent preserves IDs, content, links and applet state; denies stale or invalid moves; replays after restart", async () => {
  for (const policy of [permissions, guestPermissions])
    assert.deepEqual(policy.tables.canvasBatchReceipts, {read:"false",insert:"false",update:"false",delete:"false"});
  const path = await mkdtemp(join(tmpdir(), "jazz-reparent-"));
  const open = () => createJazz({app, permissions, store:sqlite({path}), authenticate:()=>null}).ready();
  let server = await open();
  const sql = new DatabaseSync(":memory:");
  const boardId=randomUUID(), sibling=randomUUID(), owner=randomUUID(), viewer=randomUUID();
  const placement=(title,parent_id=null)=>({id:randomUUID(),title,x:5,y:8,parent_id});
  const move=(entities,parent_id,request_id=randomUUID())=>({entities:entities.map(({id,version})=>({entity_id:id,expected_version:version})),parent_id,request_id});
  try {
    let db=server.db;
    for(const id of [boardId,sibling])await db.insert(app.boards,{title:"Move",ownerId:owner},{id}).wait({tier:"global"});
    await db.insert(app.boardMembers,{boardId,userId:viewer,role:"viewer"}).wait({tier:"global"});
    const outer=await createCanvasFolder(db,boardId,owner,placement("Outer"));
    const inner=await createCanvasFolder(db,boardId,owner,placement("Inner",outer.id));
    const other=await createCanvasFolder(db,sibling,owner,placement("Other board"));
    const a=await createTypedCanvasNote(db,boardId,owner,{...placement("A"),markdown:"Alpha"});
    const b=await createTypedCanvasNote(db,boardId,owner,{...placement("B"),markdown:"Beta"});
    const applet=await createCanvasEntity(db,{boardId,actorId:owner,kind:"node",payload:{id:randomUUID(),graphUid:boardId,type:"note",version:1,style:{type:"applet"},content:{markdown:"<Widget />"}}});
    const link=await createCanvasEntity(db,{boardId,actorId:owner,kind:"link",payload:{id:randomUUID(),graphUid:boardId,type:"link",version:1,source:a.id,target:b.id,style:{}}});
    const state=await saveSharedAppletState(db,{boardId,actorId:owner,noteId:applet.id,expectedVersion:0,value:{count:7}});
    const run=(input,actor=owner)=>moveCanvasEntities(db,boardId,actor,input);
    const originals=[a,b,applet,link], input=move(originals,outer.id);
    await assert.rejects(()=>run(move([a],outer.id)),CanvasInvalid);
    await assert.rejects(()=>run(move([outer],inner.id)),CanvasInvalid);
    await assert.rejects(()=>run(move([b],other.id)),CanvasPermissionDenied);
    await assert.rejects(()=>run(input,viewer),CanvasPermissionDenied);
    assert.deepEqual(await getCanvasEntity(db,boardId,viewer,a.id),a);
    sql.exec("CREATE TABLE patchboard_oauth_grant(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,client_id TEXT NOT NULL,board_id TEXT NOT NULL,created_at_ms INTEGER NOT NULL,revoked_at_ms INTEGER)");
    installGrantAdmissionLedger(sql);
    const grant={id:randomUUID(),userId:owner,clientId:"move-test",boardId};
    sql.prepare("INSERT INTO patchboard_oauth_grant(id,user_id,client_id,board_id,created_at_ms) VALUES(?,?,?,?,?)").run(grant.id,grant.userId,grant.clientId,grant.boardId,Date.now());
    const admission=admitVerifiedMcpGrant(sql,grant,new Set(["board:read","board:write"]));
    assert.ok(admission);
    const identity=canvasReparentIdentity(boardId,owner,input);
    const lease=beginProtectedMcpWriteLease(sql,admission,grant,{tool:"move_canvas_entities",identity});
    assert.ok(lease);
    const reconcile=()=>reconcileTerminatedCanvasWriteLease(sql,db,lease.id,{workerTerminated:true});
    assert.deepEqual(await reconcile(),{status:"NO_RECEIPT",settled:false});
    const receipt=await run(input);
    assert.equal(receipt.replayed,false);
    assert.equal(receipt.entities.length,4);
    for(const old of originals){
      const actual=await getCanvasEntity(db,boardId,viewer,old.id);
      assert.deepEqual(actual,{...old,payload:{...old.payload,version:2,parentId:outer.id},version:2});
    }
    assert.deepEqual(await getSharedAppletState(db,boardId,viewer,applet.id),state);
    assert.deepEqual(await run({...input,entities:[...input.entities].reverse()}),{...receipt,replayed:true});
    await assert.rejects(()=>run({...input,request_id:randomUUID()}),CanvasConflict);
    await assert.rejects(()=>run({...input,parent_id:inner.id}),CanvasPatchRequestConflict);
    assert.equal((await db.all(app.canvasBatchReceipts.where({boardId}))).length,1);
    sql.prepare("UPDATE patchboard_mcp_write_lease SET operation_identity=? WHERE id=?").run(JSON.stringify({...identity,fingerprint:"0".repeat(64)}),lease.id);
    assert.deepEqual(await reconcile(),{status:"RECEIPT_MISMATCH",settled:false});
    sql.prepare("UPDATE patchboard_mcp_write_lease SET operation_identity=? WHERE id=?").run(JSON.stringify(identity),lease.id);
    assert.deepEqual(await reconcile(),{status:"PROVED_COMMITTED",settled:true});
    await server.close();server=await open();db=server.db;
    assert.deepEqual(await run(input),{...receipt,replayed:true});
    assert.deepEqual(await getSharedAppletState(db,boardId,viewer,applet.id),state);
    assert.equal((await getCanvasEntity(db,boardId,viewer,link.id)).payload.parentId,outer.id);
    assert.equal((await db.all(app.canvasBatchReceipts.where({boardId}))).length,1);
  } finally {sql.close();await server.close();await rm(path,{recursive:true,force:true});}
});

test("stale move adapter returns VERSION_CONFLICT without changing canonical state", {timeout:90000}, async()=>{
  const root=await mkdtemp(join(tmpdir(),"dim0-stale-move-route-"));
  process.env.PATCHBOARD_PRIVATE_ROOT=join(root,"auth-fixture");
  process.env.PATCHBOARD_PRIVATE_ORIGIN="https://stale-move-fixture.localhost";
  process.env.PATCHBOARD_PRIVATE_DIM0_ONLY="1";
  process.env.PATCHBOARD_ACCOUNT_DELETION_DRAIN_ENABLED="1";
  const {auth}=await import("../src/private-auth/auth.ts");
  const {privateAuthDatabase,closePrivateAuthDatabase}=await import("../src/private-auth/db.ts");
  const {rememberJazzMemberIdentity}=await import("../src/private-auth/member-directory.ts");
  const {privateBoardRequest}=await import("../src/private-board-routes.ts");
  const {getMigrations}=await import("better-auth/db/migration");
  const {makeSignature}=await import("better-auth/crypto");
  const {patchCanvasMarkdown}=await import("../src/canvas-versioned-patch.ts");
  const ctx=await auth.$context;
  await (await getMigrations(auth.options)).runMigrations();
  const authSql=privateAuthDatabase();
  const server=await createJazz({app,permissions,store:sqlite({path:join(root,"jazz")}),authenticate:()=>null}).ready();
  const db=server.db,origin=process.env.PATCHBOARD_PRIVATE_ORIGIN;
  const boardId=randomUUID(),otherBoard=randomUUID(),owner=randomUUID(),viewer=randomUUID();
  const headers=new Map(),subjects=new Map();
  try{
    for(const actor of [owner,viewer]){
      const subject=randomUUID();
      await ctx.internalAdapter.createUser({id:subject,name:"Disposable",email:undefined,emailVerified:false},{method:"passkey"});
      const session=await ctx.internalAdapter.createSession(subject);assert.ok(session);
      const cookie=ctx.authCookies.sessionToken.name+"="+session.token+"."+await makeSignature(session.token,ctx.secret);
      const h=new Headers({cookie,origin,"content-type":"application/json","x-expected-account-id":actor});
      assert.equal((await auth.api.getSession({headers:h})).user.id,subject);
      rememberJazzMemberIdentity(authSql,actor,subject);
      headers.set(actor,h);subjects.set(actor,subject);
    }
    const post=async(path,input,actor=owner)=>{
      const response=await privateBoardRequest(new Request(origin+"/patchboard-private/api/canvas/"+path,{
        method:"POST",headers:headers.get(actor),body:JSON.stringify(input),
      }),db,async subject=>{assert.equal(subject,subjects.get(actor));return actor;});
      return {status:response.status,body:await response.json()};
    };
    for(const id of [boardId,otherBoard])
      await db.insert(app.boards,{title:"Stale move fixture",ownerId:owner},{id}).wait({tier:"global"});
    await db.insert(app.boardMembers,{boardId,userId:viewer,role:"viewer"}).wait({tier:"global"});
    const folder=await createCanvasFolder(db,boardId,owner,{id:randomUUID(),title:"Destination",x:0,y:0});
    const foreign=await createCanvasFolder(db,otherBoard,owner,{id:randomUUID(),title:"Other board",x:0,y:0});
    const note=title=>createTypedCanvasNote(db,boardId,owner,{id:randomUUID(),title,markdown:title,x:5,y:8});
    const a=await note("First"),b=await note("Second");
    const link=await createCanvasEntity(db,{boardId,actorId:owner,kind:"link",payload:{
      id:randomUUID(),graphUid:boardId,type:"link",version:1,source:a.id,target:b.id,style:{},
    }});
    // Advance one participant only; do not repeat the successful move journey.
    await patchCanvasMarkdown(db,{boardId,actorId:owner,id:b.id,expectedVersion:b.version,
      requestId:randomUUID(),patch:{label_markdown:"Newer title"}});
    const currentB=await getCanvasEntity(db,boardId,viewer,b.id);
    assert.equal(currentB.version,b.version+1);
    const stale={entities:[a,b,link].map(({id,version})=>({entity_id:id,expected_version:version})),
      parent_id:folder.id,request_id:randomUUID()};
    const tables=["canvasEntities","canvasBatchReceipts","canvasNoteRevisionHeads","canvasNoteRevisions",
      "canvasNoteRestoreReceipts","canvasPatchReceipts","canvasPatchEvents"];
    const snapshot=async()=>Object.fromEntries(await Promise.all(tables.map(async name=>[
      name,(await db.all(app[name].where({boardId}))).sort((a,b)=>a.id.localeCompare(b.id)),
    ])));
    const before=await snapshot();
    const unchanged=async()=>assert.deepEqual(await snapshot(),before);
    await assert.rejects(()=>moveCanvasEntities(db,boardId,owner,stale),CanvasConflict);
    await unchanged();
    assert.deepEqual(await post("move",{board_id:boardId,...stale}),{status:409,body:{error:"VERSION_CONFLICT"}});
    await unchanged();
    assert.equal(await db.one(app.canvasBatchReceipts.where({id:canvasReparentIdentity(boardId,owner,stale).receiptId})),null);

    // The local catch must not change any other domain error or route.
    assert.deepEqual(await post("move",{board_id:boardId,...stale},viewer),{status:403,body:{error:"Canvas access denied"}});
    await unchanged();
    assert.deepEqual(await post("move",{board_id:boardId,...stale,parent_id:foreign.id,request_id:randomUUID()}),{status:403,body:{error:"Canvas access denied"}});
    await unchanged();
    assert.deepEqual(await post("move",{board_id:boardId,entities:[{entity_id:a.id,expected_version:a.version}],
      parent_id:folder.id,request_id:randomUUID()}),{status:400,body:{error:"Invalid canvas payload"}});
    await unchanged();
    assert.deepEqual(await post("delete",{board_id:boardId,entity_id:a.id,expected_version:a.version}),{status:409,body:{error:"ENTITY_HAS_LINKS"}});
    await unchanged();
    assert.deepEqual(await post("patch",{board_id:boardId,entity_id:b.id,expected_version:b.version,
      request_id:randomUUID(),field_patch:{label_markdown:"Must not commit"}}),{status:409,body:{error:"Canvas version conflict"}});
    await unchanged();
    for(const row of [a,currentB,link,folder])
      assert.deepEqual(await getCanvasEntity(db,boardId,viewer,row.id),row);
    console.log("STALE_MOVE_HTTP_PARITY_PASS");
    // Reuse the real authenticated route, receipts and Jazz transaction above.
    const source=await createCanvasFolder(db,boardId,owner,{id:randomUUID(),title:"Source",x:0,y:0});
    const text=await createTypedCanvasNote(db,boardId,owner,{id:randomUUID().replaceAll("-",""),title:"Plain",
      note_type:"text",markdown:"Keep me",parent_id:source.id,x:4,y:9});
    const guard={source_id:source.id,source_version:source.version,target_version:folder.version};
    const body={board_id:boardId,entities:[{entity_id:text.id,expected_version:text.version}],
      parent_id:folder.id,request_id:randomUUID(),offline_guard:guard};
    const beforeMove=await snapshot();
    const denied={status:403,body:{error:"ACCOUNT_CHANGED"}};
    assert.deepEqual(await post("move",body),denied);
    headers.get(owner).set("x-expected-subject-id",subjects.get(viewer));
    assert.deepEqual(await post("move",body),denied);
    for(const actor of [owner,viewer]) headers.get(actor).set("x-expected-subject-id",subjects.get(actor));
    headers.get(owner).delete("x-expected-account-id");
    assert.deepEqual(await post("move",body),denied);
    headers.get(owner).set("x-expected-account-id",owner);
    assert.equal((await post("move",body,viewer)).status,403);
    for(const bad of [{offline_guard:null},{offline_guard:{...guard,unknown:1}},{parent_id:null},
      {parent_id:source.id.replaceAll("-","")},{entities:[...body.entities,...body.entities]}])
      assert.equal((await post("move",{...body,...bad})).status,400);
    const staleGuard={status:409,body:{error:"VERSION_CONFLICT"}};
    for(const bad of [{offline_guard:{...guard,source_version:2}},{offline_guard:{...guard,target_version:2}},
      {offline_guard:{...guard,source_id:source.id.replaceAll("-","")}},{parent_id:folder.id.replaceAll("-","")},
      {entities:[{entity_id:text.id,expected_version:2}]}])
      assert.deepEqual(await post("move",{...body,...bad}),staleGuard);
    assert.deepEqual(await snapshot(),beforeMove);
    const committed=await post("move",body);
    assert.equal(committed.status,200);
    const {offlineReparentReceiptId}=await import("@patchboard/jazz-schema/canvas-offline-reparent");
    assert.deepEqual(committed.body,{receiptId:await offlineReparentReceiptId(boardId,owner,body.request_id),
      request_id:body.request_id,replayed:false,entities:[{id:text.id,version:2,updatedBy:owner,parent_id:folder.id}]});
    assert.deepEqual(await getCanvasEntity(db,boardId,viewer,text.id),{...text,version:2,
      payload:{...text.payload,version:2,parentId:folder.id}});
    const afterMove=await snapshot();
    assert.equal(afterMove.canvasBatchReceipts.length,beforeMove.canvasBatchReceipts.length+1);
    assert.deepEqual(await post("move",body),{status:200,body:{...committed.body,replayed:true}});
    headers.get(owner).set("x-expected-subject-id",subjects.get(viewer));
    assert.deepEqual(await post("move",body),denied);
    headers.get(owner).set("x-expected-subject-id",subjects.get(owner));
    for(const change of [{offline_guard:undefined},{offline_guard:{...guard,source_version:2}},
      {offline_guard:{...guard,target_version:2}},{offline_guard:{...guard,source_id:source.id.replaceAll("-","")}},
      {parent_id:folder.id.replaceAll("-","")}])
      assert.deepEqual(await post("move",{...body,...change}),{status:409,body:{error:"Request ID conflict"}});
    assert.deepEqual(await snapshot(),afterMove);

  }finally{await server.close();closePrivateAuthDatabase();await rm(root,{recursive:true,force:true});}
});
