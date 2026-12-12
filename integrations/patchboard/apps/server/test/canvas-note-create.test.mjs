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

test("typed Code Sandbox persists inert plaintext once and reconciles only its authoritative receipt", async () => {
  const { DatabaseSync } = await import("node:sqlite");
  const { learnCanvasHtmlWidget } = await import("../src/canvas-authoring-guide.ts");
  const { canvasCodeSandboxIdentity, createCodeSandbox, createCodeSandboxInput } = await import("../src/canvas-code-sandbox.ts");
  const { writeNoteInput } = await import("../src/canvas-note-create.ts");
  const { deleteCanvasEntity, listCanvasEntities } = await import("../src/canvas-entity-service.ts");
  const { installGrantAdmissionLedger, admitVerifiedMcpGrant } = await import("../src/account-adapters/grant-admission.ts");
  const { beginProtectedMcpWriteLease, reconcileTerminatedCanvasWriteLease } = await import("../src/account-adapters/grant-write-drain.ts");
  const path = await mkdtemp(join(tmpdir(), "jazz-inert-code-sandbox-"));
  const open = () => createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();
  let server = await open(), db = server.db;
  const sql = new DatabaseSync(":memory:");
  const boardId=randomUUID(), other=randomUUID(), owner=randomUUID(), editor=randomUUID(), viewer=randomUUID();
  const cmd={id:randomUUID().replaceAll("-",""),request_id:"save-plaintext-fixture",title:"Inert text",
    source:"This is plain fixture text.\nNo code is executed.\n",language:"plaintext",x:14,y:25};
  const identity=canvasCodeSandboxIdentity(boardId,owner,cmd);
  try{
    for(const id of [boardId,other])await db.insert(app.boards,{title:"Isolated board",ownerId:owner},{id}).wait({tier:"global"});
    const editorMember=await db.insert(app.boardMembers,{boardId,userId:editor,role:"editor"}).wait({tier:"global"});
    await db.insert(app.boardMembers,{boardId,userId:viewer,role:"viewer"}).wait({tier:"global"});
    const foreignFolder=randomUUID();
    await createCanvasEntity(db,{boardId:other,actorId:owner,kind:"node",payload:{id:foreignFolder,graphUid:other,version:1,type:"note",style:{type:"folder"}}});
    const call=(input=cmd,actor=owner,board=boardId)=>createCodeSandbox(db,board,actor,input);
    const read=()=>listCanvasEntities(db,boardId,viewer);
    const state=()=>db.all(app.canvasBatchReceipts.where({boardId}));
    // Readers can discover the storage boundary without a write or an execution.
    const {guidance}=await learnCanvasHtmlWidget(db,boardId,viewer);
    assert.match(guidance,/create_code_sandbox/);
    assert.match(guidance,/save receipt is not an execution result/);
    assert.match(guidance,/no saved-revision run or result lookup/i);
    assert.doesNotMatch(guidance,/code-sandbox creation remain unavailable|frozen mini-app\/code-sandbox creation/i);
    await assert.rejects(()=>learnCanvasHtmlWidget(db,other,viewer),CanvasPermissionDenied);
    assert.deepEqual(await read(),[]);assert.deepEqual(await state(),[]);
    assert.equal(writeNoteInput.safeParse({id:cmd.id,title:cmd.title,markdown:cmd.source,note_type:"code-sandbox",x:0,y:0}).success,false);
    for(const malformed of [{...cmd,language:"unknown"},{...cmd,source:"a".repeat(16001)},{...cmd,source:"\u0000"},{...cmd,size:{width:0,height:1}},{...cmd,execute:true}]){
      assert.equal(createCodeSandboxInput.safeParse(malformed).success,false);
      await assert.rejects(()=>call(malformed),CanvasInvalid);
    }
    await assert.rejects(()=>call(cmd,viewer),CanvasPermissionDenied);
    await assert.rejects(()=>call({...cmd,parent_id:foreignFolder}),CanvasPermissionDenied);
    await assert.rejects(()=>call(cmd,editor,other),CanvasPermissionDenied);
    assert.deepEqual(await read(),[]);assert.deepEqual(await state(),[]);
    sql.exec("CREATE TABLE patchboard_oauth_grant(id TEXT PRIMARY KEY,user_id TEXT,client_id TEXT,board_id TEXT,created_at_ms INTEGER,revoked_at_ms INTEGER)");
    installGrantAdmissionLedger(sql);
    const grant={id:randomUUID(),userId:owner,clientId:"inert-code",boardId};
    sql.prepare("INSERT INTO patchboard_oauth_grant(id,user_id,client_id,board_id,created_at_ms) VALUES(?,?,?,?,?)").run(grant.id,grant.userId,grant.clientId,grant.boardId,Date.now());
    const admission=admitVerifiedMcpGrant(sql,grant,new Set(["board:write"]));
    const lease=beginProtectedMcpWriteLease(sql,admission,grant,{tool:"create_code_sandbox",identity});assert.ok(lease);
    const reconcile=(id,workerTerminated)=>reconcileTerminatedCanvasWriteLease(sql,db,id,{workerTerminated});
    assert.deepEqual(await reconcile(lease.id,true),{status:"NO_RECEIPT",settled:false});
    const receipt=await call();
    assert.deepEqual(receipt,{receiptId:identity.receiptId,entities:[{id:cmd.id,version:1,updatedBy:owner}],replayed:false});
    const [entity,...extra]=await read();
    assert.equal(extra.length,0);assert.equal(entity.id,cmd.id);assert.equal(entity.version,1);assert.equal(entity.updatedBy,owner);
    assert.equal(entity.payload.style.type,"code-sandbox");assert.equal(entity.payload.style.fontFamily,"monospace");
    assert.deepEqual(entity.payload.properties.nodeSize.size,{width:560,height:360});
    assert.deepEqual(entity.payload.properties.nodePosition.position,{x:14,y:25});
    assert.equal(entity.payload.label.markdown,"Inert text");assert.equal(entity.payload.content.markdown,cmd.source);
    assert.equal(entity.payload.properties.programmingLanguage.text,"plaintext");
    assert.deepEqual(await call({...cmd,parent_id:null}),{...receipt,replayed:true});
    await assert.rejects(()=>call({...cmd,source:"changed text"}),CanvasPatchRequestConflict);
    await assert.rejects(()=>call({...cmd,request_id:"new-id-same-node"}),CanvasConflict);
    assert.deepEqual(await read(),[entity]);
    const records=await state();
    assert.deepEqual(records.map(row=>row.operation).sort(),["code_sandbox_id_reservation","create_code_sandbox"]);
    assert.equal(records.find(row=>row.operation==="create_code_sandbox").id,receipt.receiptId);
    await db.update(app.boardMembers,editorMember.id,{role:"viewer"}).wait({tier:"global"});
    await assert.rejects(()=>call({...cmd,id:randomUUID(),request_id:"downgraded-editor"},editor),CanvasPermissionDenied);
    await server.close();server=await open();db=server.db;
    assert.deepEqual(await call(),{...receipt,replayed:true});
    const mismatched=beginProtectedMcpWriteLease(sql,admission,grant,{tool:"create_code_sandbox",identity:{...identity,codeId:randomUUID()}});
    assert.ok(mismatched);assert.deepEqual(await reconcile(mismatched.id,true),{status:"RECEIPT_MISMATCH",settled:false});
    assert.deepEqual(await reconcile(lease.id,false),{status:"WORKER_MAY_STILL_COMMIT",settled:false});
    assert.deepEqual(await reconcile(lease.id,true),{status:"PROVED_COMMITTED",settled:true});
    await deleteCanvasEntity(db,{boardId,actorId:owner,id:cmd.id,expectedVersion:1});
    assert.deepEqual(await read(),[]);
    assert.deepEqual(await call(),{...receipt,replayed:true});
    await assert.rejects(()=>call({...cmd,request_id:"after-delete"}),CanvasConflict);
    await assert.rejects(()=>call({...cmd,request_id:"foreign-after-delete"},owner,other),CanvasPermissionDenied);
    assert.deepEqual(await read(),[]);assert.equal((await state()).length,2);
  }finally{await server.close();sql.close();await rm(path,{recursive:true,force:true,maxRetries:5,retryDelay:200});}
});
