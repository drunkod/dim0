import type { ConfirmedBoardProjection } from "../view-data/confirmed-board"
import type { JazzPersonalPagePresentation } from "./jazz-personal-page"

export type PrivatePageUiScope = Readonly<Pick<ConfirmedBoardProjection, "accountId" | "boardId" | "rootId">>
type VerifiedPersonalPageSnapshot = Pick<JazzPersonalPagePresentation, "personal" | "optionalDescriptions">

/** A presentation-only marker; it is never part of a verified read snapshot. */
export const personalPageTemporarilyUnavailable = Symbol("Personal Page temporarily unavailable")

/**
 * Optional adapter for a verified native Personal Page context. UI scope only
 * identifies the current surface; the adapter owns canonical Page/epoch and
 * actual admission. Rotate authorityRevision and rerender when the canonical
 * Page/grant/epoch changes. Publish null to retire on loss/EOF; a later bind
 * needs a fresh revision. Publish only verified read snapshots, not receipts.
 */
export type VerifiedPersonalPageSource = Readonly<{
  authorityRevision: object
  subscribe(
    scope: PrivatePageUiScope,
    bind: object,
    publish: (snapshot: VerifiedPersonalPageSnapshot | null) => void,
    reportTemporaryUnavailable?: () => void,
  ): () => void
}>

type Lease = { bind: object; close?: () => void }

function closeSource(close: (() => void) | undefined) {
  try { close?.() } catch { /* Cleanup cannot restore an ended binding. */ }
}

export function personalPageResource(source: VerifiedPersonalPageSource, scope: PrivatePageUiScope, authorityRevision: object) {
  const current = () => source.authorityRevision === authorityRevision
  let active: Lease | null = null
  let ended = false
  let data: JazzPersonalPagePresentation | null = null
  let temporarilyUnavailable = false

  function retire(lease: Lease, terminal: boolean) {
    if (active === lease) {
      active = null
      data = null
      temporarilyUnavailable = false
      ended = terminal
    }
    const close = lease.close
    lease.close = undefined
    closeSource(close)
  }

  return {
    getSnapshot: (): JazzPersonalPagePresentation | typeof personalPageTemporarilyUnavailable | null =>
      current() ? temporarilyUnavailable ? personalPageTemporarilyUnavailable : data : null,
    subscribe(listener: () => void) {
      if (ended || !current()) return () => {}
      if (active) retire(active, false)
      const lease: Lease = { bind: {} }
      active = lease
      try {
        const close = source.subscribe(scope, lease.bind, snapshot => {
          if (active !== lease) return
          if (!current() || !snapshot) {
            retire(lease, true)
            listener()
            return
          }
          if (snapshot.personal && snapshot.personal.bind !== lease.bind) return
          temporarilyUnavailable = false
          data = {
            activeBind: lease.bind,
            personal: snapshot.personal,
            optionalDescriptions: snapshot.optionalDescriptions,
          }
          listener()
        }, () => {
          if (active !== lease || !current() || data || temporarilyUnavailable) return
          temporarilyUnavailable = true
          listener()
        })
        if (typeof close !== "function") throw new Error("Missing Personal Page unsubscribe")
        if (active === lease) lease.close = close
        else closeSource(close) // The source may have ended synchronously.
      } catch {
        if (active === lease) {
          retire(lease, true)
          listener()
        }
      }
      return () => retire(lease, false)
    },
  }
}

/**
 * Gate only the opted-in Page observer, not its verified authority or version
 * floor. Showing it starts a fresh local bind on the same scoped resource.
 * A terminal source still needs a genuinely new authority revision.
 */
export function visiblePersonalPageResource(resource: ReturnType<typeof personalPageResource>) {
  return {
    getSnapshot: () => typeof document !== "undefined" && document.visibilityState === "visible"
      ? resource.getSnapshot() : null,
    subscribe(listener: () => void) {
      if (typeof document === "undefined") return () => {}
      const page = document
      let live = true
      let activation: { close?: () => void } | null = null

      function deactivate() {
        const previous = activation
        // Fence reentrant/late callbacks before disposing the subscription.
        activation = null
        previous?.close?.()
      }

      function reconcile() {
        if (!live) return
        if (page.visibilityState !== "visible") {
          deactivate()
        } else if (!activation) {
          const lease: { close?: () => void } = {}
          activation = lease
          const close = resource.subscribe(() => {
            if (live && activation === lease && page.visibilityState === "visible") listener()
          })
          if (activation === lease) lease.close = close
          else close()
        }
      }

      function visibilityChanged() {
        reconcile()
        if (live) listener()
      }

      page.addEventListener("visibilitychange", visibilityChanged)
      reconcile()
      return () => {
        live = false
        page.removeEventListener("visibilitychange", visibilityChanged)
        deactivate()
      }
    },
  }
}
