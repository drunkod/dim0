import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createJazz, sqlite } from "jazz-tools/backend";
import { app } from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with { type: "json" };
import { buildTypedCanvasPayload } from "../src/canvas-note-create.ts";
import { createCanvasLink } from "../src/canvas-link-create.ts";
import { createCanvasEntity, updateCanvasEntity, getCanvasEntity, CanvasConflict, CanvasPermissionDenied, CanvasInvalid, CanvasHierarchyConflict, deleteCanvasEntity, jazzCanvasStorageId } from "../src/canvas-entity-service.ts";
import { deleteSheetSubtree, canvasSheetSubtreeIdentity } from "../src/canvas-sheet-subtree.ts";
import { CanvasPatchRequestConflict } from "../src/canvas-versioned-patch.ts";
import { installGrantAdmissionLedger, admitVerifiedMcpGrant } from "../src/account-adapters/grant-admission.ts";
import { beginProtectedMcpWriteLease, reconcileTerminatedCanvasWriteLease } from "../src/account-adapters/grant-write-drain.ts";

process.env.JAZZ_APP_DIR = new URL("../../../packages/jazz-schema", import.meta.url).pathname;
test("exact owned Sheet subtree and incident connectors: conflict, rollback, replay, restart and grant fence", async () => {
  const path = await mkdtemp(join(tmpdir(), "jazz-sheet-subtree-"));
  const open = () => createJazz({app, permissions, store:sqlite({path}), authenticate:()=>null}).ready();
  let server = await open(), db = server.db;
  const sql = new DatabaseSync(":memory:");
  const boardId=randomUUID(), foreignBoard=randomUUID(), owner=randomUUID(), editor=randomUUID(), viewer=randomUUID();
  const read=id=>getCanvasEntity(db,boardId,editor,id);
  const sheet=(id,title,markdown="",parent,board=boardId)=>createCanvasEntity(db,{boardId:board,actorId:owner,kind:"node",payload:{
    ...buildTypedCanvasPayload(board,{id,title,markdown,note_type:"sheet",x:10,y:20}), ...(parent?{sheetParentId:parent}:{})}});
  const target=e=>({entity_id:e.id,expected_version:e.version});
  const run=(input,actor=editor,opts={})=>deleteSheetSubtree(db,boardId,actor,input,opts);
  try {
    await db.insert(app.boards,{title:"Sheet",ownerId:owner},{id:boardId}).wait({tier:"global"});
    await db.insert(app.boards,{title:"Foreign",ownerId:owner},{id:foreignBoard}).wait({tier:"global"});
    await db.insert(app.boardMembers,{boardId,userId:editor,role:"editor"}).wait({tier:"global"});
    await db.insert(app.boardMembers,{boardId,userId:viewer,role:"viewer"}).wait({tier:"global"});
    const rootId=randomUUID(), outsideId=randomUUID();
    const root=await sheet(rootId,"Root",":::page "+outsideId+"\nOutside\n:::");
    let child=await sheet(randomUUID().replaceAll("-",""),"Child","child",root.id);
    const grand=await sheet(randomUUID(),"Grandchild","grand",child.id);
    const outside=await sheet(outsideId,"Outside",":::page "+rootId+"\nRoot\n:::");
    const other=await sheet(randomUUID(),"Other");
    const foreign=await sheet(randomUUID(),"Foreign","",undefined,foreignBoard);
    const incident=await createCanvasLink(db,boardId,owner,{id:randomUUID(),source_id:root.id,target_id:outside.id});
    const unrelated=await createCanvasLink(db,boardId,owner,{id:randomUUID(),source_id:outside.id,target_id:other.id});
    const approved=[root,child,grand,incident].map(target);
    let input={root_id:root.id,entities:approved,request_id:randomUUID()};
    await assert.rejects(()=>deleteCanvasEntity(db,{boardId,actorId:editor,id:root.id,expectedVersion:root.version}),e=>e instanceof CanvasHierarchyConflict&&e.code==="FOLDER_NOT_EMPTY");
    for(const entities of [approved.slice(0,-1),[...approved,target(outside)],[...approved,target(foreign)]])
      await assert.rejects(()=>run({...input,entities}),CanvasConflict);
    await assert.rejects(()=>run({...input,entities:[...approved,{...target(child),entity_id:jazzCanvasStorageId(child.id)}]}),CanvasInvalid);
    await assert.rejects(()=>run(input,viewer),CanvasPermissionDenied);
    await assert.rejects(()=>run({...input,root_id:foreign.id}),CanvasPermissionDenied);
    const newChild=await sheet(randomUUID(),"New child","",root.id);
    await assert.rejects(()=>run(input),CanvasConflict);
    await deleteCanvasEntity(db,{boardId,actorId:editor,id:newChild.id,expectedVersion:newChild.version});
    const newLink=await createCanvasLink(db,boardId,owner,{id:randomUUID(),source_id:root.id,target_id:other.id});
    await assert.rejects(()=>run(input),CanvasConflict);
    await deleteCanvasEntity(db,{boardId,actorId:editor,id:newLink.id,expectedVersion:newLink.version});
    child=await updateCanvasEntity(db,{boardId,actorId:owner,id:child.id,expectedVersion:child.version,payload:{...child.payload,content:{markdown:"concurrent edit"}}});
    await assert.rejects(()=>run(input),CanvasConflict);
    input={...input,entities:[root,child,grand,incident].map(target)};
    const unchanged=async()=>{
      for(const row of [root,child,grand,incident,outside,other,unrelated])assert.deepEqual(await read(row.id),row);
      assert.equal((await db.all(app.canvasBatchReceipts.where({boardId}))).length,0);
    };
    await unchanged();
    let steps=0;
    await assert.rejects(()=>run(input,editor,{beforeWriteSubmit:()=>{if(++steps===5)throw new Error("test abort");}}),/test abort/);
    await unchanged();
    sql.exec("CREATE TABLE patchboard_oauth_grant(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,client_id TEXT NOT NULL,board_id TEXT NOT NULL,created_at_ms INTEGER NOT NULL,revoked_at_ms INTEGER)");
    installGrantAdmissionLedger(sql);
    const grant={id:randomUUID(),userId:editor,clientId:"sheet-subtree-test",boardId};
    sql.prepare("INSERT INTO patchboard_oauth_grant(id,user_id,client_id,board_id,created_at_ms) VALUES(?,?,?,?,?)").run(grant.id,grant.userId,grant.clientId,grant.boardId,Date.now());
    const admission=admitVerifiedMcpGrant(sql,grant,new Set(["board:read","board:write"]));
    const identity=canvasSheetSubtreeIdentity(boardId,editor,input);
    const lease=beginProtectedMcpWriteLease(sql,admission,grant,{tool:"delete_sheet_subtree",identity});assert.ok(lease);
    assert.deepEqual(await reconcileTerminatedCanvasWriteLease(sql,db,lease.id,{workerTerminated:true}),{status:"NO_RECEIPT",settled:false});
    const receipt=await run(input);assert.equal(receipt.replayed,false);
    for(const row of [root,child,grand,incident]){
      assert.equal(await read(row.id),null);
      assert.deepEqual(receipt.entities.find(e=>e.id===row.id),{id:row.id,version:row.version+1,updatedBy:editor,deleted:true});
    }
    for(const row of [outside,other,unrelated])assert.deepEqual(await read(row.id),row);
    assert.deepEqual(await getCanvasEntity(db,foreignBoard,owner,foreign.id),foreign);
    assert.deepEqual(await run({...input,entities:[...input.entities].reverse()}),{...receipt,replayed:true});
    await assert.rejects(()=>run({...input,entities:input.entities.slice(0,-1)}),CanvasPatchRequestConflict);
    await server.close();server=await open();db=server.db;
    assert.deepEqual(await run(input),{...receipt,replayed:true});
    assert.deepEqual(await reconcileTerminatedCanvasWriteLease(sql,db,lease.id,{workerTerminated:true}),{status:"PROVED_COMMITTED",settled:true});
    const member=await db.one(app.boardMembers.where({boardId,userId:editor}));
    await db.update(app.boardMembers,member.id,{role:"viewer"}).wait({tier:"global"});
    await assert.rejects(()=>run(input),CanvasPermissionDenied);
    assert.equal((await db.all(app.canvasBatchReceipts.where({boardId}))).length,1);
  } finally {sql.close();await server.close();await rm(path,{recursive:true,force:true});}
});
