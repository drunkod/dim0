import { describe, expect, it } from "vitest"
import { jazzBoardTools } from "./board-tools"
import { jazzCanvasPageQuery } from "@/features/board/jazz/jazz-canvas-api"


describe("native assistant role-scoped discovery", () => {
  const reads = ["doc_search", "get_applet_state", "get_canvas_entity", "learn_generate_applet", "learn_generate_diagram", "learn_generate_html_widget", "list_canvas_entities", "navigate", "search_notes"]

  it("only offers committed board reads to a viewer", () => {
    const tools = jazzBoardTools("board", null, false, () => {})
    expect(tools.map(tool => tool.name).sort()).toEqual(reads)
  })

  it("validates the shared canvas page query without accepting board overrides", () => {
    expect(jazzCanvasPageQuery.safeParse({parent_id:null,cursor:null}).success).toBe(true)
    expect(jazzCanvasPageQuery.safeParse({}).success).toBe(true)
    for (const invalid of [{board_id:"other"},{kind:"edge"},{parent_id:"bad"},{node_type:"Upper"},{cursor:"bad cursor"},{limit:501}])
      expect(jazzCanvasPageQuery.safeParse(invalid).success).toBe(false)
  })

  it("offers state version zero to a writer and rejects attempts to change board scope", () => {
    const tool = jazzBoardTools("board", null, true, () => {}).find(t => t.name === "update_applet_state")
    const input = { note_id: "00000000-0000-4000-8000-000000000001", expected_version: 0, value: { count: 1 } }
    expect(tool?.parameters.safeParse(input).success).toBe(true)
    expect(tool?.parameters.safeParse({ ...input, board_id: "another" }).success).toBe(false)
    expect(tool?.parameters.safeParse({ ...input, expected_version: -1 }).success).toBe(false)
  })

  it("edits one markdown field and rejects ambiguous or empty patches", () => {
    const tool = jazzBoardTools("board", null, true, () => {}).find(t => t.name === "edit_note")
    const base = { entity_id: "00000000-0000-4000-8000-000000000001", expected_version: 1, request_id: "body" }
    expect(tool?.parameters.safeParse({ ...base, markdown: "New body" }).success).toBe(true)
    expect(tool?.parameters.safeParse({ ...base, title: "New title" }).success).toBe(true)
    expect(tool?.parameters.safeParse({ ...base, title: "New title", markdown: "New body" }).success).toBe(false)
    expect(tool?.parameters.safeParse({...base, applet_source:"<Widget />"}).success).toBe(true)
    expect(tool?.parameters.safeParse({...base, applet_source:"<Widget />", markdown:"Body"}).success).toBe(false)
    expect(tool?.parameters.safeParse(base).success).toBe(false)
    expect(tool?.parameters.safeParse({ ...base, markdown: "x".repeat(16001) }).success).toBe(false)
  })

  it("requires explicit confirmation and a stable versioned request for note restore", () => {
    const tool = jazzBoardTools("board", null, true, () => {}).find(t => t.name === "restore_latest_note_revision")
    const base = { entity_id: "00000000-0000-4000-8000-000000000001", expected_version: 2, request_id: "restore-1" }
    expect(tool?.parameters.safeParse(base).success).toBe(true)
    expect(tool?.parameters.safeParse({ ...base, confirmation: true }).success).toBe(false)
    expect(tool?.parameters.safeParse({ ...base, expected_version: 0 }).success).toBe(false)
    expect(tool?.parameters.safeParse({ ...base, board_id: "another" }).success).toBe(false)
  })

})
