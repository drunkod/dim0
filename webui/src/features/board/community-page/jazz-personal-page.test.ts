import assert from "node:assert/strict"
import { test } from "vitest"
import type { ViewReadPort, ViewRow } from "../view-data/fields"
import { projectJazzPersonalPage } from "./jazz-personal-page"
import type { CommunityPageModel } from "./model"
import { projectSchedule } from "./schedule"

const viewerA = Object.freeze({ viewer: "a" })
const viewerB = Object.freeze({ viewer: "b" })
const personal = Object.freeze({
  bind: viewerA,
  admitted: true as const,
  rules: Object.freeze({ hideOptionalDescription: true, meetingPlace: "normal" as const }),
})
const marker = Object.freeze({ blockId: "ride-id", entityId: "ride-id", version: 3 })
const context = Object.freeze({ activeBind: viewerA, personal, optionalDescriptions: Object.freeze([marker]) })
const start = "2026-12-28T15:00:00.000Z"
const later = "2026-12-28T17:00:00.000Z"

function scheduleAt(instant = start, version = 3): CommunityPageModel {
  const frame: ViewRow = {
    id: "shared-frame", version: 1, type: "frame",
    bounds: { x: 0, y: 0, w: 100, h: 100 }, fields: () => [],
  }
  const note: ViewRow = {
    id: "ride-id", version, type: "note",
    bounds: { x: 10, y: 10, w: 20, h: 10 },
    fields: names => names.map(name => ({
      name, value: name === "title" ? "Canal ride" : "Начало: " + instant.replace(".000", "") + "\nOptional description",
    })),
  }
  const port: ViewReadPort = { rows: () => [frame, note], get: id => id === frame.id ? frame : undefined }
  const blocks = projectSchedule({ template: "schedule", frameId: frame.id, timeZone: "UTC" }, port)
  assert.ok(blocks)
  for (const block of blocks) {
    for (const field of block.fields) Object.freeze(field)
    Object.freeze(block.fields)
    Object.freeze(block.timing)
    Object.freeze(block)
  }
  return Object.freeze({ template: "schedule", blocks: Object.freeze(blocks) })
}

test("filters only the projected optional description of an admitted viewer's scheduled ride", () => {
  const source = scheduleAt()
  const output = projectJazzPersonalPage(source, "personal-full-page", context)
  assert.ok(output)
  assert.notStrictEqual(output, source)
  assert.deepEqual(output.blocks.map(block => [block.blockId, block.entityId, block.version, block.timing]),
    source.blocks.map(block => [block.blockId, block.entityId, block.version, block.timing]))
  assert.deepEqual(output.blocks[0].fields, [{ name: "title", value: "Canal ride" }])
  assert.deepEqual(source.blocks[0].fields, [
    { name: "title", value: "Canal ride" }, { name: "text", value: "Optional description" },
  ])
})

test("keeps the Organizer's updated shared time and stable ride ID on all surfaces", () => {
  const source = scheduleAt()
  const next = scheduleAt(later, 4)
  const projectedA = projectJazzPersonalPage(next, "personal-full-page",
    { ...context, optionalDescriptions: [{ ...marker, version: 4 }] })
  const projectedB = projectJazzPersonalPage(next, "personal-full-page", { ...context, activeBind: viewerB, personal: null })
  const board = projectJazzPersonalPage(next, "board", context)
  const applet = projectJazzPersonalPage(next, "shared-preview", context)
  assert.ok(projectedA)
  assert.equal(source.blocks[0].timing?.start, start)
  for (const view of [projectedA, projectedB, board, applet]) {
    assert.equal(view?.blocks[0].entityId, "ride-id")
    assert.equal(view?.blocks[0].version, 4)
    assert.equal(view?.blocks[0].timing?.start, later)
  }
  for (const view of [projectedB, board, applet]) {
    assert.ok(view)
    assert.strictEqual(view, next)
    assert.equal(view.blocks[0].fields[1].value, "Optional description")
  }
})

test("does not apply prior personal state after scope switch, disconnect, or a fresh bind", () => {
  const source = scheduleAt()
  assert.strictEqual(projectJazzPersonalPage(source, "personal-full-page", { ...context, activeBind: viewerB }), source)
  assert.strictEqual(projectJazzPersonalPage(source, "personal-full-page", { ...context, activeBind: null }), source)
  assert.strictEqual(projectJazzPersonalPage(source, "personal-full-page",
    { ...context, activeBind: Object.freeze({ viewer: "a" }) }), source)
  assert.strictEqual(projectJazzPersonalPage(null, "personal-full-page", context), null)
})

test("leaves official ranks, queue order, connector and non-schedule details alone", () => {
  const fields = Object.freeze([{ name: "text" as const, value: "Queue-critical information" }])
  const blocks = Object.freeze([
    Object.freeze({ blockId: "a", entityId: "a", version: 1, fields, officialRank: 2, next: Object.freeze({ id: "e", version: 1 }) }),
    Object.freeze({ blockId: "b", entityId: "b", version: 1, fields, officialRank: 7 }),
  ])
  const queue = Object.freeze({ template: "performance-queue", blocks })
  assert.strictEqual(projectJazzPersonalPage(queue, "personal-full-page", context), queue)
  assert.deepEqual(queue.blocks.map(block => block.officialRank), [2, 7])
  const cards = Object.freeze({ template: "cards", blocks })
  assert.strictEqual(projectJazzPersonalPage(cards, "personal-full-page", context), cards)
})

test("does not invent a meeting-place placement or change order using legacy Wave 9 flags", () => {
  const source = scheduleAt()
  const show = {
    ...personal,
    rules: { hideOptionalDescription: false, meetingPlace: "first" as const, order: "reverse", hideDetails: true },
  }
  assert.strictEqual(projectJazzPersonalPage(source, "personal-full-page", { ...context, personal: show }), source)
  const first = { ...personal, rules: { ...personal.rules, meetingPlace: "first" as const } }
  assert.deepEqual(
    projectJazzPersonalPage(source, "personal-full-page", { ...context, personal: first }),
    projectJazzPersonalPage(source, "personal-full-page", context),
  )
})

test("preserves freeform schedule information without one confirmed matching versioned marker", () => {
  const source = scheduleAt()
  for (const optionalDescriptions of [
    [],
    [{ ...marker, version: 2 }],
    [{ ...marker, entityId: "another-ride" }],
    [{ ...marker, blockId: "another-block" }],
    [marker, marker],
  ]) {
    assert.strictEqual(projectJazzPersonalPage(source, "personal-full-page",
      { ...context, optionalDescriptions }), source)
  }
  assert.strictEqual(projectJazzPersonalPage(scheduleAt(later, 4), "personal-full-page", context)?.blocks[0].fields[1].value,
    "Optional description", "Organizer revision invalidates the old optional-field declaration")
})
