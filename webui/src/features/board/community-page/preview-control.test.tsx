import { applyAccountLocale, clearAccountLocale, localeSessionEpoch } from "@/i18n"
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { asNodeId, createCanvasStore } from "@canvas-harness/core"
import { afterEach, describe, expect, it, vi } from "vitest"
import { useBoardAppStore } from "../harness/store/board-app-store"
import { bindConfirmedBoardProjection, useConfirmedBoardProjection } from "../view-data/confirmed-board"
import type { JazzCanvasRecord } from "../jazz/jazz-canvas-api"
import { COMMUNITY_PAGE_PREVIEW_SOURCE } from "./preview-target"
import { ensureCommunityPreview } from "./preview-action"
import { CommunityPreviewControl } from "./preview-control"

const nav = vi.hoisted(() => vi.fn())
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => nav }))
vi.mock("./preview-action", () => ({ ensureCommunityPreview: vi.fn() }))

const id = (n: number) => n.toString(16).padStart(32, "0")
const boardId = "11111111-1111-4111-8111-111111111111", rootId = id(8)
function row(n: number, style: string, title: string, content: string): JazzCanvasRecord {
  return { id: id(n), boardId, kind: "node", version: 1, updatedBy: "editor", payload: {
    id: id(n), graphUid: boardId, parentId: rootId, type: "note", style: { type: style },
    label: { markdown: title }, content: { markdown: content },
  } }
}
const event = row(1, "text", "Ride", "10:00")
const config = row(2, "text", "DIM0 Community Page", JSON.stringify({ blocks: [{ blockId: "start", entityId: event.id, fields: ["text"] }] }))
const preview = row(3, "applet", "Preview", COMMUNITY_PAGE_PREVIEW_SOURCE)
const action = vi.mocked(ensureCommunityPreview)
function mount(...records: JazzCanvasRecord[]) {
  const store = createCanvasStore({})
  useBoardAppStore.setState({ boardId, rootId, boardVisibility: "private", boardRole: "owner", canEdit: true, viewMode: "board" })
  const writer = bindConfirmedBoardProjection(store, { boardId, rootId }, () => true)
  const publish = (...entities: JazzCanvasRecord[]) => writer.publish({ board_id: boardId, role: "owner", entities }, "editor")
  const addCanvasPreview = () => store.addNode({ id: asNodeId(preview.id), type: "applet", x: 25, y: 30, w: 240, h: 180, z: 1, angle: 0, groups: [] })
  publish(...records)
  function Host() {
    const snapshot = useConfirmedBoardProjection(store)
    return snapshot ? <CommunityPreviewControl snapshot={snapshot} store={store} /> : null
  }
  const ui = render(<Host />)
  return { publish, addCanvasPreview, ui }
}
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }))
const centered = () => expect(nav).toHaveBeenCalledOnce()
afterEach(() => { cleanup(); clearAccountLocale(); nav.mockReset(); action.mockReset(); useBoardAppStore.setState(useBoardAppStore.getInitialState()) })

describe("Board preview control", () => {
  it.each([
    ["en-US", "Add preview to board", "Community page preview"],
    ["ru-RU", "Добавить предпросмотр на доску", "Предпросмотр страницы сообщества"],
  ] as const)("uses the current %s copy only when the editor explicitly creates a preview", async (locale, label, title) => {
    applyAccountLocale(locale, 1, localeSessionEpoch())
    mount(event, config)
    action.mockResolvedValue({ ok: true, id: preview.id, disposition: "created" })
    expect(action).not.toHaveBeenCalled()
    await act(async () => click(label))
    expect(action).toHaveBeenCalledOnce()
    expect(action).toHaveBeenCalledWith(expect.objectContaining({ title }))
  })

  it("only creates on an explicit click, waits for both the confirmed ID and actual canvas node, then centers the same layer", async () => {
    const env = mount(event, config)
    action.mockResolvedValue({ ok: true, id: preview.id, disposition: "created" })
    expect(action).not.toHaveBeenCalled()
    click("Add preview to board")
    await waitFor(() => expect(screen.getByRole("button", { name: "Adding preview…" }).getAttribute("aria-busy")).toBe("true"))
    expect(action).toHaveBeenCalledOnce()
    expect(nav).not.toHaveBeenCalled()
    act(() => env.publish(event, config, preview))
    expect(nav).not.toHaveBeenCalled()
    act(env.addCanvasPreview)
    await waitFor(centered)
    const [{ to, replace, search }] = nav.mock.calls[0]
    expect(to).toBe("."); expect(replace).toBe(true)
    expect(search({ other: "keep" })).toEqual({ other: "keep", root_id: rootId, center: preview.id })
  })

  it("waits for the local stream when another editor already created the preview on the server", async () => {
    const env = mount(event, config)
    action.mockResolvedValue({ ok: true, id: preview.id, disposition: "existing" })
    await act(async () => click("Add preview to board"))
    expect(screen.queryByRole("alert")).toBeNull()
    act(env.addCanvasPreview)
    expect(nav).not.toHaveBeenCalled()
    act(() => env.publish(event, config, preview))
    await waitFor(centered)
  })

  it("does not mistake removal during the action for a preview still in transit", async () => {
    const env = mount(event, config, preview)
    let finish!: (value: Awaited<ReturnType<typeof ensureCommunityPreview>>) => void
    action.mockImplementation(() => new Promise(resolve => { finish = resolve }))
    click("Open preview on board")
    act(() => env.publish(event, config))
    await act(async () => finish({ ok: true, id: preview.id, disposition: "existing" }))
    expect(await screen.findByRole("alert")).toBeTruthy()
    expect(nav).not.toHaveBeenCalled()
  })

  it("opens a confirmed existing preview immediately without waiting for another server change", async () => {
    const env = mount(event, config, preview)
    act(env.addCanvasPreview)
    action.mockResolvedValue({ ok: true, id: preview.id, disposition: "existing" })
    click("Open preview on board")
    await waitFor(centered)
  })

  it("keeps the editor on Board when the target is removed before the canvas can focus it", async () => {
    const env = mount(event, config, preview)
    action.mockResolvedValue({ ok: true, id: preview.id, disposition: "existing" })
    await act(async () => click("Open preview on board"))
    act(() => env.publish(event, config))
    expect(await screen.findByRole("alert")).toBeTruthy()
    act(env.addCanvasPreview)
    expect(nav).not.toHaveBeenCalled()
    expect(useBoardAppStore.getState().viewMode).toBe("board")
  })

  it("does not navigate on a late completion after leaving the Board", async () => {
    const env = mount(event, config, preview)
    let finish!: (value: Awaited<ReturnType<typeof ensureCommunityPreview>>) => void
    action.mockImplementation(() => new Promise(resolve => { finish = resolve }))
    act(env.addCanvasPreview)
    click("Open preview on board")
    env.ui.unmount()
    await act(async () => finish({ ok: true, id: preview.id, disposition: "existing" }))
    expect(nav).not.toHaveBeenCalled()
  })

  it("does not pull an editor back from Page while the confirmed preview is still being delivered", async () => {
    const env = mount(event, config)
    action.mockResolvedValue({ ok: true, id: preview.id, disposition: "created" })
    await act(async () => click("Add preview to board"))
    act(() => useBoardAppStore.setState({ viewMode: "page" }))
    act(() => env.publish(event, config, preview))
    act(env.addCanvasPreview)
    expect(await screen.findByRole("alert")).toBeTruthy()
    expect(nav).not.toHaveBeenCalled()
    expect(useBoardAppStore.getState().viewMode).toBe("page")
  })

  it("reports an ambiguous confirmed target without offering to create a duplicate", () => {
    mount(event, config, preview, row(4, "applet", "Other preview", COMMUNITY_PAGE_PREVIEW_SOURCE))
    expect(screen.getByRole("status").textContent).toContain("More than one")
    expect(screen.queryByRole("button")).toBeNull()
    expect(action).not.toHaveBeenCalled()
  })
})
