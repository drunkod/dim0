import assert from "node:assert/strict";
import {createCanvasEntity,getCanvasEntity} from "../../src/canvas-entity-service.ts";
import {createLocalActivityTracker} from "../../src/external-mcp-activity.ts";
import {withActivityFixture,payload,success,delayedWaits,bounded} from "./wave81-mcp-activity-fixture.mjs";

export async function positiveActivityProof(fixture){
  await withActivityFixture(fixture,"owner",async({db,board,actor,foreign,open,leases})=>{
    const tracker=createLocalActivityTracker({epoch:"fixture-epoch",now:()=>performance.now(),staleAfterMs:60_000,maxBoards:4,maxHandlesPerBoard:4});
    const delayed=delayedWaits(db),client=await open(tracker,delayed.db);
    assert.deepEqual((await client.listTools()).tools.map(t=>t.name).sort(),["create_canvas_entity","update_canvas_entity"]);
    const seed=await createCanvasEntity(db,{boardId:board,actorId:actor,kind:"node",payload:payload(board)});
    assert.equal(tracker.snapshot(board).status,"unknown");
    const a=payload(board),gateA=delayed.next();
    const create=client.callTool({name:"create_canvas_entity",arguments:{board_id:board,kind:"node",payload:a}});
    void create.catch(()=>{});
    let update,gateB;
    try{
      await bounded(gateA.ready.promise);const one=tracker.snapshot(board);
      assert.equal(one.status,"active");assert.equal(one.active_count,1);assert.equal(leases(),1);
      const changed={...seed.payload,label:{markdown:"Updated through SDK"}};
      gateB=delayed.next();
      update=client.callTool({name:"update_canvas_entity",arguments:{board_id:board,entity_id:seed.id,expected_version:1,payload:changed}});
      void update.catch(()=>{});
      await bounded(gateB.ready.promise);
      const overlap=tracker.snapshot(board);
      assert.equal(overlap.status,"active");assert.equal(overlap.active_count,2);assert.equal(leases(),2);
      assert.equal(tracker.snapshot(foreign).status,"unknown");
      gateA.release.resolve();
      const created=success(await bounded(create));
      assert.deepEqual(created,{id:a.id,board_id:board,version:1});
      const left=tracker.snapshot(board);
      assert.equal(left.status,"active");assert.equal(left.active_count,1);assert.equal(left.last_tool,"create_canvas_entity");assert.equal(left.last_result,"committed");assert.equal(leases(),1);
      gateB.release.resolve();
      const updated=success(await bounded(update));
      assert.deepEqual(updated,{id:seed.id,board_id:board,version:2});
      const final=tracker.snapshot(board);
      assert.equal(final.status,"recent");assert.equal(final.active_count,0);assert.equal(final.last_tool,"update_canvas_entity");assert.equal(final.last_result,"committed");assert.equal(leases(),0);
      const canonicalA=await getCanvasEntity(db,board,actor,a.id),canonicalB=await getCanvasEntity(db,board,actor,seed.id);
      assert.equal(canonicalA.id,created.id);assert.equal(canonicalA.version,created.version);assert.equal(canonicalA.updatedBy,actor);
      assert.equal(canonicalB.id,updated.id);assert.equal(canonicalB.version,updated.version);assert.equal(canonicalB.updatedBy,actor);
      assert.equal(canonicalB.payload.label.markdown,"Updated through SDK");
      assert.deepEqual(Object.keys(final).sort(),["active_count","board_id","epoch","last_result","last_tool","seq","status"]);
      console.log("WAVE81_MCP_CALLBACK_OVERLAP_PASS "+JSON.stringify({active:[one.active_count,overlap.active_count,left.active_count,final.active_count],
        leaseCounts:[1,2,1,0],created,updated,actorVerified:true,otherBoardUnknown:true,actualRegisteredCallbacks:true,realJazz:true,externalOAuth:false,newGrant:false}));
    }finally{gateA.release.resolve();gateB?.release.resolve();await Promise.allSettled([create,...(update?[update]:[])])}
  });
}
