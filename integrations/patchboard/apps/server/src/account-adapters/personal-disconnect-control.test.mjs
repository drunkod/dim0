import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { installGrantAdmissionLedger, revokeVerifiedSubjectGrant } from "./grant-admission.ts";
import { createPersonalDisconnectConsumer } from "./personal-disconnect-control.ts";

function fixture(t) {
  const db = new DatabaseSync(":memory:"); t.after(()=>db.close());
  db.exec(`CREATE TABLE patchboard_oauth_grant (
    id TEXT PRIMARY KEY, user_id TEXT, client_id TEXT, board_id TEXT, revoked_at_ms INTEGER)`);
  installGrantAdmissionLedger(db);
  const grant = (id="A",userId="viewerA")=>({ id,userId,clientId:"client",boardId:"board",grantVersion:1 });
  const a=grant(), other=grant("A2"), b=grant("B","viewerB");
  for (const g of [a,other,b])
    db.prepare("INSERT INTO patchboard_oauth_grant VALUES(?,?,?,?,NULL,1)").run(g.id,g.userId,g.clientId,g.boardId);
  const faults=[], port=createPersonalDisconnectConsumer(db,f=>faults.push(f));
  const events=[];
  function bind(g,label=g.id) {
    return port.bindVerified(g,{ terminal(){ events.push(label+":terminal"); return true; }, eof(){ events.push(label+":eof"); } });
  }
  function revoke(g=a) {
    const r=revokeVerifiedSubjectGrant(db,g.userId,{grantId:g.id,clientId:g.clientId,expectedVersion:g.grantVersion,requestId:"req"},100);
    return {grantId:r.id,committedVersion:r.committedVersion,revokedAtMs:r.revokedAtMs};
  }
  return {db, a, other,b,port,events,bind,revoke,faults};
}

test("actual ledger: verified revoke retires both bound A streams once, leaves B and A2 unaffected",t=>{
  const x=fixture(t), first=x.bind(x.a,"A1"), second=x.bind(x.a,"A2-stream");
  const b=x.bind(x.b), sameUser=x.bind(x.other);
  const notice=x.revoke(); x.port.notifyCommittedDisconnect(notice); x.port.notifyCommittedDisconnect(x.revoke());
  first.transportEof(); second.reconcile(); assert.deepEqual(x.events,["A1:terminal","A1:eof","A2-stream:terminal","A2-stream:eof"]);
  b.transportEof();sameUser.transportEof();assert.deepEqual(x.events.slice(-2),["B:eof","A2:eof"]);
});
test("an unverified notice, pending alone or simple network EOF cannot assert terminal",t=>{
  const x=fixture(t);const h=x.bind(x.a);
  x.db.prepare("INSERT INTO patchboard_grant_disconnect_pending VALUES(?,?,?,?,?,?)")
    .run("A","viewerA","client",1,"self:viewerA:req",30);
  x.port.notifyCommittedDisconnect({grantId:"A",committedVersion:2,revokedAtMs:100});
  h.reconcile();assert.deepEqual(x.events,[]);
  h.transportEof();assert.deepEqual(x.events,["A:eof"]);
  x.port.notifyCommittedDisconnect(x.revoke());assert.deepEqual(x.events,["A:eof"]);
});
test("wrong hint version/time/binding dimensions and disposed handle do not retire a binding",t=>{
  const x=fixture(t), old=x.bind(x.a,"old");old.dispose();
  const current=x.bind(x.a,"current");
  const wrong=["userId","clientId","boardId","grantVersion"].map(k=>x.bind({...x.a,[k]:k==="grantVersion"?2:"other"},k));
  const n=x.revoke();old.transportEof();
  x.port.notifyCommittedDisconnect({...n,committedVersion:3});
  x.port.notifyCommittedDisconnect({...n,revokedAtMs:101});
  assert.deepEqual(x.events,[]);x.port.notifyCommittedDisconnect(n);
  assert.deepEqual(x.events,["current:terminal","current:eof"]);
  current.transportEof();for(const h of wrong) h.transportEof();
  assert.ok(x.events.slice(2).every(e=>e.endsWith(":eof")));
});
test("only committed state counts: same connection uncommitted+rollback produces no terminal",t=>{
  const x=fixture(t), h=x.bind(x.a);
  x.db.exec("BEGIN IMMEDIATE");
  x.db.prepare("UPDATE patchboard_oauth_grant SET grant_version=2,revoked_at_ms=100 WHERE id='A'").run();
  x.db.prepare("INSERT INTO patchboard_grant_revoke_receipt VALUES('A','test','fixture',2,100)").run();
  x.port.notifyCommittedDisconnect({grantId:"A",committedVersion:2,revokedAtMs:100});
  x.db.exec("ROLLBACK");h.reconcile();assert.deepEqual(x.events,[]);h.transportEof();
  assert.deepEqual(x.events,["A:eof"]);assert.deepEqual(x.faults,["authority-unavailable"]);
});
test("missed hint: reconcile, EOF, and late subscription recheck authoritative ledger",t=>{
  const x=fixture(t), h=x.bind(x.a,"reconcile"), eof=x.bind(x.a,"existing");
  x.revoke();h.reconcile();eof.transportEof();x.bind(x.a,"late");
  assert.deepEqual(x.events,["reconcile:terminal","reconcile:eof","existing:terminal","existing:eof","late:terminal","late:eof"]);
});
test("one failing synchronous host retirement does not block the rest or claim delivery",t=>{
  const x=fixture(t);
  const h=x.port.bindVerified(x.a,{terminal(){x.events.push("broken");h.transportEof();throw Error("transport lost");},eof(){x.events.push("neutral close");}});
  x.bind(x.a);x.port.notifyCommittedDisconnect(x.revoke());
  assert.deepEqual(x.events,["broken","neutral close","A:terminal","A:eof"]);
  assert.deepEqual(x.faults,["terminal-not-applied"]);
});
test("authority unavailable on EOF: unknown outcome is not terminal",t=>{
  const x=fixture(t), h=x.bind(x.a);
  x.db.exec("DROP TABLE patchboard_grant_revoke_receipt");h.transportEof();
  assert.deepEqual(x.events,["A:eof"]);assert.deepEqual(x.faults,["authority-unavailable"]);
});
test("a revoked row without its matching receipt is insufficient",t=>{
  const x=fixture(t), h=x.bind(x.a);
  x.db.prepare("UPDATE patchboard_oauth_grant SET grant_version=2,revoked_at_ms=100 WHERE id='A'").run();
  x.port.notifyCommittedDisconnect({grantId:"A",committedVersion:2,revokedAtMs:100});
  assert.deepEqual(x.events,[]);h.transportEof();assert.deepEqual(x.events,["A:eof"]);
});

test("exact Disconnect producer -> consumer: pending does not retire; confirmed only after drain; replay dedup",async t=>{
  // Only @patchboard/jazz-schema is stubbed for module loading. Any attempted Jazz
  // access fails this test. Grant drain, SQL ledger and consumer execute unchanged.
  const {registerHooks}=await import("node:module");
  const hooks=registerHooks({resolve(spec,ctx,next) {
    if(spec==="@patchboard/jazz-schema") return {shortCircuit:true,url:"data:text/javascript,"+
      encodeURIComponent("export const app=new Proxy({},{get(){throw Error('UNEXPECTED_JAZZ_ACCESS')}})")};
    return next(spec,ctx);
  }});
  let producer;
  try { ({disconnectAfterMcpWritesDrain:producer}=await import("./grant-write-drain.ts")); }
  finally { hooks.deregister(); }
  const x=fixture(t), intent={grantId:x.a.id,clientId:x.a.clientId,expectedVersion:1,requestId:"req"};
  const a=x.bind(x.a);x.bind(x.b);
  x.db.prepare("INSERT INTO patchboard_mcp_write_lease(id,grant_id,admission_id,opened_at_ms) VALUES(?,?,?,?)")
    .run("held","A","syntheticALease",20);
  const options={maxWaitMs:0,committedDisconnect:x.port};
  await assert.rejects(producer(x.db,x.a.userId,intent,options),{name:"GrantDrainPending"});
  a.reconcile();assert.deepEqual(x.events,[]);
  x.db.prepare("DELETE FROM patchboard_mcp_write_lease WHERE id=?").run("held");
  const receipt=await producer(x.db,x.a.userId,intent,options);
  assert.equal(receipt.id,"A");assert.equal(receipt.committedVersion,2);
  assert.deepEqual(await producer(x.db,x.a.userId,intent,options),receipt);
  assert.deepEqual(x.events,["A:terminal","A:eof"]);
});
