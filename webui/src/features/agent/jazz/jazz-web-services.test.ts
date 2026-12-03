import { runAgent } from "../engine/agent-loop"
import { freshStore } from "@/test/canvas"
import { ScriptedLlm, toolTurn } from "@/test/llm"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { createJazzWebTools, disabledJazzWebCapabilities, type JazzWebCapabilities } from "./jazz-web-services"

const caps: JazzWebCapabilities = { search: ["tavily"], fetch: true, preview: false }
const context = { confirmTool: async () => "once" as const } as never

describe("Jazz web services", () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    Object.defineProperty(navigator, "onLine", { configurable: true, value: true })
  })

  it("creates configured search and fetch tools, verifying before same-origin requests", async () => {
    const verify = vi.fn(async () => {})
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ answer: "", results: [{ url: "https://example.com", title: "Example", content: "text" }] })))
    const tools = createJazzWebTools(caps, { engine: "tavily", fetchEnabled: true }, verify)
    expect(tools.map((tool) => tool.name)).toEqual(["web_search", "fetch"])
    const search = tools[0]
    await search.run({ query: "q" }, context)
    expect(verify).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith("/patchboard-private/api/assistant-web/search", expect.objectContaining({ credentials: "include", cache: "no-store" }))
    expect(JSON.stringify(fetchMock.mock.calls)).not.toContain("provider-key")
  })

  it("returns no tools without selected settings or capabilities", () => {
    expect(createJazzWebTools(disabledJazzWebCapabilities, { engine: null, fetchEnabled: false }, async () => {})).toEqual([])
    expect(createJazzWebTools(disabledJazzWebCapabilities, { engine: "tavily", fetchEnabled: true }, async () => {})).toEqual([])
  })

  it("returns no tools while offline and supports keyless Parallel directly", async () => {
    Object.defineProperty(navigator, "onLine", { configurable: true, value: false })
    expect(createJazzWebTools(caps, { engine: "parallel", fetchEnabled: false }, async () => {})).toEqual([])
    Object.defineProperty(navigator, "onLine", { configurable: true, value: true })
    const tools = createJazzWebTools(caps, { engine: "parallel", fetchEnabled: false }, async () => {})
    expect(tools.map((tool) => tool.name)).toEqual(["web_search"])
  })

  it("refuses a runAgent web tool without the existing confirmation gate", async () => {
    const verify = vi.fn(async () => {})
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}"))
    const tool = createJazzWebTools(caps, { engine: "tavily", fetchEnabled: false }, verify)[0]
    const result = await tool.run({ query: "q" }, {} as never)
    expect(result).toHaveProperty("error")
    expect(verify).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })
  it("declines search through the real agent loop before the provider is contacted",async()=>{
    const verify=vi.fn(async()=>{})
    const provider=vi.spyOn(globalThis,"fetch").mockResolvedValue(new Response("{}"))
    const confirm=vi.fn(async()=>"deny" as const)
    const tools=createJazzWebTools(caps,{engine:"tavily",fetchEnabled:false},verify)
    const llm=new ScriptedLlm([toolTurn("web_search",{query:"fixture query"}),{kind:"text",text:"Declined."}])
    const events=[]
    for await(const event of runAgent({userMessage:"Search",llm,tools,ctx:{store:freshStore("web"),confirmTool:confirm}}))events.push(event)
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(provider).not.toHaveBeenCalled()
    expect(verify).not.toHaveBeenCalled()
    expect(events.some(event=>event.type==="assistant_text"&&event.text==="Declined.")).toBe(true)
  })

  it("only exposes previews when explicitly enabled and configured",()=>{
    const enabled={engine:null,fetchEnabled:false,previewEnabled:true}
    expect(createJazzWebTools(caps,enabled,async()=>{})).toEqual([])
    expect(createJazzWebTools({...caps,preview:true},{engine:null,fetchEnabled:false},async()=>{})).toEqual([])
    expect(createJazzWebTools({...caps,preview:true},enabled,async()=>{}).map(tool=>tool.name)).toEqual(["preview_link"])
  })
  it("declines URL preview before network access and approves exactly the selected URL",async()=>{
    const verify=vi.fn(async()=>{})
    const url="https://example.com/a"
    const result={url,title:"Fixture title",description:"Preview"}
    const provider=vi.spyOn(globalThis,"fetch").mockImplementation(async()=>new Response(JSON.stringify(result)))
    const tools=createJazzWebTools({...caps,preview:true},{engine:null,fetchEnabled:false,previewEnabled:true},verify)
    expect(await tools[0].run({url},{} as never)).toHaveProperty("error")
    const run=async(decision:"deny"|"once")=>{
      const confirm=vi.fn(async()=>decision)
      const llm=new ScriptedLlm([toolTurn("preview_link",{url}),{kind:"text",text:"Done"}])
      const events=[]
      for await(const event of runAgent({userMessage:"Preview",llm,tools,ctx:{store:freshStore("web"),confirmTool:confirm}}))events.push(event)
      expect(confirm).toHaveBeenCalledWith({name:"preview_link",args:{url}})
      return events
    }
    await run("deny")
    expect(provider).not.toHaveBeenCalled();expect(verify).not.toHaveBeenCalled()
    const events=await run("once")
    expect(provider).toHaveBeenCalledTimes(1);expect(verify).toHaveBeenCalledTimes(1)
    expect(provider).toHaveBeenCalledWith("/patchboard-private/api/assistant-web/preview",expect.objectContaining({body:JSON.stringify({url}),credentials:"include"}))
    expect(events.some(event=>event.type==="tool_result"&&JSON.stringify(event.result)===JSON.stringify(result))).toBe(true)
  })
})
