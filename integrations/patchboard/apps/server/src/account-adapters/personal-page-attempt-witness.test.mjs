import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { decide, fingerprintInput, parseCommand, snapshot } from "../page-private-contract.ts";
import { createPageAttemptWitnessSave, projectPrivateAttemptWitness } from "./personal-page-attempt-witness.ts";
import { createPageWriteReconciliationClassifier } from "./personal-page-write-reconciliation.ts";

const uuid=n=>`00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
const storeId="fixture-private-sqlite-as-native-double";
const command=Object.freeze({membershipEpoch:uuid(4),requestId:"req-a",expectedVersion:0,
  rules:Object.freeze({hideOptionalDescription:true,meetingPlace:"first"})});
const hash=createHash("sha256").update(fingerprintInput(parseCommand(command))).digest("hex");
const grant=Object.freeze({clientId:"synthetic-client",resource:"http://localhost/never-on-wire",grantVersion:1});
const tokenScopes=["page:personalize"];
const verified=n=>({attempt:{leaseId:uuid(n),grantId:"fixture-preverified-page-grant",admissionId:uuid(n),
  openedAtMs:100+n,subjectId:"subject-a",accountId:uuid(1),boardId:uuid(2),pageId:uuid(3).replaceAll("-",""),
  layerId:null,membershipEpoch:uuid(4),lifetimeId:uuid(5),requestId:command.requestId,expectedVersion:0,fingerprint:hash},
  grant,tokenScopes,expiresAtMs:Date.now()+60_000});
function reservation(a){
  const {leaseId,admissionId,grantId,openedAtMs,subjectId,...identity}=a;
  return {id:leaseId,grant_id:grantId,admission_id:admissionId,opened_at_ms:openedAtMs,
    tool_name:"page-personalize-save",verified_subject_id:subjectId,verified_board_id:a.boardId,
    operation_identity:JSON.stringify({tool:"page-personalize-save",...identity,
      nativeClaim:{authorityStoreId:storeId,...grant}})};
}

function fixture(t) {
  const root=mkdtempSync(join(tmpdir(),"dim0-private-witness-fixture-"));
  const file=join(root,"native-double.sqlite");
  let model=new DatabaseSync(file);
  const sql=new DatabaseSync(join(root,"authority-double.sqlite"));
  t.after(()=>{model.close();sql.close();rmSync(root,{recursive:true,force:true});});
  sql.exec("PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; CREATE TABLE grants(id TEXT PRIMARY KEY,identity TEXT); CREATE TABLE claims(id TEXT PRIMARY KEY)");
  model.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;
    CREATE TABLE receipts(request_id TEXT PRIMARY KEY,value TEXT);
    CREATE TABLE settings(page_id TEXT PRIMARY KEY,value TEXT);
    CREATE TABLE witnesses(lease_id TEXT PRIMARY KEY,value TEXT);
    CREATE TABLE write_events(n INTEGER PRIMARY KEY)`);
  const a=verified(11),b=verified(12);
  const k=({attempt,grant})=>JSON.stringify([Object.entries(attempt).sort(),Object.entries(grant).sort()]);
  for(const g of [a,b])sql.prepare("INSERT INTO grants VALUES(?,?)").run(g.attempt.leaseId,k(g));
  let mode="ok", entries=0, permit=true, business=0;
  const authority={authorityStoreId:storeId,claimOnce(g){
    const changes=sql.prepare(`INSERT OR IGNORE INTO claims
      SELECT id FROM grants WHERE id=? AND identity=?`).run(g.attempt.leaseId,k(g)).changes;
    return changes===1?{attempt:g.attempt,grant:g.grant,authorityStoreId:storeId}:null;
  },correctClaim(g){return permit&&!!sql.prepare("SELECT 1 FROM claims WHERE id=?").get(g.attempt.leaseId);}};
  const native={
    async serializable(run) {
      entries++;model.exec("BEGIN IMMEDIATE");
      let value;
      try{
        value=await run(model);
        if(mode==="duplicate-callback")await run(model);
        model.exec("COMMIT");
      }catch(error){model.exec("ROLLBACK");throw error;}
      return {value:mode==="detached-handle"?{...value}:value,wait:async()=>{if(mode==="wait-unknown")throw Error("synthetic acknowledgment withheld");}};
    },
    async readWitness(tx,leaseId){
      return JSON.parse(tx.prepare("SELECT value FROM witnesses WHERE lease_id=?").get(leaseId)?.value??"null");
    },
    async stagePageSave(tx,claim,c){
      business++;
      assert.equal(tx,model);assert.equal(tx.isTransaction,true);
      const identity={accountId:claim.attempt.accountId,boardId:claim.attempt.boardId,pageId:claim.attempt.pageId};
      const current=JSON.parse(tx.prepare("SELECT value FROM settings WHERE page_id=?").get(identity.pageId)?.value??"null");
      const prior=JSON.parse(tx.prepare("SELECT value FROM receipts WHERE request_id=?").get(c.requestId)?.value??"null");
      const result=decide(snapshot(current,identity,claim.attempt.membershipEpoch),c,identity,hash,prior);
      if(!result.replay){
        tx.prepare("INSERT INTO receipts VALUES(?,?)").run(c.requestId,JSON.stringify({...identity,...result.receipt,fingerprint:hash}));
        if(result.receipt.changed){
          tx.prepare("INSERT INTO settings VALUES(?,?)").run(identity.pageId,JSON.stringify({...identity,
            membershipEpoch:claim.attempt.membershipEpoch,version:result.snapshot.version,...result.snapshot.rules}));
          tx.exec("INSERT INTO write_events DEFAULT VALUES");
        }
      }
      if(mode==="permit-loss")permit=false;
      return {receipt:mode==="bad-receipt"?{...result.receipt,requestId:"other"}:result.receipt,replay:result.replay};
    },
    stageNewWitness(tx,w){
      assert.equal(tx,model);assert.equal(tx.isTransaction,true);
      if(mode==="fail-marker")throw Error("synthetic witness staging failure");
      tx.prepare("INSERT INTO witnesses VALUES(?,?)").run(w.id,JSON.stringify(w));
    },
  };
  const save=createPageAttemptWitnessSave(authority,native,{enabled:true});
  const count=()=>({business,entries,claim:sql.prepare("SELECT COUNT(*) AS n FROM claims").get().n,
    receipt:model.prepare("SELECT COUNT(*) AS n FROM receipts").get().n,
    row:model.prepare("SELECT COUNT(*) AS n FROM settings").get().n,
    witness:model.prepare("SELECT COUNT(*) AS n FROM witnesses").get().n,
    write:model.prepare("SELECT COUNT(*) AS n FROM write_events").get().n});
  return {a,b,save,authority,native,count,setMode(v){mode=v;},
    witness:g=>native.readWitness(model,g.attempt.leaseId),
    reopen(){model.close();model=new DatabaseSync(file);},
    seedLegacyReceipt(){
      const receipt={accountId:a.attempt.accountId,boardId:a.attempt.boardId,pageId:a.attempt.pageId,
        membershipEpoch:command.membershipEpoch,requestId:command.requestId,version:1,changed:true,fingerprint:hash};
      model.prepare("INSERT INTO receipts VALUES(?,?)").run(command.requestId,JSON.stringify(receipt));
    },
  };
}

test("unmounted by default and malformed or non-Page input never consumes a claim", async t=>{
  const f=fixture(t);
  assert.equal(createPageAttemptWitnessSave(f.authority,f.native),undefined);
  for(const v of [{...f.a,tokenScopes:["board:write"]},{...f.a,tokenScopes:["page:personalize","board:read"]},
    {...f.a,tokenScopes:["page:personalize","page:personalize"]},{...f.a,expiresAtMs:Date.now()-1},
    {...f.a,attempt:{...f.a.attempt,fingerprint:"b".repeat(64)}}])
    assert.equal((await f.save(v,command)).kind,"denied");
  assert.equal((await f.save(f.a,{...command,pageId:"not-in-command"})).kind,"denied");
  assert.deepEqual(f.count(),{business:0,entries:0,claim:0,receipt:0,row:0,witness:0,write:0});
});
test("exact one-shot claim and witness; retrying same lease neither submits nor overwrites",async t=>{
  const f=fixture(t);
  const one=await f.save(f.a,command);
  assert.equal(one.kind,"confirmed");
  assert.equal(one.witness.id,f.a.attempt.leaseId);assert.equal(one.witness.businessReplay,false);
  assert.equal((await f.save(f.a,command)).kind,"not-claimed");
  assert.deepEqual(await f.witness(f.a),one.witness);
  assert.deepEqual(f.count(),{business:1,entries:1,claim:1,receipt:1,row:1,witness:1,write:1});
});
test("same requestId in a new lease records only its own replay witness; old marker remains byte-identical",async t=>{
  const f=fixture(t), first=await f.save(f.a,command),replayed=await f.save(f.b,command);
  assert.equal(replayed.kind,"confirmed");assert.equal(replayed.witness.businessReplay,true);
  assert.equal(replayed.witness.id,f.b.attempt.leaseId);
  assert.deepEqual(replayed.receipt,first.receipt);
  assert.deepEqual(await f.witness(f.a),first.witness);
  assert.deepEqual(f.count(),{business:2,entries:2,claim:2,receipt:1,row:1,witness:2,write:1});
});
test("business receipt without a marker cannot populate a missing original witness",async t=>{
  const f=fixture(t);f.seedLegacyReceipt();
  const r=await f.save(f.b,command);
  assert.equal(r.witness.businessReplay,true);assert.equal(await f.witness(f.a),null);
  const proof=projectPrivateAttemptWitness(storeId,await f.witness(f.b));
  const read=createPageWriteReconciliationClassifier({storeId,readClosedOriginalAttempt:()=>proof});
  assert.equal(read(reservation(f.a.attempt)).kind,"hold");
  assert.equal(read(reservation(f.b.attempt)).kind,"eligible");
  assert.equal(f.count().write,0);
});
test("marker staging failure rolls back settings and receipt but keeps the original durable claim",async t=>{
  const f=fixture(t);f.setMode("fail-marker");
  assert.deepEqual(await f.save(f.a,command),{kind:"unknown"});
  assert.equal((await f.save(f.a,command)).kind,"not-claimed");
  assert.deepEqual(f.count(),{business:1,entries:1,claim:1,receipt:0,row:0,witness:0,write:0});
});
test("lost acknowledgment stays unknown; authoritative reopen finds only its exact attempt witness",async t=>{
  const f=fixture(t);f.setMode("wait-unknown");
  assert.deepEqual(await f.save(f.a,command),{kind:"unknown"});f.reopen();
  const w=await f.witness(f.a);
  assert.equal(projectPrivateAttemptWitness("anything-else",w),null);
  const proof=projectPrivateAttemptWitness(storeId,w);
  const read=createPageWriteReconciliationClassifier({storeId,readClosedOriginalAttempt:()=>proof});
  assert.ok(Object.isFrozen(proof.commitWitness.grant));
  assert.deepEqual(proof.commitWitness.grant,grant);
  const a=reservation(f.a.attempt), unclaimed={...a};
  const {nativeClaim:_,...legacy}=JSON.parse(unclaimed.operation_identity);
  unclaimed.operation_identity=JSON.stringify(legacy);
  assert.equal(read(a).outcome,"committed");
  assert.equal(read(unclaimed).kind,"hold");
  assert.equal(read(reservation(f.b.attempt)).kind,"hold");
  assert.deepEqual(f.count(),{business:1,entries:1,claim:1,receipt:1,row:1,witness:1,write:1});
});
test("stale verified grant cannot acquire an exact claim",async t=>{
  const f=fixture(t);
  assert.deepEqual(await f.save({...f.a,grant:{...f.a.grant,grantVersion:2}},command),{kind:"not-claimed"});
  assert.equal(f.count().entries,0);assert.equal(f.count().witness,0);
});
for(const scenario of ["duplicate-callback","permit-loss","bad-receipt"])
  test(`${scenario} never commits the business write or any witness`,async t=>{
    const f=fixture(t);f.setMode(scenario);
    assert.deepEqual(await f.save(f.a,command),{kind:"unknown"});
    assert.deepEqual(f.count(),{business:1,entries:1,claim:1,receipt:0,row:0,witness:0,write:0});
  });

test("a detached handle cannot certify the original attempt even with equal-looking result",async t=>{
  const f=fixture(t);f.setMode("detached-handle");
  assert.deepEqual(await f.save(f.a,command),{kind:"unknown"});
  assert.equal((await f.witness(f.a)).id,f.a.attempt.leaseId);assert.equal(f.count().claim,1);
});
