import { useSyncExternalStore } from "react"
import { isOnline } from "./context"

const subscribe = (notify: () => void): (() => void) => {
  if (typeof window === "undefined") return () => {}
  window.addEventListener("online", notify)
  window.addEventListener("offline", notify)
  return () => {
    window.removeEventListener("online", notify)
    window.removeEventListener("offline", notify)
  }
}

/** Network reachability only; never probes a backend or a provider. */
export const useDeviceNetworkOnline = () => useSyncExternalStore(subscribe, isOnline, () => true)
