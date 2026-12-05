import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID as uid} from "node:crypto";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {execFileSync} from "node:child_process";
import {getMigrations} from "better-auth/db/migration";
import {makeSignature} from "better-auth/crypto";
import {createJazz,sqlite} from "jazz-tools/backend";
import {app} from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with {type:"json"};
import {rememberJazzMemberIdentity} from "../src/private-auth/member-directory.ts";

process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;
const origin="https://wave76-unbound-fixture.localhost",path="/patchboard-private/api/assistant-model/complete";
const query="SELECT id,subject_id,operation,worker_id,opened_at_ms,operation_identity FROM patchboard_account_work_lease WHERE subject_id=? ORDER BY id";
test("unbound managed completion settles only its own admitted lease, without consuming prompt, including durable reopen",{timeout:90000},async()=>{
  const root=await mkdtemp(join(tmpdir(),"dim0-wave76-unbound-"));
  Object.assign(process.env,{PATCHBOARD_PRIVATE_ROOT:join(root,"auth-fixture"),PATCHBOARD_PRIVATE_ORIGIN:origin,
    PATCHBOARD_PRIVATE_DIM0_ONLY:"1",PATCHBOARD_ACCOUNT_DELETION_DRAIN_ENABLED:"1"});
  const {auth}=await import("../src/private-auth/auth.ts");
  const {privateAuthDatabase,closePrivateAuthDatabase}=await import("../src/private-auth/db.ts");
  const {privateAuthConfig}=await import("../src/private-auth/config.ts");
  const {privateBoardRequest}=await import("../src/private-board-routes.ts");
  const {nativeAccountWorkerId}=await import("../src/account-adapters/account-native-work.ts");
  const ctx=await auth.$context;
  await (await getMigrations(auth.options)).runMigrations();
  const sql=privateAuthDatabase(),server=await createJazz({app,permissions,store:sqlite({path:join(root,"jazz")}),authenticate:()=>null}).ready();
  const subject=uid(),account=uid();
  let closed=false;
  try{
    await ctx.internalAdapter.createUser({id:subject,name:"Disposable",email:undefined,emailVerified:false},{method:"passkey"});
    const session=await ctx.internalAdapter.createSession(subject);assert.ok(session);
    const cookie=ctx.authCookies.sessionToken.name+"="+session.token+"."+await makeSignature(session.token,ctx.secret);
    const headers=new Headers({cookie,origin,"content-type":"application/json","x-expected-account-id":account,"x-expected-subject-id":subject});
    assert.equal((await auth.api.getSession({headers})).user.id,subject);
    rememberJazzMemberIdentity(sql,account,subject);
    const request=new Request(origin+path,{method:"POST",headers,body:JSON.stringify({model:"auto",messages:[{role:"user",content:"Disposable unread prompt"}]})});
    assert.deepEqual(sql.prepare(query).all(subject),[]);
    let admitted,fetchCalls=0;
    const savedFetch=globalThis.fetch;
    globalThis.fetch=async()=>{fetchCalls++;throw Error("unexpected outbound request in disposable unbound fixture")};
    let response;
    try{
      response=await privateBoardRequest(request,server.db,async s=>{
        assert.equal(s,subject);const rows=sql.prepare(query).all(subject);
        assert.equal(rows.length,1);admitted=rows[0];
        assert.equal(admitted.operation,"POST "+path);assert.equal(admitted.worker_id,nativeAccountWorkerId);
        assert.equal(admitted.operation_identity,null);
        return account;
      });
    }finally{globalThis.fetch=savedFetch}
    assert.equal(response.status,503);assert.deepEqual(await response.json(),{error:"MANAGED_MODEL_UNAVAILABLE"});
    assert.equal(request.bodyUsed,false);assert.equal(fetchCalls,0);assert.ok(admitted);
    const after=sql.prepare(query).all(subject);
    const dbPath=privateAuthConfig().databasePath;
    closePrivateAuthDatabase();closed=true;
    const reopened=JSON.parse(execFileSync(process.execPath,["--input-type=module","-e",
      'import {DatabaseSync} from "node:sqlite"; const db=new DatabaseSync(process.argv[1],{readOnly:true}); console.log(JSON.stringify(db.prepare(process.argv[2]).all(process.argv[3])));db.close();',
      dbPath,query,subject],{encoding:"utf8"}));
    console.log("WAVE76_UNBOUND_LEASE_OBSERVED "+JSON.stringify({status:503,bodyUsed:request.bodyUsed,outboundCalls:fetchCalls,admitted,after,reopened}));
    assert.deepEqual(after,[],"Known unbound rejection must settle the exact admitted lease");
    assert.deepEqual(reopened,[],"Settled lease must remain absent in a new process");
  }finally{await server.close();if(!closed)closePrivateAuthDatabase();await rm(root,{recursive:true,force:true})}
});
