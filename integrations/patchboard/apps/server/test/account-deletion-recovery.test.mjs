import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID as uid} from "node:crypto";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {DatabaseSync} from "node:sqlite";
import {createJazz,sqlite} from "jazz-tools/backend";
import {getMigrations} from "better-auth/db/migration";
import {app} from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with {type:"json"};
import {beginAccountDeletionAdmission,isAccountDeletionFenced} from "../src/account-adapters/account-deletion-identity.ts";
import {reserveAccountWork,settleConfirmedAccountWork} from "../src/account-adapters/account-deletion-fence.ts";
import {admitVerifiedMcpGrant,authorizeProtectedMcpInvocation,GrantDrainPending} from "../src/account-adapters/grant-admission.ts";
import {beginProtectedMcpWriteLease,settleProtectedMcpWriteLease} from "../src/account-adapters/grant-write-drain.ts";
import {beginPreparedAccountDeletion,installDeletionFinalizationLedger,recoverPreparedDeletion} from "../src/account-adapters/account-deletion-recovery.ts";
import {betterAuthDeletionPort} from "../src/account-adapters/better-auth-deletion-port.ts";
import {rememberJazzMemberIdentity} from "../src/private-auth/member-directory.ts";
import {readAccountDeletionPreflight} from "../src/account-adapters/account-deletion-preflight.ts";

process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;
test("unmounted recovery uses actual migrated Better Auth and preserves the independent subject",async()=>{
  const root=await mkdtemp(join(tmpdir(),"dim0-wave68-deletion-"));
  process.env.PATCHBOARD_PRIVATE_ROOT=join(root,"auth-fixture");
  process.env.PATCHBOARD_PRIVATE_ORIGIN="https://deletion-fixture.localhost";
  process.env.PATCHBOARD_PRIVATE_DIM0_ONLY="1";
  // Import actual provider only AFTER setting a fresh disposable root.
  const {auth}=await import("../src/private-auth/auth.ts");
  const {privateAuthDatabase,closePrivateAuthDatabase}=await import("../src/private-auth/db.ts");
  const {privateAuthConfig}=await import("../src/private-auth/config.ts");
  const ctx=await auth.$context;
  await (await getMigrations(auth.options)).runMigrations();
  let sql=new DatabaseSync(privateAuthConfig().databasePath);sql.exec("PRAGMA foreign_keys=ON");
  installDeletionFinalizationLedger(sql);
  const open=()=>createJazz({app,permissions,store:sqlite({path:join(root,"jazz")}),authenticate:()=>null}).ready();
  let server=await open();
  const a=uid(),b=uid(),sa=uid(),sb=uid(),board=uid(),note=uid(),member=uid();
  const intent={subjectId:sa,accountId:a,requestId:"wave68-finalize"};
  const put=async(table,value,id=uid())=>server.db.insert(table,value,{id}).wait({tier:"global"});
  let finalizeCalls=0,quiesced=false;
  const provider=betterAuthDeletionPort(ctx,sql,async identity=>{assert.deepEqual(identity,intent);if(!quiesced)throw Error("GLOBAL_DRAIN_UNCONFIRMED")});
  try{
    for(const [subject,account] of [[sa,a],[sb,b]]){
      await ctx.internalAdapter.createUser({id:subject,name:"Disposable fixture",email:undefined,emailVerified:false},{method:"passkey"});
      rememberJazzMemberIdentity(sql,account,subject);
      await ctx.adapter.create({model:"passkey",data:{name:"Synthetic fixture",userId:subject,credentialID:uid(),publicKey:"fixture-only",counter:0,deviceType:"singleDevice",backedUp:false,createdAt:new Date()}});
      await put(app.accountPreferences,{accountId:account,locale:"en",version:1,updatedAtEpochMs:Date.now()});
    }
    const sessionA=await ctx.internalAdapter.createSession(sa),sessionB=await ctx.internalAdapter.createSession(sb);
    assert.ok(sessionA&&sessionB);
    await put(app.boards,{ownerId:b,title:"Independent board"},board);
    await put(app.boardMembers,{boardId:board,userId:a,role:"editor"},member);
    await put(app.canvasEntities,{boardId:board,kind:"node",payload:{id:note,type:"note",content:{markdown:"Shared history"}},version:1,updatedBy:a},note);
    const shared=await server.db.one(app.canvasEntities.where({id:note}));
    const other=await readAccountDeletionPreflight(server.db,b);
    // Synthetic proof only. Install an obligation while the asynchronous
    // eligibility check runs and verify admission still leaves the account usable.
    const reauth=await import("../src/account-adapters/account-deletion-reauth.ts");
    reauth.installDeletionReauth(sql);
    const lateBoard=uid();
    const prepared={...intent,sessionId:sessionA.id};
    sql.prepare("INSERT INTO patchboard_deletion_reauth(subject_id,account_id,request_id,original_session_id,expires_at_ms,verified_session_id,verified_at_ms) VALUES(?,?,?,?,?,?,?)")
      .run(sa,a,intent.requestId,uid(),Date.now()+60000,sessionA.id,Date.now());
    for(const [table,id,fields,blocker] of [
      [app.boards,lateBoard,{ownerId:a,title:"New ownership"},"OWNED_BOARDS_REQUIRE_EXPLICIT_DISPOSITION"],
      [app.accountBillingStates,a,{accountId:a,plan:"basic",status:"active"},"BILLING_REQUIRES_RESOLUTION"],
    ]){
      await assert.rejects(beginPreparedAccountDeletion(server.db,sql,prepared,{
        ...provider,assertEligible:async()=>{await put(table,fields,id)},
      }),error=>error.blockers?.includes(blocker));
      assert.equal(isAccountDeletionFenced(sql,sa),false);
      assert.ok(await server.db.one(table.where({id})));
      assert.deepEqual(await readAccountDeletionPreflight(server.db,b),other);
      await server.db.delete(table,id).wait({tier:"global"});
    }
    sql.prepare("DELETE FROM patchboard_deletion_reauth WHERE subject_id=?").run(sa);
    const grantA={id:uid(),userId:sa,clientId:uid(),boardId:board};
    const grantB={id:uid(),userId:sb,clientId:uid(),boardId:board};
    const grantInsert=sql.prepare("INSERT INTO patchboard_oauth_grant(id,user_id,client_id,board_id,created_at_ms) VALUES(?,?,?,?,?)");
    for(const grant of [grantA,grantB])grantInsert.run(grant.id,grant.userId,grant.clientId,grant.boardId,Date.now());
    const scopes=new Set(["board:read","board:write"]),admission=admitVerifiedMcpGrant(sql,grantA,scopes);assert.ok(admission);
    const mcpLease=beginProtectedMcpWriteLease(sql,admission,grantA);assert.ok(mcpLease);
    const nativeLease=reserveAccountWork(sql,sa,"fixture-confirmed-native-write");assert.ok(nativeLease);
    const verifiedAtMs=Date.now();
    // The browser journey separately exercises the real signed WebAuthn proof.
    assert.deepEqual(beginAccountDeletionAdmission(sql,{subjectId:sa,accountId:a,sessionId:sessionA.id,verifiedAtMs},{expectedAccountId:a,requestId:intent.requestId,confirmation:"DELETE_ACCOUNT"},verifiedAtMs),intent);
    assert.equal(isAccountDeletionFenced(sql,sa),true);assert.equal(isAccountDeletionFenced(sql,sb),false);
    assert.equal(reserveAccountWork(sql,sa,"new"),null);const otherLease=reserveAccountWork(sql,sb,"independent");assert.ok(otherLease);settleConfirmedAccountWork(sql,otherLease);
    assert.equal(admitVerifiedMcpGrant(sql,grantA,scopes),null);
    assert.equal(authorizeProtectedMcpInvocation(sql,admission,grantA,"board:read"),false);
    assert.equal(authorizeProtectedMcpInvocation(sql,admission,grantA,"board:write",Date.now(),mcpLease.id),true);
    assert.equal(await ctx.internalAdapter.createSession(sa),null);
    await assert.rejects(recoverPreparedDeletion(server.db,sql,intent,provider),/GLOBAL_DRAIN_UNCONFIRMED/);
    quiesced=true;
    await assert.rejects(recoverPreparedDeletion(server.db,sql,intent,provider),GrantDrainPending);
    settleProtectedMcpWriteLease(sql,mcpLease);
    await assert.rejects(recoverPreparedDeletion(server.db,sql,intent,provider),GrantDrainPending);
    settleConfirmedAccountWork(sql,nativeLease);
    // Stop after durable Jazz cleanup, then after actual provider deletion.
    await assert.rejects(recoverPreparedDeletion(server.db,sql,intent,{...provider,finalize:async()=>{throw Error("INTERRUPTED_BEFORE_FINALIZATION")}}),/INTERRUPTED_BEFORE_FINALIZATION/);
    assert.ok(await server.db.one(app.accountPrivateCleanupReceipts.where({id:a})));
    assert.ok(await ctx.internalAdapter.findUserById(sa));
    assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM session WHERE userId=?").get(sa).n,0);
    await server.close();server=await open();sql.close();sql=new DatabaseSync(privateAuthConfig().databasePath);sql.exec("PRAGMA foreign_keys=ON");
    const fresh=betterAuthDeletionPort(ctx,sql,async identity=>{assert.deepEqual(identity,intent)});
    await assert.rejects(recoverPreparedDeletion(server.db,sql,intent,{...fresh,finalize:async subject=>{finalizeCalls++;await fresh.finalize(subject);throw Error("INTERRUPTED_AFTER_PROVIDER_DELETE")}}),/INTERRUPTED_AFTER_PROVIDER_DELETE/);
    assert.equal(await ctx.internalAdapter.findUserById(sa),null);assert.equal(await fresh.finalized(sa),true);
    assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM patchboard_account_deletion_finalized WHERE subject_id=?").get(sa).n,0);
    const result=await recoverPreparedDeletion(server.db,sql,intent,{...fresh,finalize:async()=>{throw Error("MUST_NOT_REPEAT_PROVIDER_DELETE")}});
    assert.equal(result.identityFinalized,true);assert.equal(finalizeCalls,1);
    assert.deepEqual(await recoverPreparedDeletion(server.db,sql,intent,fresh),{...result,replayed:true});
    assert.equal((await readAccountDeletionPreflight(server.db,a)).private_rows,0);
    assert.deepEqual(await readAccountDeletionPreflight(server.db,b),other);
    assert.deepEqual(await server.db.one(app.canvasEntities.where({id:note})),shared);
    assert.equal(await server.db.one(app.boardMembers.where({id:member})),null);
    assert.ok(await ctx.internalAdapter.findUserById(sb));assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM passkey WHERE userId=?").get(sb).n,1);
    assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM session WHERE userId=?").get(sb).n,1);
    assert.ok(admitVerifiedMcpGrant(sql,grantB,scopes));assert.equal(admitVerifiedMcpGrant(sql,grantA,scopes),null);
  }finally{sql.close();closePrivateAuthDatabase();await server.close();await rm(root,{recursive:true,force:true})}
});

test("terminal replay verifies both receipts without re-entering cleanup",async()=>{
  const sql=new DatabaseSync(":memory:");
  try{
    const subjectId=uid(),accountId=uid(),requestId=uid(),identity={subjectId,accountId,requestId};
    const {installAccountDeletionFence}=await import("../src/account-adapters/account-deletion-fence.ts");
    installAccountDeletionFence(sql);
    installDeletionFinalizationLedger(sql);
    sql.exec(`
      CREATE TABLE session(userId TEXT);
      CREATE TABLE patchboard_oauth_grant(id TEXT,user_id TEXT,revoked_at_ms INTEGER);
      CREATE TABLE patchboard_mcp_write_lease(grant_id TEXT);
    `);
    sql.prepare("INSERT INTO patchboard_account_deletion_intent VALUES(?,?,?,'drained',1)").run(subjectId,accountId,requestId);
    sql.prepare("INSERT INTO patchboard_account_deletion_finalized VALUES(?,?,?,2)").run(subjectId,accountId,requestId);
    const writes=()=>sql.prepare("SELECT total_changes() AS n").get().n;
    const before=writes();
    let receipt=null,finalized=true;
    const db={
      one:async()=>receipt,
      serializableTransaction:async()=>assert.fail("terminal replay must not reconstruct a cleanup receipt"),
    };
    const port={
      assertGlobalQuiesced:async input=>assert.deepEqual(input,identity),
      assertEligible:async subject=>assert.equal(subject,subjectId),
      finalized:async subject=>{assert.equal(subject,subjectId);return finalized},
      finalize:async()=>assert.fail("terminal replay must not reissue deletion"),
    };
    for(const missingOrForeign of [null,{accountId,requestId:uid()},{accountId:uid(),requestId}]){
      receipt=missingOrForeign;
      await assert.rejects(recoverPreparedDeletion(db,sql,identity,port),/PRIVATE_CLEANUP_UNCONFIRMED/);
    }
    receipt={accountId,requestId};
    finalized=false;
    await assert.rejects(recoverPreparedDeletion(db,sql,identity,port),/IDENTITY_FINALIZATION_UNCONFIRMED/);
    finalized=true;
    assert.deepEqual(await recoverPreparedDeletion(db,sql,identity,port),{
      accountId,requestId,completedAtMs:2,privateCleanupComplete:true,identityFinalized:true,replayed:true,
    });
    assert.equal(writes(),before);
    // A finalization record for a different request is not a blank slate.
    sql.prepare("UPDATE patchboard_account_deletion_finalized SET request_id=? WHERE subject_id=?").run(uid(),subjectId);
    const changed=writes();
    await assert.rejects(recoverPreparedDeletion(db,sql,identity,port),/DELETION_INTENT_MISMATCH/);
    assert.equal(writes(),changed);
    sql.prepare("UPDATE patchboard_account_deletion_finalized SET request_id=? WHERE subject_id=?").run(requestId,subjectId);
    // Do not report success if the SQL evidence disappears during an await.
    await assert.rejects(recoverPreparedDeletion(db,sql,identity,{...port,finalized:async()=>{
      sql.prepare("DELETE FROM patchboard_account_deletion_finalized WHERE subject_id=?").run(subjectId);
      return true;
    }}),/IDENTITY_FINALIZATION_UNCONFIRMED/);
  }finally{sql.close()}
});
