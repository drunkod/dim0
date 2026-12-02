import type { ReplicaIdentity } from "./jazz-offline-replica"

export const offlineIdentityKey = "sashai:offline-board-identity"
export const offlineIdentityEvent = "sashai:offline-identity-changed"

function valid(value: unknown): value is ReplicaIdentity {
  if (!value || typeof value !== "object") return false
  const row = value as Partial<ReplicaIdentity>
  return typeof row.subjectId === "string" && row.subjectId.length > 0 && row.subjectId.length <= 256 &&
    typeof row.accountId === "string" && row.accountId.length > 0 && row.accountId.length <= 256
}

/** Device-local partition selector, never an authenticated online identity or credential. */
export function readOfflineIdentity(): ReplicaIdentity | null {
  try {
    const raw = window.localStorage.getItem(offlineIdentityKey)
    const value: unknown = raw ? JSON.parse(raw) : null
    return valid(value) ? { subjectId: value.subjectId, accountId: value.accountId } : null
  } catch { return null }
}

export function sameOfflineIdentity(a: ReplicaIdentity | null, b: ReplicaIdentity | null): boolean {
  return !!a && !!b && a.subjectId === b.subjectId && a.accountId === b.accountId
}

/** Only the verified session client may change the partition selection. */
export function rememberVerifiedOfflineIdentity(identity: ReplicaIdentity): void {
  if (!valid(identity) || sameOfflineIdentity(readOfflineIdentity(), identity)) return
  try {
    window.localStorage.setItem(offlineIdentityKey, JSON.stringify({ subjectId: identity.subjectId, accountId: identity.accountId }))
  } catch { /* No persistent storage: offline reader stays unavailable. */ }
  window.dispatchEvent(new Event(offlineIdentityEvent))
}

export function forgetOfflineIdentity(): void {
  if (!readOfflineIdentity()) return
  try { window.localStorage.removeItem(offlineIdentityKey) } catch { /* Storage unavailable. */ }
  window.dispatchEvent(new Event(offlineIdentityEvent))
}
