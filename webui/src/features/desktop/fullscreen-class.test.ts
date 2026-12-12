import { afterEach, describe, expect, it, vi } from "vitest"
import { initFullscreenClass } from "./fullscreen-class"


const getWindow = vi.hoisted(() => vi.fn())
vi.mock("@tauri-apps/api/window", () => ({ getCurrentWindow: getWindow }))


const classes = document.documentElement.classList


afterEach(() => {
  getWindow.mockReset()
  classes.remove("tauri-fullscreen", "tauri-maximized")
})


describe("desktop window classes", () => {
  it("observes a fullscreen change during subscription even without another resize", async () => {
    let fullscreen = false
    getWindow.mockReturnValue({
      isFullscreen: async () => fullscreen,
      isMaximized: async () => false,
      onResized: async () => {
        await Promise.resolve()
        fullscreen = true
        return () => {}
      },
    })

    await initFullscreenClass()
    expect(classes.contains("tauri-fullscreen")).toBe(true)
    expect(classes.contains("tauri-maximized")).toBe(false)
  })

  it("reads the settled state once after a burst during the initial IPC", async () => {
    let resize: (() => void) | undefined
    const read = vi.fn().mockResolvedValue(true).mockImplementationOnce(async () => {
      for (let i = 0; i < 20; i++) resize?.()
      return false
    })
    getWindow.mockReturnValue({
      isFullscreen: read,
      isMaximized: async () => false,
      onResized: async (cb: () => void) => { resize = cb },
    })

    await initFullscreenClass()
    await vi.waitFor(() => expect(classes.contains("tauri-fullscreen")).toBe(true))
    expect(read).toHaveBeenCalledTimes(2)
  })

  it("still reads the initial state if event registration is unavailable", async () => {
    getWindow.mockReturnValue({
      isFullscreen: async () => false,
      isMaximized: async () => true,
      onResized: async () => { throw new Error("Events unavailable") },
    })

    await initFullscreenClass()
    expect(classes.contains("tauri-maximized")).toBe(true)
  })
})
