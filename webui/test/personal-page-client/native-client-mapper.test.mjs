import { pathToFileURL } from "node:url"
const source = process.env.PAGE_BOUND_MAPPER
if (!source) throw Error("Set PAGE_BOUND_MAPPER to the absolute mapper .ts file")
const { createBoundPersonalPageSnapshotMapper } = await import(pathToFileURL(source).href)

import test from "node:test"
import assert from "node:assert/strict"

const binding = (extra = {}) => ({
  accountId: "A", boardId: "shared", canonicalPageId: "page", lifetimeId: "lifetime-1",
  membershipEpoch: "epoch-1", authorityRevision: {}, ...extra,
})
const value = (version, membershipEpoch = "epoch-1", hideOptionalDescription = true, meetingPlace = "first") =>
  ({ membershipEpoch, version, rules: { hideOptionalDescription, meetingPlace } })
const read = (identity, snapshot) => ({ binding: identity, value: snapshot })

test("matching ordinary snapshot maps without inventing shared markers", () => {
  const b = binding()
  const map = createBoundPersonalPageSnapshotMapper(b)
  const snapshot = value(7)
  const result = map(read(b, { ...snapshot, optionalDescriptions: [{ blockId: "unused" }], meetingTime: "ignore" }))
  assert.deepEqual(result, { snapshot, optionalDescriptions: [] })
})
test("all five fields are required for an externally supplied identity", () => {
  for (const field of ["accountId", "boardId", "canonicalPageId", "lifetimeId", "membershipEpoch"]) {
    const b = binding({ [field]: " " })
    assert.equal(createBoundPersonalPageSnapshotMapper(b)(read(b, value(1, b.membershipEpoch))), null)
  }
})
test("different account, board, canonical Page, lifetime, or epoch retires a late read", () => {
  const b = binding()
  const map = createBoundPersonalPageSnapshotMapper(b)
  assert.equal(map(read(b, value(2))).snapshot.version, 2)
  for (const field of ["accountId", "boardId", "canonicalPageId", "lifetimeId", "membershipEpoch"]) {
    const moved = { ...b, [field]: "other" }
    assert.equal(map(read(moved, value(8, moved.membershipEpoch))), null)
  }
  assert.equal(map(read(b, value(3))).snapshot.version, 3)
})
test("reactivation with identical fields cannot use responses captured by prior lease", () => {
  const old = binding()
  const fresh = { ...old, authorityRevision: {} }
  const map = createBoundPersonalPageSnapshotMapper(fresh)
  assert.equal(map(read(old, value(9))), null)
  assert.equal(map(read(fresh, value(0))).snapshot.version, 0)
})
test("same binding cannot accept a response bearing a different epoch", () => {
  const b = binding()
  const map = createBoundPersonalPageSnapshotMapper(b)
  assert.equal(map(read(b, value(7, "epoch-2"))), null)
  assert.equal(map(read(b, value(3))).snapshot.version, 3)
})
test("transient omission preserves version fence; equal confirmed duplicate is allowed", () => {
  const b = binding()
  const map = createBoundPersonalPageSnapshotMapper(b)
  assert.equal(map(read(b, value(4))).snapshot.version, 4)
  assert.equal(map(null), null)
  assert.equal(map(read(b, value(3))), null)
  assert.equal(map(read(b, value(4, b.membershipEpoch, false, "normal"))), null)
  assert.equal(map(read(b, value(4))).snapshot.version, 4)
  assert.equal(map(read(b, value(5, b.membershipEpoch, false, "normal"))).snapshot.version, 5)
})
test("new confirmed lifetime and epoch have an independent version fence", () => {
  const old = binding()
  const fresh = { ...old, lifetimeId: "lifetime-2", membershipEpoch: "epoch-2", authorityRevision: {} }
  const oldMap = createBoundPersonalPageSnapshotMapper(old)
  assert.equal(oldMap(read(old, value(7))).snapshot.version, 7)
  const map = createBoundPersonalPageSnapshotMapper(fresh)
  assert.equal(map(read(fresh, value(0, fresh.membershipEpoch))).snapshot.version, 0)
})
test("output and immutable internal snapshots do not retain mutable input", () => {
  const b = binding()
  const map = createBoundPersonalPageSnapshotMapper(b)
  const row = value(2)
  const result = map(read(b, row))
  row.rules.hideOptionalDescription = false
  assert.equal(result.snapshot.rules.hideOptionalDescription, true)
  assert.throws(() => { result.snapshot.rules.meetingPlace = "normal" }, TypeError)
  assert.equal(map(read(b, value(2))).snapshot.version, 2)
  assert.equal(map(read(b, value(2_147_483_648))), null)
  assert.equal(map(read(b, value(2_147_483_647))).snapshot.version, 2_147_483_647)
})
