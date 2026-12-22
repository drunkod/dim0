import assert from "node:assert/strict"
import { createViewReadPort } from "../view-data/fields.ts"
import type { JazzCanvasRecord } from "../jazz/jazz-canvas-api"
import { projectSchedule } from "./schedule.ts"
import { applySchedulePersonalPresentation } from "./personal-view-layout.ts"
import { readScheduleSupplement } from "../view-data/schedule-supplement-field.ts"
import { scheduleFieldPatch, scheduleSupplementChange } from "./schedule-supplement.ts"

const body = "Начало: 2027-01-15T10:00:00+05:00\r\nСбор у южных ворот."
const config = { template: "schedule", frameId: "frame", timeZone: "UTC" }
function note(id: string, type: string, content: string, extra?: unknown): JazzCanvasRecord {
  return { id, boardId: "board", kind: "node", version: 7, updatedBy: "organizer", payload: {
    id, graphUid: "board", type: "note", parentId: null, style: { type }, label: { markdown: id },
    content: { markdown: content }, properties: { nodePosition: { position: { x: 0, y: 0 } },
      nodeSize: { size: { width: 8, height: 8 } } }, ...(extra === undefined ? {} : { communityScheduleV1: extra }),
  } }
}

export function checkScheduleSupplement(test: (name: string, fn: () => void) => void) {
  test("real schedule projection gives shared Page and Applet one field without changing the saved note", () => {
    const source = [note("frame", "slide", ""), note("ride", "rectangle", body, { optionalDescription: "Фото будут позже" })]
    const before = structuredClone(source)
    const data = createViewReadPort(source, undefined, true)
    const shared = { template: "schedule", blocks: projectSchedule(config, data)! }
    assert.deepEqual(shared.blocks[0].fields, [{ name: "title", value: "ride" }, { name: "text", value: "Сбор у южных ворот." },
      { name: "optionalDescription", value: "Фото будут позже" }])
    const context = { surface: "native-page", rootId: null, visibility: "private" } as const
    const personal = applySchedulePersonalPresentation(shared, context, { hideOptionalDescriptions: true })!
    assert.deepEqual(personal.blocks[0], { ...shared.blocks[0], fields: shared.blocks[0].fields.slice(0, 2) })
    assert.equal(applySchedulePersonalPresentation(shared, { ...context, surface: "applet" }, { hideOptionalDescriptions: true }), shared)
    assert.equal(shared.blocks[0].entityId, "ride")
    assert.equal(shared.blocks[0].version, 7)
    assert.deepEqual(source, before)
  })
  test("OFF, ordinary data and invalid envelopes do not invent a supplemental field", () => {
    const frame = note("frame", "slide", "")
    for (const [extra, enabled] of [[{ optionalDescription: "extra" }, false], [undefined, true],
        [{ optionalDescription: "extra", unknown: 1 }, true], [{ optionalDescription: "  " }, true]] as const) {
      const row = note("ride", "text", body, extra)
      const block = projectSchedule(config, createViewReadPort([frame, row], undefined, enabled))![0]
      assert.deepEqual(block.fields.map(f => f.name), ["title", "text"])
      assert.equal(block.fields[1].value, "Сбор у южных ворот.")
    }
  })
  test("dedicated field patch omits unchanged Markdown bytes; changed text and explicit clear stay in one command", () => {
    const long = body + "ж".repeat(17_000)
    assert.deepEqual(scheduleFieldPatch(long, long, "Дополнение"), { schedule_optional_description: "Дополнение" })
    assert.deepEqual(scheduleFieldPatch(long, long, null), { schedule_optional_description: null })
    assert.deepEqual(scheduleFieldPatch(body, body + "!", null), { schedule_optional_description: null, content_markdown: body + "!" })
  })
  test("clear is explicit and blank, malformed or over-limit changes are not silently accepted", () => {
    assert.deepEqual(scheduleSupplementChange(undefined, "", false), { kind: "unchanged" })
    assert.deepEqual(scheduleSupplementChange("так было", "так было", false), { kind: "unchanged" })
    assert.deepEqual(scheduleSupplementChange("так было", "", false), { kind: "invalid" })
    assert.deepEqual(scheduleSupplementChange("так было", " ", false), { kind: "invalid" })
    assert.deepEqual(scheduleSupplementChange("так было", "", true), { kind: "set", value: null })
    assert.deepEqual(scheduleSupplementChange(undefined, " новое ", false), { kind: "set", value: " новое " })
    assert.deepEqual(scheduleSupplementChange(undefined, "x".repeat(513), false), { kind: "invalid" })
    assert.equal(readScheduleSupplement(["extra"]), undefined)
    assert.equal(readScheduleSupplement({ optionalDescription: "😀".repeat(257) }), undefined)
  })
}
