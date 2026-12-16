import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { JazzTradingAttachment } from "./jazz-trading-attachment"
import { getJazzTradingSymbols, makeJazzTradingTool } from "./jazz-trading-tool"
import type { ToolContext } from "../engine/types"
import type { ToolCallStep } from "../types/stream"
import type { ChatMessage } from "../types/chat"
import { ChatRepo } from "../store/chat-repo"
import { InMemoryEngine } from "@/features/board/persist/local/in-memory-engine"
import { readAdoptionTranscript, adoptionTranscripts } from "@/features/board/persist/local/adoption-transcript"
import { jazzThreadMessagesFromWire, jazzThreadMessagesToWire } from "./jazz-assistant-thread-api"
import { withJazzToolResult } from "./jazz-chat-history"

vi.mock("@/api",()=>({apiFetch:vi.fn()}))
vi.mock("@/features/local-stores", () => ({ getLocalStores: vi.fn() }))
vi.mock("@/features/board/jazz/jazz-auth-client", () => ({ currentJazzIdentity: vi.fn() }))
vi.mock("recharts",()=>({
  ResponsiveContainer:()=>null, AreaChart:()=>null, Area:()=>null, Tooltip:()=>null,
  ReferenceLine:()=>null, XAxis:()=>null, YAxis:()=>null, CartesianGrid:()=>null,
}))
const step = (symbol:string, id=symbol):ToolCallStep => ({
  type:"tool_call",id,name:"display_stock_widget",thought:"",
  output:JSON.stringify({type:"display_stock_widget",symbol}),state:"completed",eventMessages:[],
})
describe("native Jazz trading attachment",()=>{
  afterEach(()=>{cleanup();vi.unstubAllEnvs();vi.unstubAllGlobals()})
  it("creates a validated descriptor without fetching quotes",async()=>{
    const fetcher=vi.fn()
    vi.stubGlobal("fetch",fetcher)
    const tool=makeJazzTradingTool()
    expect(await tool.run({symbol:" aapl "},{} as ToolContext)).toEqual({type:"display_stock_widget",symbol:"AAPL"})
    expect(await tool.run({symbol:"https://bad"},{} as ToolContext)).toHaveProperty("error")
    expect(fetcher).not.toHaveBeenCalled()
  })
  it("restores only successful matching descriptors and deduplicates symbols",()=>{
    expect(getJazzTradingSymbols([step("aapl"),step("AAPL","2"),step("MSFT"),
      {...step("TSLA"),state:"failed"},{...step("NVDA"),name:"write_note"},step("bad/path")])).toEqual(["AAPL","MSFT"])
  })
  it("preserves the original typed stock step and Jazz JSON step as equal collapsed attachments after adoption", async () => {
    vi.stubEnv("VITE_DIM0_JAZZ_CANVAS", "1")
    const fetcher = vi.fn<typeof fetch>(async () =>
      Response.json({ error: "Trading provider is not configured" }, { status: 503 }))
    vi.stubGlobal("fetch", fetcher)
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const threadId = "11111111-1111-4111-8111-111111111111"
    const scope = { boardId: "22222222-2222-4222-8222-222222222222", accountId: "owner", subjectId: "subject" }
    const message = (role: "user" | "assistant", index: number): ChatMessage => ({
      id: "local-100-" + index, role, content: { markdown: "Turn " + index }, chatUid: threadId, properties: {},
    })
    // vcmf/dim0 1bf00bae stores StockWidgetOutput as an object, not serialized JSON.
    const output = { type: "display_stock_widget", symbol: "AAPL" } as const
    const legacyStep: ToolCallStep = { ...step("AAPL", "legacy"), output }
    const legacy: ChatMessage = {
      ...message("assistant", 1), properties: { reasoning: { type: "reasoning", reasoning: [legacyStep] } },
    }
    const fresh = withJazzToolResult(message("assistant", 3), output.type, { symbol: output.symbol }, output)
    const engine = new InMemoryEngine()
    try {
      await new ChatRepo(engine).saveTranscript(threadId, scope.boardId, [
        message("user", 0), legacy, message("user", 2), fresh,
      ])
      const saved = await new ChatRepo(engine).getMessages(threadId)
      const capture = await engine.tx(["chats", "chat_messages"], tx => readAdoptionTranscript(tx, scope.boardId))
      const [transcript] = adoptionTranscripts(capture)
      const wire = jazzThreadMessagesToWire(saved, threadId)
      expect(transcript.messages).toEqual(wire)
      const reopened = JSON.parse(JSON.stringify(transcript.messages)) as typeof wire
      const restored = jazzThreadMessagesFromWire(reopened, scope, threadId)
      const oldSteps = restored[1].properties.reasoning!.reasoning
      const newSteps = restored[3].properties.reasoning!.reasoning
      expect(oldSteps[0]).toMatchObject({ output })
      expect(newSteps[0]).toMatchObject({ output: JSON.stringify(output) })
      expect(getJazzTradingSymbols([...oldSteps, ...newSteps])).toEqual(["AAPL"])
      render(<QueryClientProvider client={client}>
        <JazzTradingAttachment scope={scope} steps={oldSteps} />
        <JazzTradingAttachment scope={scope} steps={newSteps} />
      </QueryClientProvider>)
      const buttons = screen.getAllByRole("button", { name: "Trading attachment · AAPL", expanded: false })
      expect(buttons).toHaveLength(2)
      expect(fetcher).not.toHaveBeenCalled()
      fireEvent.click(buttons[0])
      expect((await screen.findByRole("alert")).textContent).toContain("Trading provider is not configured")
      expect(fetcher).toHaveBeenCalledTimes(1)
      expect(fetcher).toHaveBeenCalledWith("/patchboard-private/api/finance/trading?symbol=AAPL&range=1d", {
        credentials: "include", cache: "no-store",
      })
      expect(buttons[1].getAttribute("aria-expanded")).toBe("false")
    } finally {
      client.clear()
      engine.close()
    }
  })
  it("opens on user action, changes symbols and shows unavailable quotes",async()=>{
    vi.stubEnv("VITE_DIM0_JAZZ_CANVAS","1")
    const requests:string[]=[]
    const fetcher=vi.fn(async(input:string)=>{
      const url=new URL(input,"https://fixture.invalid")
      expect(url.pathname).toBe("/patchboard-private/api/finance/trading")
      const symbol=url.searchParams.get("symbol"),range=url.searchParams.get("range")
      requests.push(symbol+":"+range)
      if(symbol==="MSFT"&&range==="5d")return new Response(JSON.stringify({error:"Trading provider is not configured"}),{status:503})
      const price=symbol==="AAPL"?101.11:202.22
      return new Response(JSON.stringify({trading_data:{points:[{t:1700000000,v:price}],
        snapshot:{ticker:symbol,currency:"USD",price,change:1,change_pct:1,prev_close:price-1,as_of:"2023-11-14T22:13:20.000Z"}}}))
    })
    vi.stubGlobal("fetch",fetcher)
    const client=new QueryClient({defaultOptions:{queries:{retry:false}}})
    try{
      render(<QueryClientProvider client={client}><JazzTradingAttachment scope={{subjectId:"subject",accountId:"owner"}} steps={[step("AAPL"),step("MSFT")]} /></QueryClientProvider>)
      expect(fetcher).not.toHaveBeenCalled()
      fireEvent.click(screen.getByRole("button",{name:/Trading attachment/}))
      await waitFor(()=>expect(screen.getAllByText(/101\.11/).length).toBeGreaterThan(0))
      fireEvent.click(screen.getByRole("button",{name:"MSFT"}))
      await waitFor(()=>expect(screen.getAllByText(/202\.22/).length).toBeGreaterThan(0))
      expect(screen.queryAllByText(/101\.11/)).toHaveLength(0)
      fireEvent.click(screen.getByRole("button",{name:"5D"}))
      expect((await screen.findByRole("alert")).textContent).toContain("Trading provider is not configured")
      expect(screen.queryAllByText(/202\.22/)).toHaveLength(0)
      expect(requests).toEqual(["AAPL:1d","MSFT:1d","MSFT:5d"])
    }finally{client.clear()}
  })
})
