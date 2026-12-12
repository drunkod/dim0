import type { ByokConfig, ByokProvider } from "../engine/byok-client"
import { resolveAgentLlm } from "../engine/services/local-llm"
import type { JazzChatScope } from "./jazz-chat-history"
import {createJazzManagedClient,disabledJazzManagedModels,isJazzManagedModelId,jazzManagedModelAvailable,type JazzManagedModelCapabilities,type JazzManagedModelContext} from "./jazz-managed-model"


export type JazzModelPreferences = {
  provider: ByokProvider
  models: Partial<Record<ByokProvider, string>>
  rememberKey: boolean
  visionEnabled: boolean
  /** Explicit account-local selection; absent means the existing BYOK path. */
  managedModel?: string
}

export type JazzModelSettings = JazzModelPreferences & {
  keys: Partial<Record<ByokProvider, string>>
}


/** Return clean defaults for a Jazz account's model settings. */
export const emptyJazzModelSettings = (): JazzModelSettings => ({ provider: "openai", models: {}, keys: {}, rememberKey: false, visionEnabled: false })


/** Build the account-only storage key, independent of board identity. */
export const jazzModelStorageKey = (scope: Pick<JazzChatScope, "subjectId" | "accountId">): string =>
  `sashai:jazz-model:v1:${[scope.subjectId, scope.accountId].map(encodeURIComponent).join(":")}`


/** Load validated model settings, falling back safely when storage is invalid. */
export function loadJazzModelSettings(scope: Pick<JazzChatScope, "subjectId" | "accountId">, storage: Pick<Storage, "getItem"> = localStorage): JazzModelSettings {
  try {
    const raw = storage.getItem(jazzModelStorageKey(scope))
    if (!raw) return emptyJazzModelSettings()
    const value: unknown = JSON.parse(raw)
    if (!value || typeof value !== "object") return emptyJazzModelSettings()
    const source = value as Record<string, unknown>
    // Only an absent selection means BYOK. A damaged managed route must
    // not silently reactivate a remembered personal key or screenshot opt-in.
    const managedModel = source.managedModel
    if (managedModel !== undefined && !isJazzManagedModelId(managedModel)) return emptyJazzModelSettings()
    const provider: ByokProvider = source.provider === "openrouter" ? "openrouter" : "openai"
    const models: JazzModelSettings["models"] = {}
    // The form defaults to OpenAI, but an absent or unknown provider is
    // not permission to restore that route, its keys or screenshot consent.
    const providerSelected = source.provider === provider
    if (providerSelected && source.models && typeof source.models === "object") {
      const entries = source.models as Record<string, unknown>
      for (const candidate of ["openai", "openrouter"] as const) {
        if (typeof entries[candidate] === "string" && entries[candidate].length <= 256) models[candidate] = entries[candidate]
      }
    }
    const rememberKey = providerSelected && source.rememberKey === true
    const visionEnabled = providerSelected && source.visionEnabled === true
    const keys: JazzModelSettings["keys"] = {}
    if (rememberKey && source.keys && typeof source.keys === "object") {
      const entries = source.keys as Record<string, unknown>
      for (const candidate of ["openai", "openrouter"] as const) {
        if (typeof entries[candidate] === "string" && entries[candidate].length <= 4096) keys[candidate] = entries[candidate]
      }
    }
    return { provider, models, keys, rememberKey, visionEnabled, ...(managedModel?{managedModel}:{}) }
  } catch {
    return emptyJazzModelSettings()
  }
}


/** Persist preferences and include provider keys only after explicit opt-in. */
export function saveJazzModelSettings(scope: Pick<JazzChatScope, "subjectId" | "accountId">, settings: JazzModelSettings, storage: Pick<Storage, "setItem"> = localStorage): void {
  try {
    storage.setItem(jazzModelStorageKey(scope), JSON.stringify({
      provider: settings.provider,
      models: settings.models,
      rememberKey: settings.rememberKey,
      visionEnabled: settings.visionEnabled,
      ...(isJazzManagedModelId(settings.managedModel)?{managedModel:settings.managedModel}:{}),
      ...(settings.rememberKey ? { keys: settings.keys } : {}),
    }))
  } catch {
    // Storage is optional; the current component state remains usable.
  }
}


/** Create a BYOK credential only when the selected model and key are present. */
export const jazzModelCredential = (settings: JazzModelSettings): ByokConfig | null => {
  if(settings.managedModel!==undefined)return null
  const model = settings.models[settings.provider]?.trim()
  const apiKey = settings.keys[settings.provider]?.trim()
  return model && apiKey ? { provider: settings.provider, model, apiKey } : null
}


/** Readiness and dispatch share exactly the same routing decision. A selected
 * but unavailable managed model never silently falls back to a saved BYOK key. */
export function jazzModelAvailable(settings:JazzModelSettings,caps:JazzManagedModelCapabilities=disabledJazzManagedModels){
  return settings.managedModel!==undefined?jazzManagedModelAvailable(settings.managedModel,caps):!!jazzModelCredential(settings)
}

/** The legacy resolver is still used for BYOK, never for a Jazz managed session. */
export const resolveJazzModel = (settings: JazzModelSettings,context?:JazzManagedModelContext) => {
  if(settings.managedModel!==undefined)return context&&jazzModelAvailable(settings,context.capabilities)
    ?createJazzManagedClient(settings.managedModel,context):null
  const credential = jazzModelCredential(settings)
  return credential ? resolveAgentLlm(credential, { signedIn: false }) : null
}
