import { act, cleanup, render, screen, waitFor } from "@testing-library/react"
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
