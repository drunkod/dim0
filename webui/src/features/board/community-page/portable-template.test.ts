import { describe, expect, it } from "vitest"
import { bindTemplate, exportTemplate } from "./portable-template"

const a = "a".repeat(32), b = "b".repeat(32), c = "c".repeat(32)
describe("portable community templates", () => {
  it("rebinds repeated references to a single destination entity", () => {
    const doc = exportTemplate({ blocks: [
      { blockId: "private-name", entityId: a, fields: ["text", "title"] },
      { blockId: "second", entityId: b, fields: ["title"] },
      { blockId: "third", entityId: a, fields: ["text"] },
    ] })
    expect(JSON.stringify(doc)).not.toMatch(/private-name|aaaa|bbbb/)
    expect(bindTemplate(doc, { "note-1": c, "note-2": a })).toEqual({ blocks: [
      { blockId: "block-1", entityId: c, fields: ["text", "title"] },
      { blockId: "block-2", entityId: a, fields: ["title"] },
      { blockId: "block-3", entityId: c, fields: ["text"] },
    ] })
    expect(bindTemplate(doc, { "note-1": c })).toBeNull()
  })
  it("strips board-specific predicate text and rejects metadata", () => {
    const doc = exportTemplate({ template: "catalog", frameId: a, prefix: "Private prefix" })
    expect(doc).toEqual({ version: 1, template: "catalog", slot: "frame" })
    expect(bindTemplate(doc, { frame: b })).toEqual({ template: "catalog", frameId: b })
    expect(bindTemplate({ ...doc, version: 2 }, { frame: b })).toBeNull()
    expect(bindTemplate({ ...doc, acl: "admin" }, { frame: b })).toBeNull()
    expect(exportTemplate({ template: "catalog", frameId: a, token: b })).toBeNull()
  })
  it("exports the schedule zone as display configuration and rebinds only the frame", () => {
    const doc = exportTemplate({ template: "schedule", frameId: a, timeZone: "Asia/Yekaterinburg" })
    expect(doc).toEqual({ version: 1, template: "schedule", slot: "frame", timeZone: "Asia/Yekaterinburg" })
    expect(bindTemplate(doc, { frame: b })).toEqual({ template: "schedule", frameId: b, timeZone: "Asia/Yekaterinburg" })
    expect(bindTemplate({ ...doc, timeZone: "+05:00" }, { frame: b })).toBeNull()
    expect(bindTemplate({ ...doc, payload: "Do not transfer source notes" }, { frame: b })).toBeNull()
  })
  it("rejects prototypes and accessor records without invoking getters", () => {
    const doc = { version: 1, template: "performance-queue", slot: "frame" }
    expect(bindTemplate(doc, Object.create({ frame: a }))).toBeNull()
    const bad = { ...doc, get slot(): never { throw Error("not called") } }
    expect(bindTemplate(bad, { frame: a })).toBeNull()
    expect(bindTemplate(doc, { frame: "invalid" })).toBeNull()
    expect(bindTemplate({ version: 1, template: "cards", blocks: [{ slot: "note-2", fields: ["title"] }] }, { "note-2": a })).toBeNull()
  })
})
