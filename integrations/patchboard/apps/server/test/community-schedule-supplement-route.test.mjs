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
test("shared schedule supplement route: authenticated mutation, disabled gate, exact receipt and legacy update", {timeout:90000}, async()=>{
  const root=await mkdtemp(join(tmpdir(),"dim0-community-schedule-http-"));
  const origin="https://community-schedule-fixture.localhost";
  process.env.PATCHBOARD_PRIVATE_ROOT=join(root,"auth");
  process.env.PATCHBOARD_PRIVATE_ORIGIN=origin;
  process.env.PATCHBOARD_PRIVATE_DIM0_ONLY="1";
  process.env.DIM0_COMMUNITY_SCHEDULE_SUPPLEMENT="0";
  const {auth}=await import("../src/private-auth/auth.ts");
  const {privateAuthDatabase,closePrivateAuthDatabase}=await import("../src/private-auth/db.ts");
  const {privateBoardRequest}=await import("../src/private-board-routes.ts");
  const ctx=await auth.$context;
  await (await getMigrations(auth.options)).runMigrations();
  const sql=privateAuthDatabase();
  const server=await createJazz({app,permissions,store:sqlite({path:join(root,"jazz")}),authenticate:()=>null}).ready();
  const db=server.db,board=uid(),config=uid(),frame=uid(),event=uid(),rank=uid();
  const owner=uid(),editor=uid(),viewer=uid();
  const accounts=new Map(),sessionHeaders=new Map();
  const original="Начало: 2027-01-03T10:00:00Z\nКонец: 2027-01-03T12:00:00Z\nМесто сбора: южные ворота\n"+"я".repeat(4100);
  const eventPayload={
    id:event,graphUid:board,type:"note",version:1,style:{type:"rectangle"},
    label:{markdown:"Ride"},content:{markdown:original},
    properties:{nodePosition:{type:"position",position:{x:50,y:50}},nodeSize:{type:"size",size:{width:100,height:50}}}
  };
  const path="canvas/community-schedule-event";
  const commands=(version=1,field_patch={schedule_optional_description:"Optional shared prose"},additional={})=>({
    board_id:board,entity_id:event,expected_version:version,request_id:uid(),
    config_id:config,expected_config_version:1,field_patch,...additional
  });
  const seed=async(id,payload)=>{await db.insert(app.canvasEntities,{boardId:board,kind:"node",payload,version:1,updatedBy:owner,deleted:false},{id}).wait({tier:"global"})};
  const plain=(id,type,markdown,x=1,y=1,w=20,h=20)=>({
    id,graphUid:board,type:"note",version:1,style:{type},label:{markdown:id===config?"DIM0 Community Page":type},content:{markdown},
    properties:{nodePosition:{type:"position",position:{x,y}},nodeSize:{type:"size",size:{width:w,height:h}}}
  });
  const row=async id=>db.one(app.canvasEntities.where({id}));
  const dispatch=async(account,route=path,command,options={})=>{
    const method=options.method??"POST";
    const headers=new Headers(account?sessionHeaders.get(account):{origin});
    if(account)headers.set("x-expected-account-id",account);
    if(command!==undefined)headers.set("content-type","application/json");
    for(const [key,value] of Object.entries(options.headers??{})){
      if(value===null)headers.delete(key);else headers.set(key,value);
    }
    const body=options.raw!==undefined?Buffer.from(options.raw):
      command===undefined?undefined:Buffer.from(JSON.stringify(command));
    return privateBoardRequest(new Request(origin+"/patchboard-private/api/"+route,{
      method,headers,...(body===undefined?{}:{body})
    }),db,async subject=>{assert.ok(accounts.has(subject));return accounts.get(subject)});
  };
  let rejectedWithoutWrite=0;
  const response=async(account,route,command,expected,options={})=>{
    const r=await dispatch(account,route,command,options);const value=await r.json();
    assert.equal(r.status,expected,route+": "+JSON.stringify(value).slice(0,200));
    assert.equal(r.headers.get("cache-control"),"no-store");
    if(expected===405)assert.equal(r.headers.get("allow"),"POST");
    if(expected>=400)rejectedWithoutWrite++;
    return value;
  };
  const snapshot=async()=>({
    event:await row(event),config:await row(config),rank:await row(rank),
    receipts:(await db.all(app.canvasPatchReceipts.where({boardId:board}))).sort((a,b)=>a.id.localeCompare(b.id)),
    events:(await db.all(app.canvasPatchEvents.where({boardId:board}))).sort((a,b)=>a.id.localeCompare(b.id))
  });
  try{
    // Use real signed Better Auth sessions; only the users and account mapping
    // are synthetic. No direct replacement of the route's auth implementation.
    for(const [account,name] of [[owner,"Organizer"],[editor,"Editor"],[viewer,"Viewer"]]){
      const subject=uid();accounts.set(subject,account);
      await ctx.internalAdapter.createUser({id:subject,name,email:undefined,emailVerified:false},{method:"passkey"});
      const session=await ctx.internalAdapter.createSession(subject);assert.ok(session);
      const cookie=ctx.authCookies.sessionToken.name+"="+session.token+"."+await makeSignature(session.token,ctx.secret);
      const headers=new Headers({cookie,origin});
      assert.equal((await auth.api.getSession({headers})).user.id,subject);
      sessionHeaders.set(account,headers);rememberJazzMemberIdentity(sql,account,subject);
    }
    await db.insert(app.boards,{title:"Shared ride schedule",ownerId:owner,visibility:"private"},{id:board}).wait({tier:"global"});
    await db.insert(app.boardMembers,{boardId:board,userId:editor,role:"editor"}).wait({tier:"global"});
    await db.insert(app.boardMembers,{boardId:board,userId:viewer,role:"viewer"}).wait({tier:"global"});
    await seed(config,plain(config,"text",JSON.stringify({template:"schedule",frameId:frame,timeZone:"UTC"}),1000,1000,100,50));
    await seed(frame,plain(frame,"slide","",0,0,500,500));
    await seed(event,eventPayload);
    await seed(rank,plain(rank,"text","07. Independent official queue line",700,700,100,50));
    const baseline=await snapshot(),cmd=commands();
    const unchanged=async()=>assert.deepEqual(await snapshot(),baseline);
    await response(null,path,cmd,401);await unchanged();
    await response(owner,path,cmd,404);await unchanged();
    process.env.DIM0_COMMUNITY_SCHEDULE_SUPPLEMENT="1";
    await response(owner,path,undefined,405,{method:"GET"});await unchanged();
    await response(owner,path,cmd,403,{headers:{origin:null}});await unchanged();
    await response(owner,path,cmd,403,{headers:{origin:"https://other.invalid"}});await unchanged();
    await response(owner,path,cmd,403,{headers:{"x-expected-account-id":null}});await unchanged();
    await response(owner,path,cmd,403,{headers:{"x-expected-account-id":viewer}});await unchanged();
    await response(owner,path+"?other=1",cmd,400);await unchanged();
    for(const type of [null,"","text/plain","application/xml"]){
      await response(owner,path,cmd,415,{headers:{"content-type":type}});await unchanged();
    }
    await response(owner,path,cmd,413,{raw:"X".repeat(100001)});await unchanged();
    await response(owner,path,{...cmd,field_patch:{...cmd.field_patch,official_rank:4}},400);await unchanged();
    await response(viewer,path,cmd,403);await unchanged();
    await response(owner,"canvas/patch",{board_id:board,entity_id:event,expected_version:1,request_id:uid(),field_patch:cmd.field_patch},400);await unchanged();
    const committed=await response(editor,path,cmd,200,{headers:{"content-type":"Application/JSON; charset=utf-8"}});
    assert.equal(committed.version,2);assert.equal(committed.replayed,false);
    assert.deepEqual(committed.payload,{...eventPayload,version:2,communityScheduleV1:{optionalDescription:cmd.field_patch.schedule_optional_description}});
    const fresh=await snapshot();
    assert.equal(fresh.receipts.length,1);assert.equal(fresh.events.length,1);
    assert.deepEqual(fresh.rank,baseline.rank);assert.deepEqual(fresh.config,baseline.config);
    assert.equal(fresh.event.payload.content.markdown,original);
    const replay=await response(editor,path,cmd,200);
    assert.equal(replay.replayed,true);assert.equal(replay.receiptId,committed.receiptId);assert.deepEqual(await snapshot(),fresh);
    await response(editor,path,{...cmd,field_patch:{schedule_optional_description:"Changed replay"}},409);
    await response(editor,path,commands(1),409);
    await response(editor,path,commands(2,undefined,{expected_config_version:2}),409);
    await response(viewer,path,commands(2),403);
    assert.deepEqual(await snapshot(),fresh);
    // The existing application uses POST /canvas/update for legacy whole-entity
    // update. It must preserve reserved fields omitted by an old client.
    const {communityScheduleV1:reserved,...oldClient}=fresh.event.payload;
    const update={board_id:board,entity_id:event,expected_version:2,payload:{...oldClient,label:{markdown:"Ride renamed"}}};
    await response(owner,"canvas/update",{...update,expected_version:1},409);
    const updated=await response(owner,"canvas/update",update,200);
    assert.equal(updated.version,3);assert.deepEqual(updated.payload.communityScheduleV1,reserved);
    const afterUpdate=await snapshot();
    assert.equal(afterUpdate.event.payload.content.markdown,original);
    assert.deepEqual(afterUpdate.rank,baseline.rank);assert.deepEqual(afterUpdate.config,baseline.config);
    await response(owner,"canvas/update",{...update,expected_version:3,payload:{...updated.payload,communityScheduleV1:{optionalDescription:"Forged"}}},400);
    assert.deepEqual(await snapshot(),afterUpdate);
    const oldReplay=await response(editor,path,cmd,200);
    assert.equal(oldReplay.version,2);assert.equal(oldReplay.replayed,true);assert.deepEqual(await snapshot(),afterUpdate);
    const cleared=await response(owner,path,commands(3,{schedule_optional_description:null}),200);
    assert.equal(cleared.version,4);assert.equal(Object.hasOwn(cleared.payload,"communityScheduleV1"),false);
    assert.equal(cleared.payload.content.markdown,original);assert.equal(cleared.payload.label.markdown,"Ride renamed");
    const final=await snapshot();
    assert.equal(final.receipts.length,2);assert.equal(final.events.length,2);
    assert.deepEqual(final.rank,baseline.rank);assert.deepEqual(final.config,baseline.config);
    const liveLeases=sql.prepare("SELECT COUNT(*) AS n FROM patchboard_account_work_lease").get().n;
    assert.equal(liveLeases,0);
    console.log("COMMUNITY_SCHEDULE_SUPPLEMENT_ROUTE_PASS",{rejectedWithoutWrite,confirmedReceipts:2,replayedTwice:true,finalVersion:4,requiredMarkdownUnchanged:true,unrelatedRankRowUnchanged:true,liveLeases});
  }finally{await server.close();closePrivateAuthDatabase();await rm(root,{recursive:true,force:true})}
});
