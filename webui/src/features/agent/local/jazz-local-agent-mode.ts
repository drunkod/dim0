import { createContext, useContext } from "react"

/** Only the device-local board screen in the Jazz build supplies true.
 * Synced Jazz assistants have their own account-scoped discovery; original
 * non-Jazz boards retain their existing legacy settings and services. */
export const JazzLocalAgentMode = createContext(false)
export const useJazzLocalAgentMode = () => useContext(JazzLocalAgentMode)

/** Non-React network callbacks use the current route rather than a stale
 * mounted component or legacy authentication flag. */
export const isJazzLocalPath = (enabled: boolean, pathname: string): boolean =>
  enabled && (pathname === "/local" || pathname.startsWith("/local/"))

export function isCurrentJazzLocalPath(): boolean {
  return typeof window !== "undefined" && isJazzLocalPath(import.meta.env.VITE_DIM0_JAZZ_CANVAS === "1", window.location.pathname)
}
