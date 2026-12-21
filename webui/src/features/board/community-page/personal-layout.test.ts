import { describe, expect, it } from "vitest"
import { applyPersonalLayout, loadPersonalLayout, savePersonalLayout } from "./personal-layout"

const scope = { accountId: "A", boardId: "example", rootId: null }
function makeStorage() {
  const map = new Map<string, string>()
  return { getItem: (key: string) => map.get(key) ?? null, setItem: (key: string, value: string) => map.set(key, value), map }
}
describe("personal community layout", () => {
  it("isolates accounts, boards and layers, and rejects an empty account", () => {
    const storage = makeStorage()
    const saved = { order: "reverse", hideDetails: true } as const
    expect(savePersonalLayout(scope, saved, storage)).toBe(true)
    expect(loadPersonalLayout(scope, storage)).toEqual(saved)
    expect(loadPersonalLayout({ ...scope, accountId: "B" }, storage)).toEqual({})
    expect(loadPersonalLayout({ ...scope, boardId: "other" }, storage)).toEqual({})
    expect(loadPersonalLayout({ ...scope, rootId: "folder" }, storage)).toEqual({})
    expect(savePersonalLayout({ ...scope, accountId: "" }, saved, storage)).toBe(false)
    expect(storage.map.size).toBe(1)
  })
  it("ignores malformed and unsupported data; disabled storage is safe", () => {
    const storage = makeStorage()
    savePersonalLayout(scope, {}, storage)
    const key = [...storage.map.keys()][0]
    for (const raw of ["{", "null", "[]", '{"order":"alphabetical","hideDetails":1}']) {
      storage.setItem(key, raw)
      expect(loadPersonalLayout(scope, storage)).toEqual({})
    }
    const error = () => { throw Error("Storage blocked") }
    expect(loadPersonalLayout(scope, { getItem: error })).toEqual({})
    expect(savePersonalLayout(scope, {}, { setItem: error })).toBe(false)
  })
  it("only changes the derived page, preserving the shared Applet model and entity IDs", () => {
    const a = { blockId: "a", entityId: "1", version: 3, fields: [
      { name: "title", value: "Meeting" }, { name: "text", value: "10:30" },
    ], next: { id: "connector", version: 1 } } as const
    const b = { blockId: "b", entityId: "2", version: 1, fields: [{ name: "text", value: "Only a description" }] } as const
    const model = Object.freeze({ blocks: Object.freeze([Object.freeze(a), b]) })
    const personal = applyPersonalLayout(model, { order: "reverse", hideDetails: true })
    expect(personal.blocks.map(block => block.entityId)).toEqual(["1"])
    expect(personal.blocks[0]).toEqual({ blockId: "a", entityId: "1", version: 3, fields: [a.fields[0]] })
    expect(model.blocks[0]).toBe(a)
    expect(model.blocks[0].fields).toHaveLength(2)
    expect(applyPersonalLayout(model, {})).toBe(model)
  })
})
