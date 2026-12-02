import test from "node:test"
import assert from "node:assert/strict"
import { DatabaseSync } from "node:sqlite"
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

