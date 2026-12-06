import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {DatabaseSync} from "node:sqlite";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createJazz,sqlite} from "jazz-tools/backend";
import {app} from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with {type:"json"};
import {installAccountDeletionFence} from "../src/account-adapters/account-deletion-fence.ts";
import {installCanvasGenerationTable,canvasGenerationStatus,changeCanvasGeneration,readGenerationSnapshot} from "../src/canvas-generation.ts";
import {applyCanvasGeneration} from "../src/canvas-generation-command.ts";
import {createTypedCanvasNote} from "../src/canvas-note-create.ts";
import {CanvasPermissionDenied,CanvasConflict,CanvasInvalid,listCanvasEntities} from "../src/canvas-entity-service.ts";

process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;
test("native session and OAuth grant share one generation slot with exact retries and canonical Jazz completion",async()=>{
  const root=await mkdtemp(join(tmpdir(),"wave145-generation-"));
  const server=await createJazz({app,permissions,store:sqlite({path:join(root,"jazz")}),authenticate:()=>null}).ready();
  const sqlPath=join(root,"auth.sqlite");
  let sql=new DatabaseSync(sqlPath);
  const db=server.db,board=randomUUID(),foreign=randomUUID(),owner=randomUUID(),viewer=randomUUID(),other=randomUUID(),editor=randomUUID();
  const native={nativeSession:{sessionId:"session-owner",subjectId:"subject-owner"}};
  const secondSession={nativeSession:{sessionId:"session-other",subjectId:"subject-owner"}};
  const oauth={grantId:"grant-owner"};
  const a=randomUUID(),b=randomUUID(),generation_id=randomUUID();
  const begin={generation_id,phase:"begin",entity_ids:[a,b]};
  const complete={generation_id,phase:"complete"};
  const apply=(principal,input,actor=owner,boardId=board,guard)=>applyCanvasGeneration(db,sql,boardId,actor,principal,input,guard);
  try{
    // Deliberately start from the old v1 table. Installing the additive
    // native owner columns must preserve the prior terminal revision.
    sql.exec("CREATE TABLE patchboard_oauth_grant(id TEXT PRIMARY KEY,board_id TEXT,revoked_at_ms INTEGER); CREATE TABLE session(id TEXT PRIMARY KEY,userId TEXT,createdAt TEXT,expiresAt TEXT); CREATE TABLE patchboard_canvas_generation(board_id TEXT PRIMARY KEY,grant_id TEXT NOT NULL,generation_id TEXT NOT NULL,revision INTEGER NOT NULL,phase TEXT NOT NULL,entity_ids TEXT NOT NULL,expires_at_ms INTEGER NOT NULL)");
    sql.prepare("INSERT INTO patchboard_oauth_grant VALUES (?,?,NULL)").run(oauth.grantId,board);
    sql.prepare("INSERT INTO patchboard_canvas_generation VALUES (?,?,?,?,?,?,?)").run(board,oauth.grantId,randomUUID(),7,"complete","[]",Date.now()+10000);
    installAccountDeletionFence(sql);
    installCanvasGenerationTable(sql);installCanvasGenerationTable(sql);
    const now=Date.now();
    const add=(id,subject)=>sql.prepare("INSERT INTO session VALUES(?,?,?,?)").run(id,subject,new Date(now-1000).toISOString(),new Date(now+3600000).toISOString());
    add(native.nativeSession.sessionId,native.nativeSession.subjectId);add(secondSession.nativeSession.sessionId,native.nativeSession.subjectId);
    for(const [id,actor] of [[board,owner],[foreign,other]])await db.insert(app.boards,{title:"Generation",ownerId:actor},{id}).wait({tier:"global"});
    await db.insert(app.boardMembers,{boardId:board,userId:viewer,role:"viewer"}).wait({tier:"global"});
    const editorMember=await db.insert(app.boardMembers,{boardId:board,userId:editor,role:"editor"}).wait({tier:"global"});
    assert.deepEqual(canvasGenerationStatus(sql,board),{active:false,revision:7});
    await assert.rejects(()=>apply(native,begin,viewer),CanvasPermissionDenied);
    await assert.rejects(()=>apply(native,begin,owner,foreign),CanvasPermissionDenied);
    await assert.rejects(()=>apply(native,{...begin,entity_ids:[a,a.replaceAll("-","")]}),CanvasInvalid);
    await assert.rejects(()=>apply(native,{...complete,entity_ids:[a]}),CanvasInvalid);
    await assert.rejects(()=>apply(native,begin,owner,board,()=>{throw Error("admission lost")}),/admission lost/);
    assert.deepEqual(canvasGenerationStatus(sql,board),{active:false,revision:7});
    const started=await apply(native,begin);
    assert.deepEqual(started,{active:true,revision:8});
    assert.deepEqual(await apply(native,{...begin,entity_ids:[b,a]}),started);
    await assert.rejects(()=>apply(native,{...begin,entity_ids:[a]}),CanvasConflict);
    await assert.rejects(()=>apply(secondSession,complete),CanvasConflict);
    await assert.rejects(()=>apply(oauth,{...begin,generation_id:randomUUID()}),CanvasConflict);
    await assert.rejects(()=>apply(oauth,complete),CanvasConflict);
    await assert.rejects(()=>apply(native,complete),CanvasInvalid);
    await createTypedCanvasNote(db,board,owner,{id:a,title:"First",markdown:"A",x:0,y:0});
    await assert.rejects(()=>apply(native,complete),CanvasInvalid);
    assert.deepEqual(canvasGenerationStatus(sql,board),started);
    await createTypedCanvasNote(db,board,owner,{id:b,title:"Second",markdown:"B",x:400,y:0});
    const finished=await apply(native,complete);
    assert.deepEqual(finished,{active:false,revision:9});
    assert.deepEqual(await apply(native,complete),finished);
    await assert.rejects(()=>apply(native,begin),CanvasConflict);
    const canonical=await listCanvasEntities(db,board,viewer);
    assert.deepEqual(canonical.map(e=>e.id).sort(),[a,b].sort());
    const next={generation_id:randomUUID(),phase:"begin",entity_ids:[randomUUID()]};
    const cancel={generation_id:next.generation_id,phase:"cancel"};
    assert.deepEqual(await apply(oauth,next),{active:true,revision:10});
    await assert.rejects(()=>apply(native,cancel),CanvasConflict);
    const ended=await apply(oauth,cancel);
    assert.deepEqual(ended,{active:false,revision:11});
    assert.deepEqual(await apply(oauth,cancel),ended);
    assert.deepEqual(await listCanvasEntities(db,board,viewer),canonical);
    const expire={...next,generation_id:randomUUID()};
    await apply(native,expire);
    sql.close();sql=new DatabaseSync(sqlPath);installCanvasGenerationTable(sql);
    assert.deepEqual(canvasGenerationStatus(sql,board),{active:true,revision:12});
    sql.prepare("DELETE FROM session WHERE id=?").run(native.nativeSession.sessionId);
    assert.deepEqual(canvasGenerationStatus(sql,board),{active:false,revision:13});
    await assert.rejects(()=>apply(native,{generation_id:expire.generation_id,phase:"cancel"}),CanvasPermissionDenied);
    await assert.rejects(()=>apply(secondSession,begin),CanvasConflict);
    // Session owner is independently bound even when both browser sessions
    // represent the same account. A fresh owner can begin after expiry.
    const demote={...next,generation_id:randomUUID()};
    const editorSession={nativeSession:{sessionId:"editor-session",subjectId:"editor-subject"}};
    add(editorSession.nativeSession.sessionId,editorSession.nativeSession.subjectId);
    await apply(editorSession,demote,editor);
    await db.update(app.boardMembers,editorMember.id,{role:"viewer"}).wait({tier:"global"});
    await assert.rejects(()=>apply(editorSession,{generation_id:demote.generation_id,phase:"cancel"},editor),CanvasPermissionDenied);
    // Expired session releases the read barrier; role loss alone forbids
    // transitions and the bounded marker expires.
    sql.prepare("DELETE FROM session WHERE id=?").run(editorSession.nativeSession.sessionId);
    assert.equal((await readGenerationSnapshot(sql,board,()=>listCanvasEntities(db,board,viewer))).generation.active,false);
    assert.deepEqual(await listCanvasEntities(db,board,viewer),canonical);
    console.log("WAVE145_GENERATION_SERVICE_PASS",JSON.stringify({nativeMcpSharedSlot:true,oldSchemaPreserved:true,exactBeginReplay:true,changedManifestDenied:true,earlyCompleteDenied:true,canonicalCompletion:true,terminalReplay:true,cancelNoRollback:true,crossPrincipalDenied:true,viewerForeignDenied:true,demotedDenied:true,sessionRevocation:true,restart:true,retiredFence:true}));
  }finally{sql.close();await server.close();await rm(root,{recursive:true,force:true});}
});
