import { useEffect, useRef, useCallback, useState, type RefObject } from "react"
import type { CameraState, CanvasStore } from "@canvas-harness/core"
import { clearViewport, loadViewport, saveViewport, viewportScopeKey } from "./viewport-storage"
import { isGenerationActive, subscribeGeneration } from "./generation-barrier"
import { contentExtent, overviewCamera, usableScreen } from "./board-overview"
import { useBoardAppStore } from "../store/board-app-store"
import { isTypingTarget } from "@/lib/dom/is-typing-target"

export function useViewportPersistence(store: CanvasStore, boardId: string | null,
  rootId: string | null, ready: boolean, wrap: RefObject<HTMLElement | null>) {
  const action = useRef<() => void>(() => {})
  const restoreAction = useRef<(camera: CameraState) => void>(() => {})
  const [limited, setLimited] = useState(false)
  const board = useBoardAppStore(s => s.viewMode === "board")
  useEffect(() => {
    const host = wrap.current
    if (!host || !boardId || !ready || !board) return
    const key = viewportScopeKey(boardId, rootId)
    const saved = loadViewport(key)
    let overview = !saved && !new URLSearchParams(location.search).has("center")
    let applying = false
    let fitTimer: ReturnType<typeof setTimeout> | undefined
    let saveTimer: ReturnType<typeof setTimeout> | undefined
    let pending: CameraState | undefined
    setLimited(false)
    if (saved) store.setCamera(saved)
    const cancelFit = () => {
      if (useBoardAppStore.getState().presentationMode) return
      if (overview) {
        overview = false
        // Taking control without moving the camera (e.g. entering an editor)
        // is still a manual view. Do not lose that mode on reload.
        pending = { ...store.getCamera() }
        clearTimeout(saveTimer)
        saveTimer = setTimeout(flush, 200)
      }
      clearTimeout(fitTimer)
      setLimited(false)
    }
    const onFocus = (e: FocusEvent) => {
      if (isTypingTarget(e.target) || e.target instanceof HTMLIFrameElement) cancelFit()
    }
    const onPointer = (e: Event) => {
      // Chrome (including the Present button) isn't a manual camera gesture.
      // Canvas gestures, selection and editing are.
      if (e.target instanceof Element && e.target.closest("[data-canvas-host]")) cancelFit()
    }
    const flush = () => {
      if (pending) saveViewport(key, pending)
      pending = undefined
    }
    const fit = (explicit = false) => {
      const ui = useBoardAppStore.getState()
      if (!overview || (!explicit && isGenerationActive(store)) || ui.presentationMode || ui.activeNodeSurface ||
          store.getInteractionState().mode !== "idle") return
      const extent = contentExtent(store)
      if (!extent) return
      const result = overviewCamera(extent, usableScreen(host))
      if (!result) return
      const old = store.getCamera()
      const next = result.camera
      setLimited(result.limited)
      if (Math.abs(old.x-next.x) + Math.abs(old.y-next.y) +
          Math.abs(old.z-next.z) < 0.00001) return
      applying = true
      try { store.setCamera(next) } finally { applying = false }
    }
    const settle = () => {
      clearTimeout(fitTimer)
      if (!overview || isGenerationActive(store) || useBoardAppStore.getState().presentationMode) return
      fitTimer = setTimeout(() => fit(), 220)
    }
    const request = () => {
      clearTimeout(saveTimer)
      pending = undefined
      clearViewport(key)
      overview = true
      fit(true)
    }
    action.current = request
    // Restore the presentation snapshot WITHOUT converting overview to manual
    // or saving the temporary slide camera. Overview recomputes for current
    // bounds after chrome remounts; manual restores exact coordinates.
    restoreAction.current = camera => {
      applying = true
      try { store.setCamera(camera) } finally { applying = false }
      settle()
    }
    const offGeneration = subscribeGeneration(store, active => {
      clearTimeout(fitTimer)
      if (!active) settle()
    })
    const offUI = useBoardAppStore.subscribe((next, prev) => {
      if (next.presentationMode) clearTimeout(fitTimer)
      else if (next.activeNodeSurface && next.activeNodeSurface !== prev.activeNodeSurface) cancelFit()
    })
    const onKey = (e: KeyboardEvent) => {
      const ui = useBoardAppStore.getState()
      if (e.defaultPrevented || e.repeat || e.metaKey || e.ctrlKey || e.altKey ||
          !e.shiftKey || e.code !== "Digit1" || isTypingTarget(e.target) ||
          ui.chromeDialog || ui.chatSheetOpen || ui.activeNodeSurface || ui.presentationMode ||
          document.querySelector('[role="dialog"], [role="menu"]')) return
      e.preventDefault()
      request()
    }
    const offChange = store.subscribe("change", settle)
    const offCamera = store.subscribe("camera", camera => {
      if (applying || useBoardAppStore.getState().presentationMode) return
      cancelFit()
      pending = { ...camera }
      clearTimeout(saveTimer)
      saveTimer = setTimeout(flush, 200)
    })
    const offMode = store.subscribe("interaction", s => {
      if (s.mode !== "idle") cancelFit()
    })
    const observer = new ResizeObserver(settle)
    observer.observe(host)
    for (const el of host.querySelectorAll("[data-fit-edge]")) observer.observe(el)
    host.addEventListener("focusin", onFocus, true)
    host.addEventListener("pointerdown", onPointer, true)
    host.addEventListener("wheel", onPointer, {capture:true, passive:true})
    window.addEventListener("keydown", onKey)
    settle()
    return () => {
      clearTimeout(fitTimer); clearTimeout(saveTimer); flush()
      action.current = () => {}
      restoreAction.current = () => {}
      offGeneration(); offUI(); offMode(); offChange(); offCamera(); observer.disconnect()
      host.removeEventListener("focusin", onFocus, true)
      host.removeEventListener("pointerdown", onPointer, true)
      host.removeEventListener("wheel", onPointer, true)
      window.removeEventListener("keydown", onKey)
    }
  }, [store, boardId, rootId, ready, wrap, board])
  return { fit: useCallback(() => action.current(), []), restorePresentation: useCallback((camera: CameraState) => restoreAction.current(camera), []), limited }
}
