import type { JazzPersonalPageRules, OptionalScheduleDescription } from "./jazz-personal-page"
import type { PrivatePageUiScope, VerifiedPersonalPageSource } from "./jazz-personal-page-source"

export type ConfirmedPersonalPageRead = Readonly<{
  snapshot: Readonly<{
    membershipEpoch: string
    version: number
    rules: JazzPersonalPageRules
  }>
  /** Trusted markers for this canonical Page's current shared projection. */
  optionalDescriptions: readonly OptionalScheduleDescription[]
}>

type WatchObserver = Readonly<{
  hint: (event: Readonly<{ version: number }>) => void
  /** Transport ended, not evidence that OAuth Disconnect committed. */
  end: () => void
}>

type ConfirmedPersonalPageReader = Readonly<{
  /** The caller admits and maps the verified ordinary read to this exact port. */
  read: (signal: AbortSignal) => Promise<ConfirmedPersonalPageRead | null>
}>

export type ConfirmedPersonalPageWatchPort = ConfirmedPersonalPageReader & Readonly<{
  /** Resolve with a disposer only once the verified addressed watch is attached. */
  watch: (signal: AbortSignal, observer: WatchObserver) => Promise<() => void>
}>

export type ConfirmedPersonalPagePollingPort = ConfirmedPersonalPageReader & Readonly<{
  /** First-party polling invalidates; it never supplies a snapshot or a version. */
  poll: (signal: AbortSignal, observer: Readonly<{
    invalidate: () => void
    end: () => void
  }>) => Promise<() => void>
}>

export type ConfirmedPersonalPageReadPort = ConfirmedPersonalPageWatchPort | ConfirmedPersonalPagePollingPort

const neutral = { personal: null, optionalDescriptions: [] } as const

function dispose(close: (() => void) | undefined) {
  try { close?.() } catch { /* Cleanup does not reopen a stopped subscription. */ }
}

/**
 * Read-only presentation adapter, not authority or transport. The caller owns
 * the verified canonical grant/Page/epoch and rotates authorityRevision on
 * changes. UI scope identifies the requested surface, never the canonical Page.
 */
export function createVerifiedPersonalPageReadSource({ authorityRevision, open }: Readonly<{
  authorityRevision: object
  open: (scope: PrivatePageUiScope) => ConfirmedPersonalPageReadPort | null
}>): VerifiedPersonalPageSource {
  return {
    authorityRevision,
    subscribe(scope, bind, publish) {
      const controller = new AbortController()
      let live = true
      let ready = false
      let dirty = false
      let reading = false
      let detach: (() => void) | undefined

      const close = () => {
        if (!live) return
        live = false
        const current = detach
        detach = undefined
        controller.abort()
        dispose(current)
      }
      const deliver = (snapshot: Parameters<typeof publish>[0]) => {
        try { publish(snapshot) } catch { close() }
      }
      const end = () => {
        if (!live) return
        close()
        deliver(null)
      }

      let port: ConfirmedPersonalPageReadPort | null
      try { port = open(scope) } catch { port = null }
      if (!port) {
        end()
        return close
      }
      const activePort = port

      async function reread() {
        if (!live || !ready || !dirty || reading) return
        reading = true
        try {
          while (live && dirty) {
            dirty = false
            let result: ConfirmedPersonalPageRead | null
            try { result = await activePort.read(controller.signal) }
            catch { result = null }
            if (!live) return
            deliver(result?.snapshot ? {
              personal: { bind, admitted: true, rules: result.snapshot.rules },
              optionalDescriptions: result.optionalDescriptions,
            } : neutral)
          }
        } finally { reading = false }
      }
      const invalidate = () => {
        if (!live) return
        dirty = true
        void reread()
      }

      void (async () => {
        let stop: () => void
        try {
          stop = "poll" in activePort
            ? await activePort.poll(controller.signal, { invalidate, end })
            : await activePort.watch(controller.signal, { hint: invalidate, end })
        } catch { end(); return }
        if (typeof stop !== "function") { end(); return }
        if (!live) { dispose(stop); return }
        detach = stop
        ready = true
        invalidate()
      })()
      return close
    },
  }
}
