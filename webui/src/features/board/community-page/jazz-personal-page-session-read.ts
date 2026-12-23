import type { BoundPersonalPageRead, VerifiedPersonalPageBinding } from "./jazz-personal-page-bound-snapshot"

const SESSION_PAGE_PATH = "/patchboard-private/api/personal-page/browser/v1"
// Normal locator shapes in the published browser read contract.
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i
const CANVAS_ID = /^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i
const MAX_VERSION = 2_147_483_647

export type VerifiedPersonalPageSessionContext = Readonly<{
  binding: VerifiedPersonalPageBinding
  /** Original Page locator from the verified host; root Page omits layerId. */
  locator: Readonly<{ pageId: string; layerId?: string }>
}>

type SessionRequest = (path: string, init: RequestInit) => Promise<Pick<Response, "status" | "json">>
const appRequest: SessionRequest = (path, init) => fetch(path, init)

const nonempty = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

function copyContext({ binding, locator }: VerifiedPersonalPageSessionContext): VerifiedPersonalPageSessionContext | null {
  if (!binding || !locator || !record(binding.authorityRevision) ||
      typeof binding.accountId !== "string" || binding.accountId.length !== 36 || !UUID.test(binding.accountId) ||
      !nonempty(binding.boardId) || !UUID.test(binding.boardId) ||
      !nonempty(binding.canonicalPageId) || !nonempty(binding.lifetimeId) || !nonempty(binding.membershipEpoch) ||
      !nonempty(locator.pageId) || !CANVAS_ID.test(locator.pageId) ||
      (locator.layerId !== undefined && (!nonempty(locator.layerId) || !CANVAS_ID.test(locator.layerId)))) return null
  return Object.freeze({ binding: Object.freeze({ ...binding }), locator: Object.freeze({ ...locator }) })
}

function sameContext(
  expected: VerifiedPersonalPageSessionContext,
  current: VerifiedPersonalPageSessionContext | null,
) {
  return !!current && current.binding.authorityRevision === expected.binding.authorityRevision &&
    current.binding.accountId === expected.binding.accountId &&
    current.binding.boardId === expected.binding.boardId &&
    current.binding.canonicalPageId === expected.binding.canonicalPageId &&
    current.binding.lifetimeId === expected.binding.lifetimeId &&
    current.binding.membershipEpoch === expected.binding.membershipEpoch &&
    current.locator.pageId === expected.locator.pageId && current.locator.layerId === expected.locator.layerId
}

/**
 * Ordinary first-party read, not authority or admission. Create for one
 * verified context; the host supplies and rotates its opaque revision.
 * Its exact Jazz account UUID must come from the current first-party binding,
 * not from the Page response, route, or cached presentation.
 * The existing polling source owns scheduling and the accepted version fence.
 * The server's empty 404 retires this reader and notifies only the still-current
 * host; future authenticated context requires a fresh reader. A 404 is not
 * evidence of a particular denial reason or of committed OAuth Disconnect.
 */
export function createPersonalPageSessionRead({
  context, getCurrentContext, request = appRequest, onAccessLost,
}: Readonly<{
  context: VerifiedPersonalPageSessionContext
  getCurrentContext: () => VerifiedPersonalPageSessionContext | null
  request?: SessionRequest
  onAccessLost?: () => void
}>): (signal: AbortSignal) => Promise<BoundPersonalPageRead | null> {
  const expected = copyContext(context)
  let retired = false

  return async signal => {
    try {
      if (!expected || retired || signal.aborted) return null
      const current = getCurrentContext()
      const captured = current && copyContext(current)
      if (!captured || !sameContext(expected, captured)) return null
      const live = () => !retired && !signal.aborted && sameContext(captured, getCurrentContext())
      const params = new URLSearchParams({ board_id: captured.binding.boardId, page_id: captured.locator.pageId })
      if (captured.locator.layerId !== undefined) params.set("layer_id", captured.locator.layerId)

      const response = await request(SESSION_PAGE_PATH + "?" + params, {
        method: "GET", credentials: "same-origin", cache: "no-store",
        redirect: "error", signal,
        headers: { accept: "application/json", "X-Expected-Account-Id": captured.binding.accountId },
      })
      if (!live()) return null
      if (response.status === 404) {
        retired = true
        onAccessLost?.()
        return null
      }
      if (response.status !== 200) return null

      const value: unknown = await response.json()
      if (!live() || !record(value)) return null
      const { membershipEpoch, lifetimeId, version, rules } = value
      if (membershipEpoch !== captured.binding.membershipEpoch || lifetimeId !== captured.binding.lifetimeId ||
          typeof version !== "number" || !Number.isInteger(version) || version < 0 || version > MAX_VERSION ||
          !record(rules)) return null
      const { hideOptionalDescription, meetingPlace } = rules
      if (typeof hideOptionalDescription !== "boolean" ||
          (meetingPlace !== "normal" && meetingPlace !== "first")) return null

      return {
        binding: captured.binding,
        value: Object.freeze({
          membershipEpoch, lifetimeId, version, rules: Object.freeze({ hideOptionalDescription, meetingPlace }),
        }),
      }
    } catch { return null }
  }
}
