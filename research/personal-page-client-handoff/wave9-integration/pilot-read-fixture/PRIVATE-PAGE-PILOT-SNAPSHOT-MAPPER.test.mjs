import { readFileSync } from "node:fs"
import { stripTypeScriptTypes } from "node:module"

const loadTypes = path => import("data:text/javascript," + encodeURIComponent(stripTypeScriptTypes(readFileSync(path, "utf8"))))
const mapperPath = process.env.PAGE_PILOT_SNAPSHOT_MAPPER
const readSourcePath = process.env.PRIVATE_PAGE_READ_SOURCE
if (!mapperPath || !readSourcePath) throw Error("Set PAGE_PILOT_SNAPSHOT_MAPPER and PRIVATE_PAGE_READ_SOURCE")
const { createPagePilotSnapshotMapper: make } = await loadTypes(mapperPath)
const { createVerifiedPersonalPageReadSource } = await loadTypes(readSourcePath)

import test from "node:test"
import assert from "node:assert/strict"

const A = "00000000-0000-4000-8000-000000000005"
const B = "00000000-0000-4000-8000-000000000009"
const row = (version, hide = true, epoch = A) =>
  ({ membershipEpoch: epoch, version, rules: { hideOptionalDescription: hide, meetingPlace: hide ? "first" : "normal" } })

test("matching ordinary snapshot maps without inventing shared markers", () => {
  const snapshot = row(0)
  const data = { ...snapshot, optionalDescriptions: [{ blockId: "sample", entityId: "card", version: 1 }],
    description: "ordinary card description" }
  assert.deepEqual(make(A)(data), { snapshot, optionalDescriptions: [] })
})
test("version is bounded, integral, and accompanied by both typed rules", () => {
  const map = make(A)
  for (const v of [-1, 0.1, 2_147_483_648, undefined, "1"]) assert.equal(map(row(v)), null)
  for (const rules of [null, [], { meetingPlace: "first" }, { hideOptionalDescription: false, meetingPlace: "last" }]) {
    assert.equal(map({ ...row(1), rules }), null)
  }
  assert.equal(map(row(2_147_483_647))?.snapshot.version, 2_147_483_647)
})
test("failed, older, or divergent confirmations do not reset lease revision", () => {
  const map = make(A)
  assert.equal(map(row(3))?.snapshot.version, 3)
  assert.equal(map(null), null)
  assert.equal(map(row(2)), null)
  assert.equal(map(row(3, false)), null)
  assert.equal(map(row(3))?.snapshot.version, 3)
  assert.equal(map(row(4, false))?.snapshot.rules.meetingPlace, "normal")
})
test("epoch remains fixed; an explicitly new binding can start from zero", () => {
  const map = make(A)
  assert.equal(map(row(2))?.snapshot.version, 2)
  assert.equal(map(row(3, true, B)), null)
  assert.equal(make(B)(row(0, false, B))?.snapshot.version, 0)
  assert.equal(make("")(row(0, true, "")), null)
})
test("caller cannot mutate a confirmed snapshot or affect remembered rules", () => {
  const map = make(A)
  const result = map(row(0))
  assert.throws(() => { result.snapshot.rules.meetingPlace = "normal" }, TypeError)
  assert.equal(map(row(0, false)), null)
  assert.equal(map(row(0))?.snapshot.rules.meetingPlace, "first")
})

test("confirming mapper composes with the archived real presentation read-source", async () => {
  const events = []
  const a = make(A)
  let current = row(2)
  let observer
  const stop = createVerifiedPersonalPageReadSource({ authorityRevision: {}, open: () => ({
    read: async () => a(current),
    watch: async (_signal, x) => { observer = x; return () => {} },
  }) }).subscribe({}, {}, snap => events.push(snap))
  const tick = () => new Promise(resolve => setImmediate(resolve))
  await tick()
  assert.equal(events.at(-1)?.personal?.rules.meetingPlace, "first")
  assert.deepEqual(events.at(-1)?.optionalDescriptions, [])
  current = row(1, false)
  observer.hint({ version: 3 })
  await tick()
  assert.equal(events.at(-1)?.personal, null)
  current = row(3, false)
  observer.hint({ version: 3 })
  await tick()
  assert.equal(events.at(-1)?.personal?.rules.meetingPlace, "normal")
  observer.end()
  assert.equal(events.at(-1), null)
  stop()
})
