import test from "node:test";
import assert from "node:assert/strict";
import {createHash,randomUUID as uid} from "node:crypto";
import {mkdtemp,rm} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {createJazz,sqlite} from "jazz-tools/backend";
import {app} from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with {type:"json"};
import {verifyHistoricalMembershipReview,planHistoricalBoardMemberships,HistoricalMembershipPreflightError} from "../src/historical-membership-preflight.ts";
import {checkAccess,CanvasPermissionDenied} from "../src/canvas-entity-service.ts";

process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;
test("synthetic original graphs and graph_user preflight is deterministic and never writes",async()=>{
  const path=await mkdtemp(join(tmpdir(),"d110-memberships-"));
  const open=()=>createJazz({app,permissions,store:sqlite({path}),authenticate:()=>null}).ready();
  let server=await open();
  const boardId=uid(),owner=uid(),editor=uid(),viewer=uid(),outsider=uid();
  const input={graph:{id:71,uid:boardId.replaceAll("-",""),visibility:"private",readonly:false,deleted_at:null},
    users:[{id:11,uid:"synthetic-owner"},{id:12,uid:"synthetic-member"},{id:13,uid:"synthetic-viewer"}],
    graph_user:[{id:101,graph_id:71,user_id:11,role:"owner",created_at:"2026-01-01T10:00:00"},
      {id:102,graph_id:71,user_id:12,role:"member",created_at:"2026-01-02T10:00:00"},
      {id:103,graph_id:71,user_id:13,role:"viewer",created_at:"2026-01-03T10:00:00"}],
    mapping:[{sourceUserId:11,sourceUserUid:"synthetic-owner",targetAccountId:owner},
      {sourceUserId:12,sourceUserUid:"synthetic-member",targetAccountId:editor},
      {sourceUserId:13,sourceUserUid:"synthetic-viewer",targetAccountId:viewer}]};
  const snapshot=async()=>Promise.all([app.boards,app.boardMembers,app.boardDeletionReceipts].map(async table=>(await server.db.all(table)).sort((a,b)=>a.id.localeCompare(b.id))));
  const plan=async data=>(await server.db.serializableTransaction(tx=>planHistoricalBoardMemberships({one:tx.one.bind(tx),all:tx.all.bind(tx)},data))).value;
  const reject=async(data,code)=>{
    const before=await snapshot();
    await assert.rejects(()=>plan(data),error=>error instanceof HistoricalMembershipPreflightError&&error.code===code);
    assert.deepEqual(await snapshot(),before);
  };
  try{
    const empty=await snapshot(),first=await plan(input);
    assert.equal(first.boardId,boardId);assert.equal(first.sourceGraphUid,input.graph.uid);assert.equal(first.ownerId,owner);assert.equal(first.boardStatus,"missing");
    assert.deepEqual(first.members.map(m=>[m.sourceMembershipId,m.targetAccountId,m.targetRole,m.targetRoleVersion,m.status]),
      [[101,owner,"owner",null,"missing"],[102,editor,"editor",1,"missing"],[103,viewer,"viewer",1,"missing"]]);
    const bytes=Buffer.from(JSON.stringify(input));
    const digest=b=>createHash("sha256").update(b).digest("hex");
    const approval={boardId,exportDigest:digest(bytes),reviewedPlanHash:first.planHash,version:1};
    const verify=async(data=bytes,review=approval)=>(await server.db.serializableTransaction(
      tx=>verifyHistoricalMembershipReview(tx,data,review))).value;
    const verified=await verify();
    assert.deepEqual(verified.plan,first);
    assert.equal(verified.exportDigest,approval.exportDigest);
    const changed=Buffer.concat([bytes,Buffer.from(" ")]);
    await assert.rejects(()=>verify(changed),{code:"EXPORT_DIGEST_MISMATCH"});
    await assert.rejects(()=>verify(bytes,{...approval,boardId:uid()}),{code:"SOURCE_SCOPE_MISMATCH"});
    await assert.rejects(()=>verify(bytes,{...approval,reviewedPlanHash:"0".repeat(64)}),{code:"PLAN_CHANGED"});
    await assert.rejects(()=>verify(bytes,{...approval,version:2}),{code:"INVALID_REVIEW"});
    const bad=Buffer.from([0xff]);
    await assert.rejects(()=>verify(bad,{...approval,exportDigest:digest(bad)}),{code:"INVALID_SOURCE"});
    assert.equal(first.members[0].targetMembershipId,null);
    assert.deepEqual(first.members.map(m=>m.sourceCreatedAt),input.graph_user.map(r=>r.created_at));
    assert.deepEqual(await plan({...input,users:[...input.users].reverse(),graph_user:[...input.graph_user].reverse(),mapping:[...input.mapping].reverse()}),first);
    assert.deepEqual(await snapshot(),empty);
    await reject({...input,mapping:input.mapping.slice(0,2)},"UNTRUSTED_OR_AMBIGUOUS_MAPPING");
    await reject({...input,mapping:input.mapping.map((m,i)=>i===2?{...m,targetAccountId:editor}:m)},"UNTRUSTED_OR_AMBIGUOUS_MAPPING");
    await reject({...input,mapping:input.mapping.map((m,i)=>i===1?{...m,sourceUserUid:"wrong"}:m)},"UNTRUSTED_OR_AMBIGUOUS_MAPPING");
    await reject({...input,graph_user:input.graph_user.map((r,i)=>i===1?{...r,role:"owner"}:r)},"OWNER_NOT_UNIQUE");
    await reject({...input,graph_user:input.graph_user.map((r,i)=>i===0?{...r,role:"member"}:r)},"OWNER_NOT_UNIQUE");
    await reject({...input,graph_user:input.graph_user.map((r,i)=>i===1?{...r,user_id:11}:r)},"AMBIGUOUS_SOURCE");
    await reject({...input,graph_user:input.graph_user.map((r,i)=>i===1?{...r,graph_id:72}:r)},"SOURCE_SCOPE_MISMATCH");
    await reject({...input,graph:{...input.graph,visibility:"public"}},"INVALID_SOURCE");
    await reject({...input,graph:{...input.graph,readonly:true}},"INVALID_SOURCE");
    // All writes below are explicit test fixture setup, never planner calls.
    await server.db.insert(app.boards,{title:"Synthetic target",ownerId:outsider},{id:boardId}).wait({tier:"global"});
    await reject(input,"TARGET_OWNER_OR_VISIBILITY_CONFLICT");
    await server.db.update(app.boards,boardId,{ownerId:owner}).wait({tier:"global"});
    const editorMemberId=uid(),viewerMemberId=uid();
    await server.db.insert(app.boardMembers,{boardId,userId:editor,role:"editor",roleVersion:2},{id:editorMemberId}).wait({tier:"global"});
    await server.db.insert(app.boardMembers,{boardId,userId:viewer,role:"viewer",roleVersion:1},{id:viewerMemberId}).wait({tier:"global"});
    const existing=await snapshot(),matched=await plan(input);
    await assert.rejects(()=>verify(),{code:"PLAN_CHANGED"});
    const currentReview={...approval,reviewedPlanHash:matched.planHash};
    const existingReview=await verify(bytes,currentReview);
    assert.deepEqual(existingReview.plan,matched);
    assert.equal(matched.boardStatus,"matched");
    assert.deepEqual(matched.members.map(m=>[m.targetMembershipId,m.targetRoleVersion,m.status]),
      [[null,null,"matched"],[editorMemberId,2,"matched"],[viewerMemberId,1,"matched"]]);
    assert.deepEqual(await snapshot(),existing);
    await checkAccess(server.db,boardId,owner,true);await checkAccess(server.db,boardId,editor,true);await checkAccess(server.db,boardId,viewer,false);
    await assert.rejects(()=>checkAccess(server.db,boardId,viewer,true),CanvasPermissionDenied);
    await assert.rejects(()=>checkAccess(server.db,boardId,outsider,false),CanvasPermissionDenied);
    await server.db.update(app.boardMembers,viewerMemberId,{role:"admin"}).wait({tier:"global"});
    await reject(input,"TARGET_MEMBERSHIP_CONFLICT");
    await server.db.update(app.boardMembers,viewerMemberId,{role:"viewer"}).wait({tier:"global"});
    const extra=uid();
    await server.db.insert(app.boardMembers,{boardId,userId:outsider,role:"viewer"},{id:extra}).wait({tier:"global"});
    await reject(input,"TARGET_MEMBERSHIP_CONFLICT");
    await server.db.delete(app.boardMembers,extra).wait({tier:"global"});
    assert.deepEqual(await snapshot(),existing);
    await server.close();server=await open();
    assert.deepEqual(await plan(input),matched);assert.deepEqual(await snapshot(),existing);
    assert.deepEqual(await verify(bytes,currentReview),existingReview);
    await server.db.delete(app.boardMembers,viewerMemberId).wait({tier:"global"});
    const revoked=await snapshot();
    await assert.rejects(()=>verify(bytes,currentReview),{code:"PLAN_CHANGED"});
    const missing=await plan(input);
    await assert.rejects(()=>verify(bytes,{...approval,reviewedPlanHash:missing.planHash}),{code:"TARGET_MEMBERSHIP_INCOMPLETE"});
    assert.deepEqual(await snapshot(),revoked);
    console.log("HISTORICAL_MEMBERSHIP_PREFLIGHT_ZERO_WRITE_PASS",JSON.stringify({synthetic:true,sourceMembers:3,owner:true,editor:true,viewer:true,deterministic:true,restart:true,missingMappingRejected:true,ambiguousOwnerRejected:true,roleEscalationRejected:true,plannerWrites:0}));
  }finally{await server.close();await rm(path,{recursive:true,force:true});}
});
