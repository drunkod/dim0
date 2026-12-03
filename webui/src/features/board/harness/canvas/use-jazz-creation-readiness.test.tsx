import { act, cleanup, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { useBoardAppStore } from "../store/board-app-store"
import { useJazzCreationReadiness } from "./use-jazz-creation-readiness"

beforeEach(() => {
  useBoardAppStore.getState().setBoardScope({ boardId: "A", rootId: null })
})
afterEach(() => {
  cleanup()
  useBoardAppStore.getState().setBoardScope({})
})

describe("Jazz creation readiness", () => {
  it("requires hydration and a current owner/member grant; live downgrade rejects even a captured getter", () => {
    const { result } = renderHook(() => useJazzCreationReadiness(true, "A", null))
    expect(result.current.allowed).toBe(false)
    expect(result.current.surfaceReady).toBe(false)
    expect(result.current.canCreateNow()).toBe(false)
    act(() => useBoardAppStore.setState({ boardRole: "owner", canEdit: true }))
    expect(result.current.allowed).toBe(false)
    act(() => result.current.markHydrated())
    expect(result.current.allowed).toBe(true)
    const captured = result.current.canCreateNow
    expect(captured()).toBe(true)
    act(() => useBoardAppStore.setState({ boardRole: "member", canEdit: true }))
    expect(captured()).toBe(true)
    act(() => useBoardAppStore.setState({ boardRole: "viewer", canEdit: true }))
    expect(captured()).toBe(false)
    expect(result.current.allowed).toBe(false)
    expect(result.current.surfaceReady).toBe(true)
    act(() => useBoardAppStore.setState({ boardRole: "member", canEdit: false }))
    expect(captured()).toBe(false)
    act(() => useBoardAppStore.setState({ boardRole: null, canEdit: true }))
    expect(captured()).toBe(false)
  })

  it("cannot reuse a previous folder or late hydration callback, including return to the same folder", () => {
    const { result, rerender } = renderHook(
      ({ rootId }: { rootId: string | null }) => useJazzCreationReadiness(true, "A", rootId),
      { initialProps: { rootId: null as string | null } },
    )
    act(() => useBoardAppStore.setState({ boardRole: "owner", canEdit: true }))
    act(() => result.current.markHydrated())
    const prior = result.current
    act(() => {
      useBoardAppStore.getState().setBoardScope({ boardId: "A", rootId: "folder" })
      expect(prior.canCreateNow()).toBe(false)
      prior.markHydrated()
    })
    rerender({ rootId: "folder" })
    expect(result.current.surfaceReady).toBe(false)
    act(() => useBoardAppStore.setState({ boardRole: "owner", canEdit: true }))
    expect(result.current.allowed).toBe(false)
    act(() => prior.markHydrated())
    expect(result.current.canCreateNow()).toBe(false)
    act(() => result.current.markHydrated())
    expect(result.current.canCreateNow()).toBe(true)
    const folder = result.current
    act(() => useBoardAppStore.getState().setBoardScope({ boardId: "A", rootId: null }))
    rerender({ rootId: null })
    act(() => useBoardAppStore.setState({ boardRole: "owner", canEdit: true }))
    act(() => { prior.markHydrated(); folder.markHydrated() })
    expect(result.current.allowed).toBe(false)
    expect(result.current.canCreateNow()).toBe(false)
    act(() => result.current.markHydrated())
    expect(result.current.allowed).toBe(true)
    act(() => result.current.clearHydrated())
    expect(result.current.canCreateNow()).toBe(false)
  })

  it("does not change device-local or legacy readiness behavior", () => {
    const { result } = renderHook(() => useJazzCreationReadiness(false, "A", null))
    expect(result.current.allowed).toBe(true)
    expect(result.current.canCreateNow()).toBe(true)
  })
})
