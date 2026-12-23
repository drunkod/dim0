import { createPersonalPageSessionBootstrap } from "../../community-page/jazz-personal-page-session-bootstrap.ts"
import { createHarnessPersonalPageTestSource } from "./personal-page-test-source.ts"
import type { VerifiedPersonalPageSource } from "../../community-page/jazz-personal-page-source"

type BootstrapOptions = Parameters<typeof createPersonalPageSessionBootstrap>[0]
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
}>

export function createHarnessPersonalPageBootstrapTestSource(
  enabled: boolean, input?: HarnessPersonalPageBootstrapTestInput,
): VerifiedPersonalPageSource | undefined {
  if (!enabled || !input || !input.activation || typeof input.subscribeActivation !== "function" ||
      typeof input.getCurrentActivation !== "function" || typeof input.readFreshIdentity !== "function" ||
      typeof input.activation.expectedPageId !== "string" || !input.activation.expectedPageId) return undefined

  const ownerInput = input
  const expected = Object.freeze({ ...ownerInput.activation })
  let retired = false
  let owner: object | null = null

  function matchesOwner() {
    try {
      const current = ownerInput.getCurrentActivation()
      return !!current && current.generation === expected.generation && current.boardId === expected.boardId &&
        current.layerId === expected.layerId && current.expectedPageId === expected.expectedPageId
    } catch { return false }
  }

  return {
    authorityRevision: expected.generation,
    subscribe(scope, bind, publish) {
      // CommunityPageSurface subscribes only for the confirmed, visible
      // native full Schedule Page. Independently reject the wrong UI scope.
      if (retired || owner || scope.boardId !== expected.boardId || scope.rootId !== input.rootId ||
          !scope.accountId || !matchesOwner()) {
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
        controller.abort()
        try { stopRead?.() } catch { /* The lease is already retired. */ }
        try { stopOwner?.() } catch { /* The lease is already retired. */ }
      }
      function end() {
        if (owner !== lease) return
        retired = true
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

      const bootstrap = createPersonalPageSessionBootstrap({
        getCurrentActivation: () => live() ? expected : null,
        readFreshIdentity: async signal => {
          const identity = await input.readFreshIdentity(signal)
          return live() && identity?.accountId === scope.accountId ? identity : null
        },
        request: input.request,
      })

      void (async () => {
        try {
          const context = await bootstrap(controller.signal)
          if (owner !== lease) return
          if (!live() || !context || context.binding.authorityRevision !== expected.generation ||
              context.binding.accountId !== scope.accountId || context.binding.boardId !== scope.boardId ||
              context.binding.canonicalPageId !== expected.expectedPageId ||
              context.locator.pageId !== expected.expectedPageId || context.locator.layerId !== expected.layerId) {
            end()
            return
          }
          const source = createHarnessPersonalPageTestSource(true, {
            context, rootId: input.rootId,
            getCurrentContext: () => live() ? context : null,
            onAccessLost: end,
            request: input.request,
          })
          if (!source) { end(); return }
          const stop = source.subscribe(scope, bind, view => {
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
