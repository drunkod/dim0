import type { ReplicaScope } from "./jazz-offline-replica"


const changed = ({ subjectId, accountId, boardId }: ReplicaScope) =>
  "dim0:offline-folder-move:" + JSON.stringify([subjectId, accountId, boardId])


/** Send only a wake-up. Each reader checks its identity and reloads durable state. */
export function notifyOfflineReparent(scope: ReplicaScope, committed = false): void {
  if (typeof window === "undefined") return
  const key = changed(scope)
  window.dispatchEvent(new CustomEvent(key, { detail: committed }))
  try {
    const channel = new BroadcastChannel(key)
    try { channel.postMessage(committed) } finally { channel.close() }
  } catch { /* Focus and reopen also refresh the local state. */ }
}


/** Wakes never carry draft contents or authorize network replay. */
export function watchOfflineReparent(scope: ReplicaScope, refresh: (committed: boolean) => void) {
  const key = changed(scope)
  const local = (event: Event) => refresh((event as CustomEvent).detail === true)
  let channel: BroadcastChannel | undefined
  try {
    channel = new BroadcastChannel(key)
    channel.onmessage = event => refresh(event.data === true)
  } catch { /* No cross-tab notifications on this platform. */ }
  window.addEventListener(key, local)
  window.addEventListener("focus", local)
  return () => {
    channel?.close()
    window.removeEventListener(key, local)
    window.removeEventListener("focus", local)
  }
}
