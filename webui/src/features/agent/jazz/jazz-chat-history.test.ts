import { describe, expect, it } from "vitest"
import { engineCases } from "@/test/engines"
import { ChatRepo } from "../store/chat-repo"
import { toLlmHistory } from "../local/chat-history"
import { jazzChatKey, jazzMessage, jazzThreadScope, jazzTurnContext, withJazzToolResult } from "./jazz-chat-history"


describe("Jazz interpreter result status", () => {
  const scope = { subjectId: "subject", accountId: "actor", boardId: "board" }

  it("records a successful calculation consistently before and after JSON serialization", () => {
    const result = { ok: true, stdout: "42\n", stderr: "", error: undefined }
    const output = JSON.stringify(result)
    for (const value of [result, JSON.parse(output)]) {
      const message = withJazzToolResult(jazzMessage(scope, "assistant", ""), "code_interpreter", {}, value)
      expect(message.properties.reasoning?.reasoning[0]).toMatchObject({
        name: "code_interpreter", state: "completed", output,
      })
    }
  })

  it.each([
    { ok: false, error: "timeout" },
    { ok: false, error: undefined },
    { error: "declined" },
    { ok: true, error: "unexpected failure" },
  ])("keeps a failed or declined result failed: %o", result => {
    const message = withJazzToolResult(jazzMessage(scope, "assistant", ""), "code_interpreter", {}, result)
    expect(message.properties.reasoning?.reasoning[0]).toMatchObject({ state: "failed" })
  })
})


for (const { label, make } of engineCases) {
  describe("Jazz assistant transcript (" + label + ")", () => {
    it("keeps legacy keys intact and isolates explicit conversation keys", async () => {
      const engine = await make()
      try {
        const repo = new ChatRepo(engine)
        const identity = { id: "subject", accountId: "actor", name: "Subject" }
        const legacy = { subjectId: identity.id, accountId: identity.accountId, boardId: "board" }
        const first = jazzThreadScope(identity, "board", "thread:one")
        const second = jazzThreadScope(identity, "board", "thread/one")
        expect(jazzChatKey(legacy)).toBe("jazz-assistant:v1:subject:actor:board")
        expect(jazzChatKey(first)).not.toBe(jazzChatKey(second))
        expect(jazzChatKey(first)).not.toBe(jazzChatKey(legacy))
        const message = jazzMessage(first, "user", "private")
        await repo.mergeMessages(jazzChatKey(first), jazzChatKey(first), [message])
        expect(await repo.getMessages(jazzChatKey(first))).toEqual([{...message,order:0}])
        expect(await repo.getMessages(jazzChatKey(second))).toEqual([])
      } finally { engine.close() }
    })

    it("keeps account/board histories isolated and restores tool outcomes and context", async () => {
      const engine = await make()
      try {
        const repo = new ChatRepo(engine)
        const scope = { subjectId: "subject", accountId: "actor", boardId: "board" }
        const key = jazzChatKey(scope)
        const context = jazzTurnContext(scope.boardId, "folder", ["note", "note"], "Board title")
        const user = jazzMessage(scope, "user", "Edit selected note", context)
        const assistant = withJazzToolResult(jazzMessage(scope, "assistant", "Done"), "navigate",
          {target:"folder"}, {folder_id:"folder",version:2})
        await repo.saveTranscript(key, key, [user, assistant])
        const restored = await repo.getMessages(key)
        const history = toLlmHistory(restored)
        expect(history[0].content).toContain('"board_title":"Board title"')
        expect(history[0].content).toContain('"current_folder":"folder"')
        expect(history[0].content).toContain('"selected_entity_ids":["note"]')
        expect(history[1].content).toContain('name="navigate"')
        expect(history[1].content).toContain('"version":2')
        expect(await repo.getMessages(jazzChatKey({...scope, accountId:"other"}))).toEqual([])
        expect(await repo.getMessages(jazzChatKey({...scope, boardId:"other"}))).toEqual([])
        expect(await repo.listByBoard(scope.boardId)).toEqual([])
      } finally { engine.close() }
    })

    it("keeps overlapping turns and their timestamps without restoring stale history", async () => {
      const engine = await make()
      try {
        const a = new ChatRepo(engine), b = new ChatRepo(engine)
        const scope = { subjectId: "subject", accountId: "actor", boardId: "board" }
        const key = jazzChatKey(scope)
        const u1 = jazzMessage(scope,"user","first"), a1 = jazzMessage(scope,"assistant","")
        const u2 = jazzMessage(scope,"user","second"), a2 = jazzMessage(scope,"assistant","")
        await Promise.all([a.mergeMessages(key,key,[u1,a1]), b.mergeMessages(key,key,[u2,a2])])
        await b.mergeMessages(key,key,[u2,{...a2,content:{markdown:"second finished"}}])
        await a.mergeMessages(key,key,[u1,{...a1,content:{markdown:"first finished"}}])
        const messages = await b.getMessages(key)
        expect(messages).toHaveLength(4)
        expect(messages.find(m=>m.id===a2.id)?.content.markdown).toBe("second finished")
        expect(messages.find(m=>m.id===a1.id)?.content.markdown).toBe("first finished")
        expect(messages.find(m=>m.id===u1.id)?.createdAt).toBe(u1.createdAt)
        expect(u1.createdAt).toBeTruthy()
        expect(JSON.parse(jazzTurnContext("board","folder",[],"Board",{nodeId:"page",kind:"sheet"})).active_page).toEqual({id:"page",type:"sheet"})
        expect(JSON.parse(jazzTurnContext("board",null,[],"Board",null)).active_page).toBeNull()
      } finally { engine.close() }
    })
  })
}
