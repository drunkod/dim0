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
import {rememberJazzMemberIdentity} from "../src/private-auth/member-directory.ts";
process.env.JAZZ_APP_DIR=new URL("../../../packages/jazz-schema",import.meta.url).pathname;

test("Wave109 real authenticated asset and profile fences",{timeout:90000},async()=>{
  const root=await mkdtemp(join(tmpdir(),"dim0-wave109-ingress-"));
  process.env.PATCHBOARD_PRIVATE_ROOT=join(root,"auth-fixture");
  process.env.PATCHBOARD_PRIVATE_ORIGIN="https://wave109-ingress.localhost";
  process.env.PATCHBOARD_PRIVATE_DIM0_ONLY="1";
  const {auth}=await import("../src/private-auth/auth.ts");
  const {privateAuthDatabase,closePrivateAuthDatabase}=await import("../src/private-auth/db.ts");
  const {privateBoardRequest}=await import("../src/private-board-routes.ts");
  const ctx=await auth.$context;
  await (await getMigrations(auth.options)).runMigrations();
  const sql=privateAuthDatabase();
  const server=await createJazz({app,permissions,store:sqlite({path:join(root,"jazz")}),authenticate:()=>null}).ready();
  const origin=process.env.PATCHBOARD_PRIVATE_ORIGIN,a=uid(),b=uid(),sa=uid(),sb=uid(),board=uid();
  const headers=new Map(),accounts=new Map([[sa,a],[sb,b]]);
  const resolve=async subject=>{assert.ok(accounts.has(subject));return accounts.get(subject)};
  try{
    for(const [subject,account,name] of [[sa,a,"Owner A"],[sb,b,"Editor B"]]){
      await ctx.internalAdapter.createUser({id:subject,name,email:undefined,emailVerified:false},{method:"passkey"});
      const session=await ctx.internalAdapter.createSession(subject);assert.ok(session);
      const cookie=ctx.authCookies.sessionToken.name+"="+session.token+"."+await makeSignature(session.token,ctx.secret);
      headers.set(subject,new Headers({cookie,origin}));
      assert.equal((await auth.api.getSession({headers:headers.get(subject)})).user.id,subject);
      rememberJazzMemberIdentity(sql,account,subject);
    }
    await server.db.insert(app.boards,{ownerId:a,title:"Shared upload scope"},{id:board}).wait({tier:"global"});
    await server.db.insert(app.boardMembers,{boardId:board,userId:b,role:"editor"}).wait({tier:"global"});
    const request=(subject,path,method="GET",body,expectedSubject,expectedAccount,contentType="application/json")=>{
      const h=new Headers(headers.get(subject));
      if(body!==undefined)h.set("content-type",contentType);
      if(expectedSubject!==undefined)h.set("x-expected-subject-id",expectedSubject);
      if(expectedAccount!==undefined)h.set("x-expected-account-id",expectedAccount);
      return new Request(origin+"/patchboard-private/api/"+path,{method,headers:h,...(body===undefined?{}:{body})});
    };
    const dispatch=req=>privateBoardRequest(req,server.db,resolve);
    const read=async(subject,path)=>{const response=await dispatch(request(subject,path));assert.equal(response.status,200);return response.json()};
    const inventory=async tables=>Object.fromEntries(await Promise.all(tables.map(async name=>[name,(await server.db.all(app[name])).sort((x,y)=>x.id.localeCompare(y.id))])));
    const denied=async req=>{
      const r=await dispatch(req);assert.equal(r.status,403);assert.deepEqual(await r.json(),{error:"ACCOUNT_CHANGED"});assert.equal(req.bodyUsed,false);
    };
    const jpeg=new Uint8Array([255,216,255,224,1,2,3,4,255,217]);
    const endpoint="assets?board_id="+board,tables=["canvasAssets","canvasAssetChunks","canvasEntities"];
    const empty=await inventory(tables);assert.ok(Object.values(empty).every(rows=>rows.length===0));
    // Both accounts may write the board. Old A's headers must still stop B's
    // valid session before the body is consumed or any asset transaction.
    for(const [subject,account] of [[sa,a],[sa,b],[sb,a]]){
      await denied(request(sb,endpoint,"POST",jpeg,subject,account,"image/jpeg"));
      assert.deepEqual(await inventory(tables),empty);
    }
    const post=async(subject,account)=>{
      const r=await dispatch(request(subject,endpoint,"POST",jpeg,subject,account,"image/jpeg"));
      assert.equal(r.status,200);return r.json();
    };
    const first=await post(sa,a);
    assert.equal(first.board_id,board);assert.equal(first.byte_length,jpeg.length);
    assert.equal(first.url,"/patchboard-private/api/assets?board_id="+board+"&asset_id="+first.asset_id);
    const stored=await inventory(tables);
    assert.equal(stored.canvasAssets.length,1);assert.equal(stored.canvasAssetChunks.length,1);
    assert.equal(stored.canvasAssets[0].createdBy,a);assert.equal(stored.canvasAssets[0].sha256,first.sha256);
    assert.deepEqual(await post(sa,a),first);assert.deepEqual(await post(sb,b),first);
    assert.deepEqual(await inventory(tables),stored);
    const asset=await dispatch(request(sb,endpoint+"&asset_id="+first.asset_id));
    assert.equal(asset.status,200);assert.deepEqual(new Uint8Array(await asset.arrayBuffer()),jpeg);
    console.log("WAVE109_ASSET_INGRESS_PASS");
    const profileTables=["accountPreferences","accountPreferenceReceipts","accountPreferenceActivity"];
    const initial=await inventory(profileTables);
    const beforeA=await read(sa,"account/profile"),beforeB=await read(sb,"account/profile");
    assert.equal(beforeA.version,0);assert.equal(beforeB.version,0);
    assert.equal(beforeA.display_name,"Owner A");assert.equal(beforeB.display_name,"Editor B");
    const stale={locale:"ru-RU",expected_version:0,request_id:"wave109-stale"};
    for(const [subject,account] of [[sa,a],[sa,b],[sb,a]]){
      await denied(request(sb,"account/profile","PATCH",JSON.stringify({display_name:"Stale A name"}),subject,account));
      await denied(request(sb,"account/preferences","PATCH",JSON.stringify(stale),subject,account));
      for(const path of ["account/profile","account/preferences","account/activity"])await denied(request(sb,path,"GET",undefined,subject,account));
      assert.deepEqual(await inventory(profileTables),initial);
    }
    assert.deepEqual(await read(sa,"account/profile"),beforeA);
    assert.deepEqual(await read(sb,"account/profile"),beforeB);
    const saveLocale=async(subject,account,command)=>{
      const response=await dispatch(request(subject,"account/preferences","PATCH",JSON.stringify(command),subject,account));
      assert.equal(response.status,200);return response.json();
    };
    const command={locale:"nl-NL",expected_version:0,request_id:"wave109-valid"};
    const changed=await saveLocale(sa,a,command);
    assert.deepEqual(changed,{locale:"nl-NL",version:1,changed:true});
    const after=await inventory(profileTables);
    assert.deepEqual(await saveLocale(sa,a,command),changed);
    assert.deepEqual(await inventory(profileTables),after);
    assert.equal(after.accountPreferences.length,1);
    assert.equal(after.accountPreferenceReceipts.length,1);
    assert.equal(after.accountPreferenceActivity.length,1);
    assert.deepEqual(await read(sb,"account/profile"),beforeB);
    const name=await dispatch(request(sb,"account/profile","PATCH",JSON.stringify({display_name:"Current B name"}),sb,b));
    assert.equal(name.status,200);assert.equal((await name.json()).display_name,"Current B name");
    assert.equal((await read(sb,"account/profile")).display_name,"Current B name");
    assert.equal((await read(sa,"account/profile")).display_name,"Owner A");
    assert.deepEqual(await saveLocale(sb,b,{locale:"en",expected_version:0,request_id:"wave109-valid-b"}),{locale:"en",version:0,changed:false});
    assert.equal((await read(sa,"account/preferences")).version,1);
    assert.equal((await read(sb,"account/preferences")).version,0);
    console.log("WAVE109_PROFILE_INGRESS_PASS");
  }finally{await server.close();closePrivateAuthDatabase();await rm(root,{recursive:true,force:true})}
});
