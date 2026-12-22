import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { installGrantAdmissionLedger, admitVerifiedMcpGrant, revokeVerifiedSubjectGrant } from "./grant-admission.ts";
import { createPagePersonalizationWriteFence } from "./personal-page-write-fence.ts";

const uid=n=>`00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
const resource="http://localhost/isolated-page";
const scope="page:personalize";
const createGrant=()=>({grantId:"grant-a",subjectId:"subject-a",clientId:"client-a",resource,
  grantVersion:1,expiresAtMs:Date.now()+60_000,tokenScopes:[scope],
  binding:{accountId:uid(1),boardId:uid(2),pageId:uid(3).replaceAll("-",""),layerId:null,membershipEpoch:uid(4),lifetimeId:uid(5)}});
class DefinitiveTestRejection extends Error {}
function fixture(t) {
  const db=new DatabaseSync(":memory:");t.after(()=>db.close());
  db.exec(`CREATE TABLE patchboard_oauth_grant (
    id TEXT PRIMARY KEY, user_id TEXT, client_id TEXT, board_id TEXT, revoked_at_ms INTEGER);
    CREATE TABLE oauthConsent(referenceId TEXT,userId TEXT,clientId TEXT,scopes TEXT,resources TEXT)`);
  installGrantAdmissionLedger(db);
  const a=createGrant();
  db.prepare("INSERT INTO patchboard_oauth_grant VALUES(?,?,?,?,NULL,1)").run(a.grantId,a.subjectId,a.clientId,a.binding.boardId);
  const setConsent=(scopes=[scope],res=[resource])=>{
    db.exec("DELETE FROM oauthConsent");
    db.prepare("INSERT INTO oauthConsent VALUES(?,?,?,?,?)").run(a.grantId,a.subjectId,a.clientId,JSON.stringify(scopes),JSON.stringify(res));
  };
  setConsent();
  let original=JSON.stringify(a.binding);
  const host={resource,matchesOriginalGrantLocked(grant){assert.equal(db.isTransaction,true);
    return JSON.stringify(grant.binding)===original;},
    isDefinitiveJazzRejection:e=>e instanceof DefinitiveTestRejection};
  const command={membershipEpoch:a.binding.membershipEpoch,requestId:"req-a",expectedVersion:0,
    rules:{hideOptionalDescription:true,meetingPlace:"first"}};
  const fence=createPagePersonalizationWriteFence(db,host,{enabled:true});
  const rows=()=>db.prepare("SELECT grant_id,tool_name,operation_identity FROM patchboard_mcp_write_lease ORDER BY id").all();
  const ok=async(b,c,permit)=>{permit(b);return {persisted:true,receipt:{
    membershipEpoch:c.membershipEpoch,requestId:c.requestId,version:c.expectedVersion+1,changed:true}};};
  return {db,a,command,fence,rows,host,ok,setConsent,setOriginal(b){original=JSON.stringify(b);}};
}
test("disabled by default and Page-only cannot enter existing Board admission", t=>{
  const x=fixture(t);
  assert.equal(createPagePersonalizationWriteFence(x.db,x.host),undefined);
  assert.equal(admitVerifiedMcpGrant(x.db,{id:x.a.grantId,userId:x.a.subjectId,clientId:x.a.clientId,boardId:x.a.binding.boardId},new Set([scope])),null);
  assert.deepEqual(x.rows(),[]);
});
test("reject unauthorized/mixed/duplicate Page scopes, stale grants and unknown consent",async t=>{
  const x=fixture(t);
  for(const tokenScopes of [["board:write"],[scope,"board:read"],[scope,"board:write"],[scope,"table:create"],[scope,scope],[]]) {
    assert.equal((await x.fence.write({...x.a,tokenScopes},x.command,x.ok)).kind,"denied");
  }
  assert.equal((await x.fence.write({...x.a,expiresAtMs:Date.now()-1},x.command,x.ok)).kind,"denied");
  assert.equal((await x.fence.write({...x.a,grantVersion:2},x.command,x.ok)).kind,"denied");
  assert.equal((await x.fence.write({...x.a,subjectId:"B"},x.command,x.ok)).kind,"denied");
  assert.equal((await x.fence.write({...x.a,binding:{...x.a.binding,lifetimeId:uid(6)}},x.command,x.ok)).kind,"denied");
  for (const [scopes,resources] of [[[scope,"board:write"],[resource]],[[scope],["http://wrong.test"]],[[scope],[resource,resource]]]){
    x.setConsent(scopes,resources);assert.equal((await x.fence.write(x.a,x.command,x.ok)).kind,"denied");
  }
  x.setConsent();
  x.db.exec("INSERT INTO oauthConsent SELECT * FROM oauthConsent");
  assert.equal((await x.fence.write(x.a,x.command,x.ok)).kind,"denied");
  assert.deepEqual(x.rows(),[]);
});
test("intent identity is canonical and exact durable receipt settles only its reservation",async t=>{
  const x=fixture(t); let oldPermit;
  const r=await x.fence.write(x.a,x.command,async(b,c,permit)=>{
    oldPermit=permit;
    assert.equal(x.rows()[0].tool_name,"page-personalize-save");
    const id=JSON.parse(x.rows()[0].operation_identity);
    assert.equal(id.pageId,x.a.binding.pageId);assert.equal(id.layerId,null);
    assert.equal(id.expectedVersion,0);assert.equal(id.requestId,x.command.requestId);
    assert.match(id.fingerprint,/^[a-f0-9]{64}$/);assert.equal(id.rules,undefined);
    assert.throws(()=>permit({...b,accountId:uid(10)}),/PAGE_SAVE_ADMISSION_LOST/);
    return x.ok(b,c,permit);
  });
  assert.equal(r.kind,"committed");assert.equal(r.leaseReleased,true);assert.deepEqual(x.rows(),[]);
  assert.throws(()=>oldPermit(x.a.binding),/PAGE_SAVE_ADMISSION_LOST/);
});
test("Pending denies new Page work, but exact existing admitted write can resolve",async t=>{
  const x=fixture(t);
  const r=await x.fence.write(x.a,x.command,async(b,c,permit)=>{
    x.db.prepare("INSERT INTO patchboard_grant_disconnect_pending VALUES(?,?,?,?,?,?)")
      .run(x.a.grantId,x.a.subjectId,x.a.clientId,1,"self:subject-a:req-d",10);
    assert.equal((await x.fence.write(x.a,x.command,x.ok)).kind,"denied");
    assert.throws(()=>revokeVerifiedSubjectGrant(x.db,x.a.subjectId,{
      grantId:x.a.grantId,clientId:x.a.clientId,expectedVersion:1,requestId:"req-d"}),{name:"GrantDrainPending"});
    return x.ok(b,c,permit);
  });
  assert.equal(r.kind,"committed");assert.equal(r.leaseReleased,true);
  assert.equal(revokeVerifiedSubjectGrant(x.db,x.a.subjectId,{
    grantId:x.a.grantId,clientId:x.a.clientId,expectedVersion:1,requestId:"req-d"}).committedVersion,2);
  assert.equal((await x.fence.write(x.a,x.command,x.ok)).kind,"denied");
});
test("exact definitive rejection settles; ordinary errors, no permit, and mismatched receipts remain pending",async t=>{
  const x=fixture(t);
  const r=await x.fence.write(x.a,x.command,async(b,c,permit)=>{permit(b);throw new DefinitiveTestRejection();});
  assert.deepEqual(r,{kind:"rejected",leaseReleased:true});assert.deepEqual(x.rows(),[]);
  assert.deepEqual(await x.fence.write(x.a,x.command,async(b,c,permit)=>{permit(b);throw Error("timeout");}),{kind:"unknown"});
  assert.deepEqual(await x.fence.write(x.a,x.command,async(b,c,permit)=>{
    const r=await x.ok(b,c,permit);return {...r,receipt:{...r.receipt,requestId:"foreign"}};
  }),{kind:"unknown"});
  assert.deepEqual(await x.fence.write(x.a,x.command,async(b,c)=>x.ok(b,c,()=>undefined)),{kind:"unknown"});
  assert.equal(x.rows().length,3);
  assert.throws(()=>revokeVerifiedSubjectGrant(x.db,x.a.subjectId,{
    grantId:x.a.grantId,clientId:x.a.clientId,expectedVersion:1,requestId:"req-d"}),{name:"GrantDrainPending"});
});
test("fences successor lifetime during a save and never treats loss of admission as rollback",async t=>{
  const x=fixture(t);
  assert.deepEqual(await x.fence.write(x.a,x.command,async(b,c,permit)=>{
    permit(b);x.setOriginal({...b,lifetimeId:uid(9)});return x.ok(b,c,permit);
  }),{kind:"unknown"});
  assert.equal(x.rows().length,1);
});
test("confirmed Jazz outcome stays committed if SQL lease release fails",async t=>{
  const x=fixture(t);
  const r=await x.fence.write(x.a,x.command,async(b,c,permit)=>{
    const result=await x.ok(b,c,permit);
    x.db.exec("CREATE TRIGGER stop_delete BEFORE DELETE ON patchboard_mcp_write_lease BEGIN SELECT RAISE(ABORT,'fixture');END");
    return result;
  });
  assert.equal(r.kind,"committed");assert.equal(r.leaseReleased,false);assert.equal(x.rows().length,1);
});
