import { act } from "react"
import { renderHook, cleanup } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { asNodeId, createCanvasStore, type Node } from "@canvas-harness/core"
import { cameraFitNode, fitCameraToNode } from "./use-fit-camera-to-node"
import { usePresentationMode } from "./use-presentation-mode"
import { useBoardAppStore } from "../store/board-app-store"

const slide: Node = { id: asNodeId("fixture-slide"), type: "frame", x: -480, y: -270, w: 960, h: 540, z: 0, angle: 0, groups: [] }
const hostRect = (width: number, height: number) => new DOMRect(0, 0, width, height)

function assertCentered(camera: { x: number; y: number; z: number }, width: number, height: number) {
  expect(camera.z).toBeCloseTo(Math.min(width / 1056, height / 594), 10)
  expect((slide.x + slide.w / 2 - camera.x) * camera.z).toBeCloseTo(width / 2, 8)
  expect((slide.y + slide.h / 2 - camera.y) * camera.z).toBeCloseTo(height / 2, 8)
  expect((slide.x - camera.x) * camera.z).toBeGreaterThanOrEqual(0)
  expect((slide.y - camera.y) * camera.z).toBeGreaterThanOrEqual(0)
  expect((slide.x + slide.w - camera.x) * camera.z).toBeLessThanOrEqual(width)
  expect((slide.y + slide.h - camera.y) * camera.z).toBeLessThanOrEqual(height)
}

afterEach(() => {
  cleanup()
  useBoardAppStore.setState({ presentationMode: false, activeSlideId: null })
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe("fitCameraToNode presentation fixture", () => {
  it.each([[1192, 756], [430, 840], [900, 600], [1440, 900]])("centers and contains the authored slide at %i x %i", (width, height) => {
    const expected = cameraFitNode(slide, width, height)
    assertCentered(expected, width, height)
    const store = createCanvasStore()
    const host = document.createElement("div")
    vi.spyOn(host, "getBoundingClientRect").mockReturnValue(hostRect(width, height))
    expect(fitCameraToNode(store, host, slide)).toBe(true)
    assertCentered(store.getCamera(), width, height)
    expect(store.getCamera()).toEqual(expected)
  })

  it("does not write a camera for an absent or zero-size host", () => {
    const store = createCanvasStore()
    const host = document.createElement("div")
    vi.spyOn(host, "getBoundingClientRect").mockReturnValue(hostRect(0, 756))
    const before = store.getCamera(), changed = vi.fn()
    const off = store.subscribe("camera", changed)
    expect(fitCameraToNode(store, null, slide)).toBe(false)
    expect(fitCameraToNode(store, host, slide)).toBe(false)
    expect(store.getCamera()).toEqual(before)
    expect(changed).not.toHaveBeenCalled()
    off()
  })

  it("selects the exact frame, applies the fit, and restores the pre-presentation camera", () => {
    vi.useFakeTimers()
    useBoardAppStore.setState({ presentationMode: false, activeSlideId: null })
    const store = createCanvasStore()
    store.addNode(slide)
    store.addNode({ ...slide, id: asNodeId("far-note"), type: "rect", x: 1900, y: 1500 })
    const host = document.createElement("div")
    vi.spyOn(host, "getBoundingClientRect").mockReturnValue(hostRect(1192, 756))
    const wrap = { current: host }, renderer = { current: null }
    const before = { x: -3208, y: -1667, z: 0.16704 }
    store.setCamera(before)
    const restore = vi.fn((camera) => store.setCamera(camera))
    renderHook(() => usePresentationMode(store, wrap, renderer, restore))
    act(() => useBoardAppStore.getState().setPresentationMode(true))
    act(() => vi.advanceTimersByTime(100))
    expect(useBoardAppStore.getState().activeSlideId).toBe("fixture-slide")
    assertCentered(store.getCamera(), 1192, 756)
    act(() => { useBoardAppStore.getState().setPresentationMode(false); useBoardAppStore.getState().setActiveSlideId(null) })
    expect(restore).toHaveBeenCalledTimes(1)
    expect(restore).toHaveBeenCalledWith(before)
    expect(store.getCamera()).toEqual(before)
  })
})
