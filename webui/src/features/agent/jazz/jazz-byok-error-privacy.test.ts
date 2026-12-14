import { afterEach, expect, it, vi } from "vitest"
import { agentLog, clearAgentLog, getAgentLog } from "../engine/debug"
import { isOverQuotaError } from "../engine/services/run"
import { emptyJazzModelSettings, resolveJazzModel } from "./jazz-model-config"


afterEach(() => {
  clearAgentLog()
  vi.unstubAllGlobals()
})


it.each([
  ["openai", "api.openai.com", false, 401],
  ["openrouter", "openrouter.ai", true, 429],
] as const)("retains status, not echoed provider details: %s", async (provider, host, streaming, status) => {
  const marker = "synthetic-" + crypto.randomUUID()
  const transport = vi.fn<typeof fetch>(async () => Response.json({
    error: { code: "synthetic", message: "test refusal: " + marker, detail: marker },
  }, { status, headers: { "retry-after": "0", "x-should-retry": "false" } }))
  vi.stubGlobal("fetch", transport)
  const model = "fixture-" + provider
  const settings = { ...emptyJazzModelSettings(), provider, models: { [provider]: model }, keys: { [provider]: marker } }
  const client = resolveJazzModel(settings)!
  const prompt = [{ role: "user" as const, content: "fixture" }]
  const run = streaming ? client.completeStream!(prompt, [])[Symbol.asyncIterator]().next() : client.complete(prompt, [])
  await expect(run).rejects.toMatchObject({ status })
  const error: unknown = await run.catch((e: unknown) => e)
  expect(isOverQuotaError(error)).toBe(status === 429)
  // The legacy submit flow reports the propagated exception a second time.
  agentLog.error("caller diagnostic", error)
  expect(transport).toHaveBeenCalledTimes(1)
  const [url, init] = transport.mock.calls[0]
  if (typeof url !== "string" || typeof init?.body !== "string") throw new Error("Missing BYOK request")
  expect(new URL(url).hostname).toBe(host)
  expect(new Headers(init.headers).get("authorization") === "Bearer " + marker).toBe(true)
  expect(JSON.parse(init.body).model).toBe(model)
  expect(init.body.includes(marker)).toBe(false)
  const logged = getAgentLog().filter(entry => entry.kind === "error")
  expect(logged).toHaveLength(2)
  for (const entry of logged) expect(entry.data).toMatchObject({ error: { status } })
  expect(JSON.stringify(logged).includes(marker)).toBe(false)
  expect(error).toBeInstanceOf(Error)
  expect((error as Error).message).toBe(`BYOK request failed (HTTP ${status})`)
})
