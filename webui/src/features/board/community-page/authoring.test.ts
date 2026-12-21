import { describe, expect, it } from "vitest"
import type { ConfirmedBoardProjection } from "../view-data/confirmed-board"
import type { JazzCanvasRecord } from "../jazz/jazz-canvas-api"
import { configurationTitle, readAuthoring, sameConfiguration, validatedBody } from "./authoring"

const id = "11".repeat(16)
const seed = (recordId: string, title: string, version: number, parentId?: string): JazzCanvasRecord => ({
  id: recordId, version, kind: "node", boardId: "board", updatedBy: "editor",
  payload: { type: "note", id: recordId, graphUid: "board", style: { type: "text" }, label: { markdown: title },
    content: { markdown: "{}" }, ...(parentId ? { parentId } : {}) },
})
const snapshot = (...records: JazzCanvasRecord[]): ConfirmedBoardProjection =>
  ({ boardId: "board", rootId: null, accountId: "owner", publicRead: false, records })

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
