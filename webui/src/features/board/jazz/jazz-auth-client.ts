import { clearAccountLocale } from "@/i18n"
import { forgetOfflineIdentity, offlineIdentityKey, rememberVerifiedOfflineIdentity } from "./jazz-offline-identity"
import { createAuthClient } from "better-auth/client"
import { passkeyClient } from "@better-auth/passkey/client"
import { redeemJazzInvite, type JazzInviteRedemption } from "./jazz-invite-lifecycle"
import { abandonJazzPageSessionChange, beginJazzPageSessionChange, confirmJazzPageSessionChange, readJazzPageSessionRevision } from "./jazz-page-session-owner"

/**
 * Native Dim0 passkey entry point. The verified session and OAuth protocol
 * remain on the same origin as the Jazz API; no Patchboard app UI is needed.
 */
const makeClient = (origin: string) => createAuthClient({
  baseURL: origin,
  basePath: "/patchboard-auth",
  plugins: [passkeyClient()],
})
let client: ReturnType<typeof makeClient> | undefined

/** Packaged macOS Tauri has a custom-protocol origin, not the HTTP(S)
 * same-origin Jazz backend. Importing local-board modules must not construct
 * an unsupported auth client or pretend a remote account is signed out.
 * Keep HTTP(S) browser/dev behavior and the existing authentication boundary. */
function jazzHttpOrigin(): string {
  const { protocol, origin } = window.location
  if (protocol !== "https:" && protocol !== "http:") {
    throw new Error("Jazz account connection is unavailable on this application origin")
  }
  return origin
}

function getClient(): ReturnType<typeof makeClient> {
  const origin = jazzHttpOrigin()
  return client ??= makeClient(origin)
}

export type JazzIdentity = { id: string; name: string; accountId: string }

let identityCheck = 0
let cancelPasskey: (() => void) | undefined


/** A transport failure on the read only. Never classify a ceremony or parsing error as retryable. */
class IdentityUnavailable extends Error {
  constructor() { super("Jazz authentication is temporarily unavailable") }
}


/** Single-use continuation for an explicitly requested identity read, not a credential. */
export class JazzSessionPending extends Error {
  readonly signal: AbortSignal
  readonly cancel: () => void
  #read?: () => Promise<JazzIdentity>

  constructor(operation: ReturnType<typeof beginPasskey>, subject: string) {
    super("Unable to check the passkey session")
    this.signal = operation.signal
    this.cancel = operation.cancel
    this.#read = () => confirmSession(operation, subject)
  }

  /** Only a fresh transient failure can issue another continuation. */
  async retry(): Promise<JazzIdentity> {
    const read = this.#read
    this.#read = undefined
    if (!read || this.signal.aborted) throw new Error("Passkey check expired")
    return read()
  }
}


/** Invalidate pending/late work on another tab's partition change, sign-out or route exit. */
function beginPasskey(owner?: AbortSignal) {
  const origin = jazzHttpOrigin()
  owner?.throwIfAborted()
  cancelPasskey?.()
  identityCheck++
  const pageSession = beginJazzPageSessionChange()
  const controller = new AbortController()
  const storage = (event: StorageEvent) => {
    if (event.key === null || event.key === offlineIdentityKey) cancel()
  }
  const close = () => {
    if (cancelPasskey === cancel) cancelPasskey = undefined
    owner?.removeEventListener("abort", cancel)
    window.removeEventListener?.("storage", storage)
  }
  const cancel = () => {
    close()
    abandonJazzPageSessionChange(pageSession)
    controller.abort()
  }
  cancelPasskey = cancel
  owner?.addEventListener("abort", cancel)
  window.addEventListener?.("storage", storage)
  return { origin, signal: controller.signal, cancel, close, pageSession }
}


/** Read the server's canonical subject/account pair before selecting any offline partition. */
async function readIdentity(signal?: AbortSignal, subject?: string): Promise<JazzIdentity | null> {
  jazzHttpOrigin()
  signal?.throwIfAborted()
  const check = ++identityCheck
  let response: Response
  try {
    response = await fetch("/patchboard-private/api/me", {
      credentials: "include", cache: "no-store", ...(signal ? { signal } : {}),
    })
  } catch (error) {
    signal?.throwIfAborted()
    if (error instanceof TypeError || (error instanceof Error && error.name === "NetworkError")) {
      throw new IdentityUnavailable()
    }
    throw new Error("Unable to check Jazz session")
  }
  signal?.throwIfAborted()
  if (!response.ok) {
    if (check === identityCheck && (response.status === 401 || response.status === 403)) forgetOfflineIdentity()
    if (response.status >= 500 && response.status < 600) throw new IdentityUnavailable()
    throw new Error("Jazz authentication is temporarily unavailable")
  }
  const data = await response.json().catch(() => null) as ({ signedIn?: boolean } & Partial<JazzIdentity>) | null
  signal?.throwIfAborted()
  if (signal && check !== identityCheck) throw new Error("Jazz session changed")
  if (data?.signedIn === false) {
    if (check === identityCheck) forgetOfflineIdentity()
    return null
  }
  if (data?.signedIn !== true || typeof data.id !== "string" || !data.id.trim() ||
      typeof data.name !== "string" || !data.name.trim() ||
      typeof data.accountId !== "string" || !data.accountId.trim()) throw new Error("Incomplete Jazz account")
  if (subject !== undefined && data.id !== subject) throw new Error("Jazz session changed")
  if (check === identityCheck) rememberVerifiedOfflineIdentity({ subjectId: data.id, accountId: data.accountId })
  return { id: data.id, name: data.name, accountId: data.accountId }
}


/** A new top-level check supersedes any previous passkey continuation. */
export async function currentJazzIdentity(signal?: AbortSignal): Promise<JazzIdentity | null> {
  signal?.throwIfAborted()
  cancelPasskey?.()
  return readIdentity(signal)
}



/** A passive first-party Page read. It never mutates the offline identity or cancels an active ceremony. */
export async function readPersonalPageJazzAccount(signal: AbortSignal): Promise<Readonly<{ accountId: string }> | null> {
  const revision = readJazzPageSessionRevision()
  if (!revision || signal.aborted) return null
  try {
    jazzHttpOrigin()
    const response = await fetch("/patchboard-private/api/me", {
      credentials: "same-origin", cache: "no-store", redirect: "error", signal,
    })
    if (response.status !== 200 || signal.aborted || revision !== readJazzPageSessionRevision()) return null
    const data = await response.json() as { signedIn?: unknown; id?: unknown; accountId?: unknown } | null
    if (signal.aborted || revision !== readJazzPageSessionRevision() || data?.signedIn !== true ||
        typeof data.id !== "string" || !data.id.trim() || typeof data.accountId !== "string") return null
    return Object.freeze({ accountId: data.accountId })
  } catch { return null }
}

/** Retain only the provider-confirmed subject, not the response, session or challenge. */
async function confirmSession(operation: ReturnType<typeof beginPasskey>, subject: string): Promise<JazzIdentity> {
  try {
    if (operation.origin !== jazzHttpOrigin()) throw new Error("Jazz session changed")
    const identity = await readIdentity(operation.signal, subject)
    operation.signal.throwIfAborted()
    if (!identity) throw new Error("Passkey did not establish an authenticated session")
    operation.close()
    confirmJazzPageSessionChange(operation.pageSession)
    return identity
  } catch (error) {
    if (!operation.signal.aborted && error instanceof IdentityUnavailable) {
      throw new JazzSessionPending(operation, subject)
    }
    operation.cancel()
    throw error
  }
}


type VerifiedPasskey = { session?: { userId: string }; user?: { id: string } }


/** Better Auth 1.7.1 returns both IDs for verify-authentication and createSession registration. */
async function authenticate(signal: AbortSignal | undefined, verify: (signal: AbortSignal) => Promise<VerifiedPasskey | null>) {
  const operation = beginPasskey(signal)
  let subject
  try {
    const data = await verify(operation.signal)
    operation.signal.throwIfAborted()
    subject = data?.user?.id
    if (typeof subject !== "string" || !subject.trim() || subject !== data?.session?.userId) {
      throw new Error("Passkey did not establish an authenticated session")
    }
  } catch (error) {
    operation.cancel()
    throw error
  }
  return confirmSession(operation, subject)
}


/** Create the account once; retrying a failed identity read never creates a second intent. */
export async function createJazzAccount(signal?: AbortSignal): Promise<JazzIdentity> {
  return authenticate(signal, async active => {
    const auth = getClient()
    const response = await fetch("/patchboard-private/api/registration-intent", {
      method: "POST", credentials: "include",
      headers: { "content-type": "application/json" }, body: "{}",
    })
    if (!response.ok) throw new Error("Unable to create passkey registration (" + response.status + ")")
    const intent = await response.json() as { context?: string }
    active.throwIfAborted()
    if (!intent.context) throw new Error("Missing verified registration intent")
    const result = await auth.passkey.addPasskey({
      context: intent.context, createSession: true, name: "SashAI passkey",
    })
    if (result.error) throw new Error("Passkey creation failed")
    return result.data
  })
}


/** Complete the ceremony once, then verify the matching online account. */
export async function signInToJazz(signal?: AbortSignal): Promise<JazzIdentity> {
  return authenticate(signal, async () => {
    const result = await getClient().signIn.passkey()
    if (result.error) throw new Error("Passkey sign-in failed")
    return result.data
  })
}


/** Fence pending reads immediately, even while the sign-out request is in flight. */
export async function signOutOfJazz(): Promise<void> {
  const auth = getClient()
  cancelPasskey?.()
  identityCheck++
  const pageSession = beginJazzPageSessionChange()
  try {
    const result = await auth.signOut()
    if (result.error) throw new Error(result.error.message ?? "Unable to sign out")
    cancelPasskey?.()
    identityCheck++
    // A provider-confirmed sign-out can also settle after another ceremony;
    // never keep its previously verified Page active after that cookie change.
    if (readJazzPageSessionRevision()) abandonJazzPageSessionChange(beginJazzPageSessionChange())
    forgetOfflineIdentity()
    clearAccountLocale()
  } finally { abandonJazzPageSessionChange(pageSession) }
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const inviteCode = /^[\w-]{43}$/
const pendingKey = "dim0:jazz:pendingInvite"

export function savePendingJazzInvitation(boardId: string, code: string, community?: "page") {
  if (!uuid.test(boardId) || !inviteCode.test(code)) throw new Error("Invalid invitation")
  sessionStorage.setItem(pendingKey, JSON.stringify({ boardId, token: code, ...(community === "page" ? { community } : {}) }))
}

export function readPendingJazzInvitation(): { boardId: string; token: string; community?: "page" } | null {
  try {
    const input = sessionStorage.getItem(pendingKey)
    const data = input ? JSON.parse(input) as { boardId?: string; token?: string; community?: unknown } : null
    if (data && typeof data.boardId === "string" && uuid.test(data.boardId) &&
        typeof data.token === "string" && inviteCode.test(data.token)) return { boardId: data.boardId, token: data.token, ...(data.community === "page" ? { community: "page" as const } : {}) }
  } catch { /* No storage available or stale object. */ }
  return null
}

export function clearPendingJazzInvitation(expected?: { boardId: string; token: string }): void {
  if (!expected || (readPendingJazzInvitation()?.boardId === expected.boardId &&
      readPendingJazzInvitation()?.token === expected.token)) {
    sessionStorage.removeItem(pendingKey)
  }
}

export async function redeemPendingJazzInvitation(): Promise<JazzInviteRedemption> {
  return redeemJazzInvite(readPendingJazzInvitation(), async (pending) => {
    jazzHttpOrigin()
    return fetch("/patchboard-private/api/join", {
      method: "POST", credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ board_id: pending.boardId, token: pending.token }),
    })
  }, clearPendingJazzInvitation)
}

/** Preserve OAuth PKCE/state, but never follow caller-provided callback URLs. */
export function continueJazzOAuth(): boolean {
  const request = new URLSearchParams(location.search)
  if (!request.has("sig") || !request.has("client_id")) return false
  const authorize = new URL("/patchboard-auth/oauth2/authorize", jazzHttpOrigin())
  for (const key of ["client_id", "redirect_uri", "response_type", "code_challenge",
    "code_challenge_method", "scope", "state", "resource", "nonce"]) {
    for (const value of request.getAll(key)) authorize.searchParams.append(key, value)
  }
  location.replace(authorize.href)
  return true
}
