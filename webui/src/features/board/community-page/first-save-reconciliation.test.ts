import { describe, expect, it } from "vitest"
import { firstPageSaveCanSubmit, reconcileFirstPageSave, type FirstPageSave } from "./first-save-reconciliation"
import type { JazzCanvasRecord, JazzCanvasSnapshot } from "../jazz/jazz-canvas-api"

const scope = { accountId: "a", boardId: "board", rootId: null }
const pending: FirstPageSave = { id: "page", markdown: '{"blocks":[]}', state: "unknown" }
const note = (id: string, title = "DIM0 Community Page", body = pending.markdown,
  parent: string | null = null): JazzCanvasRecord => ({
  id, boardId: scope.boardId, kind: "node", version: 1, updatedBy: "a",
  payload: { id, graphUid: scope.boardId, type: "note", parentId: parent,
    style: { type: "text" }, label: { markdown: title }, content: { markdown: body } },
})
const snapshot = (entities: JazzCanvasRecord[], extra: Partial<JazzCanvasSnapshot> = {}): JazzCanvasSnapshot => ({
  board_id: scope.boardId, role: "owner", visibility: "private", entities, ...extra,
})

describe("explicit first Page Save reconciliation", () => {
  it("only explicit identical-ID/body retry after authoritative absence can submit", () => {
    expect(firstPageSaveCanSubmit(null, pending.id, pending.markdown)).toBe(true)
    for (const state of ["pending", "unknown", "conflict"] as const) expect(firstPageSaveCanSubmit({...pending,state}, pending.id, pending.markdown)).toBe(false)
    const ready = {...pending,state:"retry-ready" as const}
    expect(firstPageSaveCanSubmit(ready, pending.id, pending.markdown)).toBe(true)
    expect(firstPageSaveCanSubmit(ready, "different", pending.markdown)).toBe(false)
    expect(firstPageSaveCanSubmit(ready, pending.id, "new draft")).toBe(false)
  })
  it("finds exactly the committed deterministic Note without changing the draft", () => {
    const result = reconcileFirstPageSave(scope, snapshot([note(pending.id)]), pending)
    expect(result?.result).toBe("matching")
    expect(result?.authoring.current?.id).toBe(pending.id)
  })
  it("fresh complete absence is distinct from a rollback receipt", () => {
    expect(reconcileFirstPageSave(scope, snapshot([note("ordinary", "Ordinary note")]), pending)?.result).toBe("absent")
  })
  it("different content, competing config, duplicate configs, occupied or moved ID never allow first retry", () => {
    for (const entities of [
      [note(pending.id, undefined, '{"blocks":[1]}')], [note("other")],
      [note(pending.id), note("other")], [note(pending.id, "Ordinary note")],
      [note(pending.id, undefined, undefined, "folder")],
    ]) expect(reconcileFirstPageSave(scope, snapshot(entities), pending)?.result).toBe("conflict")
  })
  it("wrong board, public, viewer, invalid or duplicate records fail closed", () => {
    for (const extra of [
      { board_id: "another" }, { public_read: true }, { visibility: "public" as const },
      { role: "viewer" as const }, { role: undefined },
    ]) expect(reconcileFirstPageSave(scope, snapshot([], extra), pending)).toBeNull()
    expect(reconcileFirstPageSave(scope, snapshot([note("same"), note("same")]), pending)).toBeNull()
    expect(reconcileFirstPageSave(scope, snapshot([{ ...note("x"), version: 0 }]), pending)).toBeNull()
  })
})
