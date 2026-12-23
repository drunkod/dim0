import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createJazz,sqlite} from "jazz-tools/backend";
import {app} from "@patchboard/jazz-schema";
import privatePermissions from "@patchboard/jazz-schema/private.permissions.json" with {type:"json"};
import {CanvasInvalid,CanvasPermissionDenied,CanvasConflict,updateCanvasEntity,deleteCanvasEntity,createCanvasEntity,listCanvasEntities,getCanvasEntity,canvasBoardRole} from "../src/canvas-entity-service.ts";
import {patchCanvasMarkdown,patchCommunityScheduleEvent,CanvasPatchRequestConflict,canvasFieldPatchSchema} from "../src/canvas-versioned-patch.ts";
import {parseScheduleSupplementCommand,scheduleSupplementOperationIdentity} from "../src/community-view/schedule-supplement-command.ts";
import {restoreLatestNoteRevision} from "../src/canvas-note-revisions.ts";

process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;
test("isolated Jazz: scoped schedule save, receipt, old whole update, delete and restore",async()=>{
  const path=await mkdtemp(join(tmpdir(),"dim0-private-schedule-"));
  const server=await createJazz({app,permissions:privatePermissions,store:sqlite({path}),authenticate:()=>null}).ready();
  try{
    const db=server.db,boardId=randomUUID(),actorId=randomUUID(),viewer=randomUUID(),editor=randomUUID(),outsider=randomUUID(),editorGrant=randomUUID(),configId=randomUUID(),frameId=randomUUID(),id=randomUUID(),hiddenId=randomUUID();
    await db.insert(app.boards,{title:"Test schedule",ownerId:actorId,visibility:"private"},{id:boardId}).wait({tier:"global"});
    await db.insert(app.boardMembers,{boardId,userId:viewer,role:"viewer"}).wait({tier:"global"});
    await db.insert(app.boardMembers,{boardId,userId:editor,role:"editor"},{id:editorGrant}).wait({tier:"global"});
    async function seed(key,type,title,markdown,w,x=1){
      const payload={id:key,graphUid:boardId,type:"note",version:1,style:{type},label:{markdown:title},content:{markdown},
        properties:{nodePosition:{type:"position",position:{x,y:x}},nodeSize:{type:"size",size:{width:w,height:w}}}};
      await db.insert(app.canvasEntities,{boardId,kind:"node",payload,version:1,updatedBy:actorId,deleted:false},{id:key}).wait({tier:"global"});
    }
    const original="Начало: 2027-01-03T10:00:00Z\nМесто сбора: южные ворота\n"+"я".repeat(4011);
    const later=original.replace("10:00","10:30");
    await seed(configId,"text","DIM0 Community Page",JSON.stringify({template:"schedule",frameId,timeZone:"UTC"}),2);
    await seed(frameId,"slide","Schedule frame","",32);await seed(id,"text","Ride",original,2);
    await seed(hiddenId,"text","Outside Page frame","Начало: 2027-01-03T10:00:00Z\nThis remains a board-readable note.",2,200);
    // Page is a presentation, not an ACL: the legacy board reader still sees rows outside its frame.
    assert.equal(await canvasBoardRole(db,boardId,actorId),"owner");
    assert.equal(await canvasBoardRole(db,boardId,editor),"member");
    assert.equal(await canvasBoardRole(db,boardId,viewer),"viewer");
    const viewerRows=await listCanvasEntities(db,boardId,viewer);
    assert.ok(viewerRows.some(row=>row.id===hiddenId));
    assert.equal((await getCanvasEntity(db,boardId,viewer,hiddenId)).payload.label.markdown,"Outside Page frame");
    await assert.rejects(listCanvasEntities(db,boardId,outsider),CanvasPermissionDenied);
    const hidden=await getCanvasEntity(db,boardId,viewer,hiddenId);
    await assert.rejects(updateCanvasEntity(db,{id:hiddenId,boardId,actorId:viewer,expectedVersion:1,payload:{...hidden.payload,label:{markdown:"Forbidden"}}}),CanvasPermissionDenied);
    await assert.rejects(patchCanvasMarkdown(db,{boardId,actorId:viewer,id:hiddenId,expectedVersion:1,requestId:randomUUID(),patch:{label_markdown:"Forbidden"}}),CanvasPermissionDenied);
    assert.deepEqual(await getCanvasEntity(db,boardId,viewer,hiddenId),hidden);
    const raw=(patch,version=1)=>({board_id:boardId,entity_id:id,expected_version:version,request_id:randomUUID(),
      config_id:configId,expected_config_version:1,field_patch:patch});
    const req=raw({schedule_optional_description:"Галерея вечером.",content_markdown:later});
    assert.equal(canvasFieldPatchSchema.safeParse(req.field_patch).success,false);
    await assert.rejects(patchCommunityScheduleEvent(db,parseScheduleSupplementCommand(req,viewer)),CanvasPermissionDenied);
    const cmd=parseScheduleSupplementCommand(req,editor);
    const saved=await patchCommunityScheduleEvent(db,cmd);
    assert.equal(saved.id,id);assert.equal(saved.version,2);assert.equal(saved.payload.content.markdown,later);
    assert.deepEqual(saved.payload.communityScheduleV1,{optionalDescription:"Галерея вечером."});
    const again=await patchCommunityScheduleEvent(db,cmd);
    assert.equal(again.replayed,true);assert.equal(again.receiptId,saved.receiptId);
    assert.equal(saved.updatedBy,editor);
    // A prior successful editor receipt must not grant writes after membership downgrade.
    await db.update(app.boardMembers,editorGrant,{role:"viewer"}).wait({tier:"global"});
    assert.equal(await canvasBoardRole(db,boardId,editor),"viewer");
    await assert.rejects(patchCommunityScheduleEvent(db,cmd),CanvasPermissionDenied);
    assert.equal((await getCanvasEntity(db,boardId,editor,id)).version,2);
    await db.update(app.boardMembers,editorGrant,{role:"editor"}).wait({tier:"global"});
    const ident=scheduleSupplementOperationIdentity(cmd);assert.equal(ident.eventId,saved.eventId);
    assert.equal((await db.one(app.canvasPatchEvents.where({id:ident.eventId}))).field,"content.markdown");
    assert.equal((await db.one(app.canvasPatchReceipts.where({id:ident.receiptId}))).fingerprint,ident.fingerprint);
    await assert.rejects(patchCommunityScheduleEvent(db,{...cmd,patch:{schedule_optional_description:null}}),CanvasPatchRequestConflict);
    await assert.rejects(patchCommunityScheduleEvent(db,{...cmd,requestId:randomUUID()}),CanvasConflict);
    const {communityScheduleV1:oldSlot,...oldClient}=saved.payload;
    const updated=await updateCanvasEntity(db,{id,boardId,actorId:editor,expectedVersion:2,payload:{...oldClient,label:{markdown:"New title"}}});
    assert.equal(updated.updatedBy,editor);
    assert.deepEqual(updated.payload.communityScheduleV1,oldSlot);
    await assert.rejects(updateCanvasEntity(db,{id,boardId,actorId,expectedVersion:3,payload:{...updated.payload,communityScheduleV1:{optionalDescription:"other"}}}),CanvasInvalid);
    await assert.rejects(createCanvasEntity(db,{boardId,actorId,kind:"node",payload:{...updated.payload,id:randomUUID()}}),CanvasInvalid);
    await assert.rejects(patchCanvasMarkdown(db,{boardId,actorId,id,expectedVersion:3,requestId:randomUUID(),patch:{schedule_optional_description:null}}),CanvasInvalid);
    const cleared=await patchCommunityScheduleEvent(db,parseScheduleSupplementCommand(raw({schedule_optional_description:null},3),actorId));
    assert.equal(cleared.payload.content.markdown,later);assert.equal(Object.hasOwn(cleared.payload,"communityScheduleV1"),false);
    const restored=await restoreLatestNoteRevision(db,{boardId,actorId,id,expectedVersion:4,requestId:randomUUID()});
    assert.deepEqual(restored.entity.payload.communityScheduleV1,oldSlot);
    await deleteCanvasEntity(db,{boardId,actorId,id,expectedVersion:restored.entity.version});
    await assert.rejects(patchCommunityScheduleEvent(db,cmd),CanvasPermissionDenied);
  }finally{await server.close();await rm(path,{recursive:true,force:true});}
});
