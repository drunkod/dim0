import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { installCanvasGenerationTable, canvasGenerationStatus, changeCanvasGeneration,
  readGenerationSnapshot, GENERATION_RETRY_WINDOW_MS } from "../src/canvas-generation.ts";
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

test("delayed begin A after complete A, begin B, complete B cannot reacquire the board",()=>fixture(async(db,base)=>{
  const beginA={...base,generationId:"A",phase:"begin",entityIds:["n1"]};
  const beginB={...beginA,generationId:"B",entityIds:["n2"]};
  const finish=(begin,now)=>changeCanvasGeneration(db,{...begin,phase:"complete",presentIds:new Set(begin.entityIds)},now);
  assert.deepEqual(changeCanvasGeneration(db,beginA,1000),{active:true,revision:1});
  assert.deepEqual(finish(beginA,1001),{active:false,revision:2});
  assert.deepEqual(changeCanvasGeneration(db,beginB,1002),{active:true,revision:3});
  assert.deepEqual(finish(beginB,1003),{active:false,revision:4});
  installCanvasGenerationTable(db); // idempotent schema installation on startup
  assert.throws(()=>changeCanvasGeneration(db,beginA,1004),CanvasConflict);
  assert.throws(()=>changeCanvasGeneration(db,{...beginA,grantId:"other"},1005),CanvasConflict);
  assert.deepEqual(canvasGenerationStatus(db,"b",1006),{active:false,revision:4});
  assert.throws(()=>changeCanvasGeneration(db,beginA,1002+GENERATION_RETRY_WINDOW_MS-1),CanvasConflict);
  // A distinct fresh ID is not blocked by the delayed retry.
  assert.deepEqual(changeCanvasGeneration(db,{...beginB,generationId:"C"},1002+GENERATION_RETRY_WINDOW_MS),{active:true,revision:5});
  assert.equal(db.prepare("SELECT count(*) n FROM patchboard_canvas_generation_retired WHERE generation_id='A'").get().n,0);
}));

for(const reason of ["cancel","expiry","revoke"]){
  test("retains abandoned "+reason+" ID when its slot is replaced",()=>fixture(async(db,base)=>{
    const begin={...base,generationId:"A",phase:"begin",entityIds:["n"]};
    changeCanvasGeneration(db,begin,1000);
    if(reason==="cancel")changeCanvasGeneration(db,{...begin,phase:"cancel"},1001);
    if(reason==="revoke")db.exec("UPDATE patchboard_oauth_grant SET revoked_at_ms=1001 WHERE id='g'");
    const now=1000+30*60*1000;
    const next={...begin,generationId:"B",grantId:"other"};
    assert.equal(changeCanvasGeneration(db,next,now).active,true);
    const terminal=changeCanvasGeneration(db,{...next,phase:"complete",presentIds:new Set(["n"])},now+1);
    assert.throws(()=>changeCanvasGeneration(db,{...begin,grantId:"other"},now+2),CanvasConflict);
    assert.deepEqual(canvasGenerationStatus(db,"b",now+2),terminal);
  }));
}

test("retired generation fence survives closing and reopening the SQLite database",()=>{
  const root=mkdtempSync(join(tmpdir(),"canvas-generation-fence-"));
  const file=join(root,"auth.sqlite");
  let db=new DatabaseSync(file);
  const a={boardId:"board",grantId:"grant",generationId:"A",phase:"begin",entityIds:["n"]};
  const b={...a,generationId:"B"};
  try{
    db.exec("CREATE TABLE patchboard_oauth_grant(id TEXT PRIMARY KEY,board_id TEXT,revoked_at_ms INTEGER)");
    db.exec("INSERT INTO patchboard_oauth_grant VALUES ('grant','board',NULL)");
    installCanvasGenerationTable(db);
    changeCanvasGeneration(db,a,1000);
    changeCanvasGeneration(db,{...a,phase:"complete",presentIds:new Set(["n"])},1001);
    changeCanvasGeneration(db,b,1002);
    changeCanvasGeneration(db,{...b,phase:"complete",presentIds:new Set(["n"])},1003);
    db.close();
    db=new DatabaseSync(file);
    installCanvasGenerationTable(db);
    assert.throws(()=>changeCanvasGeneration(db,a,1004),CanvasConflict);
    assert.deepEqual(canvasGenerationStatus(db,"board",1004),{active:false,revision:4});
  }finally{db.close();rmSync(root,{recursive:true,force:true});}
});
