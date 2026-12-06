import { useSyncExternalStore } from "react"
import { ConnectionDetector, type ConnectionStatus } from "./connection-detector"
import { pingServer } from "./ping-client"
import { isCurrentJazzLocalPath } from "@/features/agent/local/jazz-local-agent-mode"


/**
 * Process-wide connection-state singleton. Lives outside React so that
 * non-React code paths (the API fetch wrapper, the WS adapter) can
 * notify failure events without going through hooks.
 */


const detector = new ConnectionDetector({
  ping: () => pingServer(),
})


let initialised = false


/**
 * Mount once at app startup. Wires `navigator.onLine` events into the
 * detector. Safe to call multiple times; subsequent calls no-op.
 */
export const initConnectionState = (): void => {
  if (initialised) return
  if (typeof window === "undefined") return
  initialised = true

  if (!window.navigator.onLine) {
    detector.noteNetworkOffline()
  }
  window.addEventListener("offline", () => detector.noteNetworkOffline())
  window.addEventListener("online", () => detector.noteNetworkOnline())
}


/** Reactive subscription for components. */
const subscribe = (cb: () => void): (() => void) => {
  const unsubscribe = detector.subscribe(cb)
  // Device-local status is network reachability, not legacy API liveness.
  // Subscribe directly so the Jazz shell need not initialize legacy polling.
  if (typeof window !== "undefined") {
    window.addEventListener("offline", cb)
    window.addEventListener("online", cb)
  }
  return () => {
    unsubscribe()
    if (typeof window !== "undefined") {
      window.removeEventListener("offline", cb)
      window.removeEventListener("online", cb)
    }
  }
}

export const useConnectionStatus = (): ConnectionStatus =>
  useSyncExternalStore(subscribe, getConnectionStatus, () => "online")


/** Non-React access — current status. */
export const getConnectionStatus = (): ConnectionStatus =>
  isCurrentJazzLocalPath() ? (window.navigator.onLine ? "online" : "offline") : detector.getStatus()


/**
 * Report an HTTP failure (timeout / network error / unexpected status).
 * Idempotent under burst — the detector single-flights its probe.
 */
export const notifyHttpFailure = (): void => {
  if (isCurrentJazzLocalPath()) return
  detector.noteFailure()
}


/**
 * Report a WebSocket unexpected close (any code other than 1000/1001).
 */
export const notifyWsClose = (code: number): void => {
  if (isCurrentJazzLocalPath() || code === 1000 || code === 1001) return
  detector.noteFailure()
}


/**
 * Predicate used by mutation paths to short-circuit when the app is
 * frozen. Mutations issued while offline must reject (no queue).
 */
export const isFrozen = (): boolean => getConnectionStatus() === "offline"
