import type { ToolConfirmDecision } from "../engine/types"


// Keep permission separate from the preferences object. A stale copy of
// fetch/preview settings must never write a previously revoked grant back.
const grantKey = (accountKey: string) => accountKey + ":web-search-trust:v1"
const revoked = new Set<string>()


/** Match the active turn to the account's current, explicitly selected engine. */
function selected(accountKey: string, engine: string | null): engine is string {
  if (!accountKey || !engine) return false
  const raw = localStorage.getItem(accountKey + ":web")
  if (!raw) return false
  const settings: unknown = JSON.parse(raw)
  return !!settings && typeof settings === "object" && "engine" in settings && settings.engine === engine
}


/** The key already includes both Jazz subject and account, never the board. */
export function hasJazzSearchTrust(accountKey: string, engine: string | null): boolean {
  try {
    return !revoked.has(accountKey) && selected(accountKey, engine) && localStorage.getItem(grantKey(accountKey)) === engine
  } catch {
    return false
  }
}


/** Never infer eligibility from a saved provider preference alone. */
function eligible(engine: string | null, admitted: readonly string[]): boolean {
  return typeof navigator !== "undefined" && navigator.onLine &&
    !!engine && (engine === "parallel" || admitted.includes(engine))
}


/** Only an explicit switch action can grant access. Revoke even when offline. */
export function setJazzSearchTrust(accountKey: string, engine: string | null, enabled: boolean, admitted: readonly string[] = []): boolean {
  if (!accountKey) return false
  try {
    if (enabled) {
      if (!eligible(engine, admitted) || !selected(accountKey, engine)) return false
      localStorage.setItem(grantKey(accountKey), engine)
    } else {
      revoked.add(accountKey)
      localStorage.removeItem(grantKey(accountKey))
    }
    revoked.delete(accountKey)
    return true
  } catch {
    // A failed revoke must still stop automatic approvals in this page.
    return false
  }
}


/** Check on every invocation, not just at turn creation. Never return an
 * "always" decision for a standing grant: the next call may be revoked. */
export function confirmJazzSearch(
  name: string, accountKey: string, engine: string | null, admitted: readonly string[],
  ask: () => Promise<ToolConfirmDecision>,
): Promise<ToolConfirmDecision> {
  if (name === "web_search" && eligible(engine, admitted) && hasJazzSearchTrust(accountKey, engine)) {
    return Promise.resolve("once")
  }
  return ask()
}
