import { createPersonalPageSessionBootstrapAttempt, temporaryPersonalPageBootstrap } from "../../community-page/jazz-personal-page-session-bootstrap.ts"
import { createHarnessPersonalPageTestSource } from "./personal-page-test-source.ts"
import type { PersonalPageVersionGate } from "./personal-page-route-watermark"
import type { VerifiedPersonalPageBinding } from "../../community-page/jazz-personal-page-bound-snapshot"
import type { VerifiedPersonalPageSessionContext } from "../../community-page/jazz-personal-page-session-read"
import type { VerifiedPersonalPageSource } from "../../community-page/jazz-personal-page-source"

type BootstrapOptions = Parameters<typeof createPersonalPageSessionBootstrapAttempt>[0]
type OwnerActivation = NonNullable<ReturnType<BootstrapOptions["getCurrentActivation"]>>

/**
 * A test-only owner input. The owner supplies a live first-party identity and
 * synchronously notifies/suspends the previous generation on logout, account,
 * Board, Page and grant changes. Then it renders a new input for a fresh
 * generation. Neither a view's rootId nor its visible role grants access.
 */
export type HarnessPersonalPageBootstrapTestInput = Readonly<{
  /** The owner supplies the previously verified original Page Note ID. */
  activation: OwnerActivation & Readonly<{ expectedPageId: string }>
  getCurrentActivation: BootstrapOptions["getCurrentActivation"]
  subscribeActivation: (listener: () => void) => () => void
  readFreshIdentity: BootstrapOptions["readFreshIdentity"]
  /** Local UI scope only; not a canonical Page locator. */
  rootId: string | null
  request?: BootstrapOptions["request"]
  openVersionGate?: (binding: VerifiedPersonalPageBinding) => PersonalPageVersionGate
}>

export function createHarnessPersonalPageBootstrapTestSource(
  enabled: boolean, input?: HarnessPersonalPageBootstrapTestInput,
  { reportBootstrapStatus = false }: Readonly<{ reportBootstrapStatus?: boolean }> = {},
): VerifiedPersonalPageSource | undefined {
  if (!enabled || !input || !input.activation || typeof input.subscribeActivation !== "function" ||
      typeof input.getCurrentActivation !== "function" || typeof input.readFreshIdentity !== "function" ||
      typeof input.activation.expectedPageId !== "string" || !input.activation.expectedPageId) return undefined

  const ownerInput = input
  const expected = Object.freeze({ ...ownerInput.activation })
  let retired = false
  let owner: object | null = null
  let cachedReader: {
    context: VerifiedPersonalPageSessionContext
    source: VerifiedPersonalPageSource
    token: object
  } | null = null
  let activeReader: {
    token: object
    live: () => boolean
    end: () => void
    versionGate?: PersonalPageVersionGate
  } | null = null

  function readerFor(context: VerifiedPersonalPageSessionContext) {
    const next = context.binding
    const previous = cachedReader?.context
    const current = previous?.binding
    // Keep the mapper's version floor only after a fresh bootstrap confirms the exact same binding.
    if (cachedReader && previous && current && current.authorityRevision === next.authorityRevision &&
        current.accountId === next.accountId && current.boardId === next.boardId &&
        current.canonicalPageId === next.canonicalPageId && current.lifetimeId === next.lifetimeId &&
        current.membershipEpoch === next.membershipEpoch && previous.locator.pageId === context.locator.pageId &&
        previous.locator.layerId === context.locator.layerId) return cachedReader

    const token = {}
    const source = createHarnessPersonalPageTestSource(true, {
      context, rootId: ownerInput.rootId,
      getCurrentContext: () => activeReader?.token === token && activeReader.live() ? context : null,
      onAccessLost: () => { if (activeReader?.token === token) activeReader.end() },
      request: ownerInput.request,
      acceptSnapshot: ownerInput.openVersionGate
        ? snapshot => activeReader?.token === token && activeReader.live() &&
            activeReader.versionGate?.accept(snapshot) === true
        : undefined,
    })
    cachedReader = source ? { context, source, token } : null
    return cachedReader
  }

  function matchesOwner() {
    try {
      const current = ownerInput.getCurrentActivation()
      return !!current && current.generation === expected.generation && current.boardId === expected.boardId &&
        current.layerId === expected.layerId && current.expectedPageId === expected.expectedPageId
    } catch { return false }
  }

  return {
    authorityRevision: expected.generation,
    subscribe(scope, bind, publish, reportTemporaryUnavailable) {
      // CommunityPageSurface subscribes only for the confirmed, visible
      // native full Schedule Page. Independently reject the wrong UI scope.
      if (retired || owner || scope.boardId !== expected.boardId || scope.rootId !== input.rootId ||
          !scope.accountId || !matchesOwner()) {
        if (!owner) cachedReader = null
        publish(null)
        return () => {}
      }

      const lease = {}
      owner = lease
      const controller = new AbortController()
      let stopOwner: (() => void) | undefined
      let stopRead: (() => void) | undefined
      const live = () => owner === lease && !controller.signal.aborted && matchesOwner()
      function close() {
        if (owner !== lease) return
        owner = null
        const versionGate = activeReader?.versionGate
        activeReader = null
        versionGate?.close()
        controller.abort()
        try { stopRead?.() } catch { /* The lease is already retired. */ }
        try { stopOwner?.() } catch { /* The lease is already retired. */ }
      }
      function end() {
        if (owner !== lease) return
        retired = true
        cachedReader = null
        try { close() } finally { publish(null) }
      }

      try {
        const unsubscribe = input.subscribeActivation(() => { if (!live()) end() })
        if (typeof unsubscribe !== "function") { end(); return close }
        if (owner === lease) stopOwner = unsubscribe
        else unsubscribe()
      } catch {
        end()
        return close
      }
      if (!live()) { end(); return close }

      let bootstrapTemporarilyUnavailable = false
      const bootstrap = createPersonalPageSessionBootstrapAttempt({
        getCurrentActivation: () => live() ? expected : null,
        readFreshIdentity: async signal => {
          const identity = await input.readFreshIdentity(signal)
          return live() && (identity === temporaryPersonalPageBootstrap ||
            identity?.accountId === scope.accountId) ? identity : null
        },
        request: input.request,
        onBootstrapTemporarilyUnavailable: () => { bootstrapTemporarilyUnavailable = true },
      })

      void (async () => {
        try {
          const context = await bootstrap(controller.signal)
          if (owner !== lease) return
          if (!live()) { end(); return }
          // No reader or timer on this lease; remain neutral until a new
          // visible lease repeats bootstrap with freshly verified identity.
          if (context === temporaryPersonalPageBootstrap) {
            if (reportBootstrapStatus && bootstrapTemporarilyUnavailable) reportTemporaryUnavailable?.()
            return
          }
          if (!context || context.binding.authorityRevision !== expected.generation ||
              context.binding.accountId !== scope.accountId || context.binding.boardId !== scope.boardId ||
              context.binding.canonicalPageId !== expected.expectedPageId ||
              context.locator.pageId !== expected.expectedPageId || context.locator.layerId !== expected.layerId) {
            end()
            return
          }
          const reader = readerFor(context)
          if (!reader) { end(); return }
          activeReader = {
            token: reader.token, live, end,
            versionGate: ownerInput.openVersionGate?.(context.binding),
          }
          const stop = reader.source.subscribe(scope, bind, view => {
            if (owner !== lease) return
            if (view === null || !live()) end()
            else publish(view)
          })
          if (owner === lease) stopRead = stop
          else stop()
        } catch { end() }
      })()
      return close
    },
  }
}
