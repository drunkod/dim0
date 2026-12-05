import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {AsyncLocalStorage} from "node:async_hooks";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createJazz,sqlite} from "jazz-tools/backend";
import {app} from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with {type:"json"};
import {Client} from "@modelcontextprotocol/sdk/client/index.js";
import {McpServer} from "@modelcontextprotocol/sdk/server/mcp.js";
import {InMemoryTransport} from "@modelcontextprotocol/sdk/inMemory.js";
import {authorizeProtectedMcpInvocation} from "../../src/account-adapters/grant-admission.ts";
import {beginProtectedMcpWriteLease,runReservedMcpWrite,outstandingMcpWrites} from "../../src/account-adapters/grant-write-drain.ts";
import {registerPrivateCreateCanvasEntity,registerPrivateUpdateCanvasEntity} from "../../src/private-mcp-canvas-writes.ts";
import {CanvasPermissionDenied,CanvasConflict,CanvasInvalid,CanvasHierarchyConflict} from "../../src/canvas-entity-service.ts";

const errorText=text=>({isError:true,content:[{type:"text",text}]});
const output=value=>({content:[{type:"text",text:JSON.stringify(value)}]});
// The real registered callbacks receive private-mcp.ts's unchanged failure
// mapper in production. This fixture uses the same known domain diagnostics
// for the specific failure cases exercised; no transport/issuer shortcut.
const canvasFailure=error=>errorText(error instanceof CanvasPermissionDenied?"BOARD_ACCESS_DENIED":
  error instanceof CanvasConflict?"VERSION_CONFLICT":error instanceof CanvasHierarchyConflict?error.code:
  error instanceof CanvasInvalid?"INVALID_ENTITY":"CANVAS_OPERATION_FAILED");
export const payload=(board,id=randomUUID(),title="Fixture note")=>({
  id,graphUid:board,version:1,type:"note",style:{type:"rectangle"},label:{markdown:title},
  content:{markdown:"Synthetic content"},properties:{nodePosition:{type:"position",position:{x:0,y:0}},nodeSize:{type:"size",size:{width:320,height:180}}}
});
export const success=reply=>{assert.equal(reply.isError,undefined,JSON.stringify(reply));return JSON.parse(reply.content[0].text)};
export const failure=(reply,code)=>{assert.equal(reply.isError,true,JSON.stringify(reply));assert.equal(reply.content[0].text,code)};
export const deferred=()=>{let resolve;const promise=new Promise(r=>{resolve=r});return {promise,resolve}};
export async function bounded(promise,ms=12000){
  let timer;try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error("ACTIVITY_FIXTURE_BARRIER_TIMEOUT")),ms)})])}
  finally{clearTimeout(timer)}
}
export function delayedWaits(db){
  const waits=[];
  return {next:()=>{const gate={ready:deferred(),release:deferred()};waits.push(gate);return gate},
    db:new Proxy(db,{get(target,key){
      if(key==="serializableTransaction")return async(...args)=>{
        const gate=waits.shift(),tx=await target.serializableTransaction(...args);
        if(!gate)return tx;
        return new Proxy(tx,{get(result,prop){
          if(prop==="wait")return async options=>{
            await result.wait(options);gate.ready.resolve();await bounded(gate.release.promise);
          };
          const value=Reflect.get(result,prop,result);return typeof value==="function"?value.bind(result):value;
        }});
      };
      const value=Reflect.get(target,key,target);return typeof value==="function"?value.bind(target):value;
    }})};
}
export async function openFixtureActivitySdk({sql,grant,admit,actor,board,activity,db:domainDb,scopes=["board:write"]}){
    const admission=admit(...scopes);assert.ok(admission);
    const context=new AsyncLocalStorage();
    const admitted=()=>authorizeProtectedMcpInvocation(sql,admission,grant,"board:write",Date.now(),context.getStore()?.id);
    const withWriteLease=async(action,_requestId,operation)=>{
      const lease=beginProtectedMcpWriteLease(sql,admission,grant,operation);
      if(!lease)return errorText("GRANT_ADMISSION_EXPIRED_OR_INVALID");
      return context.run(lease,()=>runReservedMcpWrite(sql,lease,action));
    };
    const mcp=new McpServer({name:"wave81-existing-fixture",version:"1"});
    const client=new Client({name:"wave81-in-memory-sdk",version:"1"});
    const args={db:domainDb,actorId:actor,boardId:board,admitted,withWriteLease,output,errorText,canvasFailure,activity};
    registerPrivateCreateCanvasEntity(mcp,args);registerPrivateUpdateCanvasEntity(mcp,args);
    const [clientTransport,serverTransport]=InMemoryTransport.createLinkedPair();
    try{await mcp.connect(serverTransport);await client.connect(clientTransport)}
    catch(error){await client.close().catch(()=>{});await mcp.close().catch(()=>{});throw error}
    return {client,close:async()=>{await client.close().catch(()=>{});await mcp.close().catch(()=>{})}};
}

export async function withActivityFixture({sql,grant,admit},role,exercise){
  // The only SQL grant is the existing catalog-mcp-lease fixture row.
  const grantCount=()=>sql.prepare("SELECT COUNT(*) AS n FROM patchboard_oauth_grant").get().n;
  const before=grantCount();assert.equal(before,1);
  process.env.JAZZ_APP_DIR=new URL("../../../../packages/jazz-schema",import.meta.url).pathname;
  const root=await mkdtemp(join(tmpdir(),"dim0-wave81-callbacks-"));
  const jazz=await createJazz({app,permissions,store:sqlite({path:join(root,"jazz")}),authenticate:()=>null}).ready();
  const db=jazz.db,board=grant.boardId,actor=randomUUID(),owner=role==="owner"?actor:randomUUID(),foreign=randomUUID();
  const opened=[];
  const open=async(activity,domainDb=db,scopes=["board:write"])=>{
    const linked=await openFixtureActivitySdk({sql,grant,admit,actor,board,activity,db:domainDb,scopes});
    opened.push(linked);
    return linked.client;
  };
  try{
    await db.insert(app.boards,{title:"Disposable activity board",ownerId:owner},{id:board}).wait({tier:"global"});
    await db.insert(app.boards,{title:"Unrelated fixture board",ownerId:owner},{id:foreign}).wait({tier:"global"});
    if(role==="viewer")await db.insert(app.boardMembers,{boardId:board,userId:actor,role:"viewer"}).wait({tier:"global"});
    await exercise({db,board,actor,owner,foreign,open,leases:()=>outstandingMcpWrites(sql,grant.id)});
    assert.equal(outstandingMcpWrites(sql,grant.id),0);
    assert.equal(grantCount(),before,"no additional synthetic or real grant");
  }finally{
    for(const linked of opened.reverse())await linked.close();
    await jazz.close();await rm(root,{recursive:true,force:true});
  }
}
