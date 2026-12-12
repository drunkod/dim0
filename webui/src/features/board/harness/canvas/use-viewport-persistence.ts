import { useCallback, useEffect, useRef, useState, type RefObject } from "react"
import type { CameraState, CanvasStore } from "@canvas-harness/core"
import { clearViewport, loadViewport, saveViewport, viewportScopeKey } from "./viewport-storage"
import { isGenerationActive, subscribeGeneration } from "./generation-barrier"
import { contentExtent, fitControls, overviewCamera, usableScreen } from "./board-overview"
import { useBoardAppStore } from "../store/board-app-store"
import { isTypingTarget } from "@/lib/dom/is-typing-target"


/**
 * Time to wait after the last camera change before persisting. Picks up
 * where the lib's 150ms motion-end deadline leaves off; long enough to
 * coalesce a multi-burst trackpad pan into one write, short enough that
 * tab-close-after-pan rarely loses the last move.
 */
const DEBOUNCE_MS = 200


/**
 * Per-board camera persistence with near-zero per-frame cost.
 *
 * Strategy: subscribe to the lib's `'camera'` event and debounce-save
 * 200ms after the camera stops moving. Catches pan + zoom + any
 * programmatic `setCamera` (URL deep-link, presentation-mode exit,
 * zoom-reset button) uniformly. Replaces a prior interaction-mode
 * gating approach that missed the Windows / mouse pan path
 * (`panning → marqueeing → idle`) because the marquee gesture
 * intercepts the gesture end before idle.
 *
 * Restore: read the saved camera once after the caller signals
 * `ready` (i.e., after the scene has hydrated) and call
 * `store.setCamera` with the stored value. Skipped silently if no
 * entry exists for this scope.
 *
 * Cleanup flushes any pending save before unsubscribing — covers the
 * pan-then-navigate-fast race where the user moves to another board
 * within the debounce window.
 *
 * Pass `boardId = null` (e.g., between routes) to suspend both restore
 * and save without unmounting.
 */
export function useViewportPersistence(store: CanvasStore, boardId: string | null,
  rootId: string | null, ready: boolean, wrap: RefObject<HTMLElement | null>) {
  const action = useRef<() => void>(() => {})
  const restoreAction = useRef<(camera: CameraState) => void>(() => {})
  const manual = useRef(false)
  const [limited, setLimited] = useState(false)
  const board = useBoardAppStore(s => s.viewMode === "board")
  useEffect(() => {
    const host = wrap.current
    if (!host || !boardId || !ready || !board) return
    const key = viewportScopeKey(boardId, rootId)
    const saved = loadViewport(key)
    let overview = !saved && !new URLSearchParams(location.search).has("center")
    manual.current = !overview
    let applying = false
    let fitTimer: ReturnType<typeof setTimeout> | undefined
    let saveTimer: ReturnType<typeof setTimeout> | undefined
    let pending: CameraState | undefined
    setLimited(false)
    if (saved) store.setCamera(saved)
    const flush = () => { if (pending) saveViewport(key, pending); pending = undefined }
    const cancelFit = () => {
      if (useBoardAppStore.getState().presentationMode) return
      if (overview) {
        overview = false
        manual.current = true
        pending = { ...store.getCamera() }
        clearTimeout(saveTimer)
        saveTimer = setTimeout(flush, DEBOUNCE_MS)
      }
      clearTimeout(fitTimer)
      setLimited(false)
    }
    const onFocus = (event: FocusEvent) => {
      if (isTypingTarget(event.target) || event.target instanceof HTMLIFrameElement) cancelFit()
    }
    const onPointer = (event: Event) => {
      if (event.target instanceof Element && event.target.closest("canvas")) cancelFit()
    }
    const fit = (explicit = false) => {
      const ui = useBoardAppStore.getState()
      if (!overview || (!explicit && isGenerationActive(store)) || ui.presentationMode || ui.activeNodeSurface ||
          store.getInteractionState().mode !== "idle") return
      const extent = contentExtent(store)
      if (!extent) return
      const result = overviewCamera(extent, usableScreen(host))
      if (!result) return
      setLimited(result.limited)
      const old = store.getCamera(), next = result.camera
      if (Math.abs(old.x-next.x) + Math.abs(old.y-next.y) + Math.abs(old.z-next.z) < 0.00001) return
      applying = true
      manual.current = false
      try { store.setCamera(next) } finally { applying = false }
    }
    const settle = () => {
      clearTimeout(fitTimer)
      if (!overview || isGenerationActive(store) || useBoardAppStore.getState().presentationMode) return
      fitTimer = setTimeout(() => fit(), 220)
    }
    const request = () => {
      clearTimeout(saveTimer); pending = undefined; clearViewport(key); overview = true; manual.current = false; fit(true)
    }
    action.current = request
    restoreAction.current = camera => {
      applying = true
      try { store.setCamera(camera) } finally { applying = false }
      settle()
    }
    const offGeneration = subscribeGeneration(store, active => { clearTimeout(fitTimer); if (!active) settle() })
    const offUi = useBoardAppStore.subscribe((next, prev) => {
      if (next.presentationMode) clearTimeout(fitTimer)
      else if (next.activeNodeSurface && next.activeNodeSurface !== prev.activeNodeSurface) cancelFit()
    })
    const onKey = (event: KeyboardEvent) => {
      const ui = useBoardAppStore.getState()
      if (event.defaultPrevented || event.repeat || event.metaKey || event.ctrlKey || event.altKey || !event.shiftKey ||
          event.code !== "Digit1" || isTypingTarget(event.target) || ui.chromeDialog || ui.chatSheetOpen ||
          ui.activeNodeSurface || ui.presentationMode || document.querySelector('[role="dialog"], [role="menu"]')) return
      event.preventDefault(); request()
    }
    const offChange = store.subscribe("change", () => { if (!manual.current) settle() })
    const offCamera = store.subscribe("camera", camera => {
      if (applying || useBoardAppStore.getState().presentationMode) return
      manual.current = true
      cancelFit(); pending = { ...camera }; clearTimeout(saveTimer); saveTimer = setTimeout(flush, DEBOUNCE_MS)
    })
    const offMode = store.subscribe("interaction", state => { if (state.mode !== "idle") cancelFit() })
    const observer = new ResizeObserver(settle)
    // Rebind after conditional controls mount or unmount, including the portaled sheet.
    const observeControls = () => {
      observer.disconnect()
      observer.observe(host)
      for (const element of fitControls(host)) observer.observe(element)
    }
    observeControls()
    const mutations = new MutationObserver(records => {
      const changed = records.some(record => [...record.addedNodes, ...record.removedNodes].some(node =>
        node instanceof Element && (node.matches("[data-fit-edge]") || node.querySelector("[data-fit-edge]"))))
      if (changed) {
        observeControls()
        settle()
      }
    })
    const scope = host.closest("[data-fit-scope]")
    if (scope) {
      mutations.observe(scope, { childList: true, subtree: true })
      mutations.observe(host.ownerDocument.body, { childList: true })
    }
    host.addEventListener("focusin", onFocus, true)
    host.addEventListener("pointerdown", onPointer, true)
    host.addEventListener("wheel", onPointer, { capture: true, passive: true })
    window.addEventListener("keydown", onKey)
    settle()
    return () => {
      clearTimeout(fitTimer); clearTimeout(saveTimer); flush()
      action.current = () => {}; restoreAction.current = () => {}
      offGeneration(); offUi(); offMode(); offChange(); offCamera(); observer.disconnect(); mutations.disconnect()
      host.removeEventListener("focusin", onFocus, true)
      host.removeEventListener("pointerdown", onPointer, true)
      host.removeEventListener("wheel", onPointer, true); window.removeEventListener("keydown", onKey)
    }
  }, [store, boardId, rootId, ready, wrap, board])
  return {
    fit: useCallback(() => action.current(), []),
    restorePresentation: useCallback((camera: CameraState) => restoreAction.current(camera), []),
    limited,
  }
}
