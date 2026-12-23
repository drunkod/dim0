import test from "node:test";
import assert from "node:assert/strict";
import { createPageWriteReconciliationClassifier } from "./personal-page-write-reconciliation.ts";

const uid=n=>`00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
const storeId="fixture-private-native-store";
const grant=Object.freeze({clientId:"original-client",resource:"http://localhost/original",grantVersion:3});
const nativeClaim=Object.freeze({authorityStoreId:storeId,...grant});
const txn="0123456789abcdef".repeat(2);
const attempt=Object.freeze({
  leaseId:uid(1),grantId:"fixture-original-grant",admissionId:uid(1),openedAtMs:500,subjectId:"fixture-subject",
  accountId:uid(2),boardId:uid(3),layerId:null,pageId:uid(4).replaceAll("-",""),
  membershipEpoch:uid(5),lifetimeId:uid(6),requestId:"same-request",expectedVersion:4,fingerprint:"a".repeat(64),
});
const row=Object.freeze({
  id:attempt.leaseId,grant_id:attempt.grantId,admission_id:attempt.admissionId,
  opened_at_ms:attempt.openedAtMs,tool_name:"page-personalize-save",
  verified_subject_id:attempt.subjectId,verified_board_id:attempt.boardId,
  operation_identity:JSON.stringify({tool:"page-personalize-save",accountId:attempt.accountId,boardId:attempt.boardId,
    layerId:attempt.layerId,pageId:attempt.pageId,membershipEpoch:attempt.membershipEpoch,lifetimeId:attempt.lifetimeId,
    requestId:attempt.requestId,expectedVersion:attempt.expectedVersion,fingerprint:attempt.fingerprint,nativeClaim}),
});
const closed=Object.freeze({kind:"closed-original-native-attempt",attempt});
const witness=Object.freeze({kind:"native-committed-attempt",storeId,attempt,grant,changed:true,version:5});
const correlation=Object.freeze({kind:"durable-original-submission",storeId,attempt,grant,txId:txn});
const outcome=outcome=>({kind:"native-terminal-settlement",storeId,txId:txn,outcome});
const decide=(evidence,input=row)=>createPageWriteReconciliationClassifier({
  storeId,readClosedOriginalAttempt:()=>evidence,
})(input);
const held=(evidence,input)=>assert.equal(decide(evidence,input).kind,"hold");

test("exact native commit witness returns an immutable plan for only the original row",()=>{
  const copied={...row,unrelated:"not for SQL"};
  const classifier=createPageWriteReconciliationClassifier({
    storeId,readClosedOriginalAttempt(actual){assert.deepEqual(actual,attempt);assert.ok(Object.isFrozen(actual));
      return {...closed,commitWitness:witness};},
  });
  const result=classifier(copied);
  assert.deepEqual(result,{kind:"eligible",outcome:"committed",proof:"attempt-witness",reservation:row});
  assert.ok(Object.isFrozen(result));assert.ok(Object.isFrozen(result.reservation));
  copied.id=uid(9);assert.equal(result.reservation.id,row.id);
  assert.deepEqual(classifier({...row}),result);
});
test("no-op own witness carries its current version",()=>{
  assert.equal(decide({...closed,commitWitness:{...witness,changed:false,version:4}}).outcome,"committed");
  held({...closed,commitWitness:{...witness,changed:false}});
});
test("same requestId with a later attempt does not authorize original lease settlement",()=>{
  const retry={...attempt,leaseId:uid(8),admissionId:uid(8),openedAtMs:510};
  held({...closed,attempt:retry,commitWitness:{...witness,attempt:retry}});
  held({...closed,commitWitness:{...witness,attempt:retry}});
  held({...closed,correlation:{...correlation,attempt:retry},terminal:outcome("accepted")});
});
test("exact durable native transaction correlation permits accepted and rejected, never uncorrelated rejection",()=>{
  for (const [verdict,expected] of [["accepted","committed"],["rejected","rejected"]]) {
    const result=decide({...closed,correlation,terminal:outcome(verdict)});
    assert.equal(result.outcome,expected);
    assert.equal(result.proof,"native-transaction");
    assert.deepEqual(result.reservation,row);
    assert.deepEqual(decide({...closed,terminal:outcome(verdict)}),{kind:"hold",reason:"not-proven"});
  }
});
test("cross-store links, another transaction, and re-labeled open IDs do not qualify",()=>{
  held({...closed,commitWitness:{...witness,storeId:"another-store"}});
  held({...closed,correlation:{...correlation,storeId:"another-store"},terminal:outcome("accepted")});
  held({...closed,correlation,terminal:{...outcome("accepted"),storeId:"another-store"}});
  held({...closed,correlation,terminal:{...outcome("accepted"),txId:"f".repeat(32)}});
  held({...closed,correlation:{...correlation,kind:"mutable-open-id"},terminal:outcome("accepted")});
});
test("every persisted identity coordinate has to match",()=>{
  for(const key of Object.keys(attempt)) {
    const value=attempt[key];
    const changed={...attempt,[key]:typeof value==="number" ? value+1 : "different"};
    held({...closed,commitWitness:{...witness,attempt:changed}});
  }
});
test("receipt alone, missing evidence, timeout, worker exit or in-flight status remain held",()=>{
  held(null);
  held({kind:"receipt",requestId:attempt.requestId,version:5});
  held({kind:"timeout",attempt});
  held({kind:"worker-exited",attempt});
  held({...closed});
  held({...closed,correlation});
  held({...closed,correlation,terminal:{...outcome("accepted"),outcome:"pending"}});
  held({...closed,receipt:{requestId:attempt.requestId,version:5},workerTerminated:true});
});
test("conflicting definitive evidence cannot clear, even if each part otherwise matches",()=>{
  assert.deepEqual(decide({...closed,commitWitness:witness,correlation,terminal:outcome("rejected")}),
    {kind:"hold",reason:"conflicting-evidence"});
});
test("bad ledger rows do not even consult the authority",()=>{
  const read=createPageWriteReconciliationClassifier({storeId,readClosedOriginalAttempt(){assert.fail("invalid ledger read");}});
  for(const candidate of [null,{...row,tool_name:"board-write"},{...row,operation_identity:"{"},
    {...row,admission_id:uid(9)},{...row,verified_board_id:uid(9)},
    {...row,operation_identity:JSON.stringify({...JSON.parse(row.operation_identity),expectedVersion:"4"})}]) {
    assert.deepEqual(read(candidate),{kind:"hold",reason:"invalid-reservation"});
  }
});
test("unclaimed or malformed original metadata never consults native authority",()=>{
  const read=createPageWriteReconciliationClassifier({storeId,readClosedOriginalAttempt(){assert.fail("unverified claim read");}});
  for(const claim of [undefined,null,[],{clientId:grant.clientId,resource:grant.resource,grantVersion:3},
    {...nativeClaim,authorityStoreId:" "},{...nativeClaim,clientId:" "},{...nativeClaim,resource:" "},
    {...nativeClaim,grantVersion:"3"},{...nativeClaim,grantVersion:0},{...nativeClaim,grantVersion:2147483648}]) {
    const input={...row,operation_identity:JSON.stringify({...JSON.parse(row.operation_identity),nativeClaim:claim})};
    assert.deepEqual(read(input),{kind:"hold",reason:"invalid-reservation"});
  }
});
test("native committed metadata is exact for both witness and correlation, with no substitutes",()=>{
  for(const unverified of [undefined,null,{...grant,clientId:grant.clientId+" "},
    {...grant,resource:grant.resource+"/"},{...grant,grantVersion:grant.grantVersion+1},
    {...grant,grantVersion:String(grant.grantVersion)},Object.create(grant)]) {
    held({...closed,commitWitness:{...witness,grant:unverified}});
    held({...closed,correlation:{...correlation,grant:unverified},terminal:outcome("accepted")});
  }
  const differentAuthority=createPageWriteReconciliationClassifier({
    storeId:"other-store",readClosedOriginalAttempt(){assert.fail("wrong authority read");},
  });
  assert.deepEqual(differentAuthority(row),{kind:"hold",reason:"mismatch"});
});
test("authority failure remains pending",()=>{
  const read=createPageWriteReconciliationClassifier({storeId,readClosedOriginalAttempt(){throw Error("unavailable");}});
  assert.deepEqual(read(row),{kind:"hold",reason:"authority-unavailable"});
});
