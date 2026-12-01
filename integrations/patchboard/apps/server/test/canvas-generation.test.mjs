import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { installCanvasGenerationTable, canvasGenerationStatus, changeCanvasGeneration,
  readGenerationSnapshot } from "../src/canvas-generation.ts";
import { CanvasConflict, CanvasInvalid } from "../src/canvas-entity-service.ts";

function fixture(fn){
  const db=new DatabaseSync(":memory:");
  db.exec("CREATE TABLE patchboard_oauth_grant(id TEXT PRIMARY KEY,board_id TEXT,revoked_at_ms INTEGER)");
  db.exec("INSERT INTO patchboard_oauth_grant VALUES ('g','b',NULL),('other','b',NULL),('g2','b2',NULL)");
  installCanvasGenerationTable(db);
  const base={boardId:"b",grantId:"g",generationId:"run"};
  return Promise.resolve().then(()=>fn(db,base)).finally(()=>db.close());
}

test("explicit generation manifest, idempotent retry, board and grant isolation",()=>fixture(async(db,base)=>{
  assert.deepEqual(canvasGenerationStatus(db,"b"),{active:false,revision:0});
  assert.throws(()=>changeCanvasGeneration(db,{...base,phase:"begin",entityIds:["n1","n1"]}),CanvasInvalid);
  const begin={...base,phase:"begin",entityIds:["n1","n2"]};
  assert.deepEqual(changeCanvasGeneration(db,begin),{active:true,revision:1});
  assert.deepEqual(changeCanvasGeneration(db,begin),{active:true,revision:1});
  assert.deepEqual(canvasGenerationStatus(db,"b2"),{active:false,revision:0});
  assert.throws(()=>changeCanvasGeneration(db,{...begin,grantId:"other"}),CanvasConflict);
  assert.throws(()=>changeCanvasGeneration(db,{...base,grantId:"other",phase:"cancel"}),CanvasConflict);
  assert.throws(()=>changeCanvasGeneration(db,{...base,phase:"complete",presentIds:new Set(["n1"])}),CanvasInvalid);
  assert.equal(canvasGenerationStatus(db,"b").active,true);
  const complete={...base,phase:"complete",presentIds:new Set(["n1","n2"])};
  assert.deepEqual(changeCanvasGeneration(db,complete),{active:false,revision:2});
  assert.deepEqual(changeCanvasGeneration(db,complete),{active:false,revision:2});
  assert.throws(()=>changeCanvasGeneration(db,begin),CanvasConflict);
}));

test("cancel, expiry and revoked grant release abandoned generation",()=>fixture(async(db,base)=>{
  const begin={...base,phase:"begin",entityIds:["n"]};
  changeCanvasGeneration(db,begin,1000);
  assert.equal(canvasGenerationStatus(db,"b",1001).active,true);
  assert.equal(canvasGenerationStatus(db,"b",1000+30*60*1000).active,false);
  assert.throws(()=>changeCanvasGeneration(db,{...base,phase:"complete",presentIds:new Set(["n"])},1000+30*60*1000),CanvasConflict);
  const next={...base,generationId:"next"};
  changeCanvasGeneration(db,{...next,phase:"begin",entityIds:["n"]},1000+30*60*1000);
  assert.equal(changeCanvasGeneration(db,{...next,phase:"cancel"},1001+30*60*1000).active,false);
  changeCanvasGeneration(db,{...base,generationId:"third",phase:"begin",entityIds:["n"]});
  db.exec("UPDATE patchboard_oauth_grant SET revoked_at_ms=1 WHERE id='g'");
  assert.equal(canvasGenerationStatus(db,"b").active,false);
}));

test("completion arriving during a Jazz read forces a fresh snapshot",()=>fixture(async(db,base)=>{
  changeCanvasGeneration(db,{...base,phase:"begin",entityIds:["n1","n2"]});
  let reads=0;
  const snapshot=await readGenerationSnapshot(db,"b",async()=>{
    reads++;
    if(reads===1){
      changeCanvasGeneration(db,{...base,phase:"complete",presentIds:new Set(["n1","n2"])});
      return ["n1"]; // captured before final write
    }
    return ["n1","n2"];
  });
  assert.equal(reads,2);
  assert.deepEqual(snapshot,{entities:["n1","n2"],generation:{active:false,revision:2}});
}));

test("begin during an earlier snapshot cannot release a partial scene",()=>fixture(async(db,base)=>{
  let reads=0;
  const snapshot=await readGenerationSnapshot(db,"b",async()=>{
    if(++reads===1)changeCanvasGeneration(db,{...base,phase:"begin",entityIds:["n1","n2"]});
    return ["n1"];
  });
  assert.equal(reads,2);
  assert.equal(snapshot.generation.active,true);
}));
