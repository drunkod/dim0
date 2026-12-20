import { describe, expect, it } from "vitest"
import type { CanvasStore } from "@canvas-harness/core"
import type { JazzCanvasRecord } from "../jazz/jazz-canvas-api"
import { bindCommunityPageProjection, readCommunityPageProjection } from "./projection"


const record = (id: string, version: number, extra: Record<string, unknown> = {}): JazzCanvasRecord => ({
  id, version, boardId: "board", updatedBy: "accessor", kind: "node",
  payload: { id, graphUid: "board", type: "note", ...extra },
})


describe("accepted Community Page projection", () => {
  it("uses only active-layer canonical records, not mutable draft overlays, and replaces on deletion", () => {
    const store = {} as CanvasStore
    const scope = bindCommunityPageProjection(store, { boardId: "board", rootId: null }, () => true)
    const entity = record("note", 2, { content: { markdown: "server" } })
    const snapshot = { board_id: "board", entities: [entity, record("child", 3, { parentId: "other" }), record("sheet", 1, { sheetParentId: null })] }
    scope.publish(snapshot, "account")
    const first = readCommunityPageProjection(store)
    expect(first?.records.map(({ id, version }) => ({ id, version }))).toEqual([{ id: "note", version: 2 }])
    scope.publish(snapshot, "account")
    expect(readCommunityPageProjection(store)).toBe(first)
    entity.payload.content = { markdown: "draft" }
    expect(first?.records[0].payload.content).toEqual({ markdown: "server" })
    scope.publish({ board_id: "board", entities: [] }, "account")
    expect(readCommunityPageProjection(store)?.records).toEqual([])
  })

  it("fences stale scope owners, board mixups, and synchronous revocation", () => {
    const store = {} as CanvasStore
    let current = true
    const a = bindCommunityPageProjection(store, { boardId: "board", rootId: null }, () => current)
    const snapshot = { board_id: "board", entities: [record("note", 2)] }
    a.publish(snapshot, "old-account")
    current = false
    expect(readCommunityPageProjection(store)).toBeNull()
    const b = bindCommunityPageProjection(store, { boardId: "board", rootId: null }, () => true)
    a.publish(snapshot, "old-account")
    a.close()
    expect(readCommunityPageProjection(store)).toBeNull()
    b.publish({ ...snapshot, board_id: "other" }, "new-account")
    expect(readCommunityPageProjection(store)).toBeNull()
    expect(() => b.publish({ ...snapshot, entities: [record("note", 0)] }, "new-account")).toThrow()
    expect(readCommunityPageProjection(store)).toBeNull()
    b.publish(snapshot, "new-account")
    expect(readCommunityPageProjection(store)?.accountId).toBe("new-account")
    b.clear()
    expect(readCommunityPageProjection(store)).toBeNull()
  })
})
