import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID as uid} from "node:crypto";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {DatabaseSync} from "node:sqlite";
import {createJazz,sqlite} from "jazz-tools/backend";
import {app} from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with {type:"json"};
import {installJazzMemberDirectory,rememberJazzMemberIdentity} from "../src/private-auth/member-directory.ts";
import {installGrantAdmissionLedger,admitVerifiedMcpGrant,GrantDrainPending} from "../src/account-adapters/grant-admission.ts";
import {beginProtectedMcpWriteLease,settleProtectedMcpWriteLease} from "../src/account-adapters/grant-write-drain.ts";
import {installAccountDeletionAdmission,beginAccountDeletionAdmission,isAccountDeletionFenced,drainAccountDeletionIdentity,assertAccountDeletionQuiesced} from "../src/account-adapters/account-deletion-identity.ts";
import {readAccountDeletionPreflight,accountDeletionPreflightRequest} from "../src/account-adapters/account-deletion-preflight.ts";
import {cleanupQuiescedAccount} from "../src/account-adapters/account-private-cleanup.ts";
import {uuidFromHash} from "../src/canvas-commit-identity.ts";
import {deletePrivateBoard} from "../src/board-deletion.ts";
import {createTopicSubscription} from "../src/topic-subscriptions.ts";

process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;
test("unmounted account cleanup contract: drain, restart, exact receipt and independent shared data",async()=>{
  const root=await mkdtemp(join(tmpdir(),"dim0-wave67-account-"));
  const open=()=>createJazz({app,permissions,store:sqlite({path:join(root,"jazz")}),authenticate:()=>null}).ready();
  let server=await open(),sql=new DatabaseSync(join(root,"fixture.sqlite"));
  const a=uid(),b=uid(),sa=uid(),sb=uid(),sessionA=uid(),sessionB=uid(),boardA=uid(),boardB=uid(),memberA=uid(),note=uid(),inviteA=uid(),inviteB=uid(),cursor=uid(),now=Date.now();
  const intent={subjectId:sa,accountId:a,requestId:"cleanup-wave67"};
  const proof={subjectId:sa,accountId:a,sessionId:sessionA,verifiedAtMs:now};
  const command={expectedAccountId:a,requestId:intent.requestId,confirmation:"DELETE_ACCOUNT"};
  const grantA={id:uid(),userId:sa,clientId:uid(),boardId:boardB};
  const grantB={id:uid(),userId:sb,clientId:uid(),boardId:boardB};
  const scopes=new Set(["board:read","board:write"]);
  const put=async(table,value,id=uid())=>server.db.insert(table,value,{id}).wait({tier:"global"});
  try{
    sql.exec("CREATE TABLE session(id TEXT PRIMARY KEY,userId TEXT NOT NULL,createdAt INTEGER NOT NULL,expiresAt INTEGER NOT NULL); CREATE TABLE patchboard_oauth_grant(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,client_id TEXT NOT NULL,board_id TEXT NOT NULL,created_at_ms INTEGER NOT NULL,revoked_at_ms INTEGER)");
    installJazzMemberDirectory(sql);installGrantAdmissionLedger(sql);installAccountDeletionAdmission(sql);
    rememberJazzMemberIdentity(sql,a,sa);rememberJazzMemberIdentity(sql,b,sb);
    const addSession=sql.prepare("INSERT INTO session VALUES(?,?,?,?)");
    addSession.run(sessionA,sa,now-1000,now+60000);addSession.run(uid(),sa,now-1000,now+60000);addSession.run(sessionB,sb,now-1000,now+60000);
    for(const grant of [grantA,grantB])sql.prepare("INSERT INTO patchboard_oauth_grant(id,user_id,client_id,board_id,created_at_ms) VALUES(?,?,?,?,?)").run(grant.id,grant.userId,grant.clientId,grant.boardId,now);
    await put(app.boards,{title:"A owned",ownerId:a},boardA);
    await put(app.boards,{title:"B independent",ownerId:b},boardB);
    await put(app.boardMembers,{boardId:boardB,userId:a,role:"editor"},memberA);
    await put(app.canvasEntities,{boardId:boardB,kind:"node",payload:{id:note,type:"note",content:{markdown:"A authored, B owned"}},version:1,updatedBy:a},note);
    await put(app.boardInvites,{boardId:boardB,token:"fixture-a",role:"viewer",intendedUserId:a},inviteA);
    await put(app.boardInvites,{boardId:boardB,token:"fixture-b",role:"viewer",intendedUserId:b},inviteB);
    await put(app.cursors,{boardId:boardB,userId:a,name:"Fixture A",x:0,y:0},cursor);
    for(const accountId of [a,b]){
      const sub=uid(),thread=uid();
      await createTopicSubscription(server.db,accountId,{uid:sub,topic:"Private "+accountId,rawDescription:"fixture"});
      await put(app.assistantChatThreads,{accountId,scopeKey:"global",label:"Private",version:1,nextOrder:2,createdAtEpochMs:now,updatedAtEpochMs:now,deleted:false},thread);
      await put(app.assistantChatMessages,{accountId,threadId:thread,messageId:uid(),order:1,message:{text:"private"}});
      await put(app.assistantMemoryBuckets,{accountId,scopeKey:"global",version:1,records:[]});
      await put(app.accountPreferences,{accountId,locale:"en",version:1,updatedAtEpochMs:now});
    }
    await put(app.accountBillingStates,{accountId:a,plan:"basic",status:"active"},a);
    const blocked=await readAccountDeletionPreflight(server.db,a);
    assert.deepEqual(blocked.blockers,["OWNED_BOARDS_REQUIRE_EXPLICIT_DISPOSITION","BILLING_REQUIRES_RESOLUTION"]);
    assert.equal(blocked.mutation_available,false);
    await assert.rejects(cleanupQuiescedAccount(server.db,sql,intent),/DELETION_INTENT_MISMATCH/);
    const url="https://fixture.invalid/patchboard-private/api/account/deletion/preflight";
    assert.equal((await accountDeletionPreflightRequest(new Request(url,{headers:{"x-expected-account-id":b}}),server.db,a)).status,403);
    assert.equal((await accountDeletionPreflightRequest(new Request(url,{method:"POST",headers:{"x-expected-account-id":a}}),server.db,a)).status,405);
    // Explicit, fixture-only disposition. No provider or real user account.
    await deletePrivateBoard(server.db,{boardId:boardA,actorId:a,requestId:"explicit-fixture-board-delete"});
    await server.db.update(app.accountBillingStates,a,{plan:"free",status:"canceled"}).wait({tier:"global"});
    const beforeA=await readAccountDeletionPreflight(server.db,a),beforeB=await readAccountDeletionPreflight(server.db,b);
    assert.deepEqual(beforeA.blockers,[]);assert.ok(beforeA.private_rows>=5);assert.equal(beforeA.relationships,3);
    const sharedBefore=await server.db.one(app.canvasEntities.where({id:note}));
    const bTopicBefore=await server.db.all(app.topicSubscriptions.where({accountId:b}));
    for(const bad of [
      ()=>beginAccountDeletionAdmission(sql,proof,{...command,expectedAccountId:b},now),
      ()=>beginAccountDeletionAdmission(sql,{...proof,verifiedAtMs:now-300001},command,now),
      ()=>beginAccountDeletionAdmission(sql,{...proof,sessionId:sessionB},command,now),
      ()=>beginAccountDeletionAdmission(sql,proof,{...command,confirmation:"NO"},now)
    ])assert.throws(bad,/DELETION_REAUTH_REQUIRED/);
    assert.equal(isAccountDeletionFenced(sql,sa),false);
    const admission=admitVerifiedMcpGrant(sql,grantA,scopes);assert.ok(admission);
    const lease=beginProtectedMcpWriteLease(sql,admission,grantA);assert.ok(lease);
    assert.deepEqual(beginAccountDeletionAdmission(sql,proof,command,now),intent);
    assert.equal(isAccountDeletionFenced(sql,sa),true);assert.equal(isAccountDeletionFenced(sql,sb),false);
    assert.throws(()=>drainAccountDeletionIdentity(sql,intent),GrantDrainPending);
    await assert.rejects(cleanupQuiescedAccount(server.db,sql,intent),/DELETION_NOT_DRAINED/);
    assert.deepEqual(await readAccountDeletionPreflight(server.db,a),beforeA);
    sql.close();sql=new DatabaseSync(join(root,"fixture.sqlite"));
    settleProtectedMcpWriteLease(sql,lease);
    drainAccountDeletionIdentity(sql,intent);assertAccountDeletionQuiesced(sql,intent);
    assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM session WHERE userId=?").get(sa).n,0);
    assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM session WHERE userId=?").get(sb).n,1);
    assert.equal(admitVerifiedMcpGrant(sql,grantA,scopes),null);assert.ok(admitVerifiedMcpGrant(sql,grantB,scopes));
    // Simulate a partially restored checkout: only its account-linked retirement survives.
    const retirementId=uuidFromHash("sashai:stripe-expired-checkout:v1",a,"expired");
    await put(app.accountStripeCheckoutRetirements,{accountId:a,requestId:"expired",customerId:"cus_fixture",
      sessionId:"cs_test_fixture",replacementRequestId:"replacement",replacementPlan:"basic",
      replacementPriceId:"price_fixture",replacementOrigin:"https://fixture.invalid"},retirementId);
    const preview=await accountDeletionPreflightRequest(new Request(url,{headers:{"x-expected-account-id":a}}),server.db,a);
    assert.deepEqual(await preview.json(),{...beforeA,blockers:["BILLING_REQUIRES_RESOLUTION"]});
    await assert.rejects(cleanupQuiescedAccount(server.db,sql,intent),error=>error.blockers?.includes("BILLING_REQUIRES_RESOLUTION"));
    assert.ok(await server.db.one(app.accountStripeCheckoutRetirements.where({id:retirementId})));
    assert.equal(await server.db.one(app.accountPrivateCleanupReceipts.where({id:a})),null);
    assert.deepEqual(await readAccountDeletionPreflight(server.db,b),beforeB);
    await server.db.delete(app.accountStripeCheckoutRetirements,retirementId).wait({tier:"global"});
    const cleaned=await cleanupQuiescedAccount(server.db,sql,intent,now+1000);
    assert.equal(cleaned.privateRowsRemoved,beforeA.private_rows);assert.equal(cleaned.relationshipsRemoved,3);
    assert.equal(cleaned.identityFinalized,false);assert.equal(cleaned.replayed,false);
    await server.close();server=await open();
    drainAccountDeletionIdentity(sql,intent);
    // A prior receipt cannot authorize erasing new rows or prove they are absent.
    const receipt=await server.db.one(app.accountPrivateCleanupReceipts.where({id:a}));
    assert.ok(receipt);
    for(const [table,fields,expected] of [
      [app.boardMembers,{boardId:boardB,userId:a,role:"viewer"},/PRIVATE_CLEANUP_UNCONFIRMED/],
      [app.accountPreferences,{accountId:a,locale:"en",version:1,updatedAtEpochMs:now},/PRIVATE_CLEANUP_UNCONFIRMED/],
      [app.boards,{ownerId:a,title:"Late ownership"},error=>error.blockers?.includes("OWNED_BOARDS_REQUIRE_EXPLICIT_DISPOSITION")],
    ]){
      const id=uid();
      await put(table,fields,id);
      const late=await server.db.one(table.where({id}));
      assert.ok(late);
      await assert.rejects(cleanupQuiescedAccount(server.db,sql,intent),expected);
      assert.deepEqual(await server.db.one(table.where({id})),late);
      assert.deepEqual(await server.db.one(app.accountPrivateCleanupReceipts.where({id:a})),receipt);
      assert.deepEqual(await readAccountDeletionPreflight(server.db,b),beforeB);
      await server.db.delete(table,id).wait({tier:"global"});
    }
    assert.deepEqual(await cleanupQuiescedAccount(server.db,sql,intent),{...cleaned,replayed:true});
    await assert.rejects(cleanupQuiescedAccount(server.db,sql,{...intent,requestId:"different"}),/DELETION_INTENT_MISMATCH/);
    const afterA=await readAccountDeletionPreflight(server.db,a);
    assert.equal(afterA.private_rows,0);assert.equal(afterA.relationships,0);
    assert.deepEqual(await readAccountDeletionPreflight(server.db,b),beforeB);
    assert.deepEqual(await server.db.all(app.topicSubscriptions.where({accountId:b})),bTopicBefore);
    assert.deepEqual(await server.db.one(app.canvasEntities.where({id:note})),sharedBefore);
    assert.equal((await server.db.one(app.boards.where({id:boardB}))).ownerId,b);
    assert.equal((await server.db.one(app.boardInvites.where({id:inviteB}))).intendedUserId,b);
    assert.equal(await server.db.one(app.boardMembers.where({id:memberA})),null);
    assert.equal(await server.db.one(app.boardInvites.where({id:inviteA})),null);
    assert.equal(await server.db.one(app.cursors.where({id:cursor})),null);
  }finally{sql.close();await server.close();await rm(root,{recursive:true,force:true})}
});
