import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { resetIdb } from "@/test/canvas"
import { createMiniAppStateSession, fetchMiniAppState, saveMiniAppState } from "./state-client"


beforeEach(() => resetIdb())
afterEach(()=>vi.unstubAllGlobals())


describe("mini-app state (IndexedDB)", () => {
  it("round-trips per-note state", async () => {
    await saveMiniAppState("n1", { count: 3 })
    expect(await fetchMiniAppState("n1")).toEqual({ count: 3 })
  })


  it("returns undefined for an unknown note", async () => {
    expect(await fetchMiniAppState("ghost")).toBeUndefined()
  })


  it("overwrites previous state and isolates notes", async () => {
    await saveMiniAppState("n1", { v: 1 })
    await saveMiniAppState("n1", { v: 2 })
    await saveMiniAppState("n2", { other: true })
    expect(await fetchMiniAppState("n1")).toEqual({ v: 2 })
    expect(await fetchMiniAppState("n2")).toEqual({ other: true })
  })
})

describe("shared mini-app state session", () => {
  it("loads fresh scoped values and performs serialized versioned writes", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json({ board_id: "b", note_id: "n", version: 2, value: null }))
      .mockResolvedValueOnce(Response.json({ board_id: "b", note_id: "n", version: 3, value: {x:1} }))
      .mockResolvedValueOnce(Response.json({ board_id: "b", note_id: "n", version: 4, value: null }))
    vi.stubGlobal("fetch", fetchMock)
    const session = createMiniAppStateSession("b", "n", async () => true)
    expect(await session.load()).toBeNull()
    await session.save({ x: 1 })
    expect(JSON.parse(fetchMock.mock.calls[1][1].body as string)).toMatchObject({ expected_version: 2, value: { mini_app_value: { x: 1 } } })
    expect(await session.load()).toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it("keeps a conflict visible and does not retry or auto-rebase", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json({ board_id: "b", note_id: "n", version: 1, value: 0 }))
      .mockResolvedValueOnce(new Response("conflict", { status: 409 }))
    vi.stubGlobal("fetch", fetchMock)
    const session = createMiniAppStateSession("b", "n", async () => true)
    await session.load()
    await expect(session.save(1)).rejects.toThrow(/changed elsewhere/)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it("rejects wrong scope and does not write before successful hydration", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ board_id: "other", note_id: "n", version: 1, value: {} }))
    vi.stubGlobal("fetch", fetchMock)
    const session = createMiniAppStateSession("b", "n", async () => true)
    await expect(session.load()).rejects.toThrow(/scope or version/)
    await expect(session.save({ ok: true })).rejects.toThrow(/not been hydrated/)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
