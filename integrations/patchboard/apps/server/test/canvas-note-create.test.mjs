import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createJazz, sqlite } from "jazz-tools/backend";
import { app } from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with { type: "json" };
import templates from "@patchboard/jazz-schema/canvas-note-templates.json" with { type: "json" };
import { createTypedCanvasNote, markdownNoteTypes } from "../src/canvas-note-create.ts";
import { createSheetChild, canvasSheetChildIdentity } from "../src/canvas-sheet-child.ts";
import { CanvasPatchRequestConflict, patchCanvasMarkdown } from "../src/canvas-versioned-patch.ts";
import { createCanvasEntity, getCanvasEntity, CanvasConflict, CanvasPermissionDenied, CanvasInvalid } from "../src/canvas-entity-service.ts";

process.env.JAZZ_APP_DIR = new URL("../../../packages/jazz-schema", import.meta.url).pathname;
test("typed notes preserve native defaults, validate folder/role, and commit once per ID", async () => {
  const path = await mkdtemp(join(tmpdir(), "jazz-typed-note-"));
  const server = await createJazz({ app, permissions, store: sqlite({ path }), authenticate: () => null }).ready();
  const db = server.db;
  const boardId = randomUUID(), owner = randomUUID(), viewer = randomUUID(), folderId = randomUUID();
  try {
    await db.insert(app.boards, { title: "Typed notes", ownerId: owner }, { id: boardId }).wait({ tier: "global" });
    await db.insert(app.boardMembers, { boardId, userId: viewer, role: "viewer" }).wait({ tier: "global" });
    await createCanvasEntity(db, { boardId, actorId: owner, kind: "node", payload: {
      id: folderId, graphUid: boardId, version: 1, type: "note", style: { type: "folder" },
    } });
    for (const note_type of markdownNoteTypes) {
      const input = { id: randomUUID(), title: note_type, markdown: "Body", note_type, x: -12, y: 34, parent_id: folderId };
      const result = await createTypedCanvasNote(db, boardId, owner, input);
      assert.equal(result.id, input.id);
      assert.equal(result.version, 1);
      assert.equal(result.updatedBy, owner);
      assert.deepEqual(result.payload.style, templates[note_type].style);
      assert.deepEqual(result.payload.properties.nodeSize, templates[note_type].properties.nodeSize);
      assert.deepEqual(result.payload.properties.nodePosition.position, { x: -12, y: 34 });
      assert.equal(result.payload.parentId, folderId);
      assert.equal(result.payload.content.markdown, "Body");
      if(note_type==="slide")assert.deepEqual(result.payload.properties.slideName,{type:"text",text:note_type});
      assert.deepEqual(await getCanvasEntity(db, boardId, viewer, input.id), result);
      await assert.rejects(() => createTypedCanvasNote(db, boardId, owner, input), CanvasConflict);
    }
    const input = { id: randomUUID(), title: "Default", markdown: "Body", x: 0, y: 0 };
    await assert.rejects(() => createTypedCanvasNote(db, boardId, viewer, input), CanvasPermissionDenied);
    await assert.rejects(() => createTypedCanvasNote(db, boardId, owner, { ...input, parent_id: randomUUID() }), CanvasPermissionDenied);
    await assert.rejects(() => createTypedCanvasNote(db, boardId, owner, { ...input, note_type: "applet" }), CanvasInvalid);
    const result = await createTypedCanvasNote(db, boardId, owner, input);
    assert.equal(result.payload.style.type, "rectangle");
    assert.equal(result.payload.parentId, undefined);
  } finally {
    await server.close();
    await rm(path, { recursive: true, force: true });
  }
});

test("receipt-backed typed Sheet child uses original ancestry, exact retry, and atomic denials",async()=>{
  const path=await mkdtemp(join(tmpdir(),"jazz-sheet-child-"));
  const open=()=>createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();
  let server=await open();
  const boardId=randomUUID(),foreignBoard=randomUUID(),owner=randomUUID(),viewer=randomUUID();
  const make=(id,note_type)=>({id,note_type,title:note_type,markdown:"Parent body",x:20,y:30});
  const parent=randomUUID().replaceAll("-",""),foreign=randomUUID(),folder=randomUUID(),other=randomUUID(),id=randomUUID();
  const command={id,sheet_parent_id:parent,title:"Typed child",markdown:"Child body",request_id:randomUUID()};
  try{
    let db=server.db;
    for(const board of [boardId,foreignBoard])await db.insert(app.boards,{title:"Sheet fixture",ownerId:owner},{id:board}).wait({tier:"global"});
    await db.insert(app.boardMembers,{boardId,userId:viewer,role:"viewer"}).wait({tier:"global"});
    const before=await createTypedCanvasNote(db,boardId,owner,make(parent,"sheet"));
    await createTypedCanvasNote(db,foreignBoard,owner,make(foreign,"sheet"));
    await createTypedCanvasNote(db,boardId,owner,make(other,"rectangle"));
    await createCanvasEntity(db,{boardId,actorId:owner,kind:"node",payload:{id:folder,graphUid:boardId,type:"note",version:1,style:{type:"folder"}}});
    const result=await createSheetChild(db,boardId,owner,command);
    assert.deepEqual(result.entities,[{id,version:1,updatedBy:owner,sheetParentId:parent}]);
    assert.equal(result.replayed,false);
    const child=await getCanvasEntity(db,boardId,viewer,id);
    assert.equal(child.payload.style.type,"sheet");
    assert.equal(child.payload.sheetParentId,parent);
    assert.ok(!Object.hasOwn(child.payload,"parentId"));
    assert.deepEqual(child.payload.properties.nodeSize,templates.sheet.properties.nodeSize);
    assert.equal(child.payload.label.markdown,command.title);assert.equal(child.payload.content.markdown,command.markdown);
    assert.deepEqual(await getCanvasEntity(db,boardId,owner,parent),before);
    assert.deepEqual(await createSheetChild(db,boardId,owner,command),{...result,replayed:true});
    await assert.rejects(()=>createSheetChild(db,boardId,owner,{...command,title:"Different"}),CanvasPatchRequestConflict);
    await assert.rejects(()=>createSheetChild(db,boardId,owner,{...command,request_id:randomUUID()}),CanvasConflict);
    await assert.rejects(()=>createSheetChild(db,boardId,viewer,command),CanvasPermissionDenied);
    for(const sheet_parent_id of [foreign,folder,other,randomUUID()]){
      const denied={...command,id:randomUUID(),request_id:randomUUID(),sheet_parent_id};
      await assert.rejects(()=>createSheetChild(db,boardId,owner,denied),CanvasInvalid);
      assert.equal(await getCanvasEntity(db,boardId,owner,denied.id),null);
      assert.equal(await db.one(app.canvasBatchReceipts.where({id:canvasSheetChildIdentity(boardId,owner,denied).receiptId})),null);
    }
    const grandchild=await createSheetChild(db,boardId,owner,{id:randomUUID(),sheet_parent_id:id,title:"Grandchild",markdown:"",request_id:randomUUID()});
    assert.equal(grandchild.entities[0].sheetParentId,id);
    await patchCanvasMarkdown(db,{boardId,actorId:owner,id,expectedVersion:1,requestId:randomUUID(),patch:{content_markdown:"Later edit"}});
    await server.close();server=await open();db=server.db;
    assert.deepEqual(await createSheetChild(db,boardId,owner,command),{...result,replayed:true});
    assert.equal((await getCanvasEntity(db,boardId,viewer,id)).version,2);
    assert.equal((await db.all(app.canvasBatchReceipts.where({boardId}))).length,2);
    console.log("TYPED_SHEET_CHILD_SERVICE_PASS");
  }finally{await server.close();await rm(path,{recursive:true,force:true,maxRetries:5,retryDelay:250});}
});
