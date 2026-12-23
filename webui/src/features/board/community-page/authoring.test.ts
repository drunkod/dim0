import { describe, expect, it } from "vitest"
import type { ConfirmedBoardProjection } from "../view-data/confirmed-board"
import type { JazzCanvasRecord } from "../jazz/jazz-canvas-api"
import { configurationTitle, readAuthoring, readEventEditor, sameConfiguration, validatedBody } from "./authoring"

const id = "11".repeat(16)
const seed = (recordId: string, title: string, version: number, parentId?: string): JazzCanvasRecord => ({
  id: recordId, version, kind: "node", boardId: "board", updatedBy: "editor",
  payload: { type: "note", id: recordId, graphUid: "board", style: { type: "text" }, label: { markdown: title },
    content: { markdown: "{}" }, ...(parentId ? { parentId } : {}) },
})
const snapshot = (...records: JazzCanvasRecord[]): ConfirmedBoardProjection =>
  ({ boardId: "board", rootId: null, accountId: "owner", publicRead: false, records })

describe("event source scope", () => {
  it("uses only the configured frame and preserves the exact original markdown for CAS editing", () => {
    const frameId = "22".repeat(16)
    const frame = seed(frameId, "Frame", 1)
    frame.payload.style = { type: "slide" }
    const position = (x: number, y: number, width: number, height: number) => ({
      nodePosition: { position: { x, y } }, nodeSize: { size: { width, height } },
    })
    frame.payload.properties = position(0, 0, 200, 200)
    const original = seed(id, "Event", 7)
    const body = "Long description ".repeat(160)
    original.payload.content = { markdown: body }
    original.payload.properties = position(30, 30, 50, 50)
    const outside = seed("44".repeat(16), "Outside", 1)
    outside.payload.properties = position(200, 120, 200, 200)
    const config = seed("55".repeat(16), configurationTitle, 1)
    config.payload.content = { markdown: JSON.stringify({ template: "chronicle", frameId, timeZone: "UTC" }) }
    const unnamed = seed("66".repeat(16), "", 3)
    unnamed.payload.properties = position(90, 30, 50, 50)
    const data = snapshot(frame, original, outside, config, unnamed)
    expect(readEventEditor(data, readAuthoring(data))).toEqual({ template: "chronicle", timeZone: "UTC",
      choices: [{ id, version: 7, title: "Event", markdown: body },
        { id: unnamed.id, version: 3, title: "", markdown: "{}" }] })
  })
})

describe("shared view authoring", () => {
  it("only lets the same saved version be edited; duplicate configs fail closed", () => {
    const first = readAuthoring(snapshot(seed("config-a", configurationTitle, 1)))
    expect(sameConfiguration(first, readAuthoring(snapshot(seed("config-a", configurationTitle, 2))))).toBe(false)
    expect(sameConfiguration(first, readAuthoring(snapshot()))).toBe(false)
    expect(sameConfiguration(first, readAuthoring(snapshot(seed("config-b", configurationTitle, 1))))).toBe(false)
    expect(sameConfiguration(first, readAuthoring(snapshot(seed("config-a", configurationTitle, 1))))).toBe(true)
    const ambiguous = readAuthoring(snapshot(seed("config-a", configurationTitle, 1), seed("config-b", configurationTitle, 1)))
    expect(ambiguous.conflict).toBe(true)
    expect(validatedBody({ blocks: [] }, ambiguous)).toBeNull()
  })
  it("writes only valid existing same-layer refs in the bounded data port", () => {
    const input = { blocks: [{ blockId: "first", entityId: id, fields: ["title"] }] }
    const accepted = readAuthoring(snapshot(seed(id, "Meeting", 1)))
    expect(JSON.parse(validatedBody(input, accepted)!)).toEqual(input)
    expect(validatedBody({ ...input, template: null }, accepted)).toBeNull()
    expect(validatedBody({ ...input, account: "other" }, accepted)).toBeNull()
    expect(validatedBody(input, readAuthoring(snapshot(seed(id, "In another folder", 1, "other"))))).toBeNull()
  })
})
