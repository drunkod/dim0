import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createJazz, sqlite } from "jazz-tools/backend";
import { app } from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with { type: "json" };
import { buildTypedCanvasPayload, createCanvasFolder, createTypedCanvasNote } from "../src/canvas-note-create.ts";
import { createCanvasLink } from "../src/canvas-link-create.ts";
import { navigateCanvasFolder } from "../src/canvas-folder-navigation.ts";
import { createCanvasEntity, deleteCanvasEntity, jazzCanvasStorageId, CanvasConflict, CanvasPermissionDenied, CanvasInvalid } from "../src/canvas-entity-service.ts";

process.env.JAZZ_APP_DIR = new URL("../../../packages/jazz-schema", import.meta.url).pathname;
test("typed folder navigation and native hierarchy limits use authoritative Jazz records", async () => {
  const path = await mkdtemp(join(tmpdir(), "jazz-folder-"));
  const server = await createJazz({ app, permissions, store: sqlite({ path }), authenticate: () => null }).ready();
  const db = server.db;
  const boardId = randomUUID(), sibling = randomUUID(), owner = randomUUID(), viewer = randomUUID();
  const placement = (title, parent_id = null, id = randomUUID()) => ({ id, title, x: 0, y: 0, parent_id });
  try {
    for (const id of [boardId, sibling])
      await db.insert(app.boards, { title: "Folders", ownerId: owner }, { id }).wait({ tier: "global" });
    await db.insert(app.boardMembers, { boardId, userId: viewer, role: "viewer" }).wait({ tier: "global" });
    const create = input => createCanvasFolder(db, boardId, owner, input);
    const outerInput = placement("Outer");
    const outer = await create(outerInput);
    const inner = await create(placement("Inner", outer.id));
    const note = await createTypedCanvasNote(db, boardId, owner, { ...placement("Nested note", inner.id), markdown: "Nested body" });
    const result = await navigateCanvasFolder(db, boardId, viewer, { target: inner.id });
    assert.equal(result.folder_id, inner.id);
    assert.equal(result.parent_id, outer.id);
    assert.deepEqual(result.breadcrumb, [{ id: outer.id, title: "Outer" }, { id: inner.id, title: "Inner" }]);
    assert.deepEqual(result.children, [{ id: note.id, kind: "node", version: 1, type: "rectangle", title: "Nested note" }]);
    assert.equal(result.child_count, 1);
    const up = await navigateCanvasFolder(db, boardId, viewer, { target: "up", current_folder: inner.id });
    assert.equal(up.folder_id, outer.id);
    assert.deepEqual(up.children.map(child => child.id), [inner.id]);
    assert.equal((await navigateCanvasFolder(db, boardId, viewer, { target: "root" })).folder_id, null);
    await assert.rejects(() => create(outerInput), CanvasConflict);
    await assert.rejects(() => create(placement("Too deep", inner.id)), CanvasInvalid);
    await assert.rejects(() => create(placement("Not folder", note.id)), CanvasInvalid);
    await assert.rejects(() => createCanvasFolder(db, boardId, viewer, placement("Denied")), CanvasPermissionDenied);
    const other = await createCanvasFolder(db, sibling, owner, placement("Other board"));
    await assert.rejects(() => navigateCanvasFolder(db, boardId, owner, { target: other.id }), CanvasPermissionDenied);
    await assert.rejects(() => create(placement("Cross board", other.id)), CanvasPermissionDenied);
    for (let i = 1; i < 10; i++) await create(placement("Root " + i));
    await assert.rejects(() => create(placement("Eleventh")), CanvasInvalid);
    await assert.rejects(() => createCanvasEntity(db, { boardId, actorId: owner, kind: "node",
      payload: { id: randomUUID(), graphUid: boardId, type: "note", style: { type: "folder" } } }), CanvasInvalid);
    // Generic creation may not bypass the parent and depth rules.
    await assert.rejects(() => createCanvasEntity(db, { boardId, actorId: owner, kind: "node",
      payload: { id: randomUUID(), graphUid: boardId, parentId: inner.id, type: "note", style: { type: "folder" } } }), CanvasInvalid);
    assert.equal((await navigateCanvasFolder(db, boardId, viewer, { target: "root" })).children.length, 10);
    await db.delete(app.boardMembers, (await db.one(app.boardMembers.where({ boardId, userId: viewer }))).id).wait({ tier: "global" });
    await assert.rejects(() => navigateCanvasFolder(db, boardId, viewer, { target: "root" }), CanvasPermissionDenied);
  } finally { await server.close(); await rm(path, { recursive: true, force: true }); }
});


test("navigation counts only direct live canvas children, not off-scene Sheets", async t => {
  const path = await mkdtemp(join(tmpdir(), "jazz-folder-count-"));
  const server = await createJazz({ app, permissions, store: sqlite({ path }), authenticate: () => null }).ready();
  t.after(async()=>{ await server.close(); await rm(path,{recursive:true,force:true}); });
  const db=server.db,boardId=randomUUID(),foreignBoard=randomUUID(),owner=randomUUID(),viewer=randomUUID();
  for(const id of [boardId,foreignBoard])await db.insert(app.boards,{title:"Count fixture",ownerId:owner},{id}).wait({tier:"global"});
  await db.insert(app.boardMembers,{boardId,userId:viewer,role:"viewer"}).wait({tier:"global"});
  const placement=(title,parent_id=null,id=randomUUID())=>({id,title,x:0,y:0,parent_id});
  const folder=input=>createCanvasFolder(db,boardId,owner,input);
  const note=(title,parent_id,note_type="rectangle")=>createTypedCanvasNote(db,boardId,owner,{...placement(title,parent_id),markdown:title,note_type});
  const outer=await folder(placement("Outer")),empty=await folder(placement("Empty"));
  const inner=await folder(placement("Inner",outer.id,randomUUID().replaceAll("-","")));
  const sheet=await note("Root Sheet",null,"sheet");
  const child=await createCanvasEntity(db,{boardId,actorId:owner,kind:"node",payload:{
    ...buildTypedCanvasPayload(boardId,{...placement("Off-scene child"),note_type:"sheet",markdown:"Private off-scene body"}),
    sheetParentId:sheet.id,
  }});
  const outerNote=await note("Outer note",outer.id),a=await note("Inner A",inner.id),b=await note("Inner B",inner.id);
  const link=await createCanvasLink(db,boardId,owner,{id:randomUUID(),source_id:a.id,target_id:b.id});
  const doomed=await note("Deleted",inner.id);
  const nav=(target,current_folder)=>navigateCanvasFolder(db,boardId,viewer,{target,current_folder});
  assert.equal((await nav(inner.id)).child_count,4);
  await deleteCanvasEntity(db,{boardId,actorId:owner,id:doomed.id,expectedVersion:doomed.version});
  const foreign=await createCanvasFolder(db,foreignBoard,owner,placement("Foreign folder"));
  const foreignNote=await createTypedCanvasNote(db,foreignBoard,owner,{...placement("Foreign child",foreign.id),markdown:"Foreign"});
  const root=await nav("root");
  assert.equal(root.child_count,3);
  assert.deepEqual(new Set(root.children.map(e=>e.id)),new Set([outer.id,empty.id,sheet.id]));
  assert.equal(root.children.find(e=>e.id===outer.id).child_count,2);
  assert.equal(root.children.find(e=>e.id===empty.id).child_count,0);
  assert.equal(Object.hasOwn(root.children.find(e=>e.id===sheet.id),"child_count"),false);
  assert.ok(!JSON.stringify(root).includes(child.id)&&!JSON.stringify(root).includes(foreignNote.id));
  const inside=await nav(jazzCanvasStorageId(inner.id));
  assert.equal(inside.folder_id,inner.id);
  assert.equal(inside.child_count,3);
  assert.deepEqual(inside.breadcrumb,[{id:outer.id,title:"Outer"},{id:inner.id,title:"Inner"}]);
  assert.deepEqual(inside.children.map(e=>e.id),[a.id,b.id,link.id].sort((a,b)=>a.localeCompare(b)));
  for(const e of inside.children)assert.deepEqual(Object.keys(e).sort(),["id","kind","title","type","version"]);
  const up=await nav("up",inner.id);
  assert.equal(up.folder_id,outer.id);assert.equal(up.child_count,2);
  assert.deepEqual(new Set(up.children.map(e=>e.id)),new Set([inner.id,outerNote.id]));
  assert.equal(up.children.find(e=>e.id===inner.id).child_count,3);
  const vacant=await nav(empty.id);assert.equal(vacant.child_count,0);assert.deepEqual(vacant.children,[]);
  await assert.rejects(()=>nav(foreign.id),CanvasPermissionDenied);
  await db.delete(app.boardMembers,(await db.one(app.boardMembers.where({boardId,userId:viewer}))).id).wait({tier:"global"});
  await assert.rejects(()=>nav("root"),CanvasPermissionDenied);
});
