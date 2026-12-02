import { afterEach, describe, expect, it, vi } from "vitest"
import { acquireLocalBoardWriter, withExclusiveLocalBoardWriter } from "./local-writer-fence"

const originalLocks = Object.getOwnPropertyDescriptor(navigator, "locks")

afterEach(() => {
  if (originalLocks) Object.defineProperty(navigator, "locks", originalLocks)
  else Reflect.deleteProperty(navigator, "locks")
  vi.restoreAllMocks()
})

describe("local board writer fence", () => {
  it("keeps a shared writer lock held until release", async () => {
    let resolved = false
    const request = vi.fn(async (_name: string, _opts: unknown, run: (lock: object) => Promise<void>) => {
      await run({})
      resolved = true
    })
    Object.defineProperty(navigator, "locks", { configurable: true, value: { request } })

    const lock = await acquireLocalBoardWriter("board-1")
    expect(lock).toBeTruthy()
    expect(request).toHaveBeenCalledWith("dim0-local-board:board-1", { mode: "shared" }, expect.any(Function))
    expect(resolved).toBe(false)
    lock?.release()
    await request.mock.results[0]?.value
    expect(resolved).toBe(true)
  })

  it("rejects promotion when the exclusive lock is unavailable", async () => {
    const request = vi.fn(async (_name: string, _opts: unknown, run: (lock: null) => Promise<unknown>) => run(null))
    Object.defineProperty(navigator, "locks", { configurable: true, value: { request } })
    const run = vi.fn(async () => "promoted")

    await expect(withExclusiveLocalBoardWriter("board-1", run)).rejects.toThrow(/another tab/)
    expect(run).not.toHaveBeenCalled()
  })

  it("rejects promotion without Web Locks", async () => {
    Reflect.deleteProperty(navigator, "locks")
    await expect(withExclusiveLocalBoardWriter("board-1", async () => "promoted")).rejects.toThrow(/Web Locks are unavailable/)
  })
})
