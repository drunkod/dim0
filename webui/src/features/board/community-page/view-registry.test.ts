import { describe, expect, it } from "vitest"
import type { JazzCanvasRecord } from "../jazz/jazz-canvas-api"
import { createViewReadPort } from "../view-data/fields"
import { resolveTemplate } from "./view-registry"

const seed = (id: string, type: string, x: number, y: number, w: number, h: number, text = "") => ({
  id, version: 3, kind: "node", boardId: "test", updatedBy: "privateAccount",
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
  it("breaks ties by immutable ID and fails closed for invalid config", () => {
    const z=seed("z","text",10,10,5,5,"Порядок: 1"), a=seed("a","text",50,50,5,5,"Порядок: 1")
    expect(play([frame,z,a])?.map(row => row.entityId)).toEqual(["a","z"])
    expect(resolveTemplate("performance-queue")!.project({ frameId:"stage", template:"performance-queue", rawFields:true },createViewReadPort([frame]))).toBeNull()
    expect(resolveTemplate("toString")).toBeUndefined()
  })
})
