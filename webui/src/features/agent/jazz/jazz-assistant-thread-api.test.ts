function requireStringBody(body: unknown): string {
  if(typeof body!=="string")throw new Error("Expected serialized request body")
  return body
}

import { beforeEach, describe, expect, it, vi } from "vitest"
import { jazzThreadScope, jazzMessage, withJazzToolResult } from "./jazz-chat-history"
import { createJazzAssistantThread, isJazzThreadOriginSelected, jazzThreadMessagesFromWire, jazzThreadMessagesToWire, listJazzAssistantThreads, mutateJazzAssistantThread, readJazzAssistantThread, sendJournaledJazzCommand } from "./jazz-assistant-thread-api"
import { clearPendingJazzCommand, journalJazzCommand, listPendingJazzCommands, jazzCommandWireBody } from "./jazz-thread-command-journal"
import { IDBFactory, IDBKeyRange } from "fake-indexeddb"
import { currentJazzIdentity } from "@/features/board/jazz/jazz-auth-client"

vi.mock("@/features/board/jazz/jazz-auth-client", () => ({ currentJazzIdentity: vi.fn() }))

const threadId = "123e4567-e89b-42d3-a456-426614174000"
const thread={threadId,scopeKey:"global",label:"New chat",version:1,nextOrder:0,createdAtEpochMs:1,updatedAtEpochMs:1,deleted:false}
const scope = jazzThreadScope({ id: "subject", accountId: "actor", name: "Subject" }, "board", threadId)

describe("private Jazz assistant thread API", () => {
  beforeEach(() => vi.restoreAllMocks())

  it("recovers an exact command after reopening the dedicated database", async () => {
    Object.defineProperty(globalThis, "indexedDB", { configurable: true, value: new IDBFactory() })
    Object.defineProperty(globalThis, "IDBKeyRange", { configurable: true, value: IDBKeyRange })
    const command = { threadId, scopeKey: "board", expectedVersion: 3, requestId: "stable", change: { kind: "merge" as const, messages: [] } }
    const first = await journalJazzCommand(scope, command)
    const recovered = await listPendingJazzCommands(scope)
    expect(recovered).toHaveLength(1)
    expect(recovered[0]?.body).toBe(first.body)
    expect(recovered[0]?.command).toEqual(command)
    await expect(journalJazzCommand(scope, { ...command, expectedVersion: 4 })).rejects.toThrow("immutable")
  })

  it("rejects 121 UTF-16 units before journaling but sends the untrimmed 120-unit name", async () => {
    Object.defineProperty(globalThis, "indexedDB", { configurable: true, value: new IDBFactory() })
    vi.mocked(currentJazzIdentity).mockResolvedValue({ id: scope.subjectId, accountId: scope.accountId, name: "Subject" })
    const label = " " + "🙂".repeat(59) + " "
    const rename = { threadId, scopeKey: scope.boardId, expectedVersion: 1, requestId: "valid-rename", change: { kind: "rename" as const, label } }
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({
      thread: { ...thread, scopeKey: scope.boardId, label, version: 2 }, replayed: false,
    }))
    await expect(sendJournaledJazzCommand(scope, {
      ...rename, requestId: "too-long", change: { kind: "rename", label: label + " " },
    })).rejects.toThrow("120")
    expect(fetchMock).not.toHaveBeenCalled()
    expect(await listPendingJazzCommands(scope)).toEqual([])
    await expect(sendJournaledJazzCommand(scope, rename)).resolves.toMatchObject({ confirmed: true })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(jazzCommandWireBody(rename))
    expect(await listPendingJazzCommands(scope)).toEqual([])
  })

  it.each(["reopen", "write"])("repairs only exact impossible board renames on %s", async mode => {
    Object.defineProperty(globalThis, "indexedDB", { configurable: true, value: new IDBFactory() })
    const rename = { threadId, scopeKey: scope.boardId, expectedVersion: 1, requestId: "first", change: { kind: "rename" as const, label: "x".repeat(120) } }
    const first = await journalJazzCommand(scope, rename)
    const valid = await journalJazzCommand(scope, { ...rename, threadId: crypto.randomUUID(), requestId: "retry" })
    const mismatch = await journalJazzCommand(scope, { ...rename, threadId: crypto.randomUUID(), requestId: "mismatch" })
    // Reproduce an old entry, plus one with a different wire body that must not be discarded.
    const oversized = { ...rename.change, label: rename.change.label + " " }
    const command = { ...rename, change: oversized }
    const ambiguous = { ...mismatch, command: { ...mismatch.command, change: oversized } }
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open("dim0-jazz-thread-commands-v1", 1)
      open.onsuccess = () => resolve(open.result)
      open.onerror = () => reject(open.error ?? new Error("Unable to open the command journal"))
    })
    try {
      const tx = db.transaction("pending", "readwrite")
      tx.objectStore("pending").put({ ...first, command, body: jazzCommandWireBody(command) })
      tx.objectStore("pending").put(ambiguous)
      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve()
        tx.onabort = () => reject(tx.error ?? new Error("Command journal transaction aborted"))
      })
    } finally { db.close() }

    if (mode === "reopen") expect(await listPendingJazzCommands(scope)).toHaveLength(2)
    const corrected = await journalJazzCommand(scope, { ...rename, requestId: "corrected" })
    expect(await journalJazzCommand(scope, valid.command)).toEqual(valid)
    await expect(journalJazzCommand(scope, { ...rename, requestId: "different" })).rejects.toThrow("pending")
    const remaining = await listPendingJazzCommands(scope)
    expect(remaining).toHaveLength(3)
    expect(remaining).toEqual(expect.arrayContaining([valid, ambiguous, corrected]))
  })

  it("isolates pending commands by account and board and retains stale commands", async () => {
    Object.defineProperty(globalThis, "indexedDB", { configurable: true, value: new IDBFactory() })
    Object.defineProperty(globalThis, "IDBKeyRange", { configurable: true, value: IDBKeyRange })
    const entry = await journalJazzCommand(scope, { threadId, scopeKey: "board", expectedVersion: 3, requestId: "conflict", change: { kind: "delete" } })
    expect(await listPendingJazzCommands({ ...scope, accountId: "other" })).toEqual([])
    expect(await listPendingJazzCommands({ ...scope, boardId: "other-board" })).toEqual([])
    expect(await listPendingJazzCommands(scope)).toHaveLength(1)
    await clearPendingJazzCommand(entry)
    expect(await listPendingJazzCommands(scope)).toEqual([])
  })

  it("round trips structured trace fields and maps only the local chat key", () => {
    const user = jazzMessage(scope, "user", "Question", "context")
    const assistant = withJazzToolResult(jazzMessage(scope, "assistant", "Answer"), "navigate", { target: "folder" }, { version: 2 })
    const wire = jazzThreadMessagesToWire([{...user,order:7}, {...assistant,order:8}], threadId)
    expect(wire.map(message => message.chatUid)).toEqual([threadId, threadId])
    expect(wire[1]?.properties).toEqual(assistant.properties)
    expect(wire[0]).not.toHaveProperty("order")
    expect(() => jazzThreadMessagesToWire([{...user,properties:{...user.properties,reasoning:{type:"reasoning",reasoning:[{type:"tool_call",id:"call",name:"fetch",thought:"",arguments:{input:{token:"secret"}},output:"",state:"completed",eventMessages:[]}]}}}],threadId)).toThrow("Sensitive")
    expect(jazzThreadMessagesFromWire(wire, scope, threadId)).toEqual([user, assistant])
  })

  it("uses same-origin credentials and exact service endpoints/shapes", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ threads: [], nextOffset: null }), { status: 200 }))
    await listJazzAssistantThreads("123e4567-e89b-42d3-a456-426614174001")
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/patchboard-private/api/assistant/threads?scope_key=123e4567-e89b-42d3-a456-426614174001")
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ credentials: "same-origin", cache: "no-store" })
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ thread, replayed: true }), { status: 200 }))
    await createJazzAssistantThread({ threadId, scopeKey: "global", label: "New chat", requestId: "create-1" })
    expect(JSON.parse(requireStringBody(fetchMock.mock.calls.at(-1)?.[1]?.body))).toEqual({ threadId, scopeKey: "global", label: "New chat", requestId: "create-1" })
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ thread, messages: [] }), { status: 200 }))
    await readJazzAssistantThread(threadId)
    expect(fetchMock.mock.calls.at(-1)?.[0]).toBe(`/patchboard-private/api/assistant/threads/read?thread_id=${threadId}`)
  })

  it("surfaces HTTP conflicts without retrying a possibly different command", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 409 }))
    await expect(mutateJazzAssistantThread({ threadId, expectedVersion: 3, requestId: "stable-command", change: { kind: "delete" } })).rejects.toThrow("409")
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it("replays a frozen command with the exact request ID, version, and payload", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async()=>new Response(JSON.stringify({thread:{threadId,scopeKey:"board",label:"Chat",version:4,nextOrder:2,createdAtEpochMs:1,updatedAtEpochMs:2,deleted:false},replayed:true}), { status: 200 }))
    const command = {threadId,expectedVersion:3,requestId:"stable-request",change:{kind:"merge" as const,messages:jazzThreadMessagesToWire([jazzMessage(scope,"user","hello")],threadId)}}
    await mutateJazzAssistantThread(command)
    await mutateJazzAssistantThread(command)
    const bodies = fetchMock.mock.calls.map(call => JSON.parse(requireStringBody(call[1]?.body)))
    expect(bodies[0]).toEqual(bodies[1])
    expect(bodies[1]).toEqual(command)
  })

  it("retries a lost response with the same journaled body and clears only after confirmation", async () => {
    Object.defineProperty(globalThis, "indexedDB", { configurable: true, value: new IDBFactory() })
    Object.defineProperty(globalThis, "IDBKeyRange", { configurable: true, value: IDBKeyRange })
    const identity = { id: scope.subjectId, accountId: scope.accountId, name: "Subject" }
    vi.mocked(currentJazzIdentity).mockResolvedValue(identity)
    const fetchMock = vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(new TypeError("network"))
      .mockResolvedValueOnce(new Response(JSON.stringify({ thread: { ...thread, scopeKey: "board", version: 4, deleted: true }, replayed: true }), { status: 200 }))
    const command = { threadId, scopeKey: "board", expectedVersion: 3, requestId: "lost-response", change: { kind: "delete" as const } }
    const pending = await journalJazzCommand(scope, command)
    await expect(sendJournaledJazzCommand(scope, command, pending)).resolves.toMatchObject({ confirmed: true, replayed: true })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls.map(call => call[1]?.body)).toEqual([pending.body, pending.body])
    expect(await listPendingJazzCommands(scope)).toEqual([])
  })

  it("blocks a different pending command for the same thread across connections",async()=>{
    Object.defineProperty(globalThis,"indexedDB",{configurable:true,value:new IDBFactory()})
    const first={threadId,scopeKey:"board",expectedVersion:2,requestId:"first",change:{kind:"rename" as const,label:"first"}}
    const second={...first,requestId:"second",change:{kind:"rename" as const,label:"second"}}
    const outcomes=await Promise.allSettled([journalJazzCommand(scope,first),journalJazzCommand(scope,second)])
    expect(outcomes.filter(x=>x.status==="fulfilled")).toHaveLength(1)
    expect(await listPendingJazzCommands(scope)).toHaveLength(1)
  })
  it("journals strict create and mutate bodies without leaking local account metadata",()=>{
    expect(JSON.parse(jazzCommandWireBody({threadId,scopeKey:"board",requestId:"new",change:{kind:"create",label:"New"}}))).toEqual({threadId,scopeKey:"board",requestId:"new",label:"New"})
    expect(JSON.parse(jazzCommandWireBody({threadId,scopeKey:"board",expectedVersion:2,requestId:"rename",change:{kind:"rename",label:"Named"}}))).toEqual({threadId,expectedVersion:2,requestId:"rename",change:{kind:"rename",label:"Named"}})
  })
  it("discards a delayed origin update while another thread is selected", () => {
    expect(isJazzThreadOriginSelected(threadId, "another-thread")).toBe(false)
    expect(isJazzThreadOriginSelected(threadId, threadId)).toBe(true)
  })
})


describe("global thread listing boundary",()=>{
  it("accepts only explicit global or UUID board scopes and validates the returned scope",async()=>{
    const {listJazzAssistantThreads}=await import("./jazz-assistant-thread-api")
    const row={threadId:"5a1bcf50-5978-4229-a79d-3dc475cb5c4e",scopeKey:"global",label:"Global",version:1,nextOrder:0,createdAtEpochMs:1,updatedAtEpochMs:1,deleted:false}
    const fetch=vi.fn().mockImplementation(()=>Promise.resolve(new Response(JSON.stringify({threads:[row],nextOffset:null}))))
    vi.stubGlobal("fetch",fetch)
    try{
      expect(await listJazzAssistantThreads("global")).toEqual({threads:[row],nextOffset:null})
      expect(fetch.mock.calls[0][0]).toBe("/patchboard-private/api/assistant/threads?scope_key=global")
      await expect(listJazzAssistantThreads("all")).rejects.toThrow("Invalid assistant thread scope")
      await expect(listJazzAssistantThreads("00000000-0000-4000-8000-000000000001")).rejects.toThrow("Invalid assistant threads response")
    }finally{vi.unstubAllGlobals()}
  })
})

describe("Wave108 initial board-thread creation",()=>{
  it("persists one create identity before dispatch and replays its exact committed receipt",async()=>{
    Object.defineProperty(globalThis,"indexedDB",{configurable:true,value:new IDBFactory()})
    vi.mocked(currentJazzIdentity).mockResolvedValue({id:scope.subjectId,accountId:scope.accountId,name:"Subject"})
    const command={threadId,scopeKey:scope.boardId,requestId:"initial-create",change:{kind:"create" as const,label:"New chat"}}
    const pending=await journalJazzCommand(scope,command)
    const canonical={...thread,scopeKey:scope.boardId}
    let committed=0
    const fetchMock=vi.spyOn(globalThis,"fetch").mockImplementation(async(_input,init)=>{
      expect(init?.body).toBe(pending.body)
      expect(new Headers(init?.headers).get("x-expected-account-id")).toBe(scope.accountId)
      expect(await listPendingJazzCommands(scope)).toEqual([pending])
      if(committed===0){committed++;throw new TypeError("response lost after commit")}
      return Response.json({thread:canonical,replayed:true})
    })
    await expect(sendJournaledJazzCommand(scope,command,pending)).resolves.toEqual({thread:canonical,replayed:true,confirmed:true})
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(committed).toBe(1);expect(await listPendingJazzCommands(scope)).toEqual([])
    vi.restoreAllMocks()
  })
  for(const status of [403,503])it("failed create "+status+" retains frozen command and prevents replacement create",async()=>{
    Object.defineProperty(globalThis,"indexedDB",{configurable:true,value:new IDBFactory()})
    const identity={id:scope.subjectId,accountId:scope.accountId,name:"Subject"}
    vi.mocked(currentJazzIdentity).mockResolvedValue(identity)
    const command={threadId,scopeKey:scope.boardId,requestId:"failed-create",change:{kind:"create" as const,label:"New chat"}}
    const fetchMock=vi.spyOn(globalThis,"fetch").mockResolvedValue(Response.json({error:"unavailable"},{status}))
    await expect(sendJournaledJazzCommand(scope,command)).rejects.toThrow()
    const saved=await listPendingJazzCommands(scope)
    expect(saved).toHaveLength(1);expect(saved[0].command).toEqual(command)
    expect(saved[0].body).toBe(jazzCommandWireBody(command))
    await expect(sendJournaledJazzCommand(scope,{...command,threadId:crypto.randomUUID(),requestId:"replacement"})).rejects.toThrow("pending")
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(await listPendingJazzCommands(scope)).toEqual(saved)
    vi.mocked(currentJazzIdentity).mockResolvedValue({...identity,accountId:"foreign"})
    await expect(sendJournaledJazzCommand(scope,command,saved[0])).rejects.toThrow("Account changed")
    expect(fetchMock).toHaveBeenCalledTimes(1)
    vi.mocked(currentJazzIdentity).mockResolvedValue(identity)
    fetchMock.mockResolvedValue(Response.json({thread:{...thread,scopeKey:scope.boardId},replayed:false}))
    await expect(sendJournaledJazzCommand(scope,command,saved[0])).resolves.toMatchObject({confirmed:true,thread:{threadId,version:1}})
    expect(fetchMock.mock.calls.map(call=>call[1]?.body)).toEqual([saved[0].body,saved[0].body])
    expect(await listPendingJazzCommands(scope)).toEqual([])
    vi.restoreAllMocks()
  })
})
