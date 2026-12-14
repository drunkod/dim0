import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID as uid} from "node:crypto";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {DatabaseSync} from "node:sqlite";
import {fork} from "node:child_process";
import {once} from "node:events";
import {createServer} from "node:http";
import {createJazzClient} from "jazz-tools";
import {createAccountDeletionDrain} from "../src/account-adapters/account-deletion-global-drain.ts";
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
test("cold cleanup receipt recovery defers late data before finalizing exactly once",{timeout:90000},async()=>{
  const scratch=await mkdtemp(join(tmpdir(),"dim0-cleanup-receipt-"));
  const root=join(scratch,"fixture");
  let server,sql,http,client;
  try{
    const child=fork(new URL("./helpers/account-cleanup-receipt-worker.mjs",import.meta.url),[scratch],{
      execArgv:["--import","tsx"],timeout:30000,
      env:{HOME:scratch,TMPDIR:scratch,PATH:process.env.PATH,JAZZ_APP_DIR:process.env.JAZZ_APP_DIR},
    });
    let checkpoint;
    child.on("message",message=>{
      if(message.kind!=="cleanup-receipted")return;
      checkpoint=message;
      child.kill("SIGKILL");
    });
    assert.deepEqual(await once(child,"close"),[null,"SIGKILL"]);
    assert.equal(checkpoint.kind,"cleanup-receipted");
    const {intent,receipt,other}=checkpoint;
    const {subjectId:sa,accountId:a}=intent;
    const b=other.board.ownerId,sb=other.subject,token=uid();
    sql=new DatabaseSync(join(root,"ledger.sqlite"));
    server=await createJazz({app,permissions,store:sqlite({path:join(root,"jazz")}),authenticate:request=>
      request.headers.get("authorization")==="Bearer "+token&&!isAccountDeletionFenced(sql,sb)
        ?{userId:sb,expiresAt:Math.floor(Date.now()/1000)+3600}:null}).ready();
    const {db}=server;
    http=createServer((req,res)=>server.nodeHandler(req,res,()=>res.writeHead(404).end()));
    await server.attach(http);
    http.listen(0,"127.0.0.1");
    await once(http,"listening");
    const checkIndependent=async()=>{
      assert.deepEqual({...sql.prepare("SELECT * FROM session WHERE userId=?").get(sb)},other.session);
      assert.equal(sql.prepare("SELECT jazz_account_id FROM patchboard_jazz_identity WHERE auth_user_id=?").get(sb).jazz_account_id,b);
      assert.deepEqual(await db.one(app.accountPreferences.where({accountId:b})),other.preference);
      assert.deepEqual(await db.one(app.boards.where({id:other.board.id})),other.board);
      // A new SDK client must read B's board over loopback, not a warm client cache.
      client=await createJazzClient({serverUrl:"http://127.0.0.1:"+http.address().port+server.basePath,
        driver:{type:"memory"},bearer:()=>token});
      assert.deepEqual(await client.db.one(app.boards.where({id:other.board.id})),other.board);
      await client.close();client=undefined;
    };
    const checkReceipt=async()=>assert.deepEqual(await db.all(app.accountPrivateCleanupReceipts.where({})),[receipt]);
    const terminal=()=>sql.prepare("SELECT * FROM patchboard_account_deletion_finalized").all();
    const calls=[];
    const recover=()=>recoverPreparedDeletion(db,sql,intent,{
      assertEligible:async subject=>assert.equal(subject,sa),
      assertGlobalQuiesced:createAccountDeletionDrain(sql,server,true),
      finalized:async subject=>calls.includes(subject),
      finalize:async subject=>{
        calls.push(subject);
        assert.equal(subject,sa);
        assert.deepEqual(terminal(),[]);
        await checkReceipt();
      },
    });
    const checkDeferred=async()=>{
      assert.deepEqual(calls,[]);
      assert.deepEqual(terminal(),[]);
      assert.equal(sql.prepare("SELECT jazz_account_id FROM patchboard_jazz_identity WHERE auth_user_id=?").get(sa).jazz_account_id,a);
      assert.equal(isAccountDeletionFenced(sql,sa),true);
      assert.equal(sql.prepare("SELECT id FROM session WHERE userId=?").get(sa),undefined);
      await checkReceipt();
      await checkIndependent();
    };
    await checkDeferred();
    for(const [table,fields,expected,id=uid()] of [
      [app.accountPreferences,{accountId:a,locale:"en",version:2,updatedAtEpochMs:Date.now()},/PRIVATE_CLEANUP_UNCONFIRMED/],
      [app.boardMembers,{boardId:other.board.id,userId:a,role:"viewer"},/PRIVATE_CLEANUP_UNCONFIRMED/],
      [app.boards,{ownerId:a,title:"Late ownership"},error=>error.blockers?.includes("OWNED_BOARDS_REQUIRE_EXPLICIT_DISPOSITION")],
      [app.accountBillingStates,{accountId:a,plan:"basic",status:"active"},error=>error.blockers?.includes("BILLING_REQUIRES_RESOLUTION"),a],
    ]){
      await db.insert(table,fields,{id}).wait({tier:"global"});
      const late=await db.one(table.where({id}));
      assert.ok(late);
      await assert.rejects(recover(),expected);
      assert.deepEqual(await db.one(table.where({id})),late);
      await checkDeferred();
      // Only the harness removes its injected row to prepare the next control.
      await db.delete(table,id).wait({tier:"global"});
    }
    const result=await recover();
    assert.equal(result.identityFinalized,true);
    assert.equal(result.replayed,false);
    assert.deepEqual(calls,[sa]);
    assert.equal(terminal().length,1);
    await checkReceipt();
    assert.deepEqual(await recover(),{...result,replayed:true});
    assert.deepEqual(calls,[sa]);
    assert.deepEqual(terminal().map(row=>({...row})),[
      {subject_id:sa,account_id:a,request_id:intent.requestId,completed_at_ms:result.completedAtMs},
    ]);
    await checkReceipt();
    await checkIndependent();
  }finally{
    await client?.close();
    if(http?.listening)await new Promise(resolve=>http.close(resolve));
    await server?.close();
    sql?.close();
    await rm(scratch,{recursive:true,force:true});
  }
});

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
