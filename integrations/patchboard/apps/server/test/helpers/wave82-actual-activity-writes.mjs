import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {buildTypedCanvasPayload} from "../../src/canvas-note-create.ts";
import {getCanvasEntity} from "../../src/canvas-entity-service.ts";
import {outstandingMcpWrites} from "../../src/account-adapters/grant-write-drain.ts";
import {openFixtureActivitySdk,delayedWaits,bounded,success} from "./wave81-mcp-activity-fixture.mjs";

export async function actualActivityWrites({fixture,server,observer}){
  const {sql,grant,admit}=fixture,{board,actor,tracker,db}=server;
  const waits=delayedWaits(db);
  const link=await openFixtureActivitySdk({sql,grant,admit,actor,board,activity:tracker,db:waits.db});
  const id=randomUUID(),rows=[];
  const initial=buildTypedCanvasPayload(board,{id,title:"Wave82 live create",markdown:"Wave82 callback created body",note_type:"sheet",x:0,y:0});
  async function held(tool,args,version,title,body){
    const gate=waits.next();
    const call=link.client.callTool({name:tool,arguments:{board_id:board,...args}});
    void call.catch(()=>{});
    let active;
    try{
      await bounded(gate.ready.promise);
      assert.equal(outstandingMcpWrites(sql,grant.id),1);
      const during=await getCanvasEntity(db,board,actor,id);
      assert.equal(during.version,version);assert.equal(during.updatedBy,actor);
      // The Jazz commit already happened. "active" means the prepared
      // callback awaits acknowledgement, not that data is uncommitted.
      active=await observer.active(tool);
      assert.equal(active.active_count,1);
    }finally{gate.release.resolve()}
    const reply=success(await bounded(call));
    assert.deepEqual(reply,{id,board_id:board,version});
    assert.equal(outstandingMcpWrites(sql,grant.id),0);
    const recent=await observer.recent(tool);
    const canonical=await getCanvasEntity(db,board,actor,id);
    assert.equal(canonical.id,id);assert.equal(canonical.version,version);assert.equal(canonical.updatedBy,actor);
    assert.equal(canonical.payload.label.markdown,title);assert.equal(canonical.payload.content.markdown,body);
    const browserRow=await observer.canvasRow(id,title,body);
    assert.deepEqual(browserRow,canonical);
    rows.push({tool,active,recent,reply,canonical:{id,version,updatedBy:actor,title,body},browserExact:true});
    return canonical;
  }
  try{
    assert.equal((await link.client.listTools()).tools.length,2);
    await observer.initialUnknown();
    const v1=await held("create_canvas_entity",{kind:"node",payload:initial},1,"Wave82 live create","Wave82 callback created body");
    const updated={...v1.payload,label:{markdown:"Wave82 live update"},content:{markdown:"Wave82 callback updated body"}};
    const v2=await held("update_canvas_entity",{entity_id:id,expected_version:1,payload:updated},2,"Wave82 live update","Wave82 callback updated body");
    assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM patchboard_oauth_grant").get().n,1);
    return {id,rows,canonical:v2};
  }finally{await link.close()}
}
