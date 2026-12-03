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
import { createCanvasFolder, createTypedCanvasNote } from "../src/canvas-note-create.ts";
import { createCanvasLink } from "../src/canvas-link-create.ts";
import { getCanvasEntity, CanvasConflict, CanvasPermissionDenied, CanvasInvalid } from "../src/canvas-entity-service.ts";
import { groupCanvasEntities, canvasGroupIdentity } from "../src/canvas-group.ts";
import { moveCanvasEntities } from "../src/canvas-reparent.ts";
import { arrangeCanvasNotes } from "../src/canvas-layout.ts";
import { CanvasPatchRequestConflict } from "../src/canvas-versioned-patch.ts";
import { installGrantAdmissionLedger, admitVerifiedMcpGrant } from "../src/account-adapters/grant-admission.ts";
import { beginProtectedMcpWriteLease, reconcileTerminatedCanvasWriteLease } from "../src/account-adapters/grant-write-drain.ts";

process.env.JAZZ_APP_DIR = new URL("../../../packages/jazz-schema", import.meta.url).pathname;
test("group and ungroup selected versioned entities atomically with stable receipts, unchanged geometry and layer constraints", async () => {
  const path=await mkdtemp(join(tmpdir(),"jazz-group-"));
  const server=await createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();
  const sql=new DatabaseSync(":memory:");
  const db=server.db,boardId=randomUUID(),owner=randomUUID(),viewer=randomUUID();
  const placement=(title,parent_id=null)=>({id:randomUUID(),title,x:5,y:8,parent_id});
  const note=(title,parent_id=null)=>createTypedCanvasNote(db,boardId,owner,{...placement(title,parent_id),markdown:title});
  const targets=entities=>entities.map(({id,version})=>({entity_id:id,expected_version:version}));
  const read=id=>getCanvasEntity(db,boardId,viewer,id);
  const run=(input,actor=owner)=>groupCanvasEntities(db,boardId,actor,input);
  try{
    await db.insert(app.boards,{title:"Grouping",ownerId:owner},{id:boardId}).wait({tier:"global"});
    await db.insert(app.boardMembers,{boardId,userId:viewer,role:"viewer"}).wait({tier:"global"});
    const folder=await createCanvasFolder(db,boardId,owner,placement("Folder"));
    const a=await note("A"),b=await note("B"),c=await note("C"),nested=await note("Nested",folder.id);
    const link=await createCanvasLink(db,boardId,owner,{id:randomUUID(),source_id:a.id,target_id:b.id});
    const group_id=randomUUID();
    const input={entities:targets([a,b,link,c]),mode:"group",group_id,request_id:randomUUID()};
    await assert.rejects(()=>run({...input,entities:targets([a,nested])}),CanvasInvalid);
    await assert.rejects(()=>run(input,viewer),CanvasPermissionDenied);
    const receipt=await run(input);
    assert.equal(receipt.entities.length,4);
    for(const old of [a,b,link,c]){
      const actual=await read(old.id);
      assert.deepEqual(actual,{...old,payload:{...old.payload,version:2,style:{...old.payload.style,groupIds:[group_id]}},version:2});
    }
    await assert.rejects(()=>run({...input,request_id:randomUUID()}),CanvasConflict);
    await assert.rejects(()=>run({...input,mode:"ungroup"}),CanvasPatchRequestConflict);
    assert.deepEqual(await run({...input,entities:[...input.entities].reverse()}),{...receipt,replayed:true});
    await assert.rejects(()=>moveCanvasEntities(db,boardId,owner,{entities:[{entity_id:c.id,expected_version:2}],parent_id:folder.id,request_id:randomUUID()}),CanvasInvalid);
    // Keep an unrelated membership while removing just the requested group.
    const extra=randomUUID();
    const second=await run({entities:targets([await read(a.id),await read(b.id)]),mode:"group",group_id:extra,request_id:randomUUID()});
    assert.equal(second.entities.length,2);
    const remove={entities:targets([await read(a.id),await read(b.id),await read(link.id),await read(c.id)]),mode:"ungroup",group_id,request_id:randomUUID()};
    sql.exec("CREATE TABLE patchboard_oauth_grant(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,client_id TEXT NOT NULL,board_id TEXT NOT NULL,created_at_ms INTEGER NOT NULL,revoked_at_ms INTEGER)");
    installGrantAdmissionLedger(sql);
    const grant={id:randomUUID(),userId:owner,clientId:"group-test",boardId};
    sql.prepare("INSERT INTO patchboard_oauth_grant(id,user_id,client_id,board_id,created_at_ms) VALUES(?,?,?,?,?)").run(grant.id,grant.userId,grant.clientId,grant.boardId,Date.now());
    const admission=admitVerifiedMcpGrant(sql,grant,new Set(["board:read","board:write"]));
    const identity=canvasGroupIdentity(boardId,owner,remove);
    const lease=beginProtectedMcpWriteLease(sql,admission,grant,{tool:"group_canvas_entities",identity});
    assert.ok(lease);
    assert.deepEqual(await reconcileTerminatedCanvasWriteLease(sql,db,lease.id,{workerTerminated:true}),{status:"NO_RECEIPT",settled:false});
    const undone=await run(remove);
    assert.equal(undone.replayed,false);
    assert.deepEqual((await read(a.id)).payload.style.groupIds,[extra]);
    assert.deepEqual((await read(link.id)).payload.style.groupIds,[]);
    assert.deepEqual((await read(c.id)).payload.style.groupIds,[]);
    assert.deepEqual(await reconcileTerminatedCanvasWriteLease(sql,db,lease.id,{workerTerminated:true}),{status:"PROVED_COMMITTED",settled:true});
    assert.deepEqual(await run(remove),{...undone,replayed:true});
    assert.equal((await db.all(app.canvasBatchReceipts.where({boardId}))).length,3);
  }finally{sql.close();await server.close();await rm(path,{recursive:true,force:true});}
});

test("grouped folder subset layout preview, commit, replay, ungroup and reload preserve unrelated records", async()=>{
  const path=await mkdtemp(join(tmpdir(),"jazz-group-layout-folder-"));
  const open=()=>createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();
  let server=await open();
  const boardId=randomUUID(),owner=randomUUID(),viewer=randomUUID();
  const targets=rows=>rows.map(({id,version})=>({entity_id:id,expected_version:version}));
  const read=id=>getCanvasEntity(server.db,boardId,viewer,id);
  const group=input=>groupCanvasEntities(server.db,boardId,owner,input);
  const arrange=input=>arrangeCanvasNotes(server.db,boardId,owner,input);
  try{
    await server.db.insert(app.boards,{title:"Grouped layer layout",ownerId:owner},{id:boardId}).wait({tier:"global"});
    await server.db.insert(app.boardMembers,{boardId,userId:viewer,role:"viewer"}).wait({tier:"global"});
    const folder=await createCanvasFolder(server.db,boardId,owner,{id:randomUUID(),title:"Services",x:0,y:0});
    const note=(title,x,y)=>createTypedCanvasNote(server.db,boardId,owner,{id:randomUUID(),title,markdown:title,note_type:"rectangle",parent_id:folder.id,x,y});
    const a=await note("Service A",0,0),b=await note("Service B",20,10),neighbor=await note("Unselected service",1600,900);
    const link=await createCanvasLink(server.db,boardId,owner,{id:randomUUID(),source_id:a.id,target_id:b.id});
    const group_id=randomUUID(),groupInput={entities:targets([a,b]),mode:"group",group_id,request_id:randomUUID()};
    const grouped=await group(groupInput);
    assert.deepEqual(await group(groupInput),{...grouped,replayed:true});
    const before=[await read(a.id),await read(b.id)];
    const fixed=[folder,neighbor,link];
    for(const row of before){assert.equal(row.payload.parentId,folder.id);assert.deepEqual(row.payload.style.groupIds,[group_id]);}
    const input={entities:targets(before),direction:"LR",request_id:randomUUID(),preview:false};
    const receiptCount=async()=>(await server.db.all(app.canvasBatchReceipts.where({boardId}))).length;
    const beforeCount=await receiptCount(),preview=await arrange({...input,preview:true});
    assert.equal(preview.preview,true);assert.equal(await receiptCount(),beforeCount);
    for(const row of [...before,...fixed])assert.deepEqual(await read(row.id),row);
    const receipt=await arrange(input);assert.deepEqual(receipt.bounds,preview.bounds);
    const boxes=receipt.entities.map(row=>row.bounds),[left,right]=boxes;
    assert.ok(left.x+left.w<=right.x||right.x+right.w<=left.x||left.y+left.h<=right.y||right.y+right.h<=left.y);
    const laidOut=await Promise.all(before.map(async old=>{
      const result=receipt.entities.find(row=>row.id===old.id),now=await read(old.id);
      assert.equal(now.version,old.version+1);
      assert.deepEqual(now.payload,{...old.payload,version:now.version,properties:{...old.payload.properties,nodePosition:{...old.payload.properties.nodePosition,position:result.position}}});
      return now;
    }));
    assert.deepEqual(await arrange(input),{...receipt,replayed:true});
    await assert.rejects(()=>arrange({...input,request_id:randomUUID()}),CanvasConflict);
    const remove={entities:targets(laidOut),mode:"ungroup",group_id,request_id:randomUUID()};
    const ungrouped=await group(remove),final=await Promise.all(laidOut.map(row=>read(row.id)));
    for(let i=0;i<final.length;i++)assert.deepEqual(final[i].payload,{...laidOut[i].payload,version:laidOut[i].version+1,style:{...laidOut[i].payload.style,groupIds:[]}});
    for(const row of fixed)assert.deepEqual(await read(row.id),row);
    assert.equal(await receiptCount(),3);
    await server.close();server=await open();
    assert.deepEqual(await group(remove),{...ungrouped,replayed:true});
    for(const row of [...final,...fixed])assert.deepEqual(await read(row.id),row);
    assert.equal(await receiptCount(),3);
  }finally{await server.close();await rm(path,{recursive:true,force:true});}
});
