/** Local auth owner lifecycle, independent of offline identity/cache events. */
let revision: object | null = {}
let operation: object | null = null
const observers = new Set<() => void>()

const publish = (next: object | null) => {
  revision = next
  for (const listener of observers) {
    try { listener() } catch { /* An observer cannot interrupt authentication. */ }
  }
}

export const readJazzPageSessionRevision = () => revision

export function subscribeJazzPageSession(listener: () => void) {
  observers.add(listener)
  return () => { observers.delete(listener) }
}

/** Suspend synchronously, before a local ceremony can change the session. */
export function beginJazzPageSessionChange(): object {
  const started = {}
  operation = started
  publish(null)
  return started
}

/** Settle an unsuccessful/cancelled operation while keeping the Page neutral. */
export function abandonJazzPageSessionChange(started: object) {
  if (operation === started) operation = null
}

/** Only the newest ceremony with a freshly verified signed-in session may resume. */
export function confirmJazzPageSessionChange(started: object) {
  if (operation !== started) return
  operation = null
  publish({})
}
