import * as threadJournal from "./jazz-thread-command-journal"
import {act} from "react"
import {cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react"
import {afterEach,describe,expect,it,vi} from "vitest"
import {JazzBoardAssistant} from "./jazz-board-assistant"
import {clearAccountLocale} from "@/i18n"
import {useBoardAppStore} from "@/features/board/harness/store/board-app-store"
import {resolveJazzModel,jazzModelStorageKey} from "./jazz-model-config"
import {discoverJazzCodeCapabilities} from "./jazz-code-services"
import {useToolConfirm} from "../engine/tool-confirm-store"
import {discoverJazzWebCapabilities} from "./jazz-web-services"
import {createLocalStores,getLocalStores} from "@/features/local-stores"
import {IndexedDbEngine} from "@/features/board/persist/local/indexeddb-engine"
import {IDBFactory} from "fake-indexeddb"
import {jazzChatKey,jazzMessage} from "./jazz-chat-history"
import {listPendingJazzCommands,type JazzThreadCommand} from "./jazz-thread-command-journal"
import type {ChatMessage} from "../types/chat"
import type {LlmTurn} from "../engine/types"
import {type StorageEngine} from "@/features/board/persist/local/engine"

const fixtures=vi.hoisted(()=>({
  identity:{id:"123e4567-e89b-42d3-a456-426614174001",accountId:"123e4567-e89b-42d3-a456-426614174002",name:"Fixture"},
  boardId:"123e4567-e89b-42d3-a456-426614174003",model:{provider:"openai",models:{openai:"fixture-model"},keys:{openai:"fixture-key"},rememberKey:false,visionEnabled:false},
  store:{subscribe:()=>()=>{},getSelection:()=>[],getAllNodes:()=>[]},
  caps:{auto:false,models:[]},navigate:vi.fn(),routeSuffix:"",
}))
vi.mock("@/features/board/harness/store/board-app-store",async()=>{
  const {create}=await import("zustand")
  const useBoardAppStore=create<{
    boardId:string;boardRole:string;canEdit:boolean;chatSheetOpen:boolean;activeNodeSurface:null;rootId:null;
    setChatSheetOpen:(open:boolean)=>void;setChromeDialog:()=>void
  }>(set=>({boardId:fixtures.boardId,boardRole:"owner",canEdit:true,chatSheetOpen:false,activeNodeSurface:null,rootId:null,
    setChatSheetOpen:open=>set({chatSheetOpen:open}),setChromeDialog:()=>{}}))
  return {useBoardAppStore}
})
vi.mock("@/features/board/harness/canvas-store-ref",()=>({getCanvasStoreRef:()=>fixtures.store}))
vi.mock("@/features/board/jazz/jazz-auth-client",()=>({currentJazzIdentity:vi.fn(async()=>fixtures.identity)}))
vi.mock("@tanstack/react-router",async orig=>({...await orig<typeof import("@tanstack/react-router")>(),useNavigate:()=>fixtures.navigate,useRouterState:({select}:{select:(state:{location:{pathname:string;searchStr:string}})=>unknown})=>select({location:{pathname:"/boards/"+fixtures.boardId+fixtures.routeSuffix,searchStr:""}})}))
vi.mock("@/features/local-stores",async orig=>({...await orig<typeof import("@/features/local-stores")>(),getLocalStores:vi.fn()}))
vi.mock("./jazz-model-config",async orig=>({...await orig<typeof import("./jazz-model-config")>(),loadJazzModelSettings:()=>fixtures.model,resolveJazzModel:vi.fn(()=>null)}))
vi.mock("./use-jazz-managed-models",()=>({useJazzManagedModels:()=>fixtures.caps}))
vi.mock("./use-jazz-managed-turn-recovery",()=>({useJazzManagedTurnRecovery:()=>""}))
vi.mock("./typed-data-tools",async orig=>({...await orig<typeof import("./typed-data-tools")>(),discoverTypedData:vi.fn(async()=>({}))}))
vi.mock("./jazz-web-services",async orig=>({...await orig<typeof import("./jazz-web-services")>(),discoverJazzWebCapabilities:vi.fn(async()=>({search:[],fetch:false,preview:false}))}))
vi.mock("./jazz-code-services",async orig=>({...await orig<typeof import("./jazz-code-services")>(),discoverJazzCodeCapabilities:vi.fn(async()=>({managed:false,byok:false}))}))
vi.mock("./jazz-selection-actions",()=>({registerJazzSelectionRunner:()=>()=>{},runJazzSelectionAction:vi.fn()}))
vi.mock("@/components/markdown/markdown-view",()=>({MarkdownView:({content}:{content:string})=><span>{content}</span>}))
vi.mock("@/features/board/components/flow/copilot-sheet",()=>({CopilotSheetFrame:({open,children}:{open:boolean;children:React.ReactNode})=>open?<div>{children}</div>:null}))
vi.mock("../components/chat/user-message",()=>({UserMessage:()=>null}))
vi.mock("../components/chat/memory-button",()=>({MemoryButton:()=>null}))
vi.mock("../components/chat/input-settings/message-board-context",()=>({MessageBoardContextChoiceMenu:()=>null}))
vi.mock("../components/chat/actions/copy-answer",()=>({CopyAnswer:()=>null}))
vi.mock("./jazz-trading-attachment",()=>({JazzTradingAttachment:()=>null}))
vi.mock("@/features/board/jazz/jazz-board-title",()=>({maybeAutoLabelJazzBoard:vi.fn()}))
vi.mock("@/features/board/jazz/jazz-canvas-api",async orig=>({...await orig<typeof import("@/features/board/jazz/jazz-canvas-api")>(),
  describeJazzBoard:vi.fn(async()=>({board_id:fixtures.boardId,title:"Fixture board"})),
  loadJazzCanvas:vi.fn(async()=>({board_id:fixtures.boardId,role:"owner",entities:[]}))}))
vi.mock("./jazz-memory",async orig=>({...await orig<typeof import("./jazz-memory")>(),buildJazzMemoryBlock:vi.fn(async()=>"")}))

const ask=()=>screen.getByRole<HTMLTextAreaElement>("textbox",{name:"Ask this board"})
const send=()=>screen.getByRole<HTMLButtonElement>("button",{name:/^Send$/})
const openDrawer=()=>act(()=>useBoardAppStore.getState().setChatSheetOpen(true))
const ready=()=>waitFor(()=>expect(ask().disabled).toBe(false))

type WireThread={threadId:string;scopeKey:string;label:string;version:number;nextOrder:number;createdAtEpochMs:number;updatedAtEpochMs:number;deleted:boolean}
const scope={subjectId:fixtures.identity.id,accountId:fixtures.identity.accountId,boardId:fixtures.boardId}
const legacyKey=jazzChatKey(scope)
const sentinel="Historical local-only transcript"
const question="New canonical question",answer="New canonical answer"
let engine:StorageEngine
const complete=vi.fn(async():Promise<LlmTurn>=>({kind:"text",text:answer}))
const inspectLegacy=async()=>({chat:await engine.get("chats",legacyKey),messages:await engine.list("chat_messages",{range:{lower:[legacyKey,""],upper:[legacyKey,"\uffff"]}})})
async function prepare(){
  vi.clearAllMocks();clearAccountLocale();vi.stubEnv("VITE_SASHAI_MCP_OBSERVE","0")
  useBoardAppStore.getState().setChatSheetOpen(false)
  globalThis.indexedDB=new IDBFactory()
  engine=await IndexedDbEngine.open()
  const stores=createLocalStores(engine)
  vi.mocked(getLocalStores).mockResolvedValue(stores)
  vi.mocked(resolveJazzModel).mockReturnValue({complete})
  await stores.chats.saveTranscript(legacyKey,legacyKey,[jazzMessage(scope,"user",sentinel),jazzMessage(scope,"assistant",sentinel+" answer")],"Legacy fixture",1234)
  return inspectLegacy()
}
function transport(){
  const records=new Map<string,{thread:WireThread;messages:ChatMessage[]}>()
  const receipts=new Map<string,{thread:WireThread;body:string}>()
  const creates:string[]=[],mutations:string[]=[]
  let refuseCreate=false,loseCreate=false
  const fetcher=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
    const url=new URL(typeof input==="string"?input:input instanceof URL?input.href:input.url,"https://fixture.invalid")
    const root="/patchboard-private/api/assistant/threads"
    if(url.pathname===root&&init?.method!=="POST")return Response.json({threads:[...records.values()].map(row=>row.thread).filter(row=>!row.deleted),nextOffset:null})
    if(url.pathname===root+"/read"){
      const row=records.get(url.searchParams.get("thread_id")??"")
      return row?Response.json(row):Response.json({error:"THREAD_NOT_FOUND"},{status:404})
    }
    const body=typeof init?.body==="string"?init.body:""
    if(url.pathname===root&&init?.method==="POST"){
      creates.push(body)
      const command=JSON.parse(body) as {threadId:string;scopeKey:string;label:string;requestId:string}
      const headers=new Headers(init.headers);expect(headers.get("x-expected-account-id")).toBe(scope.accountId)
      expect((await listPendingJazzCommands(scope)).some(row=>row.body===body)).toBe(true)
      if(refuseCreate)return Response.json({error:"COMMIT_OUTCOME_UNKNOWN"},{status:503})
      const prior=receipts.get(command.requestId)
      if(prior){expect(body).toBe(prior.body);return Response.json({thread:prior.thread,replayed:true})}
      const thread={threadId:command.threadId,scopeKey:command.scopeKey,label:command.label,version:1,nextOrder:0,createdAtEpochMs:1,updatedAtEpochMs:1,deleted:false}
      expect(records.has(thread.threadId)).toBe(false)
      records.set(thread.threadId,{thread,messages:[]});receipts.set(command.requestId,{thread,body})
      if(loseCreate){loseCreate=false;throw new TypeError("lost create acknowledgement")}
      return Response.json({thread,replayed:false})
    }
    if(url.pathname===root+"/mutate"&&init?.method==="POST"){
      mutations.push(body)
      const command=JSON.parse(body) as Exclude<JazzThreadCommand,{change:{kind:"create"}}>
      const row=records.get(command.threadId)!
      expect(row).toBeDefined()
      expect("expectedVersion" in command&&command.expectedVersion).toBe(row.thread.version)
      const next={...row.thread,version:row.thread.version+1,updatedAtEpochMs:row.thread.updatedAtEpochMs+1}
      if(command.change.kind==="merge"){
        const messages=command.change.messages as ChatMessage[]
        const byId=new Map(row.messages.map(m=>[m.id,m]))
        for(const m of messages){expect(m.chatUid).toBe(row.thread.threadId);byId.set(m.id,m)}
        row.messages=[...byId.values()];next.nextOrder=row.messages.length
      }else if(command.change.kind==="rename"){next.label=command.change.label}
      else if(command.change.kind==="delete"){next.deleted=true;row.messages=[]}
      else throw Error("Unexpected mutation")
      row.thread=next
      return Response.json({thread:next,replayed:false})
    }
    return Response.json({error:"unexpected fixture path"},{status:404})
  })
  vi.stubGlobal("fetch",fetcher)
  return {records,creates,mutations,refuse:(value:boolean)=>{refuseCreate=value},lose:()=>{loseCreate=true}}
}
async function submit(text=question){
  await ready();fireEvent.change(ask(),{target:{value:text}})
  expect(send().disabled).toBe(false);fireEvent.click(send())
}
const picker=()=>screen.getByRole<HTMLSelectElement>("combobox",{name:"Conversation"})
describe("Wave108 Jazz-only board conversation authority",()=>{
  afterEach(()=>{fixtures.routeSuffix="";cleanup();useBoardAppStore.setState({rootId:null});engine?.close();vi.unstubAllEnvs();vi.unstubAllGlobals();clearAccountLocale()})
  it.each(["same", "changed"])("binds an explicit Notify save to the original account (%s session at admission)", async session => {
    await prepare()
    const service = transport()
    const threadId = crypto.randomUUID(), rootId = crypto.randomUUID()
    const markdown = "# Saved answer\nOnly the selected text"
    const message = { ...jazzMessage(scope, "assistant", markdown, "Private context"), chatUid: threadId }
    service.records.set(threadId, {
      thread: { threadId, scopeKey: scope.boardId, label: "Existing", version: 2, nextOrder: 1, createdAtEpochMs: 1, updatedAtEpochMs: 2, deleted: false },
      messages: [message],
    })
    useBoardAppStore.setState({ rootId, chatSheetOpen: true })
    render(<JazzBoardAssistant boardId={scope.boardId}/>)
    await ready()
    const save = screen.getByRole<HTMLButtonElement>("button", { name: "Notify" })
    expect(vi.mocked(fetch).mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(0)

    // Let the real client finish verification and send the POST before choosing
    // which session the synthetic server sees at its expected-account check.
    let admit!: (accountId: string) => void
    const actor = new Promise<string>(resolve => { admit = resolve })
    const saved: string[] = []
    const write = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const expected = new Headers(init?.headers).get("X-Expected-Account-Id")
      const accountId = await actor
      if (expected !== null && expected !== accountId)
        return Response.json({ error: "ACCOUNT_CHANGED" }, { status: 403 })
      const jsonBody = init?.body
      if (typeof jsonBody !== "string") throw new Error("Expected a JSON request body")
      const { id } = JSON.parse(jsonBody) as { id: string }
      saved.push(id)
      return Response.json({ id }, { status: 201 })
    })
    vi.stubGlobal("fetch", write)
    fireEvent.click(save)
    await waitFor(() => expect(write).toHaveBeenCalledTimes(1))
    expect(save.disabled).toBe(true)
    expect(fixtures.navigate).not.toHaveBeenCalled()
    admit(session === "same" ? scope.accountId : crypto.randomUUID())
    await waitFor(() => expect(save.disabled).toBe(false))

    expect(write).toHaveBeenCalledTimes(1)
    const [url, init] = write.mock.calls[0]
    expect(url).toBe("/patchboard-private/api/canvas/write-note")
    expect(init?.method).toBe("POST")
    expect.soft(new Headers(init?.headers).get("X-Expected-Account-Id")).toBe(scope.accountId)
    const jsonBody = init?.body
    if (typeof jsonBody !== "string") throw new Error("Expected a JSON request body")
    const body = JSON.parse(jsonBody) as { id: string }
    expect(body).toEqual({ board_id: scope.boardId, id: expect.any(String), parent_id: rootId,
      note_type: "sheet", title: "Saved answer", markdown, x: 0, y: 0 })
    expect(saved).toEqual(session === "same" ? [body.id] : [])
    expect(fixtures.navigate).toHaveBeenCalledTimes(saved.length)
    expect(complete).not.toHaveBeenCalled()
  })
  it("saves only the chosen scalar after a scripted calculation and an explicit click", async () => {
    await prepare()
    const service = transport(), folderId = crypto.randomUUID()
    const fetcher = vi.mocked(fetch), delegate = fetcher.getMockImplementation()
    if (!delegate) throw new Error("Missing fixture transport")
    const runs: string[] = [], notes: RequestInit[] = []
    const args = { language: "python", code: "print(6 * 7)" }
    const capability = vi.mocked(discoverJazzCodeCapabilities)
    capability.mockResolvedValue({ managed: true, byok: false })
    complete.mockResolvedValueOnce({ kind: "tool_calls", calls: [
      { id: crypto.randomUUID(), name: "code_interpreter", arguments: JSON.stringify(args) },
    ] })
    fetcher.mockImplementation(async (input, init) => {
      const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, "https://fixture.invalid")
      if (url.pathname === "/patchboard-private/api/assistant-code/run") {
        runs.push(typeof init?.body === "string" ? init.body : "")
        return Response.json({ status: "success", stdout: "42\n", stderr: "private diagnostic", duration_ms: 1 })
      }
      if (url.pathname === "/patchboard-private/api/canvas/write-note" && typeof init?.body === "string") {
        notes.push(init)
        const { id } = JSON.parse(init.body) as { id: string }
        return Response.json({ id }, { status: 201 })
      }
      return delegate(input, init)
    })
    try {
      useBoardAppStore.setState({ rootId: folderId, chatSheetOpen: true })
      const view = render(<JazzBoardAssistant boardId={scope.boardId}/>)
      await submit("Calculate the result")
      await waitFor(() => expect(useToolConfirm.getState().pending?.name).toBe("code_interpreter"))
      expect(runs).toHaveLength(0)
      act(() => useToolConfirm.getState().resolve("once"))
      await waitFor(() => expect(ask().disabled).toBe(false))
      expect(runs.map(body => JSON.parse(body))).toEqual([args])
      expect([...service.records.values()][0].messages[1].properties.reasoning?.reasoning[0])
        .toMatchObject({ name: "code_interpreter", state: "completed" })
      expect(screen.getByText(answer)).toBeTruthy()
      expect(notes).toHaveLength(0)

      // Restore the private trace without generating another answer, then choose its result.
      view.unmount()
      render(<JazzBoardAssistant boardId={scope.boardId}/>)
      await ready()
      openDrawer()
      fireEvent.click(screen.getByText(/^Tool results/))
      const save = screen.getByRole<HTMLButtonElement>("button", { name: "Save as note" })
      expect(notes).toHaveLength(0)
      const turns = service.mutations.length
      fireEvent.click(save)
      await waitFor(() => expect(fixtures.navigate).toHaveBeenCalledTimes(1))
      expect(notes).toHaveLength(1)
      const [request] = notes
      expect(request.method).toBe("POST")
      expect(new Headers(request.headers).get("X-Expected-Account-Id")).toBe(scope.accountId)
      if (typeof request.body !== "string") throw new Error("Expected a JSON note body")
      expect(JSON.parse(request.body)).toEqual({ board_id: scope.boardId, id: expect.any(String), parent_id: folderId,
        note_type: "sheet", x: 0, y: 0, title: "Code interpreter", markdown: "Code interpreter\n\n`42`" })
      expect(service.mutations).toHaveLength(turns)
      expect(runs).toHaveLength(1)
      expect(complete).toHaveBeenCalledTimes(2)
    } finally {
      useToolConfirm.getState().resolve("deny")
      capability.mockResolvedValue({ managed: false, byok: false })
    }
  })
  it("reads a newly selected board chat after the initial listed chat returns 404",async()=>{
    await prepare()
    const service=transport(), missing=crypto.randomUUID(), available=crypto.randomUUID()
    for (const [threadId, text] of [[missing,"Stale fixture answer"],[available,"Allowed fixture answer"]]) {
      service.records.set(threadId,{
        thread:{threadId,scopeKey:scope.boardId,label:text+" thread",version:2,nextOrder:1,createdAtEpochMs:1,updatedAtEpochMs:2,deleted:false},
        messages:[{...jazzMessage(scope,"assistant",text),chatUid:threadId}],
      })
    }
    const reads:string[]=[]
    const fetcher=vi.mocked(fetch), delegate=fetcher.getMockImplementation()
    if(!delegate)throw new Error("Missing fixture transport")
    fetcher.mockImplementation(async(input,init)=>{
      const url=new URL(typeof input==="string"?input:input instanceof URL?input.href:input.url,"https://fixture.invalid")
      if(url.pathname==="/patchboard-private/api/assistant/threads/read"){
        const id=url.searchParams.get("thread_id")??""
        reads.push(id)
        if(id===missing)return Response.json({error:"THREAD_NOT_FOUND"},{status:404})
      }
      return delegate(input,init)
    })
    fixtures.routeSuffix="/chats/"+missing
    const view=render(<JazzBoardAssistant boardId={fixtures.boardId}/>)
    expect(await screen.findByText("Conversation unavailable")).toBeTruthy()
    expect(screen.queryByText("Stale fixture answer")).toBeNull()
    expect(reads).toEqual([missing])
    fixtures.routeSuffix="/chats/"+available
    view.rerender(<JazzBoardAssistant boardId={fixtures.boardId}/>)
    expect(await screen.findByText("Allowed fixture answer")).toBeTruthy()
    expect(screen.queryByText("Stale fixture answer")).toBeNull()
    expect(screen.queryByText("Conversation unavailable")).toBeNull()
    expect(reads).toEqual([missing,available])
    expect(fetcher.mock.calls.filter(([,init])=>init?.method==="POST")).toHaveLength(0)
    expect(complete).not.toHaveBeenCalled()
  })
  it("reports selected web search availability without dispatching from settings", async () => {
    await prepare()
    transport()
    const key = jazzModelStorageKey(scope) + ":web"
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(true)
    try {
      localStorage.setItem(key, JSON.stringify({ engine: "exa", fetchEnabled: true }))
      vi.mocked(discoverJazzWebCapabilities).mockResolvedValueOnce({ search: ["tavily"], fetch: true, preview: true })
      render(<JazzBoardAssistant boardId={fixtures.boardId}/>)
      await ready()
      openDrawer()
      fireEvent.click(screen.getByRole("button", { name: "Model settings" }))
      const search = await screen.findByRole("button", { name: "Web search" })
      fireEvent.click(search)
      const select = screen.getByRole("combobox", { name: "Search provider" })
      const status = () => search.getAttribute("aria-description")
      expect(discoverJazzWebCapabilities).toHaveBeenCalledExactlyOnceWith(scope.accountId)
      expect(status()).toBe("Unavailable")
      const before = vi.mocked(fetch).mock.calls.length
      fireEvent.change(select, { target: { value: "tavily" } })
      expect(status()).toBe("Available")
      online.mockReturnValue(false)
      act(() => { window.dispatchEvent(new Event("offline")) })
      expect(status()).toBe("Unavailable")
      online.mockReturnValue(true)
      act(() => { window.dispatchEvent(new Event("online")) })
      expect(status()).toBe("Available")
      fireEvent.change(select, { target: { value: "" } })
      expect(status()).toBe("Unavailable")
      fireEvent.change(select, { target: { value: "parallel" } })
      expect(status()).toBe("Available")
      expect(fetch).toHaveBeenCalledTimes(before)
      expect(complete).not.toHaveBeenCalled()
    } finally {
      online.mockRestore()
      localStorage.removeItem(key)
    }
  })
  it("seeded legacy rows cannot select, supply model history, or receive new turns; last-delete returns to empty canonical scope",async()=>{
    const historical=await prepare(),service=transport()
    render(<JazzBoardAssistant boardId={fixtures.boardId}/>)
    await ready();openDrawer()
    expect(picker().value).toBe("")
    expect([...picker().options].map(option=>option.value)).toEqual(["","new"])
    expect(screen.queryByText(sentinel+" answer")).toBeNull()
    await submit()
    await waitFor(()=>expect([...service.records.values()][0]?.thread.version).toBe(3))
    await waitFor(()=>expect(ask().disabled).toBe(false))
    expect(service.creates).toHaveLength(1)
    expect(service.mutations).toHaveLength(2)
    expect(complete).toHaveBeenCalledTimes(1)
    expect(JSON.stringify(complete.mock.calls)).not.toContain(sentinel)
    const first=[...service.records.values()][0]
    expect(first.messages.map(m=>m.content.markdown)).toEqual([question,answer])
    expect(picker().value).toBe(first.thread.threadId)
    expect(await inspectLegacy()).toEqual(historical)
    expect(await listPendingJazzCommands(scope)).toEqual([])
    vi.spyOn(window,"confirm").mockReturnValue(true)
    fireEvent.click(screen.getByRole("button",{name:"Delete"}))
    await waitFor(()=>expect(picker().value).toBe(""))
    expect(first.thread.deleted).toBe(true)
    expect(screen.queryByText(sentinel+" answer")).toBeNull()
    expect(await inspectLegacy()).toEqual(historical)
    await submit("After last delete")
    await waitFor(()=>expect([...service.records.values()].find(r=>!r.thread.deleted)?.thread.version).toBe(3))
    await waitFor(()=>expect(ask().disabled).toBe(false))
    expect(service.creates).toHaveLength(2)
    expect([...service.records.values()].filter(r=>!r.thread.deleted)).toHaveLength(1)
    expect(await inspectLegacy()).toEqual(historical)
    expect(await listPendingJazzCommands(scope)).toEqual([])
    vi.restoreAllMocks()
  })
  it("failed first create has no model or transcript write; reload retries one frozen identity including lost acknowledgement",async()=>{
    const historical=await prepare(),service=transport()
    service.refuse(true)
    const mounted=render(<JazzBoardAssistant boardId={fixtures.boardId}/>)
    await submit()
    await waitFor(()=>expect(send().disabled).toBe(true))
    await waitFor(()=>expect(screen.getByText(/Turn interrupted/)).toBeTruthy())
    expect(service.creates).toHaveLength(1);expect(service.records.size).toBe(0)
    expect(service.mutations).toEqual([]);expect(complete).not.toHaveBeenCalled()
    expect(await inspectLegacy()).toEqual(historical)
    expect(ask().value).toBe(question)
    expect((await listPendingJazzCommands(scope)).map(row=>row.body)).toEqual(service.creates)
    fireEvent.click(send());fireEvent.keyDown(ask(),{key:"Enter",code:"Enter"})
    expect(service.creates).toHaveLength(1)
    mounted.unmount()
    // Close/reopen actual storage while retaining the command DB and account.
    engine.close();engine=await IndexedDbEngine.open()
    vi.mocked(getLocalStores).mockResolvedValue(createLocalStores(engine))
    service.refuse(false);service.lose()
    render(<JazzBoardAssistant boardId={fixtures.boardId}/>)
    await ready();openDrawer()
    await waitFor(()=>expect(service.creates).toHaveLength(3))
    expect(service.creates).toEqual([service.creates[0],service.creates[0],service.creates[0]])
    expect(service.records.size).toBe(1)
    const first=[...service.records.values()][0]
    expect(first.thread.version).toBe(1);expect(first.messages).toEqual([])
    expect(picker().value).toBe(first.thread.threadId)
    expect(await listPendingJazzCommands(scope)).toEqual([])
    await submit();await waitFor(()=>expect(first.thread.version).toBe(3))
    await waitFor(()=>expect(ask().disabled).toBe(false))
    expect(first.messages.map(m=>m.content.markdown)).toEqual([question,answer])
    expect(await inspectLegacy()).toEqual(historical)
    expect(await listPendingJazzCommands(scope)).toEqual([])
    expect(service.creates).toHaveLength(3)
  })
  it("clears a failed rename notice after the selected thread is successfully renamed",async()=>{
    await prepare()
    const service=transport()
    const threadId=crypto.randomUUID()
    service.records.set(threadId,{thread:{threadId,scopeKey:fixtures.boardId,label:"Earlier",version:4,nextOrder:0,createdAtEpochMs:1,updatedAtEpochMs:2,deleted:false},messages:[]})
    render(<JazzBoardAssistant boardId={fixtures.boardId}/>)
    await ready();openDrawer()
    const rename=screen.getByRole("button",{name:"Rename"})
    const prompt=vi.spyOn(window,"prompt").mockReturnValueOnce("First attempt").mockReturnValueOnce("Corrected")
    const journal=vi.spyOn(threadJournal,"journalJazzCommand").mockRejectedValueOnce(new Error("Local journal unavailable"))
    try {
      fireEvent.click(rename)
      expect(await screen.findByText("Unable to update conversation")).toBeTruthy()
      expect(service.mutations).toHaveLength(0)
      fireEvent.click(rename)
      expect(await screen.findByRole("option",{name:"Corrected"})).toBeTruthy()
      expect(screen.queryByText("Unable to update conversation")).toBeNull()
      expect(picker().value).toBe(threadId)
      expect(service.mutations).toHaveLength(1)
      expect(service.records.get(threadId)?.thread.version).toBe(5)
      expect(complete).not.toHaveBeenCalled()
    } finally {journal.mockRestore();prompt.mockRestore()}
  })
})
