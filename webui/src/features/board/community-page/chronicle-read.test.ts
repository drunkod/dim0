import { act, cleanup, renderHook, waitFor } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import type { ConfirmedBoardProjection } from "../view-data/confirmed-board"
import { useChronicleRead } from "./chronicle-read"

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

it("clears immediately on identity or removal and ignores an old pending result", async () => {
  let late!: (r: Response) => void
  const mock = vi.fn()
    .mockImplementationOnce(() => new Promise<Response>(resolve => { late = resolve }))
    .mockResolvedValueOnce(new Response("", { status: 403 }))
  vi.stubGlobal("fetch", mock)
  const snapshot = base()
  const h = renderHook(({ s }: { s: ConfirmedBoardProjection | null }) => useChronicleRead(s, view), {
    initialProps: { s: snapshot } as { s: ConfirmedBoardProjection | null },
  })
  h.rerender({ s: { ...snapshot, accountId: "second" } })
  expect(h.result.current).toBeNull()
  await act(async () => { late(reply(dto)) })
  expect(h.result.current).toBeNull()
  expect(mock.mock.calls[0][1].signal.aborted).toBe(true)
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

it("retries a transient failure on online for the same shared scope and drops a cancelled generation", async () => {
  let late!: (r: Response) => void
  const mock = vi.fn().mockRejectedValueOnce(new TypeError("network disconnected"))
    .mockImplementationOnce(() => new Promise<Response>(resolve => { late = resolve }))
    .mockResolvedValueOnce(reply(dto))
  vi.stubGlobal("fetch", mock)
  const snapshot = base()
  const a = renderHook(() => useChronicleRead(snapshot, view))
  const b = renderHook(() => useChronicleRead(snapshot, view))
  await act(async () => {})
  expect(mock).toHaveBeenCalledTimes(1)
  await act(async () => {
    window.dispatchEvent(new Event("online"))
    window.dispatchEvent(new Event("online"))
  })
  expect(mock).toHaveBeenCalledTimes(2)
  await act(async () => {
    window.dispatchEvent(new Event("offline"))
    window.dispatchEvent(new Event("online"))
  })
  expect(mock.mock.calls[1][1].signal.aborted).toBe(true)
  expect(mock).toHaveBeenCalledTimes(3)
  await act(async () => { late(reply({ ...dto, rows: [] })) })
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
