import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { CanvasStore, OpBatch } from "@canvas-harness/core"
import { registerJazzTranslationUndo, undoJazzTranslationOrCanvas } from "./jazz-translation-undo"
import { useBoardAppStore } from "../harness/store/board-app-store"
import type { JazzCanvasRecord } from "./jazz-canvas-api"

const mocks = vi.hoisted(() => ({ read: vi.fn(), remove: vi.fn(), toast: vi.fn() }))
vi.mock("./jazz-canvas-api", () => ({ getJazzCanvasEntity: mocks.read, deleteJazzCanvasEntity: mocks.remove }))
vi.mock("sonner", () => ({ toast: { error: mocks.toast } }))
const record: JazzCanvasRecord = {
  id: "translation", boardId: "board", kind: "node", version: 1, updatedBy: "owner",
  payload: { id: "translation", graphUid: "board", parentId: "folder", type: "note", style: { type: "sheet" } },
}
function fixture() {
  let onChange: ((batch: OpBatch) => void) | undefined
  const undo = vi.fn()
  const store = {
    subscribe: (_: string, handler: (batch: OpBatch) => void) => {
      onChange = handler
      return () => { onChange = undefined }
    },
    undo,
  } as unknown as CanvasStore
  const verify = vi.fn(async () => {})
  registerJazzTranslationUndo(store, record, verify)
  return { store, verify, undo, change: (origin: OpBatch["origin"]) => onChange?.({origin} as OpBatch) }
}
describe("canonical translation Undo", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useBoardAppStore.setState({boardId:"board",rootId:"folder",canEdit:true})
    mocks.read.mockResolvedValue(record)
    mocks.remove.mockResolvedValue({id:record.id,deleted:true})
  })
  afterEach(() => useBoardAppStore.setState({boardId:null,rootId:null}))
  it("undoes only the original translation after unrelated remote hydration", async () => {
    const {store,undo,change}=fixture()
    change("remote")
    await undoJazzTranslationOrCanvas(store)
    expect(mocks.remove).toHaveBeenCalledExactlyOnceWith("board","translation",1)
    expect(undo).not.toHaveBeenCalled()
  })
  it("does not delete a collaborator's revised translation or fall through",async()=>{
    const {store,undo}=fixture()
    mocks.read.mockResolvedValue({...record,version:2,updatedBy:"editor"})
    await undoJazzTranslationOrCanvas(store)
    expect(mocks.remove).not.toHaveBeenCalled()
    expect(undo).not.toHaveBeenCalled()
    expect(mocks.toast).toHaveBeenCalled()
  })
  it("retires the translation step after a subsequent local operation", async()=>{
    const {store,undo,change}=fixture()
    change("local")
    await undoJazzTranslationOrCanvas(store)
    expect(undo).toHaveBeenCalledOnce()
    expect(mocks.remove).not.toHaveBeenCalled()
  })
  it("does not delete after switching scope",async()=>{
    const {store}=fixture()
    useBoardAppStore.setState({rootId:"other"})
    await undoJazzTranslationOrCanvas(store)
    expect(mocks.remove).not.toHaveBeenCalled()
  })
  it("confirms a lost response by authorized absence without a second write",async()=>{
    const {store,undo}=fixture()
    mocks.read.mockResolvedValueOnce(record).mockResolvedValueOnce(null)
    mocks.remove.mockRejectedValueOnce(new Error("lost response"))
    await undoJazzTranslationOrCanvas(store)
    expect(mocks.remove).toHaveBeenCalledOnce()
    expect(undo).not.toHaveBeenCalled()
    expect(mocks.toast).not.toHaveBeenCalled()
  })
})
