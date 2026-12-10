import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID,createHash} from "node:crypto";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createJazz,sqlite} from "jazz-tools/backend";
import {app} from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with {type:"json"};
import {patchCanvasMarkdown,canvasPatchOperationIdentity,CanvasPatchRequestConflict} from "../src/canvas-versioned-patch.ts";
import {CanvasConflict,CanvasHierarchyConflict,CanvasInvalid,CanvasPermissionDenied,jazzCanvasStorageId} from "../src/canvas-entity-service.ts";
import {createSheetChild} from "../src/canvas-sheet-child.ts";
import {sheetPatchAncestrySchema} from "../src/canvas-sheet-patch-guard.ts";
process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;
const uid=()=>randomUUID();
test("Wave127 guarded Sheet patch atomically checks full parent chain, preserves original receipts",async()=>{
  const path=await mkdtemp(join(tmpdir(),"wave127-sheet-guard-"));
  const open=()=>createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();
  let server=await open();
  const boardId=uid(),actorId=uid(),editor=uid(),viewer=uid(),foreignBoard=uid();
  const root=uid(),mid=uid(),leaf=uid(),foreign=uid(),other=uid();
  const ancestry=[{id:mid,version:1},{id:root,version:1}];
  const base={boardId,actorId,id:leaf,expectedVersion:1,requestId:"guarded",patch:{content_markdown:"Saved offline body"}};
  const guarded={...base,sheetAncestry:ancestry};
  const row=async id=>server.db.one(app.canvasEntities.where({id:jazzCanvasStorageId(id)}));
  const all=async table=>(await server.db.all(table.where({boardId}))).sort((a,b)=>a.id.localeCompare(b.id));
  const inventory=async()=>({rows:await all(app.canvasEntities),receipts:await all(app.canvasPatchReceipts),events:await all(app.canvasPatchEvents),revisions:await all(app.canvasNoteRevisions)});
  const seed=async(id,parentId,b=boardId,type="sheet")=>{
    const payload={id,graphUid:b,type:"note",version:1,style:{type},label:{markdown:id},content:{markdown:"Original body"},...(parentId?{sheetParentId:parentId}:{})};
    await server.db.insert(app.canvasEntities,{boardId:b,kind:"node",payload,version:1,updatedBy:actorId},{id:jazzCanvasStorageId(id)}).wait({tier:"global"});
  };
  const denial=error=>error instanceof CanvasHierarchyConflict&&error.code==="SHEET_ANCESTRY_CHANGED";
  try{
    await server.db.insert(app.boards,{title:"Nested guard",ownerId:actorId},{id:boardId}).wait({tier:"global"});
    await server.db.insert(app.boards,{title:"Other board",ownerId:actorId},{id:foreignBoard}).wait({tier:"global"});
    for(const [userId,role] of [[editor,"editor"],[viewer,"viewer"]])await server.db.insert(app.boardMembers,{boardId,userId,role},{id:uid()}).wait({tier:"global"});
    await seed(root,null);await seed(mid,root);await seed(leaf,mid);await seed(other,null);await seed(foreign,null,foreignBoard);
    const oldIdentity=canvasPatchOperationIdentity(base),identity=canvasPatchOperationIdentity(guarded);
    assert.equal(oldIdentity.fingerprint,createHash("sha256").update(JSON.stringify({boardId,entityId:leaf,expectedVersion:1,patch:base.patch})).digest("hex"));
    assert.equal(oldIdentity.receiptId,identity.receiptId);assert.equal(oldIdentity.eventId,identity.eventId);assert.notEqual(oldIdentity.fingerprint,identity.fingerprint);
    assert.equal(canvasPatchOperationIdentity({...guarded,sheetAncestry:ancestry.map(a=>({version:a.version,id:a.id}))}).fingerprint,identity.fingerprint);
    assert.notEqual(canvasPatchOperationIdentity({...guarded,sheetAncestry:[{id:mid,version:2},ancestry[1]]}).fingerprint,identity.fingerprint);
    const original=await inventory();
    for(const bad of [[],[ancestry[0]],[...ancestry,{id:other,version:1}],null,[{id:"bad",version:1},ancestry[1]],
      [ancestry[0],{id:mid.replace(/-/g,""),version:1}],[{id:leaf,version:1},ancestry[1]],[{id:mid,version:0},ancestry[1]],
      [{id:mid,version:1,extra:true},ancestry[1]]])
      await assert.rejects(()=>patchCanvasMarkdown(server.db,{...guarded,sheetAncestry:bad}),CanvasInvalid);
    assert.equal(sheetPatchAncestrySchema.safeParse([]).success,false);
    for(const patch of [{label_markdown:"Rename"},{label_markdown:"Rename",content_markdown:"Body"},{applet_source:"x"},{content_markdown:":::page bad"},{content_markdown:"blob:asset"}])
      await assert.rejects(()=>patchCanvasMarkdown(server.db,{...guarded,patch}),CanvasInvalid);
    for(const bad of [ancestry.slice().reverse(),[{id:mid,version:2},ancestry[1]],[ancestry[0],{id:foreign,version:1}],[ancestry[0],{id:uid(),version:1}],
      [{id:mid.replace(/-/g,""),version:1},ancestry[1]]])
      await assert.rejects(()=>patchCanvasMarkdown(server.db,{...guarded,sheetAncestry:bad}),denial);
    await assert.rejects(()=>patchCanvasMarkdown(server.db,{...guarded,actorId:viewer}),CanvasPermissionDenied);
    assert.deepEqual(await inventory(),original);
    // Real competing editor changes root after the caller has captured and
    // validated both ancestor versions, but before the guarded transaction.
    let entered,release;const arrival=new Promise(resolve=>entered=resolve),gate=new Promise(resolve=>release=resolve);
    const attempt=patchCanvasMarkdown(server.db,guarded,{beforeTransaction:async()=>{entered();await gate}});
    const rejected=assert.rejects(attempt,denial);
    await arrival;
    const competing=await patchCanvasMarkdown(server.db,{boardId,actorId:editor,id:root,expectedVersion:1,requestId:"competing-root",patch:{label_markdown:"Changed root"}});
    assert.equal(competing.version,2);const afterPeer=await inventory();release();await rejected;
    assert.deepEqual(await inventory(),afterPeer);
    assert.deepEqual(await row(leaf),original.rows.find(r=>r.id===leaf));
    assert.equal(await server.db.one(app.canvasPatchReceipts.where({id:identity.receiptId})),null);
    assert.equal(await server.db.one(app.canvasPatchEvents.where({id:identity.eventId})),null);
    const updatedGuard={...guarded,requestId:"new-explicit",sheetAncestry:[ancestry[0],{id:root,version:2}]};
    // An unchanged leaf that has acquired a child is also outside the slice.
    const child=uid();
    await createSheetChild(server.db,boardId,actorId,{id:child,sheet_parent_id:leaf,title:"Child",markdown:"Child",request_id:"new-child"});
    const nonleaf=await inventory();
    await assert.rejects(()=>patchCanvasMarkdown(server.db,updatedGuard),denial);
    assert.deepEqual(await inventory(),nonleaf);
    // Controlled fixture removes its own child; no production hierarchy bypass.
    await server.db.delete(app.canvasEntities,child).wait({tier:"global"});
    const beforeCommit=await inventory();
    const committed=await patchCanvasMarkdown(server.db,updatedGuard);
    assert.equal(committed.version,2);assert.equal(committed.previousVersion,1);assert.equal(committed.replayed,false);
    assert.equal(committed.payload.content.markdown,base.patch.content_markdown);assert.equal(committed.payload.sheetParentId,mid);
    const after=await inventory();assert.equal(after.receipts.length,beforeCommit.receipts.length+1);assert.equal(after.events.length,beforeCommit.events.length+1);
    assert.deepEqual(after.rows.filter(r=>r.id!==leaf),beforeCommit.rows.filter(r=>r.id!==leaf));
    assert.deepEqual(await patchCanvasMarkdown(server.db,updatedGuard),{...committed,replayed:true});
    assert.deepEqual(await inventory(),after);
    await assert.rejects(()=>patchCanvasMarkdown(server.db,{...updatedGuard,sheetAncestry:undefined}),CanvasPatchRequestConflict);
    await assert.rejects(()=>patchCanvasMarkdown(server.db,{...updatedGuard,sheetAncestry:ancestry}),CanvasPatchRequestConflict);
    await assert.rejects(()=>patchCanvasMarkdown(server.db,{...updatedGuard,requestId:"stale-leaf"}),CanvasConflict);
    assert.deepEqual(await inventory(),after);
    // Existing unguarded receipts remain replayable; exact guarded replay
    // must not fail merely because a later independent ancestor edit occurred.
    await patchCanvasMarkdown(server.db,{boardId,actorId:editor,id:mid,expectedVersion:1,requestId:"later-ancestor",patch:{label_markdown:"Changed middle"}});
    const later=await inventory();
    await server.close();server=await open();
    assert.deepEqual(await patchCanvasMarkdown(server.db,updatedGuard),{...committed,replayed:true});
    assert.deepEqual(await patchCanvasMarkdown(server.db,{boardId,actorId:editor,id:root,expectedVersion:1,requestId:"competing-root",patch:{label_markdown:"Changed root"}}),{...competing,replayed:true});
    await assert.rejects(()=>patchCanvasMarkdown(server.db,{...updatedGuard,expectedVersion:2,requestId:"new-after-ancestor"}),denial);
    await assert.rejects(()=>patchCanvasMarkdown(server.db,{...updatedGuard,actorId:viewer}),CanvasPermissionDenied);
    assert.deepEqual(await inventory(),later);
    console.log("WAVE127_ATOMIC_SHEET_GUARD_PASS",JSON.stringify({ancestorRaceRejected:true,zeroPartialWrites:true,leafVersion:2,exactGuardedReplay:true,oldFingerprintPreserved:true}));
  }finally{await server.close();await rm(path,{recursive:true,force:true})}
});
