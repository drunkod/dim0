import { act, cleanup, renderHook, waitFor } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import type { ConfirmedBoardProjection } from "../view-data/confirmed-board"
import { chronicleReadLoading, useChronicleRead } from "./chronicle-read"

const view = { id: "c".repeat(32), version: 3 }
const base = (): ConfirmedBoardProjection => ({
  boardId: "a".repeat(32), rootId: "b".repeat(32), accountId: "first", publicRead: false, records: [],
})
const dto = { viewId: view.id, revision: 3, timeZone: "UTC", rows: [
  { id: "d".repeat(32), version: 1, fields: [{ name: "title", value: "Hello" }] },
] }
const reply = (value: unknown) => new Response(JSON.stringify(value))
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it("does not fetch unbound or public and shares one request and DTO", async () => {
  const mock = vi.fn(async () => reply(dto))
  vi.stubGlobal("fetch", mock)
  const snapshot = base()
  renderHook(() => useChronicleRead(snapshot, null))
  renderHook(() => useChronicleRead({ ...snapshot, publicRead: true }, view))
  expect(mock).not.toHaveBeenCalled()
  const a = renderHook(() => useChronicleRead(snapshot, view))
  const b = renderHook(() => useChronicleRead(snapshot, { ...view }))
  await waitFor(() => expect(b.result.current).toEqual(dto))
  expect(a.result.current).toBe(b.result.current)
  expect(mock).toHaveBeenCalledTimes(1)
  expect(mock).toHaveBeenCalledWith(
    "/patchboard-private/api/canvas/community-chronicle?board_id=" + snapshot.boardId + "&layer_id=" + snapshot.rootId,
    expect.objectContaining({ cache: "no-store", credentials: "same-origin", headers: { "X-Expected-Account-Id": "first" } }),
  )
})

it("shows only loading for a pending identity switch and clears on 403 or removal", async () => {
  let late!: (r: Response) => void
  let finishSecond!: (r: Response) => void
  const mock = vi.fn()
    .mockImplementationOnce(() => new Promise<Response>(resolve => { late = resolve }))
    .mockImplementationOnce(() => new Promise<Response>(resolve => { finishSecond = resolve }))
  vi.stubGlobal("fetch", mock)
  const snapshot = base()
  const h = renderHook(({ s }: { s: ConfirmedBoardProjection | null }) => useChronicleRead(s, view), {
    initialProps: { s: snapshot } as { s: ConfirmedBoardProjection | null },
  })
  expect(h.result.current).toBe(chronicleReadLoading)
  h.rerender({ s: { ...snapshot, accountId: "second" } })
  expect(h.result.current).toBe(chronicleReadLoading)
  await act(async () => { late(reply(dto)) })
  expect(h.result.current).toBe(chronicleReadLoading)
  expect(mock.mock.calls[0][1].signal.aborted).toBe(true)
  await act(async () => { finishSecond(new Response("", { status: 403 })) })
  expect(h.result.current).toBeNull()
  h.rerender({ s: null })
  expect(h.result.current).toBeNull()
})

it("rejects foreign revision and surplus DTO fields instead of reading the canvas", async () => {
  for (const x of [{ ...dto, revision: 4 }, { ...dto, rows: [{ ...dto.rows[0], private: true }] }]) {
    const json = vi.fn(async () => x)
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json })))
    const s = base()
    const hook = renderHook(() => useChronicleRead(s, view))
    await act(async () => {})
    expect(json).toHaveBeenCalledOnce()
    expect(hook.result.current).toBeNull()
    hook.unmount()
  }
})

it("shows loading on online recovery but not offline and ignores a cancelled generation", async () => {
  let late!: (r: Response) => void
  let recover!: (r: Response) => void
  const mock = vi.fn().mockRejectedValueOnce(new TypeError("network disconnected"))
    .mockImplementationOnce(() => new Promise<Response>(resolve => { late = resolve }))
    .mockImplementationOnce(() => new Promise<Response>(resolve => { recover = resolve }))
  vi.stubGlobal("fetch", mock)
  const snapshot = base()
  const a = renderHook(() => useChronicleRead(snapshot, view))
  const b = renderHook(() => useChronicleRead(snapshot, view))
  await act(async () => {})
  expect(mock).toHaveBeenCalledTimes(1)
  expect(a.result.current).toBeNull()
  expect(b.result.current).toBeNull()
  await act(async () => {
    window.dispatchEvent(new Event("online"))
    window.dispatchEvent(new Event("online"))
  })
  expect(mock).toHaveBeenCalledTimes(2)
  expect(a.result.current).toBe(chronicleReadLoading)
  expect(b.result.current).toBe(chronicleReadLoading)
  await act(async () => { window.dispatchEvent(new Event("offline")) })
  expect(mock.mock.calls[1][1].signal.aborted).toBe(true)
  expect(a.result.current).toBeNull()
  expect(b.result.current).toBeNull()
  expect(mock).toHaveBeenCalledTimes(2)
  await act(async () => { window.dispatchEvent(new Event("online")) })
  expect(mock).toHaveBeenCalledTimes(3)
  expect(a.result.current).toBe(chronicleReadLoading)
  await act(async () => { late(reply({ ...dto, rows: [] })) })
  expect(a.result.current).toBe(chronicleReadLoading)
  expect(b.result.current).toBe(chronicleReadLoading)
  await act(async () => { recover(reply(dto)) })
  expect(a.result.current).toEqual(dto)
  expect(b.result.current).toBe(a.result.current)
})

it("does not retry forbidden reads after reconnect on the same scope", async () => {
  const mock = vi.fn(async () => new Response("", { status: 403 }))
  vi.stubGlobal("fetch", mock)
  const snapshot = base()
  const h = renderHook(() => useChronicleRead(snapshot, view))
  await act(async () => {})
  await act(async () => {
    window.dispatchEvent(new Event("offline"))
    window.dispatchEvent(new Event("online"))
  })
  expect(mock).toHaveBeenCalledTimes(1)
  expect(h.result.current).toBeNull()
})

it("does not render loading for a cold offline scope until its first request starts", async () => {
  const network = vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false)
  let finish!: (r: Response) => void
  const mock = vi.fn(() => new Promise<Response>(resolve => { finish = resolve }))
  vi.stubGlobal("fetch", mock)
  try {
    const snapshot = base()
    const rendered: ReturnType<typeof useChronicleRead>[] = []
    const h = renderHook(() => {
      const current = useChronicleRead(snapshot, view)
      rendered.push(current)
      return current
    })
    expect(h.result.current).toBeNull()
    expect(rendered).not.toContain(chronicleReadLoading)
    expect(mock).not.toHaveBeenCalled()

    network.mockReturnValue(true)
    await act(async () => { window.dispatchEvent(new Event("online")) })
    expect(mock).toHaveBeenCalledOnce()
    expect(h.result.current).toBe(chronicleReadLoading)
    const empty = { ...dto, rows: [] }
    await act(async () => { finish(reply(empty)) })
    expect(h.result.current).toEqual(empty)
  } finally {
    network.mockRestore()
  }
})
