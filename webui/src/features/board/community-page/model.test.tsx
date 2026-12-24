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

const refs = [
  { blockId: "time", entityId: first, fields: ["text"] },
  { blockId: "route", entityId: middle, fields: ["title"] },
  { blockId: "summary", entityId: first, fields: ["text", "title"] },
]

function withConfig(config: unknown, records = board()) {
  const jsx = "<Widget data={{ communityPage: " + JSON.stringify(config) + " }}><div /></Widget>"
  return records.filter(record => record.kind !== "link").map(record => record.id !== appletId ? record :
    { ...record, payload: { ...record.payload, content: { markdown: jsx } } })
}

const configId = id(10)
const titleMarker = "DIM0 Community Page"
const previewSource = "<Widget data={{ communityPage: true }}><div /></Widget>"

function standaloneConfig(recordId = configId, body = JSON.stringify({ blocks: refs })) {
  return note(recordId, titleMarker, body)
}

function optInPreview(source = previewSource) {
  return row(appletId, 1, { type: "note", style: { type: "applet" }, content: { markdown: source } })
}

function standalone(records = board()) {
  return [standaloneConfig(), ...records.filter(r => r.kind !== "link" && r.id !== appletId)]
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
    expect(page?.blocks.map(({ entityId, version, next }) => [entityId, version, next?.id])).toEqual([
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

  it("keeps the saved legacy Note and arrow identities across updates and refuses a look-alike arrow", () => {
    const saved = board("10:30", 2).map(record =>
      record.id === arrow1 ? { ...record, version: 3 } : record).reverse()
    const savedProjection = projection(saved)
    const page = projectCommunityPage(savedProjection)
    expect(projectCommunityPage(savedProjection, appletId)).toEqual(page)
    expect(page?.appletId).toBe(appletId)
    expect(page?.blocks.map(({ blockId, entityId, version, fields, next }) =>
      [blockId, entityId, version, fields, next])).toEqual([
      [first, first, 2, [{ name: "title", value: "Start" }, { name: "text", value: "10:30" }], { id: arrow1, version: 3 }],
      [middle, middle, 1, [{ name: "title", value: "Route" }, { name: "text", value: "Second" }], { id: arrow2, version: 1 }],
      [last, last, 1, [{ name: "title", value: "Finish" }, { name: "text", value: "Third" }], undefined],
    ])

    const replacement = row(id(12), 1, { type: "link", source: first, target: middle })
    const missingArrow = projection([...saved.filter(record => record.id !== arrow1), replacement])
    expect(projectCommunityPage(missingArrow)).toBeNull()
    expect(projectCommunityPage(missingArrow, appletId)).toBeNull()

    const ordinarySource = '<Widget data={{ label: "communityPage" }}><div /></Widget>'
    expect(isCommunityPageAppletSource(ordinarySource)).toBe(false)
    const ordinaryProjection = projection([...saved.filter(record => record.id !== appletId),
      optInPreview(ordinarySource)])
    expect(projectCommunityPage(ordinaryProjection)).toBeNull()
    expect(projectCommunityPage(ordinaryProjection, appletId)).toBeNull()
  })

  it("projects ordered blocks without arrows and never includes unselected fields", () => {
    const snapshot = projection(withConfig({ blocks: refs }))
    const page = projectCommunityPage(snapshot)
    expect(page).toEqual(projectCommunityPage(snapshot, appletId))
    expect(page?.blocks).toEqual([
      { blockId: "time", entityId: first, version: 1, fields: [{ name: "text", value: "10:00" }] },
      { blockId: "route", entityId: middle, version: 1, fields: [{ name: "title", value: "Route" }] },
      { blockId: "summary", entityId: first, version: 1, fields: [
        { name: "text", value: "10:00" }, { name: "title", value: "Start" },
      ] },
    ])
    expect(JSON.stringify(page)).not.toMatch(/Second|Unbound|properties|updatedBy|Third/)
    expect(projectCommunityPage(snapshot, id(7))).toBeNull()
  })

  it("rejects ambiguous declarations or fields outside the participant contract", () => {
    for (const blocks of [
      [], [refs[0], refs[0]], [{ ...refs[0], fields: [] }], [{ ...refs[0], fields: ["text", "text"] }],
      [{ ...refs[0], fields: ["properties"] }], [{ ...refs[0], blockId: "" }],
      [{ ...refs[0], entityId: "not-an-id" }], [{ ...refs[0], title: "Not a binding" }],
      Array.from({ length: 13 }, (_, i) => ({ ...refs[0], blockId: String(i) })),
    ]) expect(projectCommunityPage(projection(withConfig({ blocks })))).toBeNull()
    expect(projectCommunityPage(projection(withConfig({ blocks: refs, noteIds: [first] })))).toBeNull()
  })

  it("omits all copies of a missing or out-of-scope entity, keeping independent blocks", () => {
    const records = withConfig({ blocks: refs })
    for (const changed of [
      records.filter(r => r.id !== first),
      records.map(r => r.id === first ? { ...r, payload: { ...r.payload, parentId: id(90) } } : r),
      records.map(r => r.id === first ? { ...r, boardId: otherBoard } : r),
      records.map(r => r.id === first ? { ...r, payload: { ...r.payload, style: { type: "file" } } } : r),
    ]) expect(projectCommunityPage(projection(changed))?.blocks.map(b => b.blockId)).toEqual(["route"])
  })

  it("loads a standalone page without Applet records and reuses it for an explicit preview", () => {
    const records = standalone()
    const page = projectCommunityPage(projection(records))
    expect(page?.blocks.map(b => b.blockId)).toEqual(["time", "route", "summary"])
    expect(page?.appletId).toBeUndefined()
    expect(projectCommunityPage(projection(records), appletId)).toBeNull()
    const withApplet = projection([...records, optInPreview()])
    expect(projectCommunityPage(withApplet)).toEqual(page)
    expect(projectCommunityPage(withApplet, appletId)).toEqual(page)
    expect(projectCommunityPage(withApplet, id(7))).toBeNull()
    expect(projectCommunityPage(projection([...records, optInPreview("<Widget><div /></Widget>")]), appletId)).toBeNull()
    expect(projectCommunityPage(projection([optInPreview(), ...board().filter(r => r.id !== appletId)]))).toBeNull()
  })

  it("keeps original IDs and versions in a legacy nested standalone Cards page", () => {
    const rootId = id(90)
    const nested = standalone(board("10:45", 7)).map(record => ({
      ...record,
      version: record.id === middle ? 12 : record.version,
      payload: { ...record.payload, parentId: rootId,
        ...(record.id === configId ? { style: { type: "rectangle" } } : {}) },
    }))
    const snapshot = { ...projection([...nested, standaloneConfig(id(91))]), rootId }
    expect(projectCommunityPage(snapshot)).toEqual({ blocks: [
      { blockId: "time", entityId: first, version: 7, fields: [{ name: "text", value: "10:45" }] },
      { blockId: "route", entityId: middle, version: 12, fields: [{ name: "title", value: "Route" }] },
      { blockId: "summary", entityId: first, version: 7, fields: [
        { name: "text", value: "10:45" }, { name: "title", value: "Start" },
      ] },
    ] })
  })

  it("gives standalone configuration precedence without making native Page depend on JSX", () => {
    const records = standalone()
    const page = projectCommunityPage(projection(records))
    const withLegacy = projection([...records, optInPreview(source)])
    expect(projectCommunityPage(withLegacy)).toEqual(page)
    expect(projectCommunityPage(withLegacy, appletId)).toEqual(page)
    const ambiguousApplets = projection([...withLegacy.records,
      row(id(11), 1, optInPreview().payload)])
    expect(projectCommunityPage(ambiguousApplets)).toEqual(page)
    expect(projectCommunityPage(ambiguousApplets, appletId)).toBeNull()
  })

  it("ignores markers outside the scope and rejects invalid or duplicate in-scope markers without fallback", () => {
    const config = standaloneConfig()
    for (const foreign of [
      { ...config, boardId: otherBoard },
      { ...config, payload: { ...config.payload, parentId: id(90) } },
      { ...config, payload: { ...config.payload, sheetParentId: id(90) } },
    ]) expect(projectCommunityPage(projection([...board(), foreign]))).toEqual(projectCommunityPage(projection()))

    expect(projectCommunityPage(projection([...board(), standaloneConfig(configId, "not json")]))).toBeNull()
    expect(projectCommunityPage(projection([...board(), config, standaloneConfig(id(12))]))).toBeNull()
    const selfSpec = JSON.stringify({ blocks: [...refs, { blockId: "config", entityId: configId, fields: ["text"] }] })
    const page = projectCommunityPage(projection([...board(), standaloneConfig(configId, selfSpec)]))
    expect(page?.blocks.map(b => b.blockId)).toEqual(["time", "route", "summary"])
  })

  it("updates every occurrence in both surfaces; deletion clears only those blocks", () => {
    useBoardAppStore.getState().setBoardScope({ boardId })
    useBoardAppStore.getState().setBoardVisibility("private")
    useBoardAppStore.getState().setBoardRole("owner")
    const editor = createCanvasStore({})
    const participant = createCanvasStore({})
    const owners = [editor, participant].map(store =>
      bindCommunityPageProjection(store, { boardId, rootId: null }, () => true))
    function publish(records: JazzCanvasRecord[]) {
      const entities = [...standalone(records), optInPreview()]
      owners[0].publish({ board_id: boardId, role: "owner", entities }, "owner")
      owners[1].publish({ board_id: boardId, role: "viewer", entities }, "viewer")
    }
    publish(board())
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
    const areas = ["editor", "participant"].map(name => surface.getByTestId(name))
    for (const area of areas) expect(within(area).getAllByText("10:00")).toHaveLength(2)
    for (const [visibility, role] of [["public", "owner"], ["public", "viewer"], ["private", null]] as const) {
      act(() => {
        useBoardAppStore.getState().setBoardVisibility(visibility)
        useBoardAppStore.getState().setBoardRole(role)
      })
      for (const area of areas) expect(within(area).queryAllByText("10:00")).toHaveLength(0)
    }
    act(() => useBoardAppStore.getState().setBoardRole("viewer"))
    for (const area of areas) expect(within(area).getAllByText("10:00")).toHaveLength(2)
    act(() => publish(board("10:30", 2)))
    for (const area of areas) {
      const rows = [...area.querySelectorAll("li")]
      expect(rows.map(row => row.dataset.blockId)).toEqual(["time", "route", "summary"])
      for (const row of [rows[0], rows[2]]) {
        expect(row.dataset.entityId).toBe(first)
        expect(row.dataset.entityVersion).toBe("2")
        expect(within(row).getByText("10:30")).toBeTruthy()
      }
      expect(within(rows[0]).queryByRole("heading")).toBeNull()
      expect(within(rows[1]).queryByText("Second")).toBeNull()
      expect(within(area).queryAllByText("10:00")).toHaveLength(0)
    }
    act(() => publish(board().filter(r => r.id !== first)))
    for (const area of areas) {
      expect([...area.querySelectorAll("li")].map(row => row.dataset.blockId)).toEqual(["route"])
      expect(within(area).queryByText("10:30")).toBeNull()
    }
    act(() => publish(board().filter(r => r.id !== first && r.id !== middle)))
    for (const area of areas) expect(within(area).getByRole("status").textContent).toBe("No records yet.")
    act(() => useBoardAppStore.getState().setBoardScope({ boardId: otherBoard }))
    for (const area of areas) expect(within(within(area).getByRole("status")).getByText("This page is not available yet.")).toBeTruthy()
    expect(within(areas[0]).queryByText("Try opening this page again later.")).toBeNull()
    expect(within(areas[1]).getByText("Try opening this page again later.")).toBeTruthy()
    act(() => owners.forEach(owner => owner.close()))
  })
})
