import { describe, expect, it } from "vitest"
import type { JazzCanvasRecord } from "../jazz/jazz-canvas-api"
import { createViewReadPort } from "../view-data/fields"
import { resolveTemplate } from "./view-registry"

const seed = (id: string, type: string, x: number, y: number, w: number, h: number, text = "", version = 3) => ({
  id, version, kind: "node", boardId: "test", updatedBy: "privateAccount",
  payload: { type: "note", id, graphUid: "test", style: { type }, secret: "private", label: { markdown: id },
    content: { markdown: text }, properties: {
      nodePosition: { position: { x, y } }, nodeSize: { size: { width: w, height: h } },
    } },
}) as JazzCanvasRecord
const frame = seed("stage", "slide", 0, 0, 100, 100)
const play = (records: JazzCanvasRecord[]) => resolveTemplate("performance-queue")!.project(
  { template: "performance-queue", frameId: "stage" }, createViewReadPort(records))
describe("registered participant views", () => {
  it("uses the frame for membership and explicit rank (not placement) for order", () => {
    const ira = seed("ira", "text", 20, 0, 10, 5, "Порядок: 2\nКуплет")
    const vera = seed("vera", "text", 20, 50, 10, 5, "Порядок: 1\nБаллада")
    const records = [frame, ira, vera, seed("outside", "text", 120, 10, 5, 5, "Порядок: 1"),
      seed("unranked", "text", 10, 10, 5, 5, "Объявление"), seed("notNote", "applet", 10, 10, 5, 5, "Порядок: 1")]
    const queue = play(records)
    expect(queue?.map(row => row.entityId)).toEqual(["vera", "ira"])
    expect(queue?.[0].fields).toEqual([{ name: "title", value: "vera" }, { name: "text", value: "Баллада" }])
    expect(JSON.stringify(queue)).not.toMatch(/private|Порядок:|properties|outside|unranked/)
    expect(play(records.map(row => row.id === "vera" ? seed("vera", "text", 10, 0, 5, 5, "Порядок: 1\nБаллада") : row))).toEqual(queue)
    expect(play(records.filter(row => row.id !== "vera"))?.map(row => row.entityId)).toEqual(["ira"])
    expect(play(records.filter(row => row.id !== "stage"))).toBeNull()
  })

  it("tracks queue record edits, reorders by current rank, removes missing rows, and projects replacement identity", () => {
    const first = seed("first", "text", 20, 0, 10, 5, "Порядок: 1\\nOpening", 4)
    const second = seed("second", "text", 20, 50, 10, 5, "Порядок: 2\\nClosing", 8)
    const created = play([frame, first, second])
    expect(created?.map(({ blockId, entityId, version, officialRank }) =>
      ({ blockId, entityId, version, officialRank }))).toEqual([
      { blockId: "first", entityId: "first", version: 4, officialRank: 1 },
      { blockId: "second", entityId: "second", version: 8, officialRank: 2 },
    ])

    const editedFirst = seed("first", "text", 20, 0, 10, 5, "Порядок: 3\\nUpdated opening", 5)
    const replacement = seed("replacement", "text", 20, 25, 10, 5, "Порядок: 1\\nNew item", 1)
    const next = play([frame, editedFirst, second, replacement])
    expect(next?.map(({ blockId, entityId, version, officialRank, fields }) =>
      ({ blockId, entityId, version, officialRank, fields }))).toEqual([
      { blockId: "replacement", entityId: "replacement", version: 1, officialRank: 1,
        fields: [{ name: "title", value: "replacement" }, { name: "text", value: "New item" }] },
      { blockId: "second", entityId: "second", version: 8, officialRank: 2,
        fields: [{ name: "title", value: "second" }, { name: "text", value: "Closing" }] },
      { blockId: "first", entityId: "first", version: 5, officialRank: 3,
        fields: [{ name: "title", value: "first" }, { name: "text", value: "Updated opening" }] },
    ])

    const removed = play([frame, second, replacement])
    expect(removed?.map(({ blockId, entityId, version }) => ({ blockId, entityId, version }))).toEqual([
      { blockId: "replacement", entityId: "replacement", version: 1 },
      { blockId: "second", entityId: "second", version: 8 },
    ])
  })
  it("breaks ties by immutable ID and fails closed for invalid config", () => {
    const z=seed("z","text",10,10,5,5,"Порядок: 1"), a=seed("a","text",50,50,5,5,"Порядок: 1")
    expect(play([frame,z,a])?.map(row => row.entityId)).toEqual(["a","z"])
    expect(resolveTemplate("performance-queue")!.project({ frameId:"stage", template:"performance-queue", rawFields:true },createViewReadPort([frame]))).toBeNull()
    expect(resolveTemplate("toString")).toBeUndefined()
  })
})
