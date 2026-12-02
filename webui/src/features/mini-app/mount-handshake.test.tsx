import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { MiniAppMount } from "./mount"
import { EXPECTED_ORIGIN } from "./runtime-target"

vi.mock("@/components/theme-provider", () => ({
  useTheme: () => ({ themeId: "parchment", resolvedTheme: "light" }),
}))

vi.mock("./state-client", () => ({
  fetchMiniAppState: vi.fn().mockResolvedValue(undefined),
  saveMiniAppState: vi.fn().mockResolvedValue(undefined),
}))

async function advance(ms: number) {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms) })
}

function sendReady(source: MessageEventSource | null) {
  act(() => {
    window.dispatchEvent(new MessageEvent("message", {
      data: { type: "mini-app:ready" },
      origin: EXPECTED_ORIGIN,
      source,
    }))
  })
}

function getFrame(): HTMLIFrameElement {
  const iframe = screen.getByTestId("mini-app-iframe")
  if (!(iframe instanceof HTMLIFrameElement)) throw new Error("Missing runtime iframe")
  return iframe
}

function messages(spy: { mock: { calls: readonly (readonly unknown[])[] } }, type: string) {
  return spy.mock.calls.filter(([message]) =>
    typeof message === "object" && message !== null &&
    "type" in message && message.type === type,
  ).length
}
function probes(spy: { mock: { calls: readonly (readonly unknown[])[] } }) {
  return messages(spy, "mini-app:probe")
}

describe("MiniAppMount readiness handshake", () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it("probes until a trusted ready signal and ignores another window", async () => {
    render(<MiniAppMount noteId="note-a" source="export default () => null" />)
    const iframe = getFrame()
    const postMessage = vi.spyOn(iframe.contentWindow!, "postMessage")
    await advance(1500)
    expect(probes(postMessage)).toBeGreaterThanOrEqual(3)

    sendReady(window)
    expect(document.body.contains(iframe)).toBe(true)
    await advance(1000)
    expect(probes(postMessage)).toBeGreaterThanOrEqual(4)

    sendReady(iframe.contentWindow)
    sendReady(iframe.contentWindow)
    await advance(1000)
    expect(messages(postMessage, "mini-app:render")).toBe(1)
    const probeCountAtReady = probes(postMessage)
    await advance(1000)
    expect(probes(postMessage)).toBe(probeCountAtReady)
    expect(screen.getByTestId("mini-app-iframe")).toBe(iframe)
  })

  it("times out at fifteen seconds and retries with a fresh iframe probe", async () => {
    render(<MiniAppMount noteId="note-a" source="" />)
    const firstIframe = getFrame()
    const firstPostMessage = vi.spyOn(firstIframe.contentWindow!, "postMessage")

    await advance(14999)
    expect(screen.queryByRole("button", { name: /retry/i })).toBeNull()
    expect(probes(firstPostMessage)).toBeGreaterThan(1)
    await advance(1)
    fireEvent.click(screen.getByRole("button", { name: /retry/i }))

    const secondIframe = getFrame()
    expect(secondIframe).not.toBe(firstIframe)
    const secondPostMessage = vi.spyOn(secondIframe.contentWindow!, "postMessage")
    await advance(500)
    expect(probes(secondPostMessage)).toBeGreaterThan(0)
  })

  it("cancels the probe and timeout timers on unmount", async () => {
    const view = render(<MiniAppMount noteId="note-a" source="" />)
    const iframe = getFrame()
    const postMessage = vi.spyOn(iframe.contentWindow!, "postMessage")
    view.unmount()
    await advance(16000)
    expect(probes(postMessage)).toBe(0)
  })

  it("keeps local default behavior and blocks a shared mount until hydration succeeds", async () => {
    const fetchState = await import("./state-client")
    render(<MiniAppMount noteId="note-local" source="" />)
    await act(async () => {})
    expect(fetchState.fetchMiniAppState).toHaveBeenCalledWith("note-local")
    cleanup()
    render(<MiniAppMount noteId="note-shared" boardId="board-a" runtime="jazz" source="" />)
    await act(async () => {})
    expect(screen.getByText(/shared mini-app state unavailable/i)).toBeTruthy()
    expect(screen.queryByTestId("mini-app-iframe")).toBeNull()
  })
})
