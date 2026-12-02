function requireStringBody(body: unknown): string {
  if(typeof body!=="string")throw new Error("Expected serialized request body")
  return body
}

import { beforeEach, describe, expect, it, vi } from "vitest"
import { jazzThreadScope, jazzMessage, withJazzToolResult } from "./jazz-chat-history"
import { createJazzAssistantThread, isJazzThreadOriginSelected, jazzThreadMessagesFromWire, jazzThreadMessagesToWire, listJazzAssistantThreads, mutateJazzAssistantThread, readJazzAssistantThread } from "./jazz-assistant-thread-api"

const threadId = "123e4567-e89b-42d3-a456-426614174000"
const thread={threadId,scopeKey:"global",label:"New chat",version:1,nextOrder:0,createdAtEpochMs:1,updatedAtEpochMs:1,deleted:false}
const scope = jazzThreadScope({ id: "subject", accountId: "actor", name: "Subject" }, "board", threadId)

describe("private Jazz assistant thread API", () => {
  beforeEach(() => vi.restoreAllMocks())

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

  it("discards a delayed origin update while another thread is selected", () => {
    expect(isJazzThreadOriginSelected(threadId, "another-thread")).toBe(false)
    expect(isJazzThreadOriginSelected(threadId, threadId)).toBe(true)
  })
})
