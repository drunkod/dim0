import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { installGrantAdmissionLedger, revokeVerifiedSubjectGrant } from "./grant-admission.ts";
import { decide, fingerprintInput, snapshot } from "../page-private-contract.ts";
import { createPagePersonalizationWriteFence } from "./personal-page-write-fence.ts";

const uuid = n=>`00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
const binding=Object.freeze({
  accountId:uuid(1),boardId:uuid(2),pageId:uuid(3).replaceAll("-",""),layerId:null,membershipEpoch:uuid(4),lifetimeId:uuid(5),
});
const resource="http://127.0.0.1/fixture-only";
const grant=()=>({grantId:"fixture-grant",subjectId:"fixture-subject",clientId:"fixture-client",
  resource,grantVersion:1,expiresAtMs:Date.now()+60_000,tokenScopes:["page:personalize"],binding});
const command={membershipEpoch:binding.membershipEpoch,requestId:"page-edit-1",expectedVersion:0,
  rules:{hideOptionalDescription:true,meetingPlace:"first"}};
const revokeIntent={grantId:"fixture-grant",clientId:"fixture-client",expectedVersion:1,requestId:"stop-1"};
const tag="dim0-page-fence-restart-";
const self=fileURLToPath(import.meta.url);
const fixturePath=osPath=>join(osPath,"only-synthetic-authority.sqlite");
const modelPath=osPath=>join(osPath,"only-synthetic-jazz-double.sqlite");
function openAuthority(root){ const db=new DatabaseSync(fixturePath(root));db.exec("PRAGMA busy_timeout=1000");return db;}
function openModel(root){ const db=new DatabaseSync(modelPath(root));db.exec("PRAGMA busy_timeout=1000");return db;}
function setup(root){
  const g=grant(),db=openAuthority(root),model=openModel(root);
  try{
    db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;
      CREATE TABLE patchboard_oauth_grant (
        id TEXT PRIMARY KEY, user_id TEXT, client_id TEXT, board_id TEXT, revoked_at_ms INTEGER);
      CREATE TABLE oauthConsent(referenceId TEXT,userId TEXT,clientId TEXT,scopes TEXT,resources TEXT)`);
    installGrantAdmissionLedger(db);
    db.prepare("INSERT INTO patchboard_oauth_grant VALUES(?,?,?,?,NULL,1)").run(g.grantId,g.subjectId,g.clientId,g.binding.boardId);
    db.prepare("INSERT INTO oauthConsent VALUES(?,?,?,?,?)").run(
      g.grantId,g.subjectId,g.clientId,JSON.stringify(g.tokenScopes),JSON.stringify([g.resource]));
    model.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;
      CREATE TABLE fixture_settings(accountId,boardId,pageId,membershipEpoch,version,hideOptionalDescription,meetingPlace);
      CREATE TABLE fixture_receipt(id TEXT PRIMARY KEY,payload TEXT NOT NULL);
      CREATE TABLE fixture_write(seq INTEGER PRIMARY KEY)`);
  }finally{model.close();db.close();}
}
function outcomeDouble(model,mode,b,c,permit) {
  // Exception/exit placements correspond to observable timing, NOT native Jazz
  // semantics. Exact Page command decision is production code; SQLite models
  // the other store so two processes can witness real persisted test state.
  permit(b);
  model.exec("BEGIN IMMEDIATE");
  let value;
  try {
    const data=model.prepare("SELECT * FROM fixture_settings").get();
    const settings=data ? {...data,hideOptionalDescription:Boolean(data.hideOptionalDescription)} : null;
    const saved=model.prepare("SELECT payload FROM fixture_receipt WHERE id=?").get(c.requestId);
    const prior=saved?JSON.parse(saved.payload):null;
    const hash=createHash("sha256").update(fingerprintInput(c)).digest("hex");
    value=decide(snapshot(settings,b,b.membershipEpoch),c,b,hash,prior);
    permit(b);
    if(!value.replay){
      const identity={accountId:b.accountId,boardId:b.boardId,pageId:b.pageId};
      model.prepare("INSERT INTO fixture_receipt VALUES(?,?)").run(c.requestId,JSON.stringify({...identity,...value.receipt,fingerprint:hash}));
      if(value.receipt.changed){
        model.exec("DELETE FROM fixture_settings");
        model.prepare("INSERT INTO fixture_settings VALUES(?,?,?,?,?,?,?)").run(
          b.accountId,b.boardId,b.pageId,b.membershipEpoch,value.snapshot.version,
          Number(value.snapshot.rules.hideOptionalDescription),value.snapshot.rules.meetingPlace);
        model.exec("INSERT INTO fixture_write DEFAULT VALUES");
      }
    }
    if(mode==="crash-before-commit")process.exit(71);
    model.exec("COMMIT");
  } catch(error){ model.exec("ROLLBACK");throw error; }
  if(mode==="crash-after-commit")process.exit(72);
  if(mode==="unknown-after-commit")throw new Error("synthetic acknowledgment lost after durable commit");
  return {persisted:true,receipt:value.receipt};
}
async function worker(root,marker,mode){
  assert.equal(dirname(realpathSync(root)),realpathSync(tmpdir()));
  assert.ok(basename(realpathSync(root)).startsWith(tag));
  assert.match(marker,/^[a-f0-9-]{36}$/);
  assert.equal(readFileSync(join(root,"private-fixture-marker"),"utf8"),marker);
  assert.ok(["unknown-after-commit","crash-before-commit","crash-after-commit","replay","pending"].includes(mode));
  const db=openAuthority(root),model=openModel(root),g=grant();
  try{
    const fence=createPagePersonalizationWriteFence(db,{
      resource,
      matchesOriginalGrantLocked(v){return binding.pageId===v.binding.pageId && binding.lifetimeId===v.binding.lifetimeId;},
      isDefinitiveJazzRejection(){return false;},
    },{enabled:true});
    const save=c=>fence.write(g,c,async(...args)=>outcomeDouble(model,mode,...args));
    if(mode==="pending"){
      db.prepare("INSERT INTO patchboard_grant_disconnect_pending VALUES(?,?,?,?,?,?)")
        .run(g.grantId,g.subjectId,g.clientId,1,"self:fixture-subject:stop-1",Date.now());
      const a=await save(command);
      const b=await save({...command,requestId:"another-request"});
      assert.throws(()=>revokeVerifiedSubjectGrant(db,g.subjectId,revokeIntent),{name:"GrantDrainPending"});
      console.log(JSON.stringify({pid:process.pid,a,b}));
    }else console.log(JSON.stringify({pid:process.pid,result:await save(command)}));
  }finally{model.close();db.close();}
}
function fixture(t) {
  const root=mkdtempSync(join(tmpdir(),tag)),marker=randomUUID();
  t.after(()=>rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:100}));
  writeFileSync(join(root,"private-fixture-marker"),marker,{flag:"wx",mode:0o600});
  setup(root);
  const observe=()=>{
    const db=openAuthority(root),model=openModel(root);
    try{
      const leases=db.prepare("SELECT id,grant_id,admission_id,tool_name,operation_identity FROM patchboard_mcp_write_lease ORDER BY id").all();
      const grants=db.prepare("SELECT grant_version,revoked_at_ms FROM patchboard_oauth_grant").all();
      const pending=db.prepare("SELECT grant_id,request_id FROM patchboard_grant_disconnect_pending").all();
      const receipts=model.prepare("SELECT id,payload FROM fixture_receipt ORDER BY id").all();
      const settings=model.prepare("SELECT * FROM fixture_settings").all();
      const writes=model.prepare("SELECT seq FROM fixture_write ORDER BY seq").all();
      return {leases,grants,pending,receipts,settings,writes};
    }finally{model.close();db.close();}
  };
  const run=(mode,expectExit=0)=>{
    const {NODE_OPTIONS:ignored,...env}=process.env;
    const child=spawnSync(process.execPath,["--experimental-transform-types",self,"--fixture-worker",root,marker,mode],
      {env,encoding:"utf8",timeout:10_000});
    if(child.error)throw child.error;
    assert.equal(child.signal,null,child.stderr);
    assert.equal(child.status,expectExit,child.stderr);
    return expectExit===0 ? JSON.parse(child.stdout) : {pid:child.pid};
  };
  return {observe,run};
}

if (process.argv[2]==="--fixture-worker") {
  await worker(...process.argv.slice(3));
} else {
  for(const [mode,exit,committedBefore] of [
    ["unknown-after-commit",0,true],
    ["crash-after-commit",72,true],
    ["crash-before-commit",71,false],
  ]) test(`${mode}: durable lease survives; exact explicit retry settles only itself`,{timeout:20_000},t=>{
    const f=fixture(t), first=f.run(mode,exit);
    if(exit===0) assert.deepEqual(first.result,{kind:"unknown"});
    const baseline=f.observe();
    assert.equal(baseline.leases.length,1);
    assert.equal(baseline.leases[0].tool_name,"page-personalize-save");
    const q=JSON.parse(baseline.leases[0].operation_identity);
    assert.equal(q.requestId,command.requestId);assert.equal(q.expectedVersion,command.expectedVersion);
    assert.equal(baseline.receipts.length,Number(committedBefore));
    assert.equal(baseline.writes.length,Number(committedBefore));
    assert.equal(baseline.settings.length,Number(committedBefore));
    const retry=f.run("replay");
    assert.notEqual(retry.pid,first.pid);
    assert.deepEqual(retry.result,{kind:"committed",receipt:{membershipEpoch:binding.membershipEpoch,
      requestId:command.requestId,version:1,changed:true},leaseReleased:true});
    const after=f.observe();
    assert.equal(after.receipts.length,1);assert.equal(after.settings.length,1);assert.equal(after.writes.length,1);
    if(committedBefore)assert.deepEqual(after.receipts,baseline.receipts);
    assert.deepEqual(after.leases,baseline.leases,"the old unknown attempt must stay pending without proof");
    const pending=f.run("pending");
    assert.deepEqual([pending.a,pending.b],[{kind:"denied"},{kind:"denied"}]);
    const stopped=f.observe();
    assert.deepEqual(stopped.leases,after.leases);
    assert.deepEqual(stopped.writes,after.writes);
    assert.deepEqual(stopped.receipts,after.receipts);
    assert.deepEqual(stopped.grants,after.grants,"unresolved original attempt cannot turn into confirmed revocation");
    assert.equal(stopped.pending.length,1);
  });
}
