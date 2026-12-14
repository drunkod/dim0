import { afterEach, expect, it, vi } from "vitest"
import { freshStore } from "@/test/canvas"
import { ScriptedLlm, toolTurn } from "@/test/llm"
import { runAgent } from "../engine/agent-loop"
import { createJazzServiceTurnContext } from "./jazz-service-turn-context"
import { createJazzWebTools, disabledJazzWebCapabilities, discoverJazzWebCapabilities } from "./jazz-web-services"

const url = "https://example.invalid/synthetic-source"
const settings = { engine: "tavily", fetchEnabled: true, previewEnabled: true }
const caps = { search: ["tavily" as const], fetch: true, preview: true }
const matrix = [
  { tool: "web_search", route: "search", args: { query: "fixture query" },
    wire: { query: "fixture query", engine: "tavily" },
    result: { answer: "", results: [{ url, title: "Test source" }] } },
  { tool: "fetch", route: "fetch", args: { url }, wire: { url },
    result: { url, title: "Test source", text: "Synthetic evidence" } },
  { tool: "preview_link", route: "preview", args: { url }, wire: { url },
    result: { url, title: "Test source", description: "Synthetic preview" } },
] as const

afterEach(() => { vi.restoreAllMocks() })

it.each(matrix)("$tool checks consent on each turn and does not retry quota failures", async row => {
  const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false)
  const verify = vi.fn(async () => {})
  const network = vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
    Response.json(row.result))
  expect(createJazzWebTools(caps, settings, verify)).toEqual([])
  online.mockReturnValue(true)
  expect(createJazzWebTools(disabledJazzWebCapabilities, settings, verify)).toEqual([])
  const verifyOrigin = vi.fn(async () => {})
  const origin = createJazzServiceTurnContext({
    accountId: "fixture-account", subjectId: "fixture-subject", boardId: "fixture-board",
  }, verifyOrigin)
  const tools = createJazzWebTools(caps, settings, verify, "fixture-account", origin)
  async function turn(decision: "deny" | "once") {
    const confirmTool = vi.fn(async () => decision)
    const llm = new ScriptedLlm([toolTurn(row.tool, row.args), { kind: "text", text: "Done" }])
    const events = []
    for await (const event of runAgent({ userMessage: "Synthetic web test", llm,
      tools, ctx: { store: freshStore("web"), confirmTool } })) events.push(event)
    expect(confirmTool).toHaveBeenCalledExactlyOnceWith({ name: row.tool, args: row.args })
    return events.filter(e => e.type === "tool_result").map(e => JSON.stringify(e.result)).join()
  }
  await turn("deny")
  expect(network).not.toHaveBeenCalled()
  expect(verify).not.toHaveBeenCalled()
  // The tool was available at discovery. Connectivity changes while authorizing this call.
  verify.mockImplementationOnce(async () => { online.mockReturnValue(false) })
  const disconnected = await turn("once")
  expect(network).not.toHaveBeenCalled()
  expect(disconnected).toContain("offline")
  online.mockReturnValue(true)
  // A fast reconnect can make onLine true again before either preflight resumes.
  for (const guard of [verify, verifyOrigin]) {
    guard.mockImplementationOnce(async () => {
      online.mockReturnValue(false)
      window.dispatchEvent(new Event("offline"))
      await Promise.resolve()
      online.mockReturnValue(true)
      window.dispatchEvent(new Event("online"))
    })
    expect(await turn("once")).toContain("offline")
    expect(network).not.toHaveBeenCalled()
  }
  expect(await turn("once")).toContain(url)
  expect(network).toHaveBeenCalledTimes(1)
  network.mockResolvedValueOnce(Response.json({ detail: "private diagnostic" }, { status: 429 }))
  const denied = await turn("once")
  expect(denied).toContain("429")
  expect(denied).not.toContain("private diagnostic")
  expect(network).toHaveBeenCalledTimes(2)
  for (const [path, req] of network.mock.calls) {
    expect(path).toBe("/patchboard-private/api/assistant-web/" + row.route)
    if (typeof req?.body !== "string") throw new Error("Expected a JSON request body")
    expect(JSON.parse(req.body)).toEqual(row.wire)
    expect(new Headers(req?.headers).get("X-Expected-Account-Id")).toBe("fixture-account")
  }
})

it("skips offline capability probes and rechecks the expected account on reconnect", async () => {
  const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false)
  const network = vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json(caps))
  const offline = await discoverJazzWebCapabilities("fixture-account")
  const local = await discoverJazzWebCapabilities("fixture-account", "local-subject")
  expect(network).not.toHaveBeenCalled()
  expect(offline).toEqual(disabledJazzWebCapabilities)
  expect(local).toEqual(disabledJazzWebCapabilities)
  online.mockReturnValue(true)
  expect(await discoverJazzWebCapabilities("fixture-account")).toMatchObject(caps)
  expect(network).toHaveBeenCalledTimes(1)
  expect(new Headers(network.mock.calls[0][1]?.headers).get("X-Expected-Account-Id")).toBe("fixture-account")
})
