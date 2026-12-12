import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID as uid} from "node:crypto";
import {mkdtemp,rm} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {createJazz,sqlite} from "jazz-tools/backend";
import {app} from "@patchboard/jazz-schema";
import privatePermissions from "@patchboard/jazz-schema/private.permissions.json" with {type:"json"};
import guestPermissions from "@patchboard/jazz-schema/jazz.permissions.json" with {type:"json"};
import {createCanvasEntity,updateCanvasEntity,deleteCanvasEntity,getCanvasEntity,CanvasConflict,CanvasInvalid,CanvasPermissionDenied} from "../src/canvas-entity-service.ts";
import {groupCanvasEntities} from "../src/canvas-group.ts";
import {patchCanvasMarkdown} from "../src/canvas-versioned-patch.ts";
import {restoreLatestNoteRevision,CanvasRevisionNotFound} from "../src/canvas-note-revisions.ts";
process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;
test("revision heads, snapshots and receipts are private to the server",()=>{
  for(const policy of [privatePermissions,guestPermissions])
    for(const table of ["canvasNoteRevisionHeads","canvasNoteRevisions","canvasNoteRestoreReceipts"])
      assert.deepEqual(policy.tables[table],{read:"false",insert:"false",update:"false",delete:"false"});
});
test("ordinary note revision history: CAS, successive restore, deletion, restart, replay, recreate and scope",async()=>{
  const path=await mkdtemp(join(tmpdir(),"dim0-note-revision-"));
  const open=()=>createJazz({app,permissions:privatePermissions,store:sqlite({path}),authenticate:()=>null}).ready();
  let server=await open();
  const boardId=uid(),actorId=uid(),viewer=uid(),outsider=uid(),foreignBoard=uid(),id=uid(),otherId=uid();
  const note=(id,boardId,body)=>({id,graphUid:boardId,type:"note",version:1,label:{markdown:"Label"},content:{markdown:body},style:{type:"rectangle"},properties:{}});
  const get=()=>getCanvasEntity(server.db,boardId,viewer,id);
  const restore=(expectedVersion,requestId=uid(),actor=actorId)=>restoreLatestNoteRevision(server.db,{boardId,actorId:actor,id,expectedVersion,requestId});
  const del=expectedVersion=>deleteCanvasEntity(server.db,{boardId,actorId,id,expectedVersion});
  try {
    await server.db.insert(app.boards,{title:"Revisions",ownerId:actorId},{id:boardId}).wait({tier:"global"});
    await server.db.insert(app.boards,{title:"Foreign",ownerId:outsider},{id:foreignBoard}).wait({tier:"global"});
    await server.db.insert(app.boardMembers,{boardId,userId:viewer,role:"viewer"}).wait({tier:"global"});
    const original=note(id,boardId,"A");
    await createCanvasEntity(server.db,{boardId,actorId,kind:"node",payload:original});
    const independent=await createCanvasEntity(server.db,{boardId,actorId,kind:"node",payload:note(otherId,boardId,"independent")});
    await assert.rejects(()=>restore(1),CanvasRevisionNotFound);
    await updateCanvasEntity(server.db,{boardId,actorId,id,expectedVersion:1,payload:{...original,content:{markdown:"B"}}});
    const patched=await patchCanvasMarkdown(server.db,{boardId,actorId,id,expectedVersion:2,requestId:uid(),patch:{content_markdown:"C"}});
    assert.equal(patched.version,3);
    await assert.rejects(()=>restore(3,uid(),viewer),CanvasPermissionDenied);
    await assert.rejects(()=>restore(3,uid(),outsider),CanvasPermissionDenied);
    const requestId=uid();
    const first=await restore(3,requestId);
    assert.equal(first.entity.version,4);assert.equal(first.entity.payload.content.markdown,"B");
    assert.deepEqual(await restore(3,requestId),{...first,replayed:true});
    await assert.rejects(()=>restore(3),CanvasConflict);
    const second=await restore(4);
    assert.equal(second.entity.version,5);assert.equal(second.entity.payload.content.markdown,"A");
    await del(5);assert.equal(await get(),null);
    await assert.rejects(()=>createCanvasEntity(server.db,{boardId:foreignBoard,actorId:outsider,kind:"node",payload:note(id,foreignBoard,"collision")}),CanvasPermissionDenied);
    await server.close();server=await open();
    const deletionRequest=uid();
    const recovered=await restore(6,deletionRequest);
    assert.equal(recovered.entity.version,7);assert.equal(recovered.entity.payload.content.markdown,"A");
    assert.equal(recovered.entity.updatedBy,actorId);assert.deepEqual(await get(),recovered.entity);
    assert.deepEqual(await restore(6,deletionRequest),{...recovered,replayed:true});
    assert.deepEqual(await getCanvasEntity(server.db,boardId,viewer,otherId),independent);
    await del(7);
    const recreated=await createCanvasEntity(server.db,{boardId,actorId,kind:"node",payload:note(id,boardId,"new incarnation")});
    assert.equal(recreated.version,9);
    await assert.rejects(()=>restore(9),CanvasRevisionNotFound);
    await assert.rejects(()=>restore(6,deletionRequest),CanvasConflict);
    const linkId=uid();
    await createCanvasEntity(server.db,{boardId,actorId,kind:"link",payload:{id:linkId,graphUid:boardId,type:"link",version:1,source:id,target:otherId,properties:{},style:{}}});
    await assert.rejects(()=>del(9),/ENTITY_HAS_LINKS/);
    await assert.rejects(()=>restore(9),CanvasRevisionNotFound);
    assert.equal((await get()).payload.content.markdown,"new incarnation");
  }finally{await server.close();await rm(path,{recursive:true,force:true});}
});

test("restore submit fence runs after current access and before replay or mutation submission",async()=>{
  const path=await mkdtemp(join(tmpdir(),"dim0-note-restore-fence-"));
  const server=await createJazz({app,permissions:privatePermissions,store:sqlite({path}),authenticate:()=>null}).ready();
  const boardId=uid(),actorId=uid(),id=uid();
  const payload={id,graphUid:boardId,type:"note",version:1,label:{markdown:"Label"},content:{markdown:"first"},style:{type:"rectangle"},properties:{}};
  try{
    await server.db.insert(app.boards,{title:"Fence",ownerId:actorId},{id:boardId}).wait({tier:"global"});
    await createCanvasEntity(server.db,{boardId,actorId,kind:"node",payload});
    await updateCanvasEntity(server.db,{boardId,actorId,id,expectedVersion:1,payload:{...payload,content:{markdown:"second"}}});
    await restoreLatestNoteRevision(server.db,{boardId,actorId,id,expectedVersion:2,requestId:"stable-replay"});
    let checks=0;
    await assert.rejects(()=>restoreLatestNoteRevision(server.db,{boardId,actorId,id,expectedVersion:2,requestId:"stable-replay"},
      {beforeWriteSubmit:()=>{if(++checks===2)throw new Error("ADMISSION_REVOKED_AT_SUBMIT");}}),/ADMISSION_REVOKED_AT_SUBMIT/);
    assert.equal(checks,2);
    assert.equal((await getCanvasEntity(server.db,boardId,actorId,id)).version,3);
    assert.equal((await getCanvasEntity(server.db,boardId,actorId,id)).payload.content.markdown,"first");
  }finally{await server.close();await rm(path,{recursive:true,force:true});}
});


for(const peerChange of ["none","body","ungroup"])test("deleted grouped note restoration with peer "+peerChange,async()=>{
  const path=await mkdtemp(join(tmpdir(),"dim0-grouped-revision-"));
  const server=await createJazz({app,permissions:privatePermissions,store:sqlite({path}),authenticate:()=>null}).ready();
  const db=server.db,boardId=uid(),actorId=uid(),viewer=uid(),id=uid(),peerId=uid(),groupId=uid();
  const note=(id,body)=>({id,graphUid:boardId,type:"note",version:1,label:{markdown:"Group member"},content:{markdown:body},style:{type:"rectangle",groupIds:[]},properties:{}});
  const snapshot=async()=>{
    const tables=[app.canvasEntities,app.canvasNoteRevisionHeads,app.canvasNoteRevisions,app.canvasNoteRestoreReceipts,app.canvasBatchReceipts];
    const rows=await Promise.all(tables.map(table=>db.all(table.where({boardId}))));
    return rows.map(items=>items.slice().sort((a,b)=>a.id.localeCompare(b.id)));
  };
  try{
    await db.insert(app.boards,{title:"Grouped restoration",ownerId:actorId},{id:boardId}).wait({tier:"global"});
    await db.insert(app.boardMembers,{boardId,userId:viewer,role:"viewer"}).wait({tier:"global"});
    const initial=note(id,"Original"),peer=note(peerId,"Peer");
    await createCanvasEntity(db,{boardId,actorId,kind:"node",payload:initial});
    await createCanvasEntity(db,{boardId,actorId,kind:"node",payload:peer});
    // Seed ordinary history, then transition into a group through the same
    // canonical update service; grouped history must not revive the old note.
    await updateCanvasEntity(db,{boardId,actorId,id,expectedVersion:1,payload:{...initial,content:{markdown:"Edited"}}});
    await groupCanvasEntities(db,boardId,actorId,{entities:[{entity_id:id,expected_version:2},{entity_id:peerId,expected_version:1}],mode:"group",group_id:groupId,request_id:uid()});
    const grouped=await getCanvasEntity(db,boardId,actorId,id),groupedPeer=await getCanvasEntity(db,boardId,actorId,peerId);
    assert.deepEqual(grouped.payload.style.groupIds,[groupId]);
    assert.deepEqual(groupedPeer.payload.style.groupIds,[groupId]);
    await deleteCanvasEntity(db,{boardId,actorId,id,expectedVersion:grouped.version});
    if(peerChange==="ungroup"){
      await groupCanvasEntities(db,boardId,actorId,{entities:[{entity_id:peerId,expected_version:groupedPeer.version}],mode:"ungroup",group_id:groupId,request_id:uid()});
    }
    if(peerChange!=="none"){
      const currentPeer=await getCanvasEntity(db,boardId,actorId,peerId);
      await updateCanvasEntity(db,{boardId,actorId,id:peerId,expectedVersion:currentPeer.version,payload:{...currentPeer.payload,content:{markdown:"Peer changed after deletion"}}});
    }
    const changedPeer=await getCanvasEntity(db,boardId,actorId,peerId);
    assert.deepEqual(changedPeer.payload.style.groupIds,peerChange==="ungroup"?[]:[groupId]);
    if(peerChange==="none")assert.deepEqual(changedPeer,groupedPeer);
    const before=await snapshot();
    const requestId=uid();
    const restore=()=>restoreLatestNoteRevision(db,{boardId,actorId,id,expectedVersion:grouped.version+1,requestId});
    await assert.rejects(()=>restoreLatestNoteRevision(db,{boardId,actorId:viewer,id,expectedVersion:grouped.version+1,requestId:uid()}),CanvasPermissionDenied);
    assert.deepEqual(await snapshot(),before);
    if(peerChange==="none"){
      const restored=await restore();assert.equal(restored.replayed,false);assert.equal(restored.entity.id,id);
      assert.equal(restored.entity.version,grouped.version+2);assert.equal(restored.entity.updatedBy,actorId);
      assert.deepEqual(restored.entity.payload,{...grouped.payload,version:grouped.version+2});
      assert.deepEqual(await getCanvasEntity(db,boardId,viewer,id),restored.entity);
      const after=await snapshot();assert.equal(after[3].length,before[3].length+1);
      assert.deepEqual(await restore(),{...restored,replayed:true});assert.deepEqual(await snapshot(),after);
      await assert.rejects(()=>restoreLatestNoteRevision(db,{boardId,actorId,id,expectedVersion:grouped.version+1,requestId:uid()}),CanvasConflict);
      assert.deepEqual(await snapshot(),after);
    }else{
      await assert.rejects(restore,CanvasRevisionNotFound);
      await assert.rejects(restore,CanvasRevisionNotFound);
      assert.deepEqual(await snapshot(),before);
      assert.equal(await getCanvasEntity(db,boardId,viewer,id),null);
    }
    assert.deepEqual(await getCanvasEntity(db,boardId,viewer,peerId),changedPeer);
  }finally{await server.close();await rm(path,{recursive:true,force:true});}
});

for(const changed of ["none","peer-edit","peer-delete","other-link","stale-link","wrong-link","peer-edit-revert"])test("explicit linked deletion and restore: "+changed,async()=>{
  const path=await mkdtemp(join(tmpdir(),"dim0-linked-revision-"));
  const open=()=>createJazz({app,permissions:privatePermissions,store:sqlite({path}),authenticate:()=>null}).ready();
  let server=await open();
  const boardId=uid(),actorId=uid(),viewer=uid(),editor=uid(),id=uid(),peerId=uid(),linkId=uid();
  const db=()=>server.db;
  const note=(id,body)=>({id,graphUid:boardId,type:"note",version:1,label:{markdown:body},content:{markdown:body},style:{type:"rectangle"},properties:{nodePosition:{type:"position",position:{x:12,y:34}},nodeSize:{type:"size",size:{width:320,height:180}}}});
  const payload={id:linkId,graphUid:boardId,type:"link",version:1,source:peerId,target:id,style:{pathStyle:"straight"},label:{markdown:"Original connector"},properties:{}};
  const get=entityId=>getCanvasEntity(db(),boardId,viewer,entityId);
  const snap=async()=>Promise.all([app.canvasEntities,app.canvasNoteRevisions,app.canvasNoteRevisionHeads,app.canvasNoteRestoreReceipts,app.canvasPatchReceipts,app.canvasBatchReceipts].map(async table=>(await db().all(table.where({boardId}))).sort((a,b)=>a.id.localeCompare(b.id))));
  const remove=(incidentLink,actor=actorId)=>deleteCanvasEntity(db(),{boardId,actorId:actor,id,expectedVersion:1,...(incidentLink?{incidentLink}:{})});
  const restore=(requestId,actor=actorId)=>restoreLatestNoteRevision(db(),{boardId,actorId:actor,id,expectedVersion:2,requestId});
  try{
    await db().insert(app.boards,{title:"Linked revision",ownerId:actorId},{id:boardId}).wait({tier:"global"});
    await db().insert(app.boardMembers,{boardId,userId:viewer,role:"viewer"}).wait({tier:"global"});
    await db().insert(app.boardMembers,{boardId,userId:editor,role:"editor"}).wait({tier:"global"});
    const original=await createCanvasEntity(db(),{boardId,actorId,kind:"node",payload:note(id,"Original note")});
    const peer=await createCanvasEntity(db(),{boardId,actorId,kind:"node",payload:note(peerId,"Peer")});
    const link=await createCanvasEntity(db(),{boardId,actorId,kind:"link",payload});
    const approval={entity_id:linkId,expected_version:1};
    const initial=await snap();
    await assert.rejects(()=>remove(),/ENTITY_HAS_LINKS/);
    await assert.rejects(()=>remove(approval,viewer),CanvasPermissionDenied);
    assert.deepEqual(await snap(),initial);
    if(changed==="other-link")await createCanvasEntity(db(),{boardId,actorId,kind:"link",payload:{...payload,id:uid()}});
    if(["other-link","stale-link","wrong-link"].includes(changed)){
      const before=await snap();
      await assert.rejects(()=>remove(changed==="stale-link"?{...approval,expected_version:2}:changed==="wrong-link"?{...approval,entity_id:uid()}:approval),CanvasConflict);
      assert.deepEqual(await snap(),before);return;
    }
    assert.deepEqual(await remove(approval),{id,deleted:true});
    assert.equal(await get(id),null);assert.equal(await get(linkId),null);assert.deepEqual(await get(peerId),peer);
    const hidden=await snap();
    assert.equal(hidden[0].filter(row=>row.deleted).length,2);
    // Retired edge ID cannot be stolen even by another valid link.
    await assert.rejects(()=>createCanvasEntity(db(),{boardId,actorId,kind:"link",payload:{...payload,source:peerId,target:peerId}}),CanvasConflict);
    assert.deepEqual(await snap(),hidden);
    if(changed==="peer-edit")await patchCanvasMarkdown(db(),{boardId,actorId,id:peerId,expectedVersion:1,requestId:uid(),patch:{content_markdown:"Competing endpoint edit"}});
    if(changed==="peer-edit-revert"){
      await patchCanvasMarkdown(db(),{boardId,actorId:editor,id:peerId,expectedVersion:1,requestId:uid(),patch:{content_markdown:"Independent Editor change"}});
      await patchCanvasMarkdown(db(),{boardId,actorId:editor,id:peerId,expectedVersion:2,requestId:uid(),patch:{content_markdown:"Peer"}});
      assert.deepEqual(await get(peerId),{...peer,version:3,updatedBy:editor,payload:{...peer.payload,version:3}});
    }
    if(changed==="peer-delete")await deleteCanvasEntity(db(),{boardId,actorId,id:peerId,expectedVersion:1});
    await server.close();server=await open();
    const before=await snap(),requestId=uid(),peerBefore=await get(peerId);
    await assert.rejects(()=>restore(requestId,viewer),CanvasPermissionDenied);assert.deepEqual(await snap(),before);
    if(changed!=="none"){
      await assert.rejects(()=>restore(requestId),CanvasConflict);
      await assert.rejects(()=>restore(requestId),CanvasConflict);
      assert.deepEqual(await snap(),before);
      assert.equal(await get(id),null);assert.equal(await get(linkId),null);
      assert.deepEqual(await get(peerId),peerBefore);
      if(changed==="peer-edit-revert"){
        assert.equal(peerBefore.version,3);assert.equal(peerBefore.updatedBy,editor);
        console.log("WAVE99_STALE_REVERTED_PEER_PASS",JSON.stringify({peerVersion:3,deletedNoteUnchanged:true,connectorUnchanged:true,revisionAndReceiptInventoryUnchanged:true}));
      }
    }else{
      const restored=await restore(requestId);
      assert.deepEqual(restored.entity,{...original,payload:{...original.payload,version:3},version:3});
      assert.deepEqual(await get(id),restored.entity);
      assert.deepEqual(await get(linkId),{...link,payload:{...link.payload,version:3},version:3});
      assert.deepEqual(await get(peerId),peer);
      const committed=await snap();
      assert.deepEqual(await restore(requestId),{...restored,replayed:true});
      await assert.rejects(()=>restore(uid()),CanvasConflict);
      assert.deepEqual(await snap(),committed);
    }
  }finally{await server.close();await rm(path,{recursive:true,force:true});}
});

// Exactly two explicitly approved fully attached root connectors, with
// distinct ordinary surviving endpoints. The legacy one-link path remains.
for(const scenario of ["none","stale-second","duplicate","missing","wrong-second","peer-edit","peer-delete","third-link"])test("two-connector linked revision: "+scenario,async()=>{
  const path=await mkdtemp(join(tmpdir(),"dim0-two-link-revision-"));
  const open=()=>createJazz({app,permissions:privatePermissions,store:sqlite({path}),authenticate:()=>null}).ready();
  let server=await open();
  const boardId=uid(),actorId=uid(),viewer=uid(),id=uid(),a=uid(),b=uid(),l1=uid(),l2=uid();
  const db=()=>server.db;
  const note=(id,body)=>({id,graphUid:boardId,type:"note",version:1,label:{markdown:body},content:{markdown:body},style:{type:"rectangle"},properties:{nodePosition:{type:"position",position:{x:12,y:34}},nodeSize:{type:"size",size:{width:320,height:180}}}});
  const link=(id,source,target)=>({id,graphUid:boardId,type:"link",version:1,source,target,style:{pathStyle:"straight"},label:{markdown:id},properties:{}});
  const get=entityId=>getCanvasEntity(db(),boardId,viewer,entityId);
  const snap=async()=>Promise.all([app.canvasEntities,app.canvasNoteRevisions,app.canvasNoteRevisionHeads,app.canvasNoteRestoreReceipts,app.canvasBatchReceipts].map(async table=>(await db().all(table.where({boardId}))).sort((a,b)=>a.id.localeCompare(b.id))));
  const approvals=[{entity_id:l2,expected_version:1},{entity_id:l1,expected_version:1}];
  const remove=(incidentLinks,actor=actorId)=>deleteCanvasEntity(db(),{boardId,actorId:actor,id,expectedVersion:1,incidentLinks});
  const restore=(requestId,actor=actorId)=>restoreLatestNoteRevision(db(),{boardId,actorId:actor,id,expectedVersion:2,requestId});
  try{
    await db().insert(app.boards,{title:"Two connectors",ownerId:actorId},{id:boardId}).wait({tier:"global"});
    await db().insert(app.boardMembers,{boardId,userId:viewer,role:"viewer"}).wait({tier:"global"});
    const original=await createCanvasEntity(db(),{boardId,actorId,kind:"node",payload:note(id,"Original")});
    const peerA=await createCanvasEntity(db(),{boardId,actorId,kind:"node",payload:note(a,"A")});
    const peerB=await createCanvasEntity(db(),{boardId,actorId,kind:"node",payload:note(b,"B")});
    const first=await createCanvasEntity(db(),{boardId,actorId,kind:"link",payload:link(l1,id,a)});
    const second=await createCanvasEntity(db(),{boardId,actorId,kind:"link",payload:link(l2,b,id)});
    const initial=await snap();
    await assert.rejects(()=>deleteCanvasEntity(db(),{boardId,actorId,id,expectedVersion:1}),/ENTITY_HAS_LINKS/);
    await assert.rejects(()=>remove(approvals,viewer),CanvasPermissionDenied);
    await assert.rejects(()=>deleteCanvasEntity(db(),{boardId,actorId,id,expectedVersion:1,incidentLink:approvals[0],incidentLinks:approvals}),/Invalid incident connector approval/);
    assert.deepEqual(await snap(),initial);
    if(scenario==="third-link")await createCanvasEntity(db(),{boardId,actorId,kind:"link",payload:link(uid(),id,a)});
    if(["stale-second","duplicate","missing","wrong-second","third-link"].includes(scenario)){
      const before=await snap(),bad=scenario==="stale-second"?[approvals[0],{...approvals[1],expected_version:2}]:scenario==="duplicate"?[approvals[0],approvals[0]]:scenario==="missing"?[approvals[0]]:scenario==="wrong-second"?[approvals[0],{entity_id:uid(),expected_version:1}]:approvals;
      await assert.rejects(()=>remove(bad),scenario==="duplicate"||scenario==="missing"?/Invalid incident connector approval/:CanvasConflict);
      assert.deepEqual(await snap(),before);return;
    }
    assert.deepEqual(await remove(approvals),{id,deleted:true});
    for(const entityId of [id,l1,l2])assert.equal(await get(entityId),null);
    assert.deepEqual(await get(a),peerA);assert.deepEqual(await get(b),peerB);
    const hidden=await snap();assert.equal(hidden[0].filter(row=>row.deleted).length,3);
    const envelope=hidden[1].find(row=>row.snapshot.kind==="linked-deletion-v2")?.snapshot;
    assert.ok(envelope);assert.deepEqual(envelope.links.map(entry=>entry.link.id),[l1,l2].sort((a,b)=>a.localeCompare(b)));
    if(scenario==="peer-edit")await patchCanvasMarkdown(db(),{boardId,actorId,id:b,expectedVersion:1,requestId:uid(),patch:{content_markdown:"Competing endpoint edit"}});
    if(scenario==="peer-delete")await deleteCanvasEntity(db(),{boardId,actorId,id:b,expectedVersion:1});
    await server.close();server=await open();
    const before=await snap(),requestId=uid();
    await assert.rejects(()=>restore(requestId,viewer),CanvasPermissionDenied);assert.deepEqual(await snap(),before);
    if(scenario!=="none"){
      await assert.rejects(()=>restore(requestId),CanvasConflict);
      assert.deepEqual(await snap(),before);
      for(const entityId of [id,l1,l2])assert.equal(await get(entityId),null);
      return;
    }
    const restored=await restore(requestId);
    assert.deepEqual(restored.entity,{...original,payload:{...original.payload,version:3},version:3});
    assert.deepEqual(await get(id),restored.entity);
    for(const value of [first,second])assert.deepEqual(await get(value.id),{...value,payload:{...value.payload,version:3},version:3});
    assert.deepEqual(await get(a),peerA);assert.deepEqual(await get(b),peerB);
    const committed=await snap();assert.deepEqual(await restore(requestId),{...restored,replayed:true});
    assert.deepEqual(await snap(),committed);
    await assert.rejects(()=>restore(uid()),CanvasConflict);assert.deepEqual(await snap(),committed);
  }finally{await server.close();await rm(path,{recursive:true,force:true})}
});

test("empty root folder deletion: same-ID restore, replay, nonempty guard and recreation",async()=>{
  const path=await mkdtemp(join(tmpdir(),"dim0-empty-folder-revision-"));
  const open=()=>createJazz({app,permissions:privatePermissions,store:sqlite({path}),authenticate:()=>null}).ready();
  let server=await open();
  const boardId=uid(),actorId=uid(),viewer=uid(),id=uid(),childId=uid(),peerId=uid();
  const folder={id,graphUid:boardId,type:"note",version:1,label:{markdown:"Saved folder"},style:{type:"folder",groupIds:[]},properties:{nodePosition:{type:"position",position:{x:12,y:34}},nodeSize:{type:"size",size:{width:170,height:180}}}};
  const note=(id,extra={})=>({id,graphUid:boardId,type:"note",version:1,label:{markdown:"Note"},content:{markdown:"Body"},style:{type:"rectangle"},properties:{},...extra});
  const create=(payload)=>createCanvasEntity(server.db,{boardId,actorId,kind:"node",payload});
  const get=id=>getCanvasEntity(server.db,boardId,viewer,id);
  const remove=(id,expectedVersion)=>deleteCanvasEntity(server.db,{boardId,actorId,id,expectedVersion});
  const restore=(expectedVersion,requestId=uid(),actor=actorId)=>restoreLatestNoteRevision(server.db,{boardId,actorId:actor,id,expectedVersion,requestId});
  const snap=async()=>Promise.all([app.canvasEntities,app.canvasNoteRevisionHeads,app.canvasNoteRevisions,app.canvasNoteRestoreReceipts].map(async table=>(await server.db.all(table.where({boardId}))).sort((a,b)=>a.id.localeCompare(b.id))));
  try{
    await server.db.insert(app.boards,{title:"Empty folder revision",ownerId:actorId},{id:boardId}).wait({tier:"global"});
    await server.db.insert(app.boardMembers,{boardId,userId:viewer,role:"viewer"}).wait({tier:"global"});
    const original=await create(folder),peer=await create(note(peerId));
    await assert.rejects(()=>restore(1),CanvasRevisionNotFound);
    await create(note(childId,{parentId:id}));
    const full=await snap();await assert.rejects(()=>remove(id,1),/FOLDER_NOT_EMPTY/);assert.deepEqual(await snap(),full);
    await remove(childId,1);
    await remove(id,1);assert.equal(await get(id),null);
    const tombstone=await server.db.one(app.canvasEntities.where({id}));
    assert.equal(tombstone?.deleted,true);assert.equal(tombstone.version,2);assert.deepEqual(tombstone.payload,original.payload);
    const head=await server.db.one(app.canvasNoteRevisionHeads.where({id}));assert.equal(head.deleted,true);assert.equal(head.lastVersion,2);
    const deleted=await snap();
    await assert.rejects(()=>restore(1),CanvasConflict);
    await assert.rejects(()=>restore(2,uid(),viewer),CanvasPermissionDenied);
    assert.deepEqual(await snap(),deleted);
    await server.close();server=await open();
    const requestId=uid(),revived=await restore(2,requestId);
    assert.equal(revived.replayed,false);assert.equal(revived.entity.id,id);assert.equal(revived.entity.version,3);
    assert.deepEqual(revived.entity.payload,{...original.payload,version:3});
    assert.equal(revived.entity.updatedBy,actorId);assert.deepEqual(await get(id),revived.entity);assert.deepEqual(await get(peerId),peer);
    const restored=await snap();
    assert.deepEqual(await restore(2,requestId),{...revived,replayed:true});
    await assert.rejects(()=>restore(2),CanvasConflict);
    assert.deepEqual(await snap(),restored);
    await remove(id,3);
    const recreated=await create({...folder,label:{markdown:"New incarnation"}});
    assert.equal(recreated.version,5);
    await assert.rejects(()=>restore(5),CanvasRevisionNotFound);
    await assert.rejects(()=>restore(2,requestId),CanvasConflict);
    assert.deepEqual(await get(id),recreated);
  }finally{await server.close();await rm(path,{recursive:true,force:true})}
});

test("empty root folder restore refuses dangling references and a full folder layer atomically",async()=>{
  const path=await mkdtemp(join(tmpdir(),"dim0-folder-revision-conflict-"));
  const server=await createJazz({app,permissions:privatePermissions,store:sqlite({path}),authenticate:()=>null}).ready();
  const boardId=uid(),actorId=uid(),id=uid(),foreignId=uid();
  const folder=id=>({id,graphUid:boardId,type:"note",version:1,label:{markdown:"Folder"},style:{type:"folder"},properties:{}});
  const create=payload=>createCanvasEntity(server.db,{boardId,actorId,kind:"node",payload});
  const restore=()=>restoreLatestNoteRevision(server.db,{boardId,actorId,id,expectedVersion:2,requestId:uid()});
  const snap=async()=>Promise.all([app.canvasEntities,app.canvasNoteRevisionHeads,app.canvasNoteRevisions,app.canvasNoteRestoreReceipts].map(async table=>(await server.db.all(table.where({boardId}))).sort((a,b)=>a.id.localeCompare(b.id))));
  try{
    await server.db.insert(app.boards,{title:"Folder conflicts",ownerId:actorId},{id:boardId}).wait({tier:"global"});
    await create(folder(id));
    await deleteCanvasEntity(server.db,{boardId,actorId,id,expectedVersion:1});
    // Seed a test-only inconsistent surviving reference directly. Normal
    // placement and link APIs refuse a reference to a deleted folder.
    for(const [kind,extra] of [["node",{parentId:id.replaceAll("-","")}],["link",{source:id,target:""}]]){
      const refId=uid(),payload={id:refId,graphUid:boardId,type:kind==="link"?"link":"note",version:1,style:{type:"rectangle"},properties:{},...extra};
      await server.db.insert(app.canvasEntities,{boardId,kind,payload,version:1,updatedBy:actorId},{id:refId}).wait({tier:"global"});
      const before=await snap();await assert.rejects(restore,CanvasConflict);assert.deepEqual(await snap(),before);
      await server.db.delete(app.canvasEntities,refId).wait({tier:"global"});
    }
    await server.db.insert(app.boards,{title:"Foreign",ownerId:actorId},{id:foreignId}).wait({tier:"global"});
    await assert.rejects(()=>createCanvasEntity(server.db,{boardId:foreignId,actorId,kind:"node",payload:{...folder(id),graphUid:foreignId}}),CanvasPermissionDenied);
    const ids=Array.from({length:10},()=>uid());
    for(const other of ids)await create(folder(other));
    const full=await snap();await assert.rejects(restore,/Maximum folders per layer reached/);assert.deepEqual(await snap(),full);
    await deleteCanvasEntity(server.db,{boardId,actorId,id:ids[0],expectedVersion:1});
    const result=await restore();assert.equal(result.entity.id,id);assert.equal(result.entity.version,3);
    assert.equal((await server.db.all(app.canvasEntities.where({boardId,deleted:false}))).length,10);
  }finally{await server.close();await rm(path,{recursive:true,force:true})}
});

// Wave 73: same service and real disposable store; no external client or account.
for(const scenario of ["restart","parent-edited","parent-recreated","full-layer"])test("empty nested folder restore: "+scenario,async()=>{
  const path=await mkdtemp(join(tmpdir(),"dim0-nested-folder-revision-"));
  const open=()=>createJazz({app,permissions:privatePermissions,store:sqlite({path}),authenticate:()=>null}).ready();
  let server=await open();
  const boardId=uid(),actorId=uid(),viewer=uid(),parentId=uid(),id=uid(),childId=uid(),peerId=uid();
  const folder=(key,extra={})=>({id:key,graphUid:boardId,type:"note",version:1,label:{markdown:"Saved folder"},style:{type:"folder",groupIds:[]},properties:{nodePosition:{type:"position",position:{x:12,y:34}},nodeSize:{type:"size",size:{width:170,height:180}}},...extra});
  const create=payload=>createCanvasEntity(server.db,{boardId,actorId,kind:"node",payload});
  const get=key=>getCanvasEntity(server.db,boardId,viewer,key);
  const remove=(key,expectedVersion)=>deleteCanvasEntity(server.db,{boardId,actorId,id:key,expectedVersion});
  const restore=(expectedVersion=2,requestId=uid(),actor=actorId)=>restoreLatestNoteRevision(server.db,{boardId,actorId:actor,id,expectedVersion,requestId});
  const snap=async()=>Promise.all([app.canvasEntities,app.canvasNoteRevisionHeads,app.canvasNoteRevisions,app.canvasNoteRestoreReceipts].map(async table=>(await server.db.all(table.where({boardId}))).sort((a,b)=>a.id.localeCompare(b.id))));
  try{
    await server.db.insert(app.boards,{title:"Nested folder revisions",ownerId:actorId},{id:boardId}).wait({tier:"global"});
    await server.db.insert(app.boardMembers,{boardId,userId:viewer,role:"viewer"}).wait({tier:"global"});
    const parent=await create(folder(parentId)),peer=await create(folder(peerId));
    const original=await create(folder(id,{parentId}));
    await create({...folder(childId,{parentId:id}),style:{type:"rectangle"}});
    const beforeDelete=await snap();
    await assert.rejects(()=>remove(id,1),/FOLDER_NOT_EMPTY/);assert.deepEqual(await snap(),beforeDelete);
    await remove(childId,1);
    await remove(id,1);assert.equal(await get(id),null);assert.deepEqual(await get(parentId),parent);
    const anchor=await server.db.one(app.canvasNoteRevisionHeads.where({id:parentId}));
    assert.equal(anchor?.lastVersion,1);assert.equal(anchor.deleted,false);
    const tomb=await server.db.one(app.canvasEntities.where({id}));assert.equal(tomb?.deleted,true);assert.equal(tomb.version,2);
    assert.deepEqual(tomb.payload,original.payload);
    const revisions=await server.db.all(app.canvasNoteRevisions.where({boardId,entityId:id}));
    assert.equal(revisions.length,1);assert.equal(revisions[0].snapshot.kind,"empty-nested-folder-deletion-v1");
    assert.equal(revisions[0].snapshot.parent.id,parentId);
    if(scenario==="parent-edited"){
      await updateCanvasEntity(server.db,{boardId,actorId,id:parentId,expectedVersion:1,payload:{...parent.payload,label:{markdown:"Changed parent"}}});
      const before=await snap();await assert.rejects(()=>restore(),CanvasConflict);assert.deepEqual(await snap(),before);
    }else if(scenario==="parent-recreated"){
      await remove(parentId,1);
      const recreated=await create(folder(parentId));assert.equal(recreated.version,3);
      const before=await snap();await assert.rejects(()=>restore(),CanvasConflict);assert.deepEqual(await snap(),before);
    }else if(scenario==="full-layer"){
      for(let i=0;i<10;i++)await create(folder(uid(),{parentId}));
      const before=await snap();await assert.rejects(()=>restore(),/Maximum folders per layer reached/);assert.deepEqual(await snap(),before);
    }else{
      const before=await snap();await assert.rejects(()=>restore(1),CanvasConflict);
      await assert.rejects(()=>restore(2,uid(),viewer),CanvasPermissionDenied);assert.deepEqual(await snap(),before);
      await server.close();server=await open();
      const requestId=uid(),result=await restore(2,requestId);
      assert.equal(result.replayed,false);assert.equal(result.entity.id,id);assert.equal(result.entity.version,3);
      assert.equal(result.entity.updatedBy,actorId);assert.deepEqual(result.entity.payload,{...original.payload,version:3});
      assert.deepEqual(await get(id),result.entity);assert.deepEqual(await get(parentId),parent);
      const restored=await snap();
      assert.deepEqual(await restore(2,requestId),{...result,replayed:true});
      await assert.rejects(()=>restore(),CanvasConflict);assert.deepEqual(await snap(),restored);
    }
    assert.deepEqual(await get(peerId),peer);
  }finally{await server.close();await rm(path,{recursive:true,force:true})}
});

for(const scenario of ["success","missing","duplicate","stale-third","wrong-third","shared-peer","fourth-link","third-peer-edit","third-peer-delete","third-tombstone-change"])test("Wave105 three-connector linked revision: "+scenario,async()=>{
  const path=await mkdtemp(join(tmpdir(),"wave105-three-link-revision-"));
  const open=()=>createJazz({app,permissions:privatePermissions,store:sqlite({path}),authenticate:()=>null}).ready();
  let server=await open();
  const boardId=uid(),actorId=uid(),viewer=uid(),id=uid();
  const peerIds=[uid(),uid(),uid()],linkIds=[uid(),uid(),uid()];
  const db=()=>server.db;
  const note=(id,body)=>({id,graphUid:boardId,type:"note",version:1,label:{markdown:body,color:"#abcdef"},content:{markdown:body},style:{type:"rectangle"},properties:{nodePosition:{type:"position",position:{x:12,y:34}},nodeSize:{type:"size",size:{width:320,height:180}}}});
  const link=(id,source,target)=>({id,graphUid:boardId,type:"link",version:1,source,target,style:{pathStyle:"straight"},label:{markdown:id},properties:{}});
  const get=entityId=>getCanvasEntity(db(),boardId,viewer,entityId);
  const snap=async()=>Promise.all([app.canvasEntities,app.canvasNoteRevisions,app.canvasNoteRevisionHeads,app.canvasNoteRestoreReceipts,app.canvasBatchReceipts,app.canvasPatchReceipts].map(async table=>(await db().all(table.where({boardId}))).sort((a,b)=>a.id.localeCompare(b.id))));
  const approvals=[2,0,1].map(i=>({entity_id:linkIds[i],expected_version:1}));
  const remove=(incidentLinks,actor=actorId)=>deleteCanvasEntity(db(),{boardId,actorId:actor,id,expectedVersion:1,incidentLinks});
  const restore=(requestId,actor=actorId)=>restoreLatestNoteRevision(db(),{boardId,actorId:actor,id,expectedVersion:2,requestId});
  try{
    await db().insert(app.boards,{title:"Three connectors",ownerId:actorId},{id:boardId}).wait({tier:"global"});
    await db().insert(app.boardMembers,{boardId,userId:viewer,role:"viewer"}).wait({tier:"global"});
    const original=await createCanvasEntity(db(),{boardId,actorId,kind:"node",payload:note(id,"Original")});
    const peers=[],links=[];
    for(const [i,pid] of peerIds.entries())peers.push(await createCanvasEntity(db(),{boardId,actorId,kind:"node",payload:note(pid,"Peer "+i)}));
    for(const [i,lid] of linkIds.entries()){
      const peer=scenario==="shared-peer"&&i===2?peerIds[0]:peerIds[i];
      links.push(await createCanvasEntity(db(),{boardId,actorId,kind:"link",payload:i===1?link(lid,peer,id):link(lid,id,peer)}));
    }
    const initial=await snap();
    await assert.rejects(()=>deleteCanvasEntity(db(),{boardId,actorId,id,expectedVersion:1}),/ENTITY_HAS_LINKS/);
    await assert.rejects(()=>remove(approvals,viewer),CanvasPermissionDenied);
    await assert.rejects(()=>deleteCanvasEntity(db(),{boardId,actorId,id,expectedVersion:1,incidentLink:approvals[0],incidentLinks:approvals}),/Invalid incident connector approval/);
    assert.deepEqual(await snap(),initial);
    if(scenario==="fourth-link")await createCanvasEntity(db(),{boardId,actorId,kind:"link",payload:link(uid(),id,peerIds[0])});
    if(["missing","duplicate","stale-third","wrong-third","shared-peer","fourth-link"].includes(scenario)){
      const before=await snap(),bad=scenario==="missing"?approvals.slice(1):scenario==="duplicate"?[approvals[0],approvals[0],approvals[1]]:
        scenario==="stale-third"?[{...approvals[0],expected_version:2},...approvals.slice(1)]:
        scenario==="wrong-third"?[{entity_id:uid(),expected_version:1},...approvals.slice(1)]:approvals;
      await assert.rejects(()=>remove(bad),scenario==="duplicate"?/Invalid incident connector approval/:scenario==="shared-peer"?CanvasInvalid:CanvasConflict);
      assert.deepEqual(await snap(),before);assert.equal(before[3].length,0);return;
    }
    assert.deepEqual(await remove(approvals),{id,deleted:true});
    for(const entityId of [id,...linkIds])assert.equal(await get(entityId),null);
    for(const peer of peers)assert.deepEqual(await get(peer.id),peer);
    const hidden=await snap();assert.equal(hidden[0].filter(row=>row.deleted).length,4);
    const envelope=hidden[1].find(row=>row.snapshot.kind==="linked-deletion-v2")?.snapshot;
    assert.ok(envelope);assert.equal(envelope.links.length,3);
    assert.deepEqual(envelope.links.map(entry=>entry.link.id),[...linkIds].sort((a,b)=>a.localeCompare(b)));
    assert.deepEqual(envelope.links.map(entry=>entry.peer.id).sort(),[...peerIds].sort());
    if(scenario==="third-peer-edit")await patchCanvasMarkdown(db(),{boardId,actorId,id:peerIds[2],expectedVersion:1,requestId:uid(),patch:{content_markdown:"Competing third endpoint edit"}});
    if(scenario==="third-peer-delete")await deleteCanvasEntity(db(),{boardId,actorId,id:peerIds[2],expectedVersion:1});
    if(scenario==="third-tombstone-change"){
      // Disposable direct storage fixture: normal APIs cannot mutate a hidden
      // connector. Change only its retained row version to exercise the guard.
      const last=envelope.links.at(-1).link.id;
      const tombstone=hidden[0].find(row=>row.id===last);
      assert.ok(tombstone?.deleted);
      await db().update(app.canvasEntities,last,{version:tombstone.version+1}).wait({tier:"global"});
    }
    await server.close();server=await open();
    const before=await snap(),requestId=uid();
    await assert.rejects(()=>restore(requestId,viewer),CanvasPermissionDenied);assert.deepEqual(await snap(),before);
    if(scenario!=="success"){
      await assert.rejects(()=>restore(requestId),CanvasConflict);
      await assert.rejects(()=>restore(requestId),CanvasConflict);
      assert.deepEqual(await snap(),before);assert.equal(before[3].length,0);
      for(const entityId of [id,...linkIds])assert.equal(await get(entityId),null);
      console.log("WAVE105_THREE_LINK_STALE_PASS",scenario,JSON.stringify({partialWrites:0,restoreReceipts:before[3].length}));return;
    }
    const restored=await restore(requestId);
    assert.deepEqual(restored.entity,{...original,payload:{...original.payload,version:3},version:3});
    assert.deepEqual(await get(id),restored.entity);
    for(const value of links)assert.deepEqual(await get(value.id),{...value,payload:{...value.payload,version:3},version:3});
    for(const peer of peers)assert.deepEqual(await get(peer.id),peer);
    const committed=await snap();assert.equal(committed[3].length,1);
    await server.close();server=await open();
    assert.deepEqual(await restore(requestId),{...restored,replayed:true});
    assert.deepEqual(await snap(),committed);
    await assert.rejects(()=>restore(uid()),CanvasConflict);assert.deepEqual(await snap(),committed);
    console.log("WAVE105_THREE_LINK_RESTORE_PASS",JSON.stringify({noteVersion:3,linkVersions:[3,3,3],peerVersions:[1,1,1],restoreReceipts:1,exactReplay:true}));
  }finally{await server.close();await rm(path,{recursive:true,force:true})}
});

test("child note restore guards the original root folder across deletion and restart", {timeout:90000}, async()=>{
  const root=await mkdtemp(join(tmpdir(),"dim0-child-note-restore-"));
  const origin="https://child-note-restore.localhost";
  process.env.PATCHBOARD_PRIVATE_ROOT=join(root,"auth");
  process.env.PATCHBOARD_PRIVATE_ORIGIN=origin;
  process.env.PATCHBOARD_PRIVATE_DIM0_ONLY="1";
  process.env.PATCHBOARD_ACCOUNT_DELETION_DRAIN_ENABLED="1";
  const {auth}=await import("../src/private-auth/auth.ts");
  const {privateAuthDatabase,closePrivateAuthDatabase}=await import("../src/private-auth/db.ts");
  const {rememberJazzMemberIdentity}=await import("../src/private-auth/member-directory.ts");
  const {privateBoardRequest}=await import("../src/private-board-routes.ts");
  const {getMigrations}=await import("better-auth/db/migration");
  const {makeSignature}=await import("better-auth/crypto");
  const ctx=await auth.$context;
  await (await getMigrations(auth.options)).runMigrations();
  const open=()=>createJazz({app,permissions:privatePermissions,store:sqlite({path:join(root,"jazz")}),authenticate:()=>null}).ready();
  let server=await open();
  const boardId=uid(),owner=uid(),viewer=uid(),parentId=uid(),id=uid();
  const sessions=new Map();
  try{
    for(const actor of [owner,viewer]){
      const subject=uid();
      await ctx.internalAdapter.createUser({id:subject,name:"Disposable",email:undefined,emailVerified:false},{method:"passkey"});
      const session=await ctx.internalAdapter.createSession(subject);
      const cookie=ctx.authCookies.sessionToken.name+"="+session.token+"."+await makeSignature(session.token,ctx.secret);
      const headers=new Headers({cookie,origin,"content-type":"application/json","x-expected-account-id":actor});
      rememberJazzMemberIdentity(privateAuthDatabase(),actor,subject);
      sessions.set(actor,{subject,headers});
    }
    const call=async(actor,route,body)=>{
      const {subject,headers}=sessions.get(actor);
      const req=new Request(origin+"/patchboard-private/api/canvas/"+route,
        body?{method:"POST",headers,body:JSON.stringify({board_id:boardId,...body})}:{headers});
      const response=await privateBoardRequest(req,server.db,async current=>{assert.equal(current,subject);return actor;});
      return {status:response.status,body:await response.json()};
    };
    const read=async key=>{
      const result=await call(viewer,"entity?board_id="+boardId+"&entity_id="+key);
      assert.equal(result.status,200);
      return result.body;
    };
    const remove=(key,version)=>call(owner,"delete",{entity_id:key,expected_version:version});
    const create=payload=>createCanvasEntity(server.db,{boardId,actorId:owner,kind:"node",payload});
    const snapshot=async()=>Promise.all([app.canvasEntities,app.canvasNoteRevisionHeads,app.canvasNoteRevisions,app.canvasNoteRestoreReceipts]
      .map(async table=>(await server.db.all(table.where({boardId}))).sort((a,b)=>a.id.localeCompare(b.id))));
    await server.db.insert(app.boards,{title:"Child note restore",ownerId:owner},{id:boardId}).wait({tier:"global"});
    await server.db.insert(app.boardMembers,{boardId,userId:viewer,role:"viewer"}).wait({tier:"global"});
    const folder={id:parentId,graphUid:boardId,type:"note",version:1,label:{markdown:"Folder"},style:{type:"folder"},properties:{}};
    const parent=await create(folder);
    const child=await create({id,parentId,graphUid:boardId,type:"note",version:1,style:{type:"rectangle"},
      label:{markdown:"Child"},content:{markdown:"Saved body"},properties:{nodePosition:{type:"position",position:{x:1,y:2}}}});
    const populated=await snapshot();
    assert.deepEqual(await remove(parentId,1),{status:409,body:{error:"FOLDER_NOT_EMPTY"}});
    assert.deepEqual(await snapshot(),populated);
    assert.equal((await remove(id,1)).status,200);
    // A rename advances the public version, not the folder's incarnation.
    const renamedPayload={...parent.payload,label:{markdown:"Renamed"}};
    const renamed=await call(owner,"update",{entity_id:parentId,expected_version:1,payload:renamedPayload});
    assert.equal(renamed.status,200);
    assert.equal(renamed.body.version,2);
    const request={entity_id:id,expected_version:2,request_id:uid()};
    const hidden=await snapshot();
    assert.equal((await call(viewer,"restore-latest",request)).status,403);
    assert.deepEqual(await snapshot(),hidden);
    const restored=await call(owner,"restore-latest",request);
    assert.equal(restored.status,200);
    assert.deepEqual(restored.body,{entity:{...child,version:3,payload:{...child.payload,version:3}},replayed:false});
    const committed=await snapshot();
    assert.equal(committed[3].length,1);
    await server.close();server=await open();
    assert.deepEqual(await read(id),restored.body.entity);
    assert.deepEqual(await read(parentId),renamed.body);
    assert.deepEqual(await call(owner,"restore-latest",request),{status:200,body:{...restored.body,replayed:true}});
    assert.deepEqual(await snapshot(),committed);

    // Reusing the ID and the same folder data is not the original incarnation.
    assert.equal((await remove(id,3)).status,200);
    assert.equal((await remove(parentId,2)).status,200);
    const replacement=await create(renamedPayload);
    assert.equal(replacement.version,4);
    await server.close();server=await open();
    const before=await snapshot();
    const stale={entity_id:id,expected_version:4,request_id:uid()};
    assert.deepEqual(await call(owner,"restore-latest",stale),{status:409,body:{error:"Canvas version conflict"}});
    assert.deepEqual(await snapshot(),before);
    assert.equal(await read(id),null);
    assert.deepEqual(await read(parentId),replacement);

    // Folders excluded from retention after a state change still fence ID reuse.
    const second=uid();
    await create({...child.payload,id:second});
    assert.equal((await remove(second,1)).status,200);
    assert.equal((await call(owner,"update",{entity_id:parentId,expected_version:4,
      payload:{...replacement.payload,label:{markdown:"blob:temporary"}}})).status,200);
    assert.equal((await remove(parentId,5)).status,200);
    const latest=await create(renamedPayload);
    assert.equal(latest.version,7);
    const final=await snapshot();
    assert.equal((await call(owner,"restore-latest",{entity_id:second,expected_version:2,request_id:uid()})).status,409);
    assert.deepEqual(await snapshot(),final);
    assert.equal(await read(second),null);
    assert.deepEqual(await read(parentId),latest);
  }finally{await server.close();closePrivateAuthDatabase();await rm(root,{recursive:true,force:true});}
});
