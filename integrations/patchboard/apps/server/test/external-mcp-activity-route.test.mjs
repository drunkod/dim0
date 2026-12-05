import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID as uid} from "node:crypto";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {getMigrations} from "better-auth/db/migration";
import {makeSignature} from "better-auth/crypto";
import {createJazz,sqlite} from "jazz-tools/backend";
import {app} from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with {type:"json"};
import {configuredLocalMcpActivity} from "../src/external-mcp-activity.ts";

process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;
const origin="https://wave81-activity.localhost",path="/patchboard-private/api/agent-activity";
test("local activity projection is default off and session/current-member authorized, strictly bounded and no-store",async()=>{
  for(const flag of [undefined,"0","true",""])assert.equal(configuredLocalMcpActivity(origin,flag),undefined);
  assert.equal(configuredLocalMcpActivity("https://example.com","1"),undefined);
  const local=configuredLocalMcpActivity(origin,"1"),restarted=configuredLocalMcpActivity(origin,"1");assert.ok(local&&restarted);
  const root=await mkdtemp(join(tmpdir(),"dim0-wave81-activity-route-"));
  Object.assign(process.env,{PATCHBOARD_PRIVATE_ROOT:join(root,"auth-fixture"),PATCHBOARD_PRIVATE_ORIGIN:origin,PATCHBOARD_PRIVATE_DIM0_ONLY:"1",PATCHBOARD_ACCOUNT_DELETION_DRAIN_ENABLED:"1"});
  const {auth}=await import("../src/private-auth/auth.ts");
  const {closePrivateAuthDatabase}=await import("../src/private-auth/db.ts");
  const {privateBoardRequest}=await import("../src/private-board-routes.ts");
  const ctx=await auth.$context;await (await getMigrations(auth.options)).runMigrations();
  const server=await createJazz({app,permissions,store:sqlite({path:join(root,"jazz")}),authenticate:()=>null}).ready();
  const db=server.db,board=uid(),foreign=uid(),subjects=[uid(),uid(),uid()],accounts=new Map(subjects.map(s=>[s,uid()]));
  const headers=new Map();
  try{
    for(const subject of subjects){
      await ctx.internalAdapter.createUser({id:subject,name:"Disposable",email:undefined,emailVerified:false},{method:"passkey"});
      const session=await ctx.internalAdapter.createSession(subject);assert.ok(session);
      const cookie=ctx.authCookies.sessionToken.name+"="+session.token+"."+await makeSignature(session.token,ctx.secret);
      const h=new Headers({cookie,"x-expected-subject-id":subject,"x-expected-account-id":accounts.get(subject)});
      assert.equal((await auth.api.getSession({headers:h})).user.id,subject);headers.set(subject,h);
    }
    const [owner,viewer,outsider]=subjects;
    await db.insert(app.boards,{title:"Fixture activity",ownerId:accounts.get(owner)},{id:board}).wait({tier:"global"});
    await db.insert(app.boards,{title:"Unrelated fixture",ownerId:accounts.get(outsider)},{id:foreign}).wait({tier:"global"});
    await db.insert(app.boardMembers,{boardId:board,userId:accounts.get(viewer),role:"viewer"}).wait({tier:"global"});
    let snapshots=0;
    const tracked={...local,snapshot:id=>{snapshots++;return local.snapshot(id)}};
    const resolve=async subject=>{assert.ok(accounts.has(subject));return accounts.get(subject)};
    const request=async(subject,query="board_id="+board,options={},tracker=tracked)=>{
      const h=new Headers(subject?headers.get(subject):undefined);
      for(const [key,value] of Object.entries(options.headers??{})){if(value===null)h.delete(key);else h.set(key,value)}
      const response=await privateBoardRequest(new Request(origin+path+"?"+query,{method:options.method??"GET",headers:h}),db,resolve,tracker===null?undefined:tracker);
      assert.equal(response.headers.get("cache-control"),"no-store");
      return {status:response.status,body:await response.json()};
    };
    assert.equal((await request(owner,undefined,{},null)).status,404);
    assert.equal((await request(null)).status,401);
    assert.equal((await request(outsider)).status,403);
    assert.equal((await request(owner,"board_id="+foreign)).status,403);
    assert.equal((await request(owner,undefined,{headers:{"x-expected-subject-id":viewer}})).status,403);
    assert.equal((await request(owner,undefined,{headers:{"x-expected-account-id":null}})).status,403);
    assert.equal((await request(owner,undefined,{headers:{origin:"https://other.invalid"}})).status,403);
    assert.equal((await request(owner,undefined,{method:"POST"})).status,405);
    for(const q of ["board_id=bad","board_id="+board+"&board_id="+board,"board_id="+board+"&extra=1",""])assert.equal((await request(owner,q)).status,400);
    assert.equal(snapshots,0);
    const empty=await request(owner);assert.equal(empty.status,200);assert.equal(empty.body.status,"unknown");assert.equal(empty.body.active_count,0);
    const handle=local.begin(board,"create_canvas_entity");assert.ok(handle);
    const active=await request(viewer);assert.equal(active.status,200);assert.equal(active.body.status,"active");assert.equal(active.body.active_count,1);assert.ok(active.body.seq>empty.body.seq);
    handle.complete("committed");
    const recent=await request(owner);assert.equal(recent.body.status,"recent");assert.equal(recent.body.last_tool,"create_canvas_entity");assert.equal(recent.body.last_result,"committed");assert.equal(recent.body.active_count,0);
    assert.deepEqual(Object.keys(recent.body).sort(),["active_count","board_id","epoch","last_result","last_tool","seq","status"]);
    const fresh=await request(owner,undefined,{},restarted);assert.equal(fresh.body.status,"unknown");assert.notEqual(fresh.body.epoch,recent.body.epoch);
    const failed=await request(owner,undefined,{},{...tracked,snapshot:()=>{throw Error("private diagnostic")}});
    assert.deepEqual(failed,{status:503,body:{error:"ACTIVITY_UNAVAILABLE"}});
    assert.equal(snapshots,3);
    console.log("WAVE81_AUTHORIZED_ACTIVITY_ROUTE_PASS "+JSON.stringify({flagOff404:true,unauthenticated401:true,nonmember403:true,scopeDenied:true,viewerRead:true,noStore:true,strictQuery:true,activeCount:1,recentCommitted:true,restartUnknown:true,safeFields:Object.keys(recent.body).sort(),newGrant:false}));
  }finally{await server.close();closePrivateAuthDatabase();await rm(root,{recursive:true,force:true})}
});
