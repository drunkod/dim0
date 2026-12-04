import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { LlmClient, LlmMessage, LlmToolDef, LlmTurn } from "../engine/types"
import { runGlobalTurn, type GlobalTurnOptions } from "./jazz-global-turn"
import {createJazzServiceTurnContext} from "./jazz-service-turn-context"
import { listGlobalAttachmentBoards, loadGlobalAttachment } from "./jazz-global-attachment"
import { readScopedJazzThread, sendJournaledJazzCommand } from "./jazz-assistant-thread-api"

vi.mock("./jazz-global-attachment", () => ({
  listGlobalAttachmentBoards: vi.fn(),
  loadGlobalAttachment: vi.fn(),
}))
vi.mock("./jazz-assistant-thread-api", async importOriginal => ({
  ...await importOriginal<typeof import("./jazz-assistant-thread-api")>(),
  readScopedJazzThread: vi.fn(),
  sendJournaledJazzCommand: vi.fn(),
}))

const board="123e4567-e89b-42d3-a456-426614174001"
const entity="123e4567-e89b-42d3-a456-426614174002"
const otherBoard="123e4567-e89b-42d3-a456-426614174004"
const otherEntity="123e4567-e89b-42d3-a456-426614174005"
const query="shared sentinel"
const threadId="123e4567-e89b-42d3-a456-426614174003"
const scope={subjectId:"subject",accountId:"account",boardId:"global"}
const args={entity_id:entity,expected_version:1,request_id:"global-edit-1",markdown:"Updated note"}
const toolCall=(name:string,input:unknown):LlmTurn=>({kind:"tool_calls",calls:[{id:"call-"+name,name,arguments:JSON.stringify(input)}]})
const final:LlmTurn={kind:"text",text:"Finished"}

describe("global attached board tool dispatch",()=>{
  let thread:Awaited<ReturnType<typeof readScopedJazzThread>>["thread"]
  let role:string
  let member:boolean
  const verify=vi.fn(async()=>{})
  const fetch=vi.fn()
  const requestNames:string[][]=[]
  const prompts:LlmMessage[][]=[]
  beforeEach(()=>{
    vi.resetAllMocks()
    Object.defineProperty(navigator,"onLine",{configurable:true,value:true})
    role="editor";member=true
    thread={threadId,scopeKey:"global",label:"Global",version:1,nextOrder:0,createdAtEpochMs:1,updatedAtEpochMs:1,deleted:false,attachedBoardId:board}
    requestNames.length=0;prompts.length=0
    verify.mockImplementation(async()=>{})
    vi.mocked(listGlobalAttachmentBoards).mockImplementation(async()=>member?[{board_id:board,title:"Board",role},{board_id:otherBoard,title:"Other board",role}]:[])
    vi.mocked(loadGlobalAttachment).mockResolvedValue("bounded board snapshot")
    vi.mocked(readScopedJazzThread).mockImplementation(async()=>({thread:{...thread},messages:[]}))
    vi.mocked(sendJournaledJazzCommand).mockImplementation(async(_scope,command)=>{
      if(!("expectedVersion" in command)||command.expectedVersion!==thread.version)throw Error("stale thread")
      thread={...thread,version:thread.version+1}
      return {thread:{...thread},replayed:false,confirmed:true}
    })
    fetch.mockImplementation(async(url:string,init?:RequestInit)=>{
      if(url.endsWith("/doc-search")){
        if(typeof init?.body!=="string")throw Error("Expected serialized document search")
        const body=JSON.parse(init.body)
        const id=body.board_id===board?entity:otherEntity
        return new Response(JSON.stringify({results:[{chunkId:id+"#0",docId:id,docTitle:"Shared passage",text:query,page:1,documentVersion:2,entityVersion:3}]}))
      }
      if(url.endsWith("/search")){
        if(typeof init?.body!=="string")throw Error("Expected serialized search body")
        const body=JSON.parse(init.body)
        if(body.offset===undefined && body.query===query)return new Response(JSON.stringify({matches:[],next_offset:24}))
        return new Response(JSON.stringify({matches:[{id:body.board_id===board?entity:otherEntity,version:1,title:"Same title",snippet:query,parent_id:null}],next_offset:null}))
      }
      if(url.includes("/entity?"))return new Response(JSON.stringify({id:entity,boardId:board,kind:"node",version:1,payload:{content:{markdown:"Before"}},updatedBy:"account"}))
      if(url.endsWith("/patch"))return new Response(JSON.stringify({id:entity,boardId:board,kind:"node",version:2,payload:{content:{markdown:"Updated note"}},updatedBy:"account",receiptId:"receipt",eventId:"event",previousVersion:1,replayed:false}))
      throw Error("Unexpected request")
    })
    vi.stubGlobal("fetch",fetch)
  })
  afterEach(()=>vi.unstubAllGlobals())
  const run=(turns:((defs:LlmToolDef[])=>LlmTurn)[],options:GlobalTurnOptions={attachedBoardId:board})=>{
    const llm:LlmClient={complete:async(messages,defs)=>{
      requestNames.push(defs.map(t=>t.name));prompts.push(messages)
      const next=turns.shift();if(!next)throw Error("Unexpected model turn")
      return next(defs)
    }}
    return runGlobalTurn(scope,threadId,"Edit the note",llm,()=>{},()=>{},{...options,verify})
  }
  it("plain chat offers no board tools or live context even for a fabricated tool call",async()=>{
    thread.attachedBoardId=null
    await run([()=>toolCall("edit_note",args),()=>toolCall("search_notes",{query}),()=>toolCall("doc_search",{query}),()=>final],{})
    expect(requestNames).toEqual([[],[],[],[]])
    expect(prompts[0].at(-1)?.content).toBe("Edit the note")
    expect(fetch).not.toHaveBeenCalled()
  })
  it("offers configured search without fetch and uses the selected provider only after approval",async()=>{
    thread.attachedBoardId=null
    const caps={search:["tavily"],fetch:true,preview:false}
    const web={engine:"tavily",fetchEnabled:false}
    const options={webSettings:web,confirmTool:vi.fn(async()=>"deny" as const)}
    fetch.mockResolvedValueOnce(new Response(JSON.stringify(caps)))
    await run([()=>toolCall("web_search",{query}),()=>final],options)
    expect(requestNames).toEqual([["web_search"],["web_search"]])
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(options.confirmTool).toHaveBeenCalledOnce()
    requestNames.length=0;prompts.length=0;fetch.mockClear()
    fetch.mockResolvedValueOnce(new Response(JSON.stringify(caps))).mockResolvedValueOnce(new Response(JSON.stringify({answer:"",results:[{url:"https://example.com/source",title:"Citation",content:"Evidence"}]})))
    await run([()=>toolCall("web_search",{query}),()=>final],{webSettings:web,confirmTool:async()=>"once"})
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(fetch.mock.calls[0][1].headers).toEqual({"X-Expected-Account-Id":scope.accountId})
    expect(fetch.mock.calls[1][0]).toBe("/patchboard-private/api/assistant-web/search")
    expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({query,engine:"tavily"})
    expect(fetch.mock.calls[1][1].headers["X-Expected-Account-Id"]).toBe(scope.accountId)
    expect(prompts[1].some(m=>m.role==="tool"&&m.content.includes("https://example.com/source"))).toBe(true)
  })
  it("keeps unavailable search hidden and retains independent fetch",async()=>{
    thread.attachedBoardId=null
    fetch.mockResolvedValueOnce(new Response(JSON.stringify({search:[],fetch:true,preview:false})))
    await run([()=>toolCall("web_search",{query}),()=>final],{webSettings:{engine:"tavily",fetchEnabled:false},confirmTool:async()=>"once"})
    expect(requestNames).toEqual([[],[]]);expect(fetch).toHaveBeenCalledTimes(1)
    requestNames.length=0;fetch.mockClear()
    fetch.mockResolvedValueOnce(new Response(JSON.stringify({search:[],fetch:true,preview:false}))).mockResolvedValueOnce(new Response(JSON.stringify({url:"https://example.com/source",title:null,text:"Fetched"})))
    await run([()=>toolCall("fetch",{url:"https://example.com/source"}),()=>final],{webSettings:{engine:"tavily",fetchEnabled:true},confirmTool:async()=>"once"})
    expect(requestNames).toEqual([["fetch"],["fetch"]]);expect(fetch).toHaveBeenCalledTimes(2)
    expect(fetch.mock.calls[1][0]).toBe("/patchboard-private/api/assistant-web/fetch")
  })
  it("passes one frozen originating run ID through actual global search and code with changing transcript revisions",async()=>{
    thread.attachedBoardId=null
    const fixed={...scope,conversationId:threadId},serviceTurn=createJazzServiceTurnContext(fixed,verify)
    const settings={enabled:true,key:"",rememberKey:false,autoAllow:false}
    fetch.mockResolvedValueOnce(new Response(JSON.stringify({search:["tavily"],fetch:false,preview:false})))
      .mockResolvedValueOnce(new Response(JSON.stringify({managed:true,byok:true})))
      .mockResolvedValueOnce(new Response(JSON.stringify({answer:"",results:[{url:"https://example.com/source",title:"Citation"}]})))
      .mockResolvedValueOnce(new Response(JSON.stringify({status:"success",stdout:"4",stderr:"",duration_ms:1})))
    await run([()=>toolCall("web_search",{query}),()=>toolCall("code_interpreter",{language:"python",code:"print(2+2)"}),()=>final],
      {webSettings:{engine:"tavily",fetchEnabled:false},codeSettings:settings,confirmTool:async()=>"once",serviceTurn})
    expect(fetch).toHaveBeenCalledTimes(4)
    expect(fetch.mock.calls.slice(0,2).map(c=>new Headers(c[1]?.headers).get("x-run-id"))).toEqual([null,null])
    expect(fetch.mock.calls.slice(2).map(c=>new Headers(c[1]?.headers).get("x-run-id"))).toEqual([serviceTurn.runId,serviceTurn.runId])
    expect(new URL(fetch.mock.calls[3][0],"https://fixture.invalid").searchParams.get("expected_version")).toBe("3")
    for(const other of [{...fixed,conversationId:"other"},{...fixed,accountId:"other"},{...fixed,subjectId:"other"}]){
      await expect(run([()=>final],{serviceTurn:createJazzServiceTurnContext(other,verify)})).rejects.toThrow("origin mismatch")
    }
    serviceTurn.close()
    await expect(run([()=>final],{serviceTurn})).rejects.toThrow("Service turn ended")
    expect(fetch).toHaveBeenCalledTimes(4)
  })
  it("uses a detached originating global thread/version for code and persists its result",async()=>{
    thread.attachedBoardId=null
    const settings={enabled:true,key:"",rememberKey:false,autoAllow:false}
    fetch.mockResolvedValueOnce(new Response(JSON.stringify({managed:true,byok:true}))).mockResolvedValueOnce(new Response(JSON.stringify({status:"success",stdout:"4",stderr:"",duration_ms:1})))
    await run([()=>toolCall("code_interpreter",{language:"python",code:"print(2+2)"}),()=>final],{codeSettings:settings,confirmTool:async()=>"once"})
    expect(requestNames).toEqual([["code_interpreter"],["code_interpreter"]])
    expect(fetch).toHaveBeenCalledTimes(2)
    const endpoint=new URL(fetch.mock.calls[1][0],"https://fixture.invalid")
    expect(endpoint.searchParams.get("scope")).toBe("global")
    expect(endpoint.searchParams.get("thread_id")).toBe(threadId)
    expect(endpoint.searchParams.get("expected_version")).toBe("2")
    expect(endpoint.searchParams.has("board_id")).toBe(false)
    expect(prompts[1].some(m=>m.role==="tool"&&m.content.includes('"stdout":"4"'))).toBe(true)
    expect(thread.version).toBe(4)
  })
  it("uses the existing read and receipt-backed edit against exactly the attached board",async()=>{
    const committedVersion=await run([()=>toolCall("get_canvas_entity",{entity_id:entity}),()=>toolCall("edit_note",args),()=>final])
    expect(requestNames.every(names=>names.join(",")==="doc_search,search_notes,get_canvas_entity,edit_note")).toBe(true)
    expect(prompts[0].at(-1)?.content).toContain("bounded board snapshot")
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(fetch.mock.calls[0][0]).toBe("/patchboard-private/api/canvas/entity?board_id="+board+"&entity_id="+entity)
    expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({board_id:board,entity_id:entity,expected_version:1,request_id:"global-edit-1",field_patch:{content_markdown:"Updated note"}})
    expect(thread.version).toBe(5)
    expect(committedVersion).toBe(thread.version)
  })
  it("Viewer gets a read only; model cannot invent an edit or board override",async()=>{
    role="viewer"
    await run([()=>toolCall("get_canvas_entity",{entity_id:entity}),()=>toolCall("edit_note",args),()=>toolCall("get_canvas_entity",{entity_id:entity,board_id:"other"}),()=>final])
    expect(requestNames.every(names=>names.join(",")==="doc_search,search_notes,get_canvas_entity")).toBe(true)
    expect(fetch).toHaveBeenCalledTimes(1)
  })
  it("Viewer searches only the attached board, continues empty pages and rejects board overrides",async()=>{
    role="viewer"
    await run([
      ()=>toolCall("search_notes",{query}),
      ()=>toolCall("search_notes",{query,offset:24}),
      ()=>toolCall("search_notes",{query,board_id:otherBoard}),
      ()=>final,
    ])
    expect(requestNames.every(names=>names.join(",")==="doc_search,search_notes,get_canvas_entity")).toBe(true)
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(fetch.mock.calls.map(call=>JSON.parse(call[1].body))).toEqual([
      {board_id:board,query},{board_id:board,query,offset:24},
    ])
    expect(prompts[2].some(m=>m.role==="tool"&&m.content.includes(entity))).toBe(true)
    expect(JSON.stringify(prompts)).not.toContain(otherEntity)
  })
  it("blocks delayed search after another device detaches the thread",async()=>{
    await expect(run([()=>{thread={...thread,version:thread.version+1,attachedBoardId:null};return toolCall("search_notes",{query})}])).rejects.toThrow("stale thread")
    expect(fetch).not.toHaveBeenCalled()
  })
  it("blocks a search result after attachment changes during the read",async()=>{
    fetch.mockImplementationOnce(async()=>{
      thread={...thread,version:thread.version+1,attachedBoardId:otherBoard}
      return new Response(JSON.stringify({matches:[{id:entity,version:1,title:"Same title",snippet:query,parent_id:null}],next_offset:null}))
    })
    await expect(run([()=>toolCall("search_notes",{query})])).rejects.toThrow("stale thread")
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(prompts).toHaveLength(1)
  })
  it("stops a delayed edit if another device detached the originating thread",async()=>{
    await expect(run([()=>{thread={...thread,version:thread.version+1,attachedBoardId:null};return toolCall("edit_note",args)}])).rejects.toThrow("stale thread")
    expect(fetch).not.toHaveBeenCalled()
  })
  it("also detects detach and reattach with an identical final board id",async()=>{
    await expect(run([()=>{thread={...thread,version:thread.version+2};return toolCall("edit_note",args)}])).rejects.toThrow("stale thread")
    expect(fetch).not.toHaveBeenCalled()
  })
  it("rechecks role after model inference and never submits a downgraded write",async()=>{
    await run([()=>{role="viewer";return toolCall("edit_note",args)},()=>final])
    expect(fetch).not.toHaveBeenCalled()
  })
  it("refuses a board whose membership disappeared before dispatch",async()=>{
    await run([()=>{member=false;return toolCall("edit_note",args)},()=>final])
    expect(fetch).not.toHaveBeenCalled()
  })
  it("rechecks originating account before dispatch",async()=>{
    await expect(run([()=>{verify.mockRejectedValue(Error("Account changed"));return toolCall("edit_note",args)}])).rejects.toThrow("Account changed")
    expect(fetch).not.toHaveBeenCalled()
  })
  it("Viewer document search uses the attached board only and keeps exact citation",async()=>{
    role="viewer"
    await run([()=>toolCall("doc_search",{query}),()=>toolCall("doc_search",{query,board_id:otherBoard}),()=>final])
    expect(requestNames.every(names=>names.join(",")==="doc_search,search_notes,get_canvas_entity")).toBe(true)
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({board_id:board,query})
    expect(prompts[1].some(m=>m.role==="tool"&&m.content.includes(entity+"#0")&&m.content.includes('"documentVersion":2'))).toBe(true)
    expect(JSON.stringify(prompts)).not.toContain(otherEntity)
  })
  it("document result is fenced when attachment changes during retrieval",async()=>{
    fetch.mockImplementationOnce(async()=>{
      thread={...thread,version:thread.version+1,attachedBoardId:otherBoard}
      return new Response(JSON.stringify({results:[{chunkId:entity+"#0",docId:entity,docTitle:"Shared passage",text:query,page:1,documentVersion:2,entityVersion:3}]}))
    })
    await expect(run([()=>toolCall("doc_search",{query})])).rejects.toThrow("stale thread")
    expect(fetch).toHaveBeenCalledTimes(1);expect(prompts).toHaveLength(1)
  })
  it("document lookup never dispatches after detach",async()=>{
    await expect(run([()=>{thread={...thread,version:thread.version+1,attachedBoardId:null};return toolCall("doc_search",{query})}])).rejects.toThrow("stale thread")
    expect(fetch).not.toHaveBeenCalled()
  })
  it("document lookup never dispatches after account replacement",async()=>{
    await expect(run([()=>{verify.mockRejectedValue(Error("Account changed"));return toolCall("doc_search",{query})}])).rejects.toThrow("Account changed")
    expect(fetch).not.toHaveBeenCalled()
  })
})
