import { act, cleanup, render } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { CanvasStore, NodeContentPresentation } from "@canvas-harness/core"
import { getContext, serializeSelection } from "@canvas-harness/core"
import { CanvasProvider } from "@canvas-harness/react"
import { applyAccountLocale, clearAccountLocale, localeSessionEpoch } from "@/i18n"
import { createDefaultNote, type Note } from "../types/note"
import { createBoardStore } from "../harness/store/create-board-store"
import { noteToNode } from "../harness/convert/note-to-node"
import { useBoardAppStore } from "../harness/store/board-app-store"
import type { JazzCanvasRecord } from "../jazz/jazz-canvas-api"
import { bindConfirmedBoardProjection } from "../view-data/confirmed-board"
import { configurationTitle } from "./authoring"
import { ConfigurationNotePaintBinding } from "./configuration-note-paint-binding"

type ObservedBinding = {
  store: CanvasStore; resolve: NodeContentPresentation; released: boolean
}
const { bindings } = vi.hoisted(() => ({ bindings: [] as ObservedBinding[] }))
// Observe, but do not replace the real package behavior. Both registration and
// cleanup call the installed core. This tests the React owner/invalidation
// contract, not raster output or the browser's text metrics.
vi.mock("@canvas-harness/core", async importOriginal => {
  const actual = await importOriginal<typeof import("@canvas-harness/core")>()
  return { ...actual, bindNodeContentPresentation(store: CanvasStore, resolve: NodeContentPresentation) {
    const binding = { store, resolve, released: false }
    const stop = actual.bindNodeContentPresentation(store, resolve)
    bindings.push(binding)
    return () => { binding.released = true; stop() }
  } }
})

const boardId = "10".repeat(16), configId = "20".repeat(16), sourceId = "30".repeat(16)
const raw = JSON.stringify({ blocks: [{ blockId: "a", entityId: sourceId, fields: ["title"] }] })
const fixture = () => {
  const store = createBoardStore()
  const note = (id: string, label: string, body: string): Note => ({
    ...createDefaultNote({ boardId, nodeType: "text" }), id, version: 3,
    label: { markdown: label }, content: { markdown: body },
  })
  const config = note(configId, configurationTitle, raw)
  const source = note(sourceId, "Real note", "Its body")
  const configNode = noteToNode(config), sourceNode = noteToNode(source)
  store.addNode(configNode)
  store.addNode(sourceNode)
  const record = (n: Note): JazzCanvasRecord => ({
    id: n.id, boardId, version: n.version, updatedBy: "editor", kind: "node", payload: { ...n },
  })
  const bind = (accountId: string = "account-A") => {
    const lease = bindConfirmedBoardProjection(store, { boardId, rootId: null }, () => true)
    lease.bindAccountId(accountId)
    return {
      lease,
      publish(entities = [record(config), record(source)], role: "owner" | "member" | "viewer" = "member") {
        lease.publish({ board_id: boardId, role, entities }, accountId)
      }
    }
  }
  const mount = () => render(<CanvasProvider store={store}>
    <ConfigurationNotePaintBinding boardId={boardId} rootId={null} />
  </CanvasProvider>)
  return { store, config, configNode, source, sourceNode, record, bind, mount }
}
const latest = () => bindings.at(-1)!
beforeEach(() => {
  bindings.length = 0
  useBoardAppStore.setState({ boardId, rootId: null, boardRole: "member",
    canEdit: true, boardVisibility: "private", viewMode: "board", presentationMode: false })
})
afterEach(() => {
  cleanup()
  clearAccountLocale()
  useBoardAppStore.getState().setBoardScope({})
})
describe("one local ordinary Board presentation owner (actual installed core API)", () => {
  it("binds only after confirmed ordinary editor data, without mutating Node, clipboard, or agent context", () => {
    const f = fixture(), projection = f.bind()
    f.store.setSelection([f.configNode.id])
    const copied = JSON.stringify(serializeSelection(f.store))
    const context = getContext(f.store)
    const canonical = JSON.stringify(f.store.getNode(f.configNode.id))
    let changes = 0
    const off = f.store.subscribe("change", () => { changes++ })
    f.mount()
    expect(bindings).toHaveLength(0)
    act(() => projection.publish())
    expect(latest().store).toBe(f.store)
    expect(latest().resolve(f.configNode)).toBe("Page settings\nCommunity program")
    expect(latest().resolve(f.sourceNode)).toBeUndefined()
    expect(JSON.stringify(f.store.getNode(f.configNode.id))).toBe(canonical)
    expect(JSON.stringify(serializeSelection(f.store))).toBe(copied)
    expect(JSON.stringify(copied)).toContain("blocks")
    expect(getContext(f.store)).toEqual(context)
    expect(String(getContext(f.store))).toContain("blocks")
    expect(changes).toBe(0)
    off()
  })
  it("rebinds language, revision and canonical layer, without rescanning on unrelated chrome state", () => {
    const f = fixture(), owner = f.bind()
    owner.publish()
    f.mount()
    const first = latest()
    expect(bindings).toHaveLength(1)
    act(() => useBoardAppStore.setState({ chatSheetOpen: true, boardLabel: "changed chrome" }))
    expect(bindings).toHaveLength(1)
    act(() => applyAccountLocale("ru", 1, localeSessionEpoch()))
    expect(first.released).toBe(true)
    const ru = latest()
    expect(ru.resolve(f.configNode)).toBe("Настройка страницы\nПрограмма сообщества")
    const updated = { ...f.config, version: 4 }
    act(() => owner.publish([f.record(updated), f.record(f.source)]))
    expect(ru.released).toBe(true)
    const current = latest()
    expect(ru.resolve(f.configNode)).toBeUndefined()
    expect(current.resolve(f.configNode)).toBeUndefined()
    expect(current.resolve(noteToNode(updated))).toContain("Программа")
    // Local unsaved body, even on the same captured version, stays visible.
    expect(current.resolve({ ...noteToNode(updated), content: "local unsaved body" })).toBeUndefined()
    act(() => {
      useBoardAppStore.setState({ rootId: "different-layer" })
      expect(current.released).toBe(true) // no React commit is required to revoke
      expect(current.resolve(noteToNode(updated))).toBeUndefined()
    })
  })
  it("retire/revocation is synchronous: Viewer, Page, presentation, scope and account changes", () => {
    const f = fixture(), owner = f.bind()
    owner.publish()
    const view = f.mount()
    for (const patch of [
      { boardRole: "viewer" }, { canEdit: false }, { viewMode: "page" },
      { presentationMode: true }, { boardId: "other-board" }, { boardVisibility: "public" },
    ] as const) {
      const current = latest()
      act(() => {
        useBoardAppStore.setState(patch)
        expect(current.released).toBe(true)
        expect(current.resolve(f.configNode)).toBeUndefined()
      })
      act(() => useBoardAppStore.setState({ boardId, rootId: null, boardRole: "member",
        canEdit: true, boardVisibility: "private", viewMode: "board", presentationMode: false }))
      expect(latest().resolve(f.configNode)).toBe("Page settings\nCommunity program")
    }
    const beforeAccount = latest()
    const replacement = f.bind("account-B")
    expect(beforeAccount.released).toBe(true)
    expect(beforeAccount.resolve(f.configNode)).toBeUndefined()
    // Native Viewer already known but UI still showing stale editor chrome:
    replacement.publish(undefined, "viewer")
    expect(latest()).toBe(beforeAccount)
    replacement.publish()
    const newAccount = latest()
    expect(newAccount).not.toBe(beforeAccount)
    expect(newAccount.resolve(f.configNode)).toBeDefined()
    owner.lease.close() // stale owner cannot close current account's projection
    expect(newAccount.released).toBe(false)
    replacement.lease.close()
    expect(newAccount.released).toBe(true)
    expect(newAccount.resolve(f.configNode)).toBeUndefined()
    view.unmount()
  })
  it("mounting the same Board at another layer retires the old binding and checks the new scope", () => {
    const f = fixture(), oldRoot = f.bind()
    oldRoot.publish()
    const view = f.mount(), old = latest()
    const layer = "different-layer"
    const config = { ...f.config, parentId: layer, version: 4 }
    const source = { ...f.source, parentId: layer, version: 4 }
    const next = bindConfirmedBoardProjection(f.store, { boardId, rootId: layer }, () => true)
    next.bindAccountId("account-A")
    expect(old.released).toBe(true)
    // Old mounted Board owner cannot pick the new layer just because it has
    // become confirmed; the committed host must also move to that exact layer.
    act(() => {
      useBoardAppStore.setState({ rootId: layer })
      next.publish({ board_id: boardId, role: "member", entities: [f.record(config), f.record(source)] }, "account-A")
    })
    expect(latest()).toBe(old)
    view.rerender(<CanvasProvider store={f.store}>
      <ConfigurationNotePaintBinding boardId={boardId} rootId={layer} />
    </CanvasProvider>)
    expect(latest()).not.toBe(old)
    expect(latest().resolve(f.configNode)).toBeUndefined()
    expect(latest().resolve(noteToNode(config))).toBeDefined()
    // Stale root lease cleanup has no impact on the new layer.
    oldRoot.lease.close()
    expect(latest().released).toBe(false)
    next.close()
    expect(latest().released).toBe(true)
  })
  it("changes in a different store do not register or retire this Board; unmount stops subscriptions", () => {
    const a = fixture(), b = fixture(), owner = a.bind(), other = b.bind()
    owner.publish()
    const view = a.mount(), active = latest()
    other.publish()
    expect(bindings).toHaveLength(1)
    expect(active.store).toBe(a.store)
    owner.publish([a.record(a.config), a.record(a.source), a.record({ ...a.config, id: "44".repeat(16) })])
    expect(active.released).toBe(true)
    expect(active.resolve(a.configNode)).toBeUndefined()
    owner.publish()
    const restored = latest()
    expect(restored.resolve(a.configNode)).toBeDefined()
    view.unmount()
    expect(restored.released).toBe(true)
    const length = bindings.length
    owner.publish([a.record({ ...a.config, version: 4 }), a.record(a.source)])
    applyAccountLocale("ru", 1, localeSessionEpoch())
    useBoardAppStore.setState({ viewMode: "page" })
    expect(bindings).toHaveLength(length)
  })
})
