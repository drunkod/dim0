import { act, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { CanvasStore } from "@canvas-harness/core"
import { useBoardAppStore } from "../store/board-app-store"
import { useHarnessAddIcon } from "./use-add-icon"

const { identity } = vi.hoisted(() => ({ identity: vi.fn() }))
vi.mock("@/features/board/jazz/jazz-auth-client", () => ({ currentJazzIdentity: identity }))

const editor = { id: "user-1", name: "User", accountId: "account-1" }
const deferred = <T,>() => {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => { resolve = done })
  return { promise, resolve }
}

describe("useHarnessAddIcon", () => {
  let originalPath: string
  let addNode: ReturnType<typeof vi.fn>
  let setSelection: ReturnType<typeof vi.fn>

  beforeEach(() => {
    originalPath = window.location.pathname
    window.history.replaceState({}, "", "/boards/board-1")
    vi.stubEnv("VITE_DIM0_JAZZ_CANVAS", "1")
    identity.mockResolvedValue(editor)
    useBoardAppStore.setState({ boardId: "board-1", rootId: "root-1", canEdit: true })
    addNode = vi.fn()
    setSelection = vi.fn()
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, text: async () => "<svg></svg>" }))
  })

  afterEach(() => {
    window.history.replaceState({}, "", originalPath)
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  const run = async () => {
    const { result } = renderHook(() => useHarnessAddIcon(
      { addNode, setSelection } as unknown as CanvasStore,
      "board-1",
      "root-1",
    ))
    let added = false
    await act(async () => { added = await result.current("lucide:home") })
    return added
  }

  it("inserts once for the same Jazz board and editor", async () => {
    expect(await run()).toBe(true)
    expect(addNode).toHaveBeenCalledTimes(1)
    expect(setSelection).toHaveBeenCalledTimes(1)
  })

  it("does not fetch an SVG when the initial Jazz scope is not editable", async () => {
    useBoardAppStore.setState({ canEdit: false })
    expect(await run()).toBe(false)
    expect(fetch).not.toHaveBeenCalled()
    expect(addNode).not.toHaveBeenCalled()
  })

  it.each(["identity", "board", "role"] as const)("rejects a %s change during the SVG fetch", async (change) => {
    const response = deferred<{ ok: boolean; text: () => Promise<string> }>()
    vi.mocked(fetch).mockReturnValue(response.promise as Promise<Response>)
    const { result } = renderHook(() => useHarnessAddIcon(
      { addNode, setSelection } as unknown as CanvasStore,
      "board-1",
      "root-1",
    ))
    let promise!: Promise<boolean>
    await act(async () => { promise = result.current("lucide:home") })
    if (change === "identity") identity.mockResolvedValue({ ...editor, id: "user-2", accountId: "account-2" })
    if (change === "board") useBoardAppStore.setState({ boardId: "board-2" })
    if (change === "role") useBoardAppStore.setState({ canEdit: false })
    await act(async () => { response.resolve({ ok: true, text: async () => "<svg></svg>" }) })
    expect(await promise).toBe(false)
    expect(addNode).not.toHaveBeenCalled()
    expect(setSelection).not.toHaveBeenCalled()
  })

  it("does not query Jazz identity on the local route", async () => {
    window.history.replaceState({}, "", "/local/board-1")
    vi.stubEnv("VITE_DIM0_JAZZ_CANVAS", "0")
    expect(await run()).toBe(true)
    expect(identity).not.toHaveBeenCalled()
  })
})
