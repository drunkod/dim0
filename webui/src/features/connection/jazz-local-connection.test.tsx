import { act, cleanup, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { pingServer } from "./ping-client"
import { getConnectionStatus, isFrozen, notifyHttpFailure, notifyWsClose, useConnectionStatus } from "./connection-state"

describe("device-local Jazz connectivity without legacy service",()=>{
  const originalPath=window.location.pathname
  beforeEach(()=>{
    vi.stubEnv("VITE_DIM0_JAZZ_CANVAS","1")
    window.history.replaceState(null,"","/local/test-board")
    vi.stubGlobal("fetch",vi.fn().mockResolvedValue(new Response(null,{status:204})))
  })
  afterEach(()=>{
    cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();vi.unstubAllEnvs()
    window.history.replaceState(null,"",originalPath)
  })
  it("reports native offline and online transitions without any legacy ping",async()=>{
    const online=vi.spyOn(window.navigator,"onLine","get").mockReturnValue(true)
    const {result}=renderHook(useConnectionStatus)
    expect(result.current).toBe("online")
    expect(await pingServer()).toBe(true)
    notifyHttpFailure();notifyWsClose(1006)
    expect(fetch).not.toHaveBeenCalled()
    act(()=>{online.mockReturnValue(false);window.dispatchEvent(new Event("offline"))})
    expect(result.current).toBe("offline")
    expect(isFrozen()).toBe(true)
    expect(await pingServer()).toBe(false)
    act(()=>{online.mockReturnValue(true);window.dispatchEvent(new Event("online"))})
    expect(result.current).toBe("online")
    expect(getConnectionStatus()).toBe("online")
    expect(isFrozen()).toBe(false)
    expect(await pingServer()).toBe(true)
    expect(fetch).not.toHaveBeenCalled()
  })
  it("keeps the original non-Jazz probe even on a legacy local route",async()=>{
    vi.stubEnv("VITE_DIM0_JAZZ_CANVAS","0")
    expect(await pingServer()).toBe(true)
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(new URL(vi.mocked(fetch).mock.calls[0][0] as string).pathname).toBe("/utils/ping")
  })
})
