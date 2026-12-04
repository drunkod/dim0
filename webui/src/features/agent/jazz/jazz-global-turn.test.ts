import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { LlmClient, LlmMessage, LlmToolDef, LlmTurn } from "../engine/types"
import { runGlobalTurn, type GlobalTurnOptions } from "./jazz-global-turn"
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
    role="editor";member=true
    thread={threadId,scopeKey:"global",label:"Global",version:1,nextOrder:0,createdAtEpochMs:1,updatedAtEpochMs:1,deleted:false,attachedBoardId:board}
    requestNames.length=0;prompts.length=0
    verify.mockImplementation(async()=>{})
    vi.mocked(listGlobalAttachmentBoards).mockImplementation(async()=>member?[{board_id:board,title:"Board",role}]:[])
    vi.mocked(loadGlobalAttachment).mockResolvedValue("bounded board snapshot")
    vi.mocked(readScopedJazzThread).mockImplementation(async()=>({thread:{...thread},messages:[]}))
    vi.mocked(sendJournaledJazzCommand).mockImplementation(async(_scope,command)=>{
      if(!("expectedVersion" in command)||command.expectedVersion!==thread.version)throw Error("stale thread")
      thread={...thread,version:thread.version+1}
      return {thread:{...thread},replayed:false,confirmed:true}
    })
    fetch.mockImplementation(async(url:string)=>{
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
    await run([()=>toolCall("edit_note",args),()=>final],{})
    expect(requestNames).toEqual([[],[]])
    expect(prompts[0].at(-1)?.content).toBe("Edit the note")
    expect(fetch).not.toHaveBeenCalled()
  })
  it("uses the existing read and receipt-backed edit against exactly the attached board",async()=>{
    const committedVersion=await run([()=>toolCall("get_canvas_entity",{entity_id:entity}),()=>toolCall("edit_note",args),()=>final])
    expect(requestNames.every(names=>names.join(",")==="get_canvas_entity,edit_note")).toBe(true)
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
    expect(requestNames.every(names=>names.join(",")==="get_canvas_entity")).toBe(true)
    expect(fetch).toHaveBeenCalledTimes(1)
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
})
