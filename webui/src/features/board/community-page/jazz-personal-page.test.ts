import assert from "node:assert/strict"
import { test } from "vitest"
import type { JazzCanvasRecord } from "../jazz/jazz-canvas-api"
import { createViewReadPort } from "../view-data/fields.ts"
import type { CommunityPageModel } from "./model"
import { projectSchedule } from "./schedule.ts"
import { projectJazzPersonalPage, projectTypedOptionalDescriptionMarkers } from "./jazz-personal-page.ts"

const a = Object.freeze({})
const b = Object.freeze({})
const personal = Object.freeze({
  bind: a, admitted: true as const,
  rules: Object.freeze({ hideOptionalDescription: true, meetingPlace: "first" as const }),
})
const context = Object.freeze({ activeBind: a, personal, optionalDescriptions: Object.freeze([]) })
const start = "2026-12-28T15:00:00Z"
const later = "2026-12-28T17:00:00Z"
const required = "Meet at the south gate."

function record(id: string, style: string, version: number, info: string, slot?: unknown): JazzCanvasRecord {
  return { id, boardId: "board", kind: "node", version, updatedBy: "organizer", payload: {
    id, graphUid: "board", type: "note", parentId: null, style: { type: style }, label: { markdown: id },
    content: { markdown: info }, properties: {
      nodePosition: { position: { x: 0, y: 0 } }, nodeSize: { size: { width: 8, height: 8 } },
    }, ...(slot === undefined ? {} : { communityScheduleV1: slot }),
  } }
}

function scheduleAt(instant = start, version = 3, enabled = true, slot: unknown = { optionalDescription: "Photo later." }): CommunityPageModel {
  const records = [
    record("frame", "slide", 1, ""),
    record("ride", "rectangle", version, "Начало: " + instant + "\n" + required, slot),
    record("second", "rectangle", 1, "Начало: 2026-12-28T19:00:00Z\nOrdinary text."),
  ]
  const before = structuredClone(records)
  const blocks = projectSchedule({ template: "schedule", frameId: "frame", timeZone: "UTC" },
    createViewReadPort(records, undefined, enabled))
  assert.ok(blocks)
  assert.deepEqual(records, before)
  return Object.freeze({ template: "schedule", blocks: Object.freeze(blocks.map((block, i) => Object.freeze({
    ...block, officialRank: i + 2, fields: Object.freeze(block.fields.map(field => Object.freeze(field))),
  }))) })
}

test("produces exact current markers only from the typed shared schedule field", () => {
  const source = scheduleAt()
  assert.deepEqual(projectTypedOptionalDescriptionMarkers(source), [{ blockId: "ride", entityId: "ride", version: 3 }])
  assert.deepEqual(projectTypedOptionalDescriptionMarkers(scheduleAt(later, 4)),
    [{ blockId: "ride", entityId: "ride", version: 4 }])
  assert.deepEqual(projectTypedOptionalDescriptionMarkers(scheduleAt(start, 3, false)), [])
  assert.deepEqual(projectTypedOptionalDescriptionMarkers({ ...source, template: "cards" }), [])
  assert.deepEqual(projectTypedOptionalDescriptionMarkers(null), [])
})

test("filters only the independently authored optional slot in the real Schedule projection", () => {
  const source = scheduleAt()
  const next = projectJazzPersonalPage(source, "personal-full-page", context)!
  assert.notStrictEqual(next, source)
  assert.deepEqual(next.blocks[0].fields, [{ name: "title", value: "ride" }, { name: "text", value: required }])
  assert.deepEqual(source.blocks[0].fields, [
    { name: "title", value: "ride" }, { name: "text", value: required }, { name: "optionalDescription", value: "Photo later." },
  ])
  assert.equal(next.blocks[1], source.blocks[1])
  assert.equal(next.blocks[0].timing, source.blocks[0].timing)
  assert.deepEqual(next.blocks.map(row => [row.blockId, row.entityId, row.version, row.officialRank]),
    source.blocks.map(row => [row.blockId, row.entityId, row.version, row.officialRank]))
})

test("keeps Viewer B, Board, and Applet shared and unchanged on Organizer update", () => {
  const source = scheduleAt(later, 4)
  const viewerA = projectJazzPersonalPage(source, "personal-full-page", context)!
  const viewerB = projectJazzPersonalPage(source, "personal-full-page", { ...context, activeBind: b, personal: null })
  const board = projectJazzPersonalPage(source, "board", context)
  const applet = projectJazzPersonalPage(source, "shared-preview", context)
  for (const view of [viewerA, viewerB, board, applet]) {
    assert.equal(view?.blocks[0].entityId, "ride")
    assert.equal(view?.blocks[0].version, 4)
    assert.equal(view?.blocks[0].timing?.start, "2026-12-28T17:00:00.000Z")
    assert.equal(view?.blocks[0].fields.find(field => field.name === "text")?.value, required)
  }
  for (const view of [viewerB, board, applet]) assert.equal(view, source)
})

test("reset or retired, switched, and fresh bindings do not reuse personal state", () => {
  const source = scheduleAt()
  const reset = { ...personal, rules: { ...personal.rules, hideOptionalDescription: false } }
  assert.equal(projectJazzPersonalPage(source, "personal-full-page", { ...context, personal: reset }), source)
  for (const activeBind of [null, b, {}]) {
    assert.equal(projectJazzPersonalPage(source, "personal-full-page", { ...context, activeBind }), source)
  }
  assert.equal(projectJazzPersonalPage(source, "personal-full-page", { ...context, personal: null }), source)
})

test("legacy marker cannot hide generic text, when the optional producer is off or malformed", () => {
  for (const source of [scheduleAt(start, 3, false), scheduleAt(start, 3, true, { optionalDescription: " " })]) {
    const marker = { blockId: "ride", entityId: "ride", version: 3 }
    assert.equal(projectJazzPersonalPage(source, "personal-full-page", { ...context, optionalDescriptions: [marker] }), source)
    assert.equal(source.blocks[0].fields.find(field => field.name === "text")?.value, required)
  }
})

test("the meeting-place placeholder does not change order, and non-schedule models stay intact", () => {
  const source = scheduleAt()
  const normal = { ...personal, rules: { ...personal.rules, meetingPlace: "normal" as const } }
  assert.deepEqual(projectJazzPersonalPage(source, "personal-full-page", { ...context, personal: normal }),
    projectJazzPersonalPage(source, "personal-full-page", context))
  for (const template of ["performance-queue", "cards"] as const) {
    const other = { ...source, template }
    assert.equal(projectJazzPersonalPage(other, "personal-full-page", context), other)
  }
})

test("duplicate optional slots in a malformed model are kept neutral", () => {
  const source = scheduleAt()
  const block = source.blocks[0]
  const malformed = { ...source, blocks: [{ ...block, fields: [...block.fields,
    { name: "optionalDescription" as const, value: "Duplicate" }] }, ...source.blocks.slice(1)] }
  assert.deepEqual(projectTypedOptionalDescriptionMarkers(malformed), [])
  assert.equal(projectJazzPersonalPage(malformed, "personal-full-page", context), malformed)
})
