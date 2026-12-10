import test from "node:test"
import assert from "node:assert/strict"
import { DatabaseSync } from "node:sqlite"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { installCanvasGenerationTable, canvasGenerationStatus, changeCanvasGeneration,
  readGenerationSnapshot, GENERATION_RETRY_WINDOW_MS } from "../src/canvas-generation.ts"
import { CanvasConflict, CanvasInvalid } from "../src/canvas-entity-service.ts"

function fixture(fn) {
  const db = new DatabaseSync(":memory:")
  db.exec("CREATE TABLE patchboard_oauth_grant(id TEXT PRIMARY KEY,board_id TEXT,revoked_at_ms INTEGER)")
  db.exec("INSERT INTO patchboard_oauth_grant VALUES ('g','b',NULL),('other','b',NULL),('g2','b2',NULL)")
  installCanvasGenerationTable(db)
  const base = { boardId: "b", grantId: "g", generationId: "run" }
  return Promise.resolve().then(() => fn(db, base)).finally(() => db.close())
}

test("generation manifest retries, completion, cancellation, expiry, revocation and retired IDs", () => fixture(async (db, base) => {
  assert.deepEqual(canvasGenerationStatus(db, "b"), { active: false, revision: 0 })
  const begin = { ...base, phase: "begin", entityIds: ["n1", "n2"] }
  assert.throws(() => changeCanvasGeneration(db, { ...begin, entityIds: ["n1", "n1"] }), CanvasInvalid)
  assert.deepEqual(changeCanvasGeneration(db, begin), { active: true, revision: 1 })
  assert.deepEqual(changeCanvasGeneration(db, begin), { active: true, revision: 1 })
  assert.throws(() => changeCanvasGeneration(db, { ...begin, grantId: "other" }), CanvasConflict)
  assert.throws(() => changeCanvasGeneration(db, { ...base, phase: "complete", presentIds: new Set(["n1"]) }), CanvasInvalid)
  const complete = { ...base, phase: "complete", presentIds: new Set(["n1", "n2"]) }
  assert.deepEqual(changeCanvasGeneration(db, complete), { active: false, revision: 2 })
  assert.deepEqual(changeCanvasGeneration(db, complete), { active: false, revision: 2 })
  assert.throws(() => changeCanvasGeneration(db, begin), CanvasConflict)

  const abandoned = { ...base, generationId: "cancelled", phase: "begin", entityIds: ["n"] }
  changeCanvasGeneration(db, abandoned, 1000)
  assert.deepEqual(changeCanvasGeneration(db, { ...abandoned, phase: "cancel" }, 1001), { active: false, revision: 4 })
  const expiring = { ...base, generationId: "expiring", phase: "begin", entityIds: ["n"] }
  changeCanvasGeneration(db, expiring, 2000)
  assert.equal(canvasGenerationStatus(db, "b", 2000 + 30 * 60 * 1000).active, false)
  const next = { ...base, generationId: "next", phase: "begin", entityIds: ["n"] }
  changeCanvasGeneration(db, next, 2000 + 30 * 60 * 1000)
  assert.throws(() => changeCanvasGeneration(db, { ...expiring, grantId: "other" }, 2001 + 30 * 60 * 1000), CanvasConflict)
  db.exec("UPDATE patchboard_oauth_grant SET revoked_at_ms=1 WHERE id='g'")
  assert.equal(canvasGenerationStatus(db, "b").active, false)
  assert.ok(GENERATION_RETRY_WINDOW_MS > 0)
}))

test("completion during a read causes a fresh complete Jazz snapshot", () => fixture(async (db, base) => {
  changeCanvasGeneration(db, { ...base, phase: "begin", entityIds: ["n1", "n2"] })
  let reads = 0
  const snapshot = await readGenerationSnapshot(db, "b", async () => {
    reads++
    if (reads === 1) {
      changeCanvasGeneration(db, { ...base, phase: "complete", presentIds: new Set(["n1", "n2"]) })
      return ["n1"]
    }
    return ["n1", "n2"]
  })
  assert.equal(reads, 2)
  assert.deepEqual(snapshot, { entities: ["n1", "n2"], generation: { active: false, revision: 2 } })
}))

test("a generation beginning during an earlier snapshot conservatively holds the barrier", () => fixture(async (db, base) => {
  let reads = 0
  const snapshot = await readGenerationSnapshot(db, "b", async () => {
    if (++reads === 1) changeCanvasGeneration(db, { ...base, phase: "begin", entityIds: ["n1", "n2"] })
    return ["n1"]
  })
  assert.equal(reads, 2)
  assert.equal(snapshot.generation.active, true)
}))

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

test("generation completion and replay compare canvas UUIDs across persisted spellings", () => fixture((db, base) => {
  const dashed = "12345678-9abc-4def-8123-456789abcdef"
  const compact = dashed.replaceAll("-", "").toUpperCase()
  const begin = { ...base, phase: "begin", entityIds: [compact] }
  assert.throws(() => changeCanvasGeneration(db, { ...begin, entityIds: [compact, dashed] }), CanvasInvalid)
  const started = changeCanvasGeneration(db, begin)
  // Simulate an in-flight marker persisted by the previous version.
  db.prepare("UPDATE patchboard_canvas_generation SET entity_ids=? WHERE board_id=?")
    .run(JSON.stringify([compact]), base.boardId)
  assert.deepEqual(changeCanvasGeneration(db, { ...begin, entityIds: [dashed] }), started)
  const complete = { ...base, phase: "complete", presentIds: new Set([dashed]) }
  assert.throws(() => changeCanvasGeneration(db, { ...complete, presentIds: new Set() }), CanvasInvalid)
  assert.deepEqual(changeCanvasGeneration(db, complete), { active: false, revision: 2 })
  assert.deepEqual(changeCanvasGeneration(db, complete), { active: false, revision: 2 })
}))
