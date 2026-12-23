import type { VerifiedPersonalPageSessionContext } from "./jazz-personal-page-session-read"

type SelectedLocator = VerifiedPersonalPageSessionContext["locator"]

export type PersonalPageActivation = Readonly<{
  generation: object
  boardId: string
  locator: SelectedLocator
}>

/** The verified Page owner associates its issued tuple with the captured local activation. */
export type IssuedPersonalPageBootstrap = PersonalPageActivation & Readonly<{
  accountId: string
  canonicalPageId: string
  lifetimeId: string
  membershipEpoch: string
}>

type BootstrapPorts = Readonly<{
  getCurrentActivation: () => PersonalPageActivation | null
  /** Live ordinary first-party identity port, never an offline identity cache. */
  readFreshIdentity: (signal: AbortSignal) => Promise<Readonly<{ accountId: string }> | null>
  /** Explicitly issued by an already verified owner, not inferred from Page GET. */
  readIssuedPageBinding: (
    activation: PersonalPageActivation,
    accountId: string,
    signal: AbortSignal,
  ) => Promise<IssuedPersonalPageBootstrap | null>
}>

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i
const canvasId = /^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i
const isUuid = (id: unknown): id is string => typeof id === "string" && id.length === 36 && uuid.test(id)
const isCanvasId = (id: unknown): id is string =>
  typeof id === "string" && (id.length === 32 || id.length === 36) && canvasId.test(id)
const isGeneration = (value: unknown): value is object =>
  typeof value === "object" && value !== null && !Array.isArray(value)

function copyActivation(value: PersonalPageActivation | null): PersonalPageActivation | null {
  if (!value || !isGeneration(value.generation) || !isUuid(value.boardId) || !value.locator ||
      !isCanvasId(value.locator.pageId) ||
      (value.locator.layerId !== undefined && !isCanvasId(value.locator.layerId))) return null
  const { generation, boardId, locator: { pageId, layerId } } = value
  const locator = layerId === undefined ? { pageId } : { pageId, layerId }
  return Object.freeze({ generation, boardId, locator: Object.freeze(locator) })
}

function sameActivation(expected: PersonalPageActivation, current: PersonalPageActivation | null): boolean {
  return !!current && current.generation === expected.generation && current.boardId === expected.boardId &&
    current.locator?.pageId === expected.locator.pageId && current.locator?.layerId === expected.locator.layerId
}

/**
 * Correlate two trusted owner ports; this function grants nothing and calls no endpoint.
 * The caller rotates the opaque generation and aborts its prior signal on any
 * logout, account, Board, or Page change, including reopening the same Page.
 */
export function createFirstPartyPersonalPageContext({
  getCurrentActivation, readFreshIdentity, readIssuedPageBinding,
}: BootstrapPorts): (signal: AbortSignal) => Promise<VerifiedPersonalPageSessionContext | null> {
  return async signal => {
    try {
      if (signal.aborted) return null
      const activation = copyActivation(getCurrentActivation())
      if (!activation) return null
      const live = () => !signal.aborted && sameActivation(activation, getCurrentActivation())
      const identity = await readFreshIdentity(signal)
      const accountId = identity?.accountId
      if (!live() || !isUuid(accountId)) return null

      const issued = await readIssuedPageBinding(activation, accountId, signal)
      if (!live() || !issued || !sameActivation(activation, issued) || issued.accountId !== accountId ||
          !isCanvasId(issued.canonicalPageId) || !isUuid(issued.lifetimeId) || !isUuid(issued.membershipEpoch)) {
        return null
      }

      return Object.freeze({
        binding: Object.freeze({
          accountId,
          boardId: activation.boardId,
          canonicalPageId: issued.canonicalPageId,
          lifetimeId: issued.lifetimeId,
          membershipEpoch: issued.membershipEpoch,
          authorityRevision: activation.generation,
        }),
        locator: activation.locator,
      })
    } catch {
      return null
    }
  }
}
