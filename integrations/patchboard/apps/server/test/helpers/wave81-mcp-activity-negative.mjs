import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {createCanvasEntity,updateCanvasEntity,getCanvasEntity} from "../../src/canvas-entity-service.ts";
import {createLocalActivityTracker,observePreparedMcpWrite} from "../../src/external-mcp-activity.ts";
import {withActivityFixture,payload,success,failure} from "./wave81-mcp-activity-fixture.mjs";

const tracker=()=>createLocalActivityTracker({epoch:"negative-fixture",now:()=>performance.now(),staleAfterMs:60_000,maxBoards:4,maxHandlesPerBoard:4});
const createArgs=(board,p)=>({board_id:board,kind:"node",payload:p});
const updateArgs=(board,id,version,p)=>({board_id:board,entity_id:id,expected_version:version,payload:p});
export async function negativeActivityProof(fixture){
  await withActivityFixture(fixture,"owner",async({db,board,actor,foreign,open,leases})=>{
    const state=tracker();let starts=0;
    const activity={...state,begin:(...args)=>{starts++;return state.begin(...args)}};
    const client=await open(activity);
    const absent=()=>{
      assert.equal(starts,0);const s=state.snapshot(board);assert.equal(s.status,"unknown");assert.equal(s.active_count,0);assert.equal(s.last_result,undefined);
    };
    absent();assert.equal((await client.listTools()).tools.length,2);absent();
    const local=await createCanvasEntity(db,{boardId:board,actorId:actor,kind:"node",payload:payload(board)});
    const edited=await updateCanvasEntity(db,{boardId:board,actorId:actor,id:local.id,expectedVersion:1,payload:{...local.payload,label:{markdown:"Manual edit"}}});
    const unrelated=await createCanvasEntity(db,{boardId:foreign,actorId:actor,kind:"node",payload:payload(foreign)});
    assert.equal(edited.version,2);absent();
    failure(await client.callTool({name:"create_canvas_entity",arguments:createArgs(foreign,payload(foreign))}),"BOARD_ACCESS_DENIED");absent();
    failure(await client.callTool({name:"create_canvas_entity",arguments:createArgs(board,payload(foreign))}),"INVALID_ENTITY");absent();
    failure(await client.callTool({name:"create_canvas_entity",arguments:createArgs(board,local.payload)}),"VERSION_CONFLICT");absent();
    failure(await client.callTool({name:"update_canvas_entity",arguments:updateArgs(board,local.id,1,edited.payload)}),"VERSION_CONFLICT");absent();
    failure(await client.callTool({name:"update_canvas_entity",arguments:updateArgs(board,unrelated.id,1,{...unrelated.payload,graphUid:board})}),"BOARD_ACCESS_DENIED");absent();
    const blocked=await open(activity,db,["board:read"]);
    failure(await blocked.callTool({name:"create_canvas_entity",arguments:createArgs(board,payload(board))}),"GRANT_ADMISSION_EXPIRED_OR_INVALID");absent();
    assert.equal(leases(),0);
    for(const begin of [()=>{throw Error("synthetic telemetry begin")},()=>({complete:()=>{throw Error("synthetic telemetry complete")},close:()=>{throw Error("synthetic telemetry close")}})]){
      const faulty=await open({...activity,begin});
      const p=payload(board),reply=success(await faulty.callTool({name:"create_canvas_entity",arguments:createArgs(board,p)}));
      assert.deepEqual(reply,{id:p.id,board_id:board,version:1});
      const canonical=await getCanvasEntity(db,board,actor,p.id);
      assert.equal(canonical.id,p.id);assert.equal(canonical.version,1);assert.equal(canonical.updatedBy,actor);
      assert.equal(leases(),0);
    }
    absent();assert.deepEqual(await getCanvasEntity(db,board,actor,local.id),edited);
  });
  await withActivityFixture(fixture,"viewer",async({db,board,actor,owner,open,leases})=>{
    const state=tracker();let starts=0;
    const client=await open({...state,begin:(...args)=>{starts++;return state.begin(...args)}});
    const seed=await createCanvasEntity(db,{boardId:board,actorId:owner,kind:"node",payload:payload(board)});
    failure(await client.callTool({name:"create_canvas_entity",arguments:createArgs(board,payload(board))}),"BOARD_ACCESS_DENIED");
    failure(await client.callTool({name:"update_canvas_entity",arguments:updateArgs(board,seed.id,1,seed.payload)}),"BOARD_ACCESS_DENIED");
    assert.equal(starts,0);assert.equal(state.snapshot(board).status,"unknown");assert.equal(leases(),0);
    assert.deepEqual(await getCanvasEntity(db,board,actor,seed.id),seed);
  });
  const state=tracker(),board=randomUUID(),error=Error("synthetic uncertain acknowledgement"),result={id:"exact"};
  await assert.rejects(()=>observePreparedMcpWrite(state,board,"create_canvas_entity",async prepared=>{prepared();prepared();assert.equal(state.snapshot(board).active_count,1);throw error}),e=>e===error);
  assert.equal(state.snapshot(board).status,"unknown");assert.equal(state.snapshot(board).last_result,"unknown");
  const other=randomUUID();
  assert.equal(await observePreparedMcpWrite(state,other,"update_canvas_entity",async()=>result),result);
  assert.equal(state.snapshot(other).status,"unknown","no prepared hook means no observation");
  console.log("WAVE81_MCP_ACTIVITY_NEGATIVE_PASS "+JSON.stringify({idleUnknown:true,toolsListNoEvents:true,manualEditNoEvents:true,scopeDeniedNoEvents:true,viewerDeniedNoEvents:true,conflictNoEvents:true,telemetryFaultPreservedResult:true,unknownAfterPreparedThrow:true,newGrant:false}));
}
