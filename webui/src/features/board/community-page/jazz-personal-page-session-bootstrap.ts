import type { VerifiedPersonalPageSessionContext } from "./jazz-personal-page-session-read"

const BOOTSTRAP_PATH = "/patchboard-private/api/personal-page/browser/bootstrap/v1"
const accountUuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i
const canvasId = /^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i
const isUuid = (id: unknown): id is string =>
  typeof id === "string" && id.length === 36 && uuid.test(id)
const isCanvasId = (id: unknown): id is string =>
  typeof id === "string" && (id.length === 32 || id.length === 36) && canvasId.test(id)
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

export type PersonalPageSessionActivation = Readonly<{
  generation: object
  boardId: string
  /** Original selected canvas layer. The root omits this field. */
  layerId?: string
  /** Original Page Note ID only if independently supplied by the verified owner. */
  expectedPageId?: string
}>

type BootstrapRequest = (path: string, init: RequestInit) => Promise<Pick<Response, "status" | "json">>
const appRequest: BootstrapRequest = (path, init) => fetch(path, init)

function capture(activation: PersonalPageSessionActivation | null): PersonalPageSessionActivation | null {
  if (!activation || !record(activation.generation) || !isUuid(activation.boardId) ||
      (activation.layerId !== undefined && !isCanvasId(activation.layerId)) ||
      (activation.expectedPageId !== undefined && !isCanvasId(activation.expectedPageId))) return null
  return Object.freeze({
    generation: activation.generation, boardId: activation.boardId,
    layerId: activation.layerId, expectedPageId: activation.expectedPageId,
  })
}

function sameActivation(expected: PersonalPageSessionActivation, current: PersonalPageSessionActivation | null) {
  return !!current && current.generation === expected.generation &&
    current.boardId === expected.boardId && current.layerId === expected.layerId &&
    current.expectedPageId === expected.expectedPageId
}

/**
 * Read a server-issued private Page binding from an owner-enabled loopback.
 * The caller owns eligibility and rotates generation/aborts on every departure,
 * logout or reactivation. Identity is a fresh first-party /me read, never cache.
 * Importing or constructing this adapter does not read identity or the network.
 */
export function createPersonalPageSessionBootstrap({
  getCurrentActivation, readFreshIdentity, request = appRequest,
}: Readonly<{
  getCurrentActivation: () => PersonalPageSessionActivation | null
  readFreshIdentity: (signal: AbortSignal) => Promise<Readonly<{ accountId: string }> | null>
  request?: BootstrapRequest
}>): (signal: AbortSignal) => Promise<VerifiedPersonalPageSessionContext | null> {
  return async signal => {
    try {
      if (signal.aborted) return null
      const activation = capture(getCurrentActivation())
      if (!activation) return null
      const live = () => !signal.aborted && sameActivation(activation, getCurrentActivation())

      const identity = await readFreshIdentity(signal)
      const accountId = identity?.accountId
      if (!live() || !isUuid(accountId) || !accountUuid.test(accountId)) return null

      const params = new URLSearchParams({ board_id: activation.boardId })
      if (activation.layerId !== undefined) params.set("layer_id", activation.layerId)
      const response = await request(BOOTSTRAP_PATH + "?" + params, {
        method: "GET", credentials: "same-origin", cache: "no-store", redirect: "error", signal,
        headers: { accept: "application/json", "X-Expected-Account-Id": accountId },
      })
      if (!live() || response.status !== 200) return null

      const value: unknown = await response.json()
      if (!live() || !record(value) || value.accountId !== accountId ||
          value.boardId !== activation.boardId || value.layerId !== (activation.layerId ?? null)) return null
      const { canonicalPageId, lifetimeId, membershipEpoch } = value
      if (!isCanvasId(canonicalPageId) ||
          (activation.expectedPageId !== undefined && canonicalPageId !== activation.expectedPageId) ||
          !isUuid(lifetimeId) || !isUuid(membershipEpoch)) return null

      // The published server DTO uses the original canonical Note ID, already
      // suitable for subsequent page_id. No rootId or storage-row derivation.
      const locator = activation.layerId === undefined
        ? { pageId: canonicalPageId }
        : { pageId: canonicalPageId, layerId: activation.layerId }
      return Object.freeze({
        binding: Object.freeze({
          accountId,
          boardId: activation.boardId,
          canonicalPageId,
          lifetimeId,
          membershipEpoch,
          authorityRevision: activation.generation,
        }),
        locator: Object.freeze(locator),
      })
    } catch { return null }
  }
}
