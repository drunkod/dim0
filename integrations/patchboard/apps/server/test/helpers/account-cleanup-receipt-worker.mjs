// This worker owns a new store, never an existing account or identity provider.
// Its parent kills only this child once the durable receipt can be read back.
import assert from "node:assert/strict";
import {randomUUID as uid} from "node:crypto";
import {mkdir} from "node:fs/promises";
import {join} from "node:path";
import {DatabaseSync} from "node:sqlite";
import {createJazz,sqlite} from "jazz-tools/backend";
import {app} from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with {type:"json"};
import {installJazzMemberDirectory,rememberJazzMemberIdentity} from "../../src/private-auth/member-directory.ts";
import {installGrantAdmissionLedger} from "../../src/account-adapters/grant-admission.ts";
import {beginAccountDeletionAdmission} from "../../src/account-adapters/account-deletion-identity.ts";
import {installDeletionReauth} from "../../src/account-adapters/account-deletion-reauth.ts";
import {createAccountDeletionDrain} from "../../src/account-adapters/account-deletion-global-drain.ts";
import {installDeletionFinalizationLedger,recoverPreparedDeletion} from "../../src/account-adapters/account-deletion-recovery.ts";

assert.ok(process.send,"forked fixture only");
const root=join(process.argv[2],"fixture");
await mkdir(root); // exclusive: refuse to open an existing store
const sql=new DatabaseSync(join(root,"ledger.sqlite"));
sql.exec(`
  CREATE TABLE session(id TEXT PRIMARY KEY,userId TEXT NOT NULL,createdAt INTEGER NOT NULL,expiresAt INTEGER NOT NULL);
  CREATE TABLE patchboard_oauth_grant(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,revoked_at_ms INTEGER);
`);
installJazzMemberDirectory(sql);
installGrantAdmissionLedger(sql);
installDeletionReauth(sql);
installDeletionFinalizationLedger(sql);

const server=await createJazz({app,permissions,store:sqlite({path:join(root,"jazz")}),authenticate:()=>null}).ready();
const {db}=server;
const sa=uid(),sb=uid(),sessionA=uid(),sessionB=uid(),board=uid();
const a=await server.createAccountFor(sa),b=await server.createAccountFor(sb);
assert.notEqual(a,b);
const now=Date.now();
for(const [subject,account,session] of [[sa,a,sessionA],[sb,b,sessionB]]){
  rememberJazzMemberIdentity(sql,account,subject);
  sql.prepare("INSERT INTO session VALUES(?,?,?,?)").run(session,subject,now-1000,now+60000);
  await db.insert(app.accountPreferences,{accountId:account,locale:"en",version:1,updatedAtEpochMs:now}).wait({tier:"global"});
}
await db.insert(app.boards,{ownerId:b,title:"Independent board"},{id:board}).wait({tier:"global"});
await db.insert(app.boardMembers,{boardId:board,userId:a,role:"viewer"}).wait({tier:"global"});
const other={
  subject:sb,session:sql.prepare("SELECT * FROM session WHERE userId=?").get(sb),
  preference:await db.one(app.accountPreferences.where({accountId:b})),
  board:await db.one(app.boards.where({id:board})),
};
const intent=beginAccountDeletionAdmission(sql,{subjectId:sa,accountId:a,sessionId:sessionA,verifiedAtMs:now},
  {expectedAccountId:a,requestId:uid(),confirmation:"DELETE_ACCOUNT"},now);
await recoverPreparedDeletion(db,sql,intent,{
  assertEligible:async subject=>assert.equal(subject,sa),
  assertGlobalQuiesced:createAccountDeletionDrain(sql,server,true),
  finalize:async()=>assert.fail("must stop before finalization"),
  finalized:async subject=>{
    assert.equal(subject,sa);
    const receipt=await db.one(app.accountPrivateCleanupReceipts.where({id:a}));
    assert.equal(receipt.requestId,intent.requestId);
    assert.equal(receipt.privateRowsRemoved,1);
    assert.equal(receipt.relationshipsRemoved,1);
    assert.equal(sql.prepare("SELECT * FROM patchboard_account_deletion_finalized").get(),undefined);
    process.send({kind:"cleanup-receipted",intent,receipt,other});
    // Keep the worker suspended at the provider-state probe, without closing either store.
    await new Promise(resolve=>process.once("disconnect",resolve));
    throw Error("fixture parent disconnected");
  },
});
