import { act, render, within } from "@testing-library/react"
import { createCanvasStore } from "@canvas-harness/core"
import { CanvasProvider } from "@canvas-harness/react"
import { afterEach, describe, expect, it } from "vitest"
import { useBoardAppStore } from "../harness/store/board-app-store"
import type { JazzCanvasRecord } from "../jazz/jazz-canvas-api"
import { CommunityPageSurface } from "./community-page-surface"
import { isCommunityPageAppletSource, projectCommunityPage } from "./model"
import { bindCommunityPageProjection, type CommunityPageProjection } from "./projection"


const id = (n: number) => n.toString(16).padStart(32, "0")
const boardId = "11111111-1111-4111-8111-111111111111"
const otherBoard = "22222222-2222-4222-8222-222222222222"
const appletId = id(4)
const first = id(1), middle = id(2), last = id(3)
const arrow1 = id(5), arrow2 = id(6)
const source = '<Widget data={{ communityPage: { noteIds: ["' + first + '", "' + middle + '", "' + last +
  '"], linkIds: ["' + arrow1 + '", "' + arrow2 + '"] } }}><div /></Widget>'

function row(recordId: string, version: number, payload: JazzCanvasRecord["payload"]): JazzCanvasRecord {
  return {
    id: recordId, version, boardId, kind: payload.type === "link" ? "link" : "node",
    updatedBy: "writer",
    payload: { ...payload, id: recordId, graphUid: boardId },
  }
}

function note(recordId: string, title: string, text: string, version = 1): JazzCanvasRecord {
  return row(recordId, version, {
    type: "note", style: { type: "text" }, label: { markdown: title },
    content: { markdown: text }, properties: { internal: "Do not place this in the participant projection" },
  })
}

function board(time = "10:00", version = 1): JazzCanvasRecord[] {
  return [
    row(appletId, 1, { type: "note", style: { type: "applet" }, content: { markdown: source } }),
    note(first, "Start", time, version), note(middle, "Route", "Second"), note(last, "Finish", "Third"),
    row(arrow1, 1, { type: "link", source: first, target: middle }),
    row(arrow2, 1, { type: "link", source: middle, target: last }),
    note(id(7), "Unbound", "Not on the participant page"),
    row(id(8), 1, { type: "link", source: last, target: first }),
  ]
}

function projection(records = board()): CommunityPageProjection {
  return { boardId, rootId: null, accountId: "viewer", publicRead: false, records }
}


afterEach(() => {
  useBoardAppStore.getState().setBoardScope({})
})


describe("explicit community page projection", () => {
  it("uses only the declared Note/Text chain and exactly the same fields for the Applet", () => {
    expect(isCommunityPageAppletSource(source)).toBe(true)
    expect(isCommunityPageAppletSource('<Widget data={{ value: "communityPage" }}><div /></Widget>')).toBe(false)
    const page = projectCommunityPage(projection())
    expect(page).toEqual(projectCommunityPage(projection(), appletId))
    expect(page?.steps.map(({ id: stepId, version, next }) => [stepId, version, next?.id])).toEqual([
      [first, 1, arrow1], [middle, 1, arrow2], [last, 1, undefined],
    ])
    expect(JSON.stringify(page)).not.toMatch(/internal|updatedBy|Unbound|Not on/)
    expect(projectCommunityPage(projection(), id(7))).toBeNull()
  })

  it("does not substitute deleted, foreign-layer, unlinked or ambiguously configured entries", () => {
    expect(projectCommunityPage(projection(board().filter(item => item.id !== first)))).toBeNull()
    expect(projectCommunityPage(projection(board().map(item => item.id === first
      ? { ...item, payload: { ...item.payload, parentId: id(9) } } : item)))).toBeNull()
    expect(projectCommunityPage(projection(board().map(item => item.id === arrow1
      ? { ...item, payload: { ...item.payload, target: last } } : item)))).toBeNull()
    expect(projectCommunityPage(projection([...board(), row(id(9), 1, {
      type: "note", style: { type: "applet" }, content: { markdown: source },
    })]))).toBeNull()
  })

  it("renders two independent view stores live with identical IDs/versions, then clears on scope change", () => {
    useBoardAppStore.getState().setBoardScope({ boardId })
    const editor = createCanvasStore({})
    const participant = createCanvasStore({})
    const owners = [editor, participant].map(store =>
      bindCommunityPageProjection(store, { boardId, rootId: null }, () => true))
    function publish(time: string, version: number) {
      owners[0].publish({ board_id: boardId, role: "owner", entities: board(time, version) }, "owner")
      owners[1].publish({ board_id: boardId, role: "viewer", entities: board(time, version) }, "viewer")
    }
    publish("10:00", 1)
    const surface = render(
      <>
        <div data-testid="editor">
          <CanvasProvider store={editor}><CommunityPageSurface density="preview" appletId={appletId} /></CanvasProvider>
        </div>
        <div data-testid="participant">
          <CanvasProvider store={participant}><CommunityPageSurface density="full" /></CanvasProvider>
        </div>
      </>,
    )
    for (const name of ["editor", "participant"]) expect(within(surface.getByTestId(name)).getByText("10:00")).toBeTruthy()
    act(() => publish("10:30", 2))
    for (const name of ["editor", "participant"]) {
      const area = surface.getByTestId(name)
      const value = within(area).getByText("10:30")
      expect(value.closest("li")?.getAttribute("data-entity-id")).toBe(first)
      expect(value.closest("li")?.getAttribute("data-entity-version")).toBe("2")
      expect(within(area).queryByText("10:00")).toBeNull()
    }
    act(() => useBoardAppStore.getState().setBoardScope({ boardId: otherBoard }))
    expect(surface.queryAllByText("10:30")).toHaveLength(0)
    act(() => owners.forEach(owner => owner.close()))
  })
})
