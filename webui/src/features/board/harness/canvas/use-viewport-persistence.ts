import { useEffect, useRef, useCallback, useState, type RefObject } from "react"
import type { CameraState, CanvasStore } from "@canvas-harness/core"
import { clearViewport, loadViewport, saveViewport, viewportScopeKey } from "./viewport-storage"
import { contentExtent, overviewCamera, usableScreen } from "./board-overview"
import { useBoardAppStore } from "../store/board-app-store"
import { isTypingTarget } from "@/lib/dom/is-typing-target"

export function useViewportPersistence(store: CanvasStore, boardId: string | null,
  rootId: string | null, ready: boolean, wrap: RefObject<HTMLElement | null>) {
  const action = useRef<() => void>(() => {})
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
    const cancelFit = () => { overview = false; clearTimeout(fitTimer); setLimited(false) }
    const onFocus = (e: FocusEvent) => {
      if (isTypingTarget(e.target) || e.target instanceof HTMLIFrameElement) cancelFit()
    }
    const flush = () => {
      if (pending) saveViewport(key, pending)
      pending = undefined
    }
    const fit = () => {
      const ui = useBoardAppStore.getState()
      if (!overview || ui.presentationMode || ui.activeNodeSurface ||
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
      if (!overview) return
      clearTimeout(fitTimer)
      fitTimer = setTimeout(fit, 220)
    }
    const request = () => {
      clearTimeout(saveTimer)
      pending = undefined
      clearViewport(key)
      overview = true
      fit()
    }
    action.current = request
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
    host.addEventListener("pointerdown", cancelFit, true)
    host.addEventListener("wheel", cancelFit, {capture:true, passive:true})
    window.addEventListener("keydown", onKey)
    settle()
    return () => {
      clearTimeout(fitTimer); clearTimeout(saveTimer); flush()
      action.current = () => {}
      offMode(); offChange(); offCamera(); observer.disconnect()
      host.removeEventListener("focusin", onFocus, true)
      host.removeEventListener("pointerdown", cancelFit, true)
      host.removeEventListener("wheel", cancelFit, true)
      window.removeEventListener("keydown", onKey)
    }
  }, [store, boardId, rootId, ready, wrap, board])
  return { fit: useCallback(() => action.current(), []), limited }
}
