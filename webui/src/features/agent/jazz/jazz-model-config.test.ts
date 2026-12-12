import { beforeEach, describe, expect, it, vi } from "vitest"
import type { JazzChatScope } from "./jazz-chat-history"

const { resolveAgentLlm,managedClient } = vi.hoisted(() => ({ resolveAgentLlm: vi.fn(),managedClient:vi.fn() }))
vi.mock("../engine/services/local-llm", () => ({ resolveAgentLlm: (...args: unknown[]) => resolveAgentLlm(...args) }))
vi.mock("./jazz-managed-model",async original=>{
  const actual=await original<typeof import("./jazz-managed-model")>()
  return {...actual,createJazzManagedClient:managedClient}
})

import { emptyJazzModelSettings, jazzModelAvailable, jazzModelCredential, jazzModelStorageKey, loadJazzModelSettings, resolveJazzModel, saveJazzModelSettings, type JazzModelSettings } from "./jazz-model-config"

const scope = (subjectId: string, accountId: string, boardId = "board-a"): JazzChatScope => ({ subjectId, accountId, boardId })
const storage = () => {
  const values = new Map<string, string>()
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) },
  }
}

describe("Jazz account model settings", () => {
  beforeEach(() => {resolveAgentLlm.mockReset();managedClient.mockReset()})

  it("isolates subjects and accounts while sharing preferences across boards", () => {
    const store = storage()
    const settings = { ...emptyJazzModelSettings(), models: { openai: "gpt-test" } }
    saveJazzModelSettings(scope("s1", "a1"), settings, store)
    expect(loadJazzModelSettings(scope("s1", "a1", "board-b"), store)).toEqual(settings)
    expect(loadJazzModelSettings(scope("s2", "a1"), store)).toEqual(emptyJazzModelSettings())
    expect(loadJazzModelSettings(scope("s1", "a2"), store)).toEqual(emptyJazzModelSettings())
    expect(jazzModelStorageKey(scope("s1", "a1"))).not.toContain("board-a")
  })

  it("keeps each provider model and key while switching providers", () => {
    const store = storage()
    const settings: JazzModelSettings = { provider: "openrouter", rememberKey: true, visionEnabled:false,
      models: { openai: "gpt-x", openrouter: "router/model" }, keys: { openai: "k1", openrouter: "k2" } }
    saveJazzModelSettings(scope("s", "a"), settings, store)
    expect(loadJazzModelSettings(scope("s", "a"), store)).toEqual(settings)
    expect(jazzModelCredential(settings)).toEqual({ provider: "openrouter", model: "router/model", apiKey: "k2" })
  })

  it("does not mistake the form default for an explicit saved provider", () => {
    const store = storage()
    const owner = scope("subject", "account")
    const prefs = {
      models: { openai: "fixture-a", openrouter: "fixture-b" },
      keys: { openai: "fake-key-a", openrouter: "fake-key-b" }, rememberKey: true, visionEnabled: true,
    }
    const context = { scope: owner, capabilities: { auto: true, models: ["fixture-managed"] } }
    for (const provider of [undefined, "unknown", "managed", null, 7, "", "OpenAI", false]) {
      const raw = JSON.stringify({ ...prefs, provider })
      store.setItem(jazzModelStorageKey(owner), raw)
      const reloaded = loadJazzModelSettings(owner, store)
      expect(reloaded).toEqual(emptyJazzModelSettings())
      expect(jazzModelAvailable(reloaded, context.capabilities)).toBe(false)
      expect(resolveJazzModel(reloaded, context)).toBeNull()
      expect(store.getItem(jazzModelStorageKey(owner))).toBe(raw)
    }
    expect(resolveAgentLlm).not.toHaveBeenCalled()
    expect(managedClient).not.toHaveBeenCalled()

    // A valid managed route is independent of the dormant provider choice.
    store.setItem(jazzModelStorageKey(owner), JSON.stringify({ ...prefs, managedModel: "fixture-managed" }))
    const selected = loadJazzModelSettings(owner, store)
    expect(jazzModelAvailable(selected, context.capabilities)).toBe(true)
    expect(resolveJazzModel({ ...selected, managedModel: undefined }, context)).toBeNull()
    expect(resolveAgentLlm).not.toHaveBeenCalled()
  })

  it("stores no key without opt-in and forgets keys while preserving selection", () => {
    const store = storage()
    const prefs: JazzModelSettings = { provider: "openai", models: { openai: " gpt-x " }, keys: { openai: "secret" }, rememberKey: false, visionEnabled:false }
    saveJazzModelSettings(scope("s", "a"), prefs, store)
    expect([...store.values.values()][0]).not.toContain("secret")
    const remembered = { ...prefs, rememberKey: true }
    saveJazzModelSettings(scope("s", "a"), remembered, store)
    const forgotten = { ...remembered, keys: {}, rememberKey: false, visionEnabled:false }
    saveJazzModelSettings(scope("s", "a"), forgotten, store)
    expect(loadJazzModelSettings(scope("s", "a"), store)).toEqual(forgotten)
  })

  it("falls back for malformed JSON and invalid values", () => {
    const store = storage()
    store.values.set(jazzModelStorageKey(scope("s", "a")), "{")
    expect(loadJazzModelSettings(scope("s", "a"), store)).toEqual(emptyJazzModelSettings())
    store.values.set(jazzModelStorageKey(scope("s", "a")), JSON.stringify({ provider: "openai", models: { openai: "x".repeat(257) }, rememberKey: true, keys: { openai: "secret" } }))
    expect(loadJazzModelSettings(scope("s", "a"), store)).toEqual({ provider: "openai", models: {}, keys: { openai: "secret" }, rememberKey: true, visionEnabled:false })
  })

  it("does not reactivate remembered BYOK on a malformed managed selection after reload", () => {
    const store = storage()
    const owner = scope("subject", "account")
    const fallback: JazzModelSettings = {
      ...emptyJazzModelSettings(), models: { openai: "fixture-model" },
      keys: { openai: "fixture-key" }, rememberKey: true, visionEnabled: true,
    }
    const context = { scope: owner, capabilities: { auto: true, models: ["admitted"] } }
    resolveAgentLlm.mockReturnValue({ complete: vi.fn() })
    for (const managedModel of ["", "not a valid id", null, 3]) {
      const raw = JSON.stringify({ ...fallback, managedModel })
      store.setItem(jazzModelStorageKey(owner), raw)
      const reloaded = loadJazzModelSettings(scope("subject", "account", "board-b"), store)
      expect(jazzModelAvailable(reloaded, context.capabilities)).toBe(false)
      expect(resolveJazzModel(reloaded, context)).toBeNull()
      expect(reloaded.keys).toEqual({})
      expect(reloaded.visionEnabled).toBe(false)
      expect(store.getItem(jazzModelStorageKey(owner))).toBe(raw)
    }
    expect(resolveAgentLlm).not.toHaveBeenCalled()
    expect(managedClient).not.toHaveBeenCalled()
    // Valid legacy BYOK rows omit managedModel entirely.
    saveJazzModelSettings(owner, fallback, store)
    expect(jazzModelAvailable(loadJazzModelSettings(owner, store))).toBe(true)
  })

  it("requires per-account screenshot opt-in and does not persist image content",()=>{
    const store=storage()
    const first=scope("s","a")
    saveJazzModelSettings(first,{...emptyJazzModelSettings(),visionEnabled:true},store)
    expect(loadJazzModelSettings(first,store).visionEnabled).toBe(true)
    expect(loadJazzModelSettings(scope("s","other"),store).visionEnabled).toBe(false)
    expect([...store.values.values()][0]).not.toContain("data:image")
    store.values.set(jazzModelStorageKey(first),JSON.stringify({provider:"openai",rememberKey:false}))
    expect(loadJazzModelSettings(first,store).visionEnabled).toBe(false)
  })

  it("routes only a selected BYOK credential through the direct resolver", () => {
    const settings: JazzModelSettings = { provider: "openai", models: { openai: " gpt-x " }, keys: { openai: " secret " }, rememberKey: false, visionEnabled:false }
    const client = {}
    resolveAgentLlm.mockReturnValue(client)
    expect(resolveJazzModel(settings)).toBe(client)
    expect(resolveAgentLlm).toHaveBeenCalledWith({ provider: "openai", model: "gpt-x", apiKey: "secret" }, { signedIn: false })
    expect(resolveJazzModel({ ...settings, keys: {} })).toBeNull()
  })

  it("shares explicit managed selection across boards without storing catalog or keys by default",()=>{
    const store=storage(),settings={...emptyJazzModelSettings(),managedModel:"auto",keys:{openai:"not-remembered"}}
    saveJazzModelSettings(scope("s","a"),settings,store)
    expect(loadJazzModelSettings(scope("s","a","other-board"),store)).toEqual({...settings,keys:{}})
    expect(loadJazzModelSettings(scope("s","other"),store)).toEqual(emptyJazzModelSettings())
    expect([...store.values.values()][0]).not.toContain("not-remembered")
  })

  it("routes admitted auto and explicit selections, denies unavailable without BYOK fallback",()=>{
    const settings={...emptyJazzModelSettings(),models:{openai:"byok-model"},keys:{openai:"fixture-key"}}
    const context={scope:scope("s","a"),capabilities:{auto:true,models:["fixture-a","fixture-b"]},verify:async()=>{}}
    const client={complete:vi.fn()}
    managedClient.mockReturnValue(client)
    for(const managedModel of ["auto","fixture-b"]){
      const selected={...settings,managedModel}
      expect(jazzModelAvailable(selected,context.capabilities)).toBe(true)
      expect(resolveJazzModel(selected,context)).toBe(client)
      expect(managedClient).toHaveBeenLastCalledWith(managedModel,context)
      expect(jazzModelCredential(selected)).toBeNull()
      expect(resolveJazzModel(selected)).toBeNull()
    }
    const selected={...settings,managedModel:"not-admitted"}
    expect(jazzModelAvailable(selected,context.capabilities)).toBe(false)
    expect(resolveJazzModel(selected,context)).toBeNull()
    expect(resolveAgentLlm).not.toHaveBeenCalled()
    resolveAgentLlm.mockReturnValue(client)
    expect(jazzModelAvailable(settings,context.capabilities)).toBe(true)
    expect(resolveJazzModel(settings,context)).toBe(client)
    expect(resolveAgentLlm).toHaveBeenCalledWith({provider:"openai",model:"byok-model",apiKey:"fixture-key"},{signedIn:false})
  })
})
