import {act} from "react"
import {cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react"
import {afterEach,beforeEach,describe,expect,it,vi} from "vitest"
import {readScopedJazzThread} from "./jazz-assistant-thread-api"
import {JazzBoardAssistant} from "./jazz-board-assistant"
import {JazzObservationModeSelector} from "./jazz-observation-mode-selector"
import {applyAccountLocale,clearAccountLocale,localeSessionEpoch} from "@/i18n"
import {useBoardAppStore} from "@/features/board/harness/store/board-app-store"
import {resolveJazzModel} from "./jazz-model-config"
import {portableDemoBoard} from "./portable-mac-demo"

const fixtures=vi.hoisted(()=>({
  identity:{id:"subject-a",accountId:"account-a",name:"Fixture"},
  boardId:"board-a",threadId:"123e4567-e89b-42d3-a456-426614174000",model:{managedModel:undefined as string|undefined,provider:"openai",models:{openai:"fixture-model"},keys:{openai:"fixture-key"},rememberKey:false,visionEnabled:false},
  history:[{id:"old-user",role:"user",chatUid:"fixture",createdAt:"2026-12-05T00:00:00Z",content:{markdown:"Earlier question"},properties:{}},
    {id:"old-answer",role:"assistant",chatUid:"fixture",createdAt:"2026-12-05T00:00:01Z",content:{markdown:"Earlier answer"},properties:{}}],
  store:{subscribe:()=>()=>{},getSelection:()=>[]},
  caps:{auto:false,models:[]},navigate:vi.fn(),fullChat:false,
}))
vi.mock("./portable-mac-demo",async orig=>({...await orig<typeof import("./portable-mac-demo")>(),portableDemoBoard:vi.fn(()=>false)}))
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
vi.mock("@tanstack/react-router",async orig=>({...await orig<typeof import("@tanstack/react-router")>(),useNavigate:()=>fixtures.navigate,useRouterState:({select}:{select:(state:{location:{pathname:string;searchStr:string}})=>unknown})=>select({location:{pathname:"/boards/"+fixtures.boardId+(fixtures.fullChat?"/chats/"+fixtures.threadId:""),searchStr:""}})}))
vi.mock("@/features/local-stores",()=>({getLocalStores:vi.fn()}))
vi.mock("./jazz-assistant-thread-api",async orig=>{
  const thread=()=>({threadId:fixtures.threadId,scopeKey:fixtures.boardId,label:"Existing conversation",version:2,nextOrder:2,createdAtEpochMs:1,updatedAtEpochMs:2,deleted:false})
  return {...await orig<typeof import("./jazz-assistant-thread-api")>(),
    listJazzAssistantThreads:vi.fn(async()=>({threads:[thread()],nextOffset:null})),
    readScopedJazzThread:vi.fn(async()=>({thread:thread(),messages:fixtures.history.map(message=>({...message,chatUid:fixtures.threadId}))}))}
})
vi.mock("./jazz-thread-command-journal",async orig=>({...await orig<typeof import("./jazz-thread-command-journal")>(),listPendingJazzCommands:vi.fn(async()=>[])}))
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

const ask=()=>screen.getByRole<HTMLTextAreaElement>("textbox",{name:"Ask this board"})
const send=()=>screen.getByRole<HTMLButtonElement>("button",{name:/^Send$/})
const openDrawer=()=>act(()=>useBoardAppStore.getState().setChatSheetOpen(true))
const ready=()=>waitFor(()=>expect(ask().disabled).toBe(false))
describe("board assistant M0 observation experiment",()=>{
  beforeEach(()=>{vi.clearAllMocks();clearAccountLocale();useBoardAppStore.getState().setChatSheetOpen(false)})
  afterEach(()=>{fixtures.fullChat=false;cleanup();vi.unstubAllEnvs();clearAccountLocale();fixtures.model.managedModel=undefined;vi.mocked(portableDemoBoard).mockReturnValue(false)})
  it("stops showing loading when a listed full-page conversation can no longer be read",async()=>{
    fixtures.fullChat=true
    vi.mocked(readScopedJazzThread).mockRejectedValueOnce(new Error("Assistant threads request failed (403)"))
    render(<JazzBoardAssistant boardId={fixtures.boardId}/>)
    expect(screen.getByText("Loading…")).toBeTruthy()
    expect(await screen.findByText("Conversation unavailable")).toBeTruthy()
    expect(screen.queryByText("Earlier answer")).toBeNull()
    expect(screen.queryByRole("textbox")).toBeNull()
    expect(readScopedJazzThread).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole("button",{name:"Back to board"}))
    expect(fixtures.navigate).toHaveBeenCalledWith(expect.objectContaining({to:"/boards/$id",params:{id:fixtures.boardId}}))
    expect(resolveJazzModel).not.toHaveBeenCalled()
  })
  it("explains an unavailable managed route on the island and in the drawer without asking for a second key",async()=>{
    fixtures.model.managedModel="auto"
    render(<JazzBoardAssistant boardId={fixtures.boardId}/>)
    await waitFor(()=>expect(ask().placeholder).toBe("Managed model unavailable"))
    expect(ask().disabled).toBe(true)
    expect(screen.getByRole("button",{name:"Model settings"}).title).toBe(ask().placeholder)
    openDrawer()
    expect(ask().placeholder).toBe("Managed model unavailable")
    expect(send().disabled).toBe(true)
    act(()=>applyAccountLocale("ru-RU",1,localeSessionEpoch()))
    expect(screen.getByRole<HTMLTextAreaElement>("textbox").placeholder).toBe("Управляемая модель недоступна")
    expect(resolveJazzModel).not.toHaveBeenCalled()
  })
  it("takes a fixed local board to interpreter settings, never to a provider key",async()=>{
    vi.mocked(portableDemoBoard).mockReturnValue(true)
    render(<JazzBoardAssistant boardId={fixtures.boardId}/>)
    await waitFor(()=>expect(ask().placeholder).toBe("Code interpreter: Unavailable"))
    expect(ask().disabled).toBe(true)
    fireEvent.click(screen.getByRole("button",{name:"Model settings"}))
    const section=await screen.findByRole("button",{name:"Code interpreter"})
    expect(section.getAttribute("aria-current")).toBe("page")
    expect(screen.queryByLabelText("Provider API key")).toBeNull()
    expect(resolveJazzModel).not.toHaveBeenCalled()
  })
  it("flag off does not render mode chrome and preserves ordinary submit path",async()=>{
    vi.stubEnv("VITE_SASHAI_MCP_OBSERVE","0")
    render(<JazzBoardAssistant boardId={fixtures.boardId}/>)
    await ready()
    expect(screen.queryByTestId("jazz-observation-mode")).toBeNull()
    fireEvent.change(ask(),{target:{value:"Flag-off question"}})
    expect(send().disabled).toBe(false);fireEvent.click(send())
    await waitFor(()=>expect(resolveJazzModel).toHaveBeenCalledTimes(1))
  })
  it("guards compact Enter and Send and drawer Enter/form/Send, keeps history and draft, returns explicitly",async()=>{
    vi.stubEnv("VITE_SASHAI_MCP_OBSERVE","1")
    render(<JazzBoardAssistant boardId={fixtures.boardId}/>)
    await ready()
    expect(ask().readOnly).toBe(false)
    const mode=screen.getByRole("button",{name:"Observe external MCP"})
    expect(mode.getAttribute("aria-pressed")).toBe("false")
    fireEvent.change(ask(),{target:{value:"Keep this draft"}})
    fireEvent.click(mode)
    expect(ask().readOnly).toBe(true);expect(ask().value).toBe("Keep this draft");expect(send().disabled).toBe(true)
    expect(screen.getByText(/activity not monitored/)).toBeTruthy()
    fireEvent.keyDown(ask(),{key:"Enter",code:"Enter"});fireEvent.click(send())
    expect(resolveJazzModel).not.toHaveBeenCalled()
    expect(useBoardAppStore.getState().canEdit).toBe(true)
    openDrawer()
    expect(screen.getByText("Earlier answer")).toBeTruthy()
    expect(ask().value).toBe("Keep this draft");expect(ask().readOnly).toBe(true)
    fireEvent.keyDown(ask(),{key:"Enter",code:"Enter"});fireEvent.click(send())
    const form=ask().closest("form");if(!form)throw Error("Drawer composer form missing")
    fireEvent.submit(form)
    expect(resolveJazzModel).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole("button",{name:"Return to assistant"}))
    expect(ask().readOnly).toBe(false);expect(ask().value).toBe("Keep this draft")
    expect(send().disabled).toBe(false);fireEvent.submit(form)
    await waitFor(()=>expect(resolveJazzModel).toHaveBeenCalledTimes(1))
  })
  it("selector distinguishes unavailable model and unmonitored activity, keeps focus and translates Russian",()=>{
    const change=vi.fn(),{rerender}=render(<JazzObservationModeSelector observing={false} ready={false} busy={false} onChange={change}/>)
    const button=screen.getByRole("button",{name:"Observe external MCP"})
    button.focus();fireEvent.click(button);expect(change).toHaveBeenCalledWith("observe_external_mcp")
    rerender(<JazzObservationModeSelector observing ready={false} busy={false} onChange={change}/>)
    expect(document.activeElement).toBe(button)
    expect(screen.getByRole("status").textContent).toContain("External activity unknown.")
    expect(screen.getByRole("status").textContent).toContain("Native chat unavailable.")
    rerender(<JazzObservationModeSelector observing ready={false} busy onChange={change}/>)
    expect((button as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(button);expect(change).toHaveBeenCalledTimes(1)
    act(()=>applyAccountLocale("ru-RU",1,localeSessionEpoch()))
    expect(screen.getByRole("button",{name:"Вернуться к ассистенту"})).toBe(button)
    expect(screen.getByRole("status").textContent).toContain("активность не отслеживается")
  })
})
