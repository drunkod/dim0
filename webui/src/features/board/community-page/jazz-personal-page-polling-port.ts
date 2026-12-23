import type { ConfirmedPersonalPagePollingPort, ConfirmedPersonalPageRead } from "./jazz-personal-page-read-source"

const POLL_DELAY_MS = 2_000

type Schedule = (run: () => void, delayMs: number) => () => void

const browserSchedule: Schedule = (run, delayMs) => {
  const timer = setTimeout(run, delayMs)
  return () => clearTimeout(timer)
}

/**
 * Create a fresh port per verified account/board/canonical Page/lifetime/epoch
 * binding. The injected read already belongs to that binding and performs its
 * first-party same-origin GET and snapshot confirmation. No URL or credential
 * is accepted here. The consumer owns the initial GET and keeps a stable
 * binding identity. Do not start a parallel server Watch.
 */
export function createConfirmedPersonalPagePollingPort({
  read: readConfirmed,
  schedule = browserSchedule,
}: Readonly<{
  read: ConfirmedPersonalPagePollingPort["read"]
  /** Asynchronously run once and return a cancellation callback. */
  schedule?: Schedule
}>): ConfirmedPersonalPagePollingPort {
  const controller = new AbortController()
  let owner: AbortSignal | undefined
  let observer: Parameters<ConfirmedPersonalPagePollingPort["poll"]>[1] | undefined
  let cancelTimer: (() => void) | undefined
  let reading = false
  let started = false
  let closed = false

  const close = () => {
    if (closed) return
    closed = true
    owner?.removeEventListener("abort", close)
    owner = undefined
    observer = undefined
    const cancel = cancelTimer
    cancelTimer = undefined
    controller.abort()
    cancel?.()
  }
  const end = () => {
    const current = observer
    close()
    current?.end()
  }

  return {
    async poll(signal, next) {
      // A port is single-use; a verified rebind must create a new port.
      if (started || signal.aborted) throw new Error("Personal Page polling lease is unavailable")
      started = true
      owner = signal
      observer = next
      signal.addEventListener("abort", close, { once: true })
      return close
    },
    async read(signal) {
      if (!started || closed || signal !== owner || reading) return null
      reading = true
      const cancel = cancelTimer
      cancelTimer = undefined
      let result: ConfirmedPersonalPageRead | null = null
      try {
        cancel?.()
        if (!closed) result = await readConfirmed(controller.signal)
      } catch (error) {
        if (!closed) throw error
      } finally {
        reading = false
        if (!closed) {
          // Schedule only after a settled request. Slow GETs never pile up.
          let valid = true
          try {
            const stop = schedule(() => {
              if (!valid || closed) return
              valid = false
              cancelTimer = undefined
              try { observer?.invalidate() } catch { end() }
            }, POLL_DELAY_MS)
            cancelTimer = () => { valid = false; stop() }
          } catch { end() }
        }
      }
      return closed ? null : result
    },
  }
}
