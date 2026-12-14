import test from "node:test"
import assert from "node:assert/strict"
import { confirmJazzSearch, hasJazzSearchTrust, setJazzSearchTrust } from "../src/features/agent/jazz/jazz-search-trust.ts"

// Node 22.18+ strips the module's type-only import. No provider, DOM or server.
test("search trust is opt-in, per-account, provider-specific and rechecked for every call", async t => {
  const grant = "sashai:jazz-model:v1:subject:account"
  const other = "sashai:jazz-model:v1:subject:other"
  const values = new Map()
  const web = engine => JSON.stringify({ engine, fetchEnabled: true, previewEnabled: true })
  values.set(grant + ":web", web("tavily"))
  values.set(other + ":web", web("tavily"))
  values.set("dim0.tool_trust", JSON.stringify({ web_search: true }))
  const device = { onLine: true }
  let readOnly = false
  const storage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => {
      if (readOnly) throw Error("Storage unavailable")
      values.delete(key)
    },
  }
  for (const [name, value] of [["navigator", device], ["localStorage", storage]]) {
    const old = Object.getOwnPropertyDescriptor(globalThis, name)
    Object.defineProperty(globalThis, name, { configurable: true, value })
    t.after(() => old ? Object.defineProperty(globalThis, name, old) : Reflect.deleteProperty(globalThis, name))
  }
  const prompts = []
  const ask = (tool = "web_search", key = grant, engine = "tavily", engines = ["tavily"]) =>
    confirmJazzSearch(tool, key, engine, engines, async () => {
      prompts.push(tool)
      return "deny"
    })
  assert.equal(await ask(), "deny")
  assert.equal(setJazzSearchTrust(grant, "tavily", true, []), false)
  assert.equal(setJazzSearchTrust(grant, "exa", true, ["exa"]), false)
  assert.equal(setJazzSearchTrust(grant, "tavily", true, ["tavily"]), true)
  assert.equal(await ask(), "once")
  assert.equal(await ask(), "once")
  assert.deepEqual(prompts, ["web_search"])
  assert.equal(await ask("web_search", other), "deny")
  for (const tool of ["fetch", "preview_link", "code_interpreter", "create_note"]) {
    assert.equal(await ask(tool), "deny")
  }
  assert.equal(await ask("web_search", grant, "tavily", []), "deny")
  device.onLine = false
  assert.equal(await ask(), "deny")
  assert.equal(setJazzSearchTrust(grant, "tavily", false), true)
  device.onLine = true
  assert.equal(await ask(), "deny")
  assert.equal(setJazzSearchTrust(grant, "tavily", true, ["tavily"]), true)
  values.set(grant + ":web", web("parallel"))
  assert.equal(await ask(), "deny")
  assert.equal(await ask("web_search", grant, "parallel", []), "deny")
  assert.equal(setJazzSearchTrust(grant, "parallel", true), true)
  assert.equal(await ask("web_search", grant, "parallel", []), "once")
  readOnly = true
  assert.equal(setJazzSearchTrust(grant, "parallel", false), false)
  assert.equal(await ask("web_search", grant, "parallel", []), "deny")
  assert.equal(hasJazzSearchTrust(grant, "parallel"), false)
  assert.equal(values.get(other + ":web"), web("tavily"))
})
