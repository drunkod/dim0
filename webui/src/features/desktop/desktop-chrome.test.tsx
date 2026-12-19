import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { WindowControls } from "./desktop-chrome"


const getWindow = vi.hoisted(() => vi.fn())
vi.mock("@tauri-apps/api/window", () => ({ getCurrentWindow: getWindow }))


afterEach(() => {
  cleanup()
  getWindow.mockReset()
})


it.each([true, false])("keeps the newest maximize action when the last state is %s", async (maximized) => {
  let resize!: () => void
  let finishOldRead!: (value: boolean) => void
  const pending = new Promise<boolean>((resolve) => { finishOldRead = resolve })
  const read = vi.fn().mockResolvedValue(maximized).mockReturnValueOnce(pending)
  const unlisten = vi.fn()
  getWindow.mockReturnValue({
    isMaximized: read,
    onResized: async (cb: () => void) => {
      resize = cb
      return unlisten
    },
  })

  const { unmount } = render(<WindowControls />)
  await waitFor(() => expect(read).toHaveBeenCalledTimes(1))
  await act(async () => { resize() })
  expect(read).toHaveBeenCalledTimes(2)
  const name = maximized ? "Restore" : "Maximize"
  expect(screen.getByRole("button", { name }).title).toBe(name)

  await act(async () => { finishOldRead(!maximized) })
  expect(screen.getByRole("button", { name }).title).toBe(name)
  unmount()
  expect(unlisten).toHaveBeenCalledTimes(1)
})


it("still shows Restore for a maximized window if resize subscription fails", async () => {
  getWindow.mockReturnValue({
    isMaximized: async () => true,
    onResized: async () => { throw new Error("Events unavailable") },
  })

  render(<WindowControls />)
  expect((await screen.findByRole("button", { name: "Restore" })).title).toBe("Restore")
})


it("picks up a maximize while the title bar listener is attaching", async () => {
  let maximized = false
  getWindow.mockReturnValue({
    isMaximized: async () => maximized,
    onResized: async () => {
      await Promise.resolve()
      maximized = true
      return () => {}
    },
  })

  render(<WindowControls />)
  expect((await screen.findByRole("button", { name: "Restore" })).title).toBe("Restore")
})


it("reads native maximize state after each title action without a resize subscription", async () => {
  let maximized = false
  const read = vi.fn(async () => maximized)
  const toggleMaximize = vi.fn(async () => { maximized = !maximized })
  getWindow.mockReturnValue({
    isMaximized: read,
    onResized: async () => { throw new Error("Events unavailable") },
    toggleMaximize,
  })

  render(<WindowControls />)
  await waitFor(() => expect(read).toHaveBeenCalledTimes(1))

  fireEvent.click(screen.getByRole("button", { name: "Maximize" }))
  expect((await screen.findByRole("button", { name: "Restore" })).title).toBe("Restore")

  fireEvent.click(screen.getByRole("button", { name: "Restore" }))
  expect((await screen.findByRole("button", { name: "Maximize" })).title).toBe("Maximize")
  expect(toggleMaximize).toHaveBeenCalledTimes(2)
  expect(read).toHaveBeenCalledTimes(3)
})


it("does not read window state after a pending title action outlives the controls", async () => {
  let finishToggle!: () => void
  const toggleMaximize = vi.fn(() => new Promise<void>((resolve) => { finishToggle = resolve }))
  const read = vi.fn(async () => false)
  const unlisten = vi.fn()
  getWindow.mockReturnValue({
    isMaximized: read,
    onResized: async () => unlisten,
    toggleMaximize,
  })

  const { unmount } = render(<WindowControls />)
  await waitFor(() => expect(read).toHaveBeenCalledTimes(1))
  fireEvent.click(screen.getByRole("button", { name: "Maximize" }))
  expect(toggleMaximize).toHaveBeenCalledTimes(1)
  unmount()

  await act(async () => { finishToggle() })
  expect(read).toHaveBeenCalledTimes(1)
  expect(unlisten).toHaveBeenCalledTimes(1)
})


it.each([true, false])("keeps a confirmed resize if the extra button read fails, initially maximized: %s", async (initial) => {
  let resize!: () => void
  let finishResize!: (value: boolean) => void
  const pending = new Promise<boolean>((resolve) => { finishResize = resolve })
  const read = vi.fn()
    .mockResolvedValueOnce(initial)
    .mockReturnValueOnce(pending)
    .mockRejectedValueOnce(new Error("Native confirmation unavailable"))
  getWindow.mockReturnValue({
    isMaximized: read,
    onResized: async (cb: () => void) => {
      resize = cb
      return () => {}
    },
    toggleMaximize: async () => { resize() },
  })

  render(<WindowControls />)
  const before = initial ? "Restore" : "Maximize"
  const after = initial ? "Maximize" : "Restore"
  await waitFor(() => expect(read).toHaveBeenCalledTimes(1))
  fireEvent.click(await screen.findByRole("button", { name: before }))
  await waitFor(() => expect(read).toHaveBeenCalledTimes(3))
  await act(async () => { finishResize(!initial) })

  expect(screen.getByRole("button", { name: after }).title).toBe(after)
  expect(read).toHaveBeenCalledTimes(3)
})


it.each(["success", "failure"] as const)("coalesces repeated maximize clicks and unlocks after %s", async (outcome) => {
  let maximized = false
  let finish!: () => void
  const toggleMaximize = vi.fn(async () => { maximized = !maximized })
    .mockImplementationOnce(() => new Promise<void>((resolve, reject) => {
      finish = () => {
        if (outcome === "failure") reject(new Error("Native toggle unavailable"))
        else {
          maximized = true
          resolve()
        }
      }
    }))
  const read = vi.fn(async () => maximized)
  getWindow.mockReturnValue({
    isMaximized: read,
    onResized: async () => () => {},
    toggleMaximize,
  })

  render(<WindowControls />)
  await waitFor(() => expect(read).toHaveBeenCalledTimes(1))
  const button = screen.getByRole("button", { name: "Maximize" })
  fireEvent.click(button)
  fireEvent.click(button)
  expect(toggleMaximize).toHaveBeenCalledTimes(1)

  await act(async () => { finish() })
  const succeeded = outcome === "success"
  const next = succeeded ? "Restore" : "Maximize"
  fireEvent.click(await screen.findByRole("button", { name: next }))
  expect(await screen.findByRole("button", { name: succeeded ? "Maximize" : "Restore" })).toBeTruthy()
  expect(toggleMaximize).toHaveBeenCalledTimes(2)
})


it("does not unlock an explicit restore when the earlier maximize settles", async () => {
  let maximized = false
  let resize!: () => void
  const completions: Array<() => void> = []
  const toggleMaximize = vi.fn(() => new Promise<void>((resolve) => { completions.push(resolve) }))
  const read = vi.fn(async () => maximized)
  getWindow.mockReturnValue({
    isMaximized: read,
    onResized: async (cb: () => void) => {
      resize = cb
      return () => {}
    },
    toggleMaximize,
  })

  render(<WindowControls />)
  await waitFor(() => expect(read).toHaveBeenCalledTimes(1))
  fireEvent.click(screen.getByRole("button", { name: "Maximize" }))
  maximized = true
  await act(async () => { resize() })
  const restore = await screen.findByRole("button", { name: "Restore" })
  fireEvent.click(restore)
  expect(toggleMaximize).toHaveBeenCalledTimes(2)
  await act(async () => { completions[0]() })
  fireEvent.click(restore)
  expect(toggleMaximize).toHaveBeenCalledTimes(2)

  maximized = false
  await act(async () => { completions[1]() })
  expect((await screen.findByRole("button", { name: "Maximize" })).title).toBe("Maximize")
})
