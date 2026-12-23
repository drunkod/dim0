import { temporaryPersonalPageBootstrap } from "../../community-page/jazz-personal-page-session-bootstrap.ts"
import { createHarnessPersonalPageBootstrapTestSource, type HarnessPersonalPageBootstrapTestInput } from "./personal-page-bootstrap-test-source.ts"
import type { VerifiedPersonalPageSource } from "../../community-page/jazz-personal-page-source"
import type { NativePersonalPageVersionWatermark } from "./personal-page-route-watermark"

export { createNativePersonalPageVersionWatermark } from "./personal-page-route-watermark.ts"

export type NativePersonalPageSelection = Readonly<{
  accountId: string
  boardId: string
  rootId: string | null
  expectedPageId: string
  sessionRevision: object
  /** Changes retire this local lease; they do not key the verified version floor. */
  nativeRole?: "member" | "viewer"
}>

export function sameNativePersonalPageSelection(
  a: NativePersonalPageSelection | null, b: NativePersonalPageSelection | null,
) {
  return a === b || (a !== null && b !== null &&
    a.accountId === b.accountId && a.boardId === b.boardId && a.rootId === b.rootId &&
    a.expectedPageId === b.expectedPageId && a.sessionRevision === b.sessionRevision &&
    a.nativeRole === b.nativeRole)
}

/** The route owner supplies committed canonical scope, not a role-derived grant. Construction is inert. */
export function createNativePersonalPageOwner({
  enabled, selection, readSelection, subscribeSelection, readFreshIdentity, request, versionWatermark,
}: Readonly<{
  enabled: boolean
  selection: NativePersonalPageSelection | null
  readSelection: () => NativePersonalPageSelection | null
  subscribeSelection: HarnessPersonalPageBootstrapTestInput["subscribeActivation"]
  readFreshIdentity: HarnessPersonalPageBootstrapTestInput["readFreshIdentity"]
  request?: HarnessPersonalPageBootstrapTestInput["request"]
  versionWatermark?: NativePersonalPageVersionWatermark
}>): VerifiedPersonalPageSource | undefined {
  if (!enabled || !selection) return undefined

  const expected = Object.freeze({ ...selection })
  const activation = Object.freeze({
    generation: {},
    boardId: expected.boardId,
    layerId: expected.rootId ?? undefined,
    expectedPageId: expected.expectedPageId,
  })

  const stillSelected = () => sameNativePersonalPageSelection(expected, readSelection())
  const source = createHarnessPersonalPageBootstrapTestSource(true, {
    activation, getCurrentActivation: () => stillSelected() ? activation : null,
    subscribeActivation: subscribeSelection, rootId: expected.rootId,
    readFreshIdentity: async signal => {
      if (!stillSelected() || signal.aborted) return null
      const identity = await readFreshIdentity(signal)
      return stillSelected() && !signal.aborted && (identity === temporaryPersonalPageBootstrap ||
        identity?.accountId === expected.accountId) ? identity : null
    },
    request,
    openVersionGate: versionWatermark ? binding => versionWatermark.bind(binding) : undefined,
  }, { reportBootstrapStatus: true })

  if (!source) return undefined
  return {
    ...source,
    subscribe(scope, bind, publish, reportTemporaryUnavailable) {
      if (scope.accountId !== expected.accountId || !stillSelected()) {
        publish(null)
        return () => {}
      }
      versionWatermark?.observeSelection(expected)
      return source.subscribe(scope, bind, publish,
        expected.nativeRole === "member" || expected.nativeRole === "viewer"
          ? reportTemporaryUnavailable : undefined)
    },
  }
}
