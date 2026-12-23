import { createPersonalPageSessionRead, type VerifiedPersonalPageSessionContext } from "../../community-page/jazz-personal-page-session-read.ts"
import { createVerifiedPersonalPagePollingSource } from "../../community-page/jazz-personal-page-polling-source.ts"
import type { VerifiedPersonalPageSource } from "../../community-page/jazz-personal-page-source"

type SessionReadOptions = Parameters<typeof createPersonalPageSessionRead>[0]

/**
 * Issued by the first-party test host after confirming the actor, canonical
 * Page and lifetime. rootId only restricts the UI surface, never identifies
 * the canonical Page. Withdraw the payload on loss; reactivation requires
 * fresh verification and a new opaque authority revision.
 */
export type HarnessPersonalPageTestInput = Readonly<{
  context: VerifiedPersonalPageSessionContext
  getCurrentContext: SessionReadOptions["getCurrentContext"]
  rootId: string | null
  onAccessLost: () => void
  /** Optional in-process request function for isolated testing, not authority. */
  request?: SessionReadOptions["request"]
  acceptSnapshot?: Parameters<typeof createVerifiedPersonalPagePollingSource>[0]["acceptSnapshot"]
}>

export function createHarnessPersonalPageTestSource(
  enabled: boolean, input?: HarnessPersonalPageTestInput,
): VerifiedPersonalPageSource | undefined {
  if (!enabled || !input) return undefined
  const { context, getCurrentContext, rootId, onAccessLost, request, acceptSnapshot } = input
  const binding = context?.binding
  if (!binding || !context.locator || typeof getCurrentContext !== "function" ||
      typeof onAccessLost !== "function" || (rootId !== null && typeof rootId !== "string") ||
      typeof binding.authorityRevision !== "object" || binding.authorityRevision === null ||
      Array.isArray(binding.authorityRevision) ||
      ![binding.accountId, binding.boardId, binding.canonicalPageId, binding.lifetimeId, binding.membershipEpoch]
        .every(value => typeof value === "string" && value.trim().length > 0)) return undefined

  let retired = false
  let active: { end: () => void } | undefined
  const read = createPersonalPageSessionRead({
    context, getCurrentContext, request,
    onAccessLost: () => {
      if (retired) return
      retired = true
      // Cancel the actual polling lease even before the owner can rerender
      // without this payload. Local loss is not an OAuth Disconnect receipt.
      try { active?.end() } finally { onAccessLost() }
    },
  })
  const source = createVerifiedPersonalPagePollingSource({ binding, rootId, read, acceptSnapshot })
  return {
    authorityRevision: source.authorityRevision,
    subscribe(scope, bind, publish) {
      if (retired || active) {
        publish(null)
        return () => {}
      }

      let dispose: (() => void) | undefined
      const close = () => {
        if (active === lease) active = undefined
        const stop = dispose
        dispose = undefined
        stop?.()
      }
      const lease = {
        end: () => {
          try { close() } finally { publish(null) }
        },
      }
      active = lease

      try {
        const stop = source.subscribe(scope, bind, snapshot => {
          if (active !== lease) return
          if (snapshot === null) lease.end()
          else publish(snapshot)
        })
        if (active === lease) dispose = stop
        else stop()
      } catch {
        if (active === lease) lease.end()
      }

      return close
    },
  }
}
