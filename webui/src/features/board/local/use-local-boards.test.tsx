import { act, cleanup, renderHook, waitFor } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import type { BoardMeta } from "@/features/board/model"
import { useLocalBoards } from "./use-local-boards"

const mocks = vi.hoisted(() => ({ getLocalStores: vi.fn(), requestPersistentStorage: vi.fn() }))
vi.mock("@/features/local-stores", () => ({ getLocalStores: mocks.getLocalStores }))
vi.mock("@/features/board/persist/local/persist-storage", () => ({ requestPersistentStorage: mocks.requestPersistentStorage }))

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
})

it("waits for the existing storage open when a user creates before the catalogue is ready", async () => {
  const rows: BoardMeta[] = []
  const registry = {
    listBoards: vi.fn(async () => [...rows]),
    createBoard: vi.fn(async (meta: BoardMeta) => { rows.push(meta) }),
  }
  const engine = { list: vi.fn(async () => []) }
  type OpenedStores = { boards: typeof registry; engine: typeof engine }
  let release!: (value: OpenedStores) => void
  const opening = new Promise<OpenedStores>(resolve => { release = resolve })
  mocks.getLocalStores.mockReturnValue(opening)
  const { result } = renderHook(() => useLocalBoards())
  expect(result.current.ready).toBe(false)
  let pending!: Promise<BoardMeta | null>
  act(() => { pending = result.current.createBoard(" Early local board ") })
  expect(registry.createBoard).not.toHaveBeenCalled()
  let created: BoardMeta | null = null
  await act(async () => {
    release({ boards: registry, engine })
    created = await pending
  })
  expect(created).toMatchObject({ title: "Early local board", kind: "local-only", visibility: "private" })
  expect(registry.createBoard).toHaveBeenCalledTimes(1)
  expect(registry.createBoard).toHaveBeenCalledWith(created)
  await waitFor(() => {
    expect(result.current.ready).toBe(true)
    expect(result.current.boards).toEqual([created])
    expect(result.current.pendingSyncIds).toEqual(new Set())
    expect(engine.list).toHaveBeenCalledWith("sync_meta")
  })
})
