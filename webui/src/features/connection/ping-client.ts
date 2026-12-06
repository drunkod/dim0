import { API_URL } from "@/config/api"
import { isCurrentJazzLocalPath } from "@/features/agent/local/jazz-local-agent-mode"


/**
 * Cheap liveness probe — hits the unauthenticated `/utils/ping` endpoint
 * and resolves `true` on 204 within `timeoutMs`. Any other outcome
 * (timeout, network error, non-2xx) resolves `false`.
 *
 * Used by the connection-state detector; deliberately not routed through
 * `apiFetch` so an in-flight 401 refresh storm can't cascade into the
 * probe.
 */
export const pingServer = async (timeoutMs = 4000): Promise<boolean> => {
  // A device-only Jazz board does not depend on the old API. A queued
  // detector probe may outlive the failing call; resolve from current mode.
  if (isCurrentJazzLocalPath()) return window.navigator.onLine
  const url = new URL("/utils/ping", API_URL).toString()
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetch(url, { method: "GET", signal: ctrl.signal, cache: "no-store" })
    return res.status === 204 || res.ok
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}
