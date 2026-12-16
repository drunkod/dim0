import { useCallback, useEffect, useRef, useState } from "react"
import type { JazzChatScope } from "./jazz-chat-history"
import { jazzModelStorageKey, loadJazzModelSettings, saveJazzModelSettings, type JazzModelSettings } from "./jazz-model-config"


type ModelStorageSnapshot = {
  raw: string | null | undefined
  storedRemembered: boolean
  settings: JazzModelSettings
}


/** Read just this account's storage, distinguishing blocked storage from deletion. */
function readModelStorage(key: string): string | null | undefined {
  try { return localStorage.getItem(key) }
  catch { return undefined }
}


/** Keep the mounted global chat in sync without persisting another tab's changes. */
export function useJazzGlobalModelSettings(scope: JazzChatScope) {
  const accountKey = jazzModelStorageKey(scope)
  const [initial] = useState<ModelStorageSnapshot>(() => {
    const raw = readModelStorage(accountKey)
    const stored = loadJazzModelSettings(scope, { getItem: () => raw ?? null })
    return { raw, storedRemembered: stored.rememberKey, settings: stored }
  })
  const latest = useRef(initial)
  const [settings, setSettings] = useState(initial.settings)

  const currentSettings = useCallback(() => {
    const previous = latest.current
    const raw = readModelStorage(accountKey)
    // An unreadable record is not proof that its remembered credential remains current.
    if (raw === undefined) return previous.settings.rememberKey ? { ...previous.settings, keys: {} } : previous.settings
    if (raw === previous.raw) return previous.settings

    const stored = loadJazzModelSettings(scope, { getItem: () => raw })
    // A user-entered memory-only credential belongs to its tab's model route.
    // Do not silently replace it or bind it to another tab's chosen model.
    const keepLocal = !previous.settings.rememberKey && Object.values(previous.settings.keys).some(key => key.trim())
    const next = keepLocal ? previous.settings : stored
    latest.current = { raw, storedRemembered: stored.rememberKey, settings: next }
    if (next !== previous.settings) setSettings(next)
    return next
  }, [accountKey, scope])

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== accountKey && event.key !== null) return
      try { if (event.storageArea && event.storageArea !== localStorage) return }
      catch { return }
      currentSettings()
    }
    window.addEventListener("storage", onStorage)
    currentSettings()
    return () => window.removeEventListener("storage", onStorage)
  }, [accountKey, currentSettings])

  const updateSettings = (
    update: (current: JazzModelSettings) => JazzModelSettings,
    intent: "preference" | "remember" | "forget" = "preference",
  ) => {
    // Storage events are queued. A click in this tab must not re-save a key
    // removed by another tab before the event is delivered.
    const next = update(currentSettings())
    let { raw, storedRemembered } = latest.current
    // A memory-only tab's preferences must not erase a sibling's remembered
    // settings. Only an explicit Remember / Forget can change that record.
    if (!(intent === "preference" && storedRemembered && !next.rememberKey)) {
      saveJazzModelSettings(scope, next, {
        setItem: (key, value) => {
          localStorage.setItem(key, value)
          raw = value
          storedRemembered = next.rememberKey
        },
      })
    }
    latest.current = { raw, storedRemembered, settings: next }
    setSettings(next)
  }

  return { settings, currentSettings, updateSettings }
}
