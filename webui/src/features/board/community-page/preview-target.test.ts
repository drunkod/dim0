import { describe, expect, it } from "vitest"
import type { JazzCanvasRecord } from "../jazz/jazz-canvas-api"
import type { ConfirmedBoardProjection } from "../view-data/confirmed-board"
import { configurationTitle } from "./authoring"
import { isCommunityPageAppletSource, projectCommunityPage } from "./model"
import { COMMUNITY_PAGE_PREVIEW_SOURCE, findCommunityPreviewTarget, resolveCommunityPreviewTarget } from "./preview-target"

const boardId = "11111111-1111-4111-8111-111111111111"
const otherBoard = "22222222-2222-4222-8222-222222222222"
const id = (n: number) => n.toString(16).padStart(32, "0")
const ref = { blockId: "time", entityId: id(1), fields: ["text"] }
const fromData = (value: unknown) => "<Widget data={{ communityPage: " + JSON.stringify(value) + " }}><div /></Widget>"

function row(n: number, style: string, title: string, body: string): JazzCanvasRecord {
  return { id: id(n), boardId, kind: "node", version: 1, updatedBy: "writer",
    payload: { type: "note", id: id(n), graphUid: boardId, style: { type: style },
      label: { markdown: title }, content: { markdown: body } } }
}
const event = row(1, "text", "Meet", "10:00")
const config = row(2, "text", configurationTitle, JSON.stringify({ blocks: [ref] }))
const applet = (n = 3, source = COMMUNITY_PAGE_PREVIEW_SOURCE) => row(n, "applet", "Preview", source)
const regular = applet(4, '<Widget data={{ value: "communityPage" }}><div /></Widget>')
const snapshot = (...records: JazzCanvasRecord[]): ConfirmedBoardProjection =>
  ({ boardId, rootId: null, accountId: "editor", publicRead: false, records })

describe("native preview targeting over confirmed records", () => {
  it("uses the renderer opt-in and returns the same saved Page for the existing Applet", () => {
    const confirmed = snapshot(event, config, regular, applet())
    expect(isCommunityPageAppletSource(COMMUNITY_PAGE_PREVIEW_SOURCE)).toBe(true)
    expect(resolveCommunityPreviewTarget(confirmed)).toEqual({ status: "existing", id: id(3) })
    expect(projectCommunityPage(confirmed, findCommunityPreviewTarget(confirmed)!)).toEqual(projectCommunityPage(confirmed))
  })

  it("permits creation only for a configured private Page without a bound preview", () => {
    expect(resolveCommunityPreviewTarget(snapshot(event, config, regular))).toEqual({ status: "absent" })
    for (const input of [null, snapshot(), snapshot(event, regular), { ...snapshot(event, config), publicRead: true },
      { ...snapshot(event, config, applet()), accountId: "" }])
      expect(resolveCommunityPreviewTarget(input)).toEqual({ status: "unavailable" })
  })

  it("ignores ordinary, foreign, nested, sheet-child, unversioned, non-node and stale-identity Applets", () => {
    const a = applet()
    const invalidRows: JazzCanvasRecord[] = [
      { ...a, boardId: otherBoard }, { ...a, payload: { ...a.payload, graphUid: otherBoard } },
      { ...a, payload: { ...a.payload, parentId: id(8) } }, { ...a, payload: { ...a.payload, sheetParentId: null } },
      { ...a, payload: { ...a.payload, id: id(8) } }, { ...a, version: 0 }, { ...a, kind: "link" }, regular,
    ]
    for (const ignored of invalidRows)
      expect(resolveCommunityPreviewTarget(snapshot(event, config, ignored))).toEqual({ status: "absent" })
    const childRows = [event, config, a].map(r => ({ ...r, payload: { ...r.payload, parentId: id(8) } }))
    expect(findCommunityPreviewTarget({ ...snapshot(...childRows, applet(9)), rootId: id(8) })).toBe(id(3))
  })

  it("does not pick an arbitrary ID or authorize another create when opt-ins are ambiguous", () => {
    for (const declarations of [[applet(3), applet(5)], [applet(5), applet(3)]]) {
      const confirmed = snapshot(event, config, ...declarations)
      expect(resolveCommunityPreviewTarget(confirmed)).toEqual({ status: "ambiguous" })
      expect(findCommunityPreviewTarget(confirmed)).toBeNull()
    }
  })

  it("only reuses a legacy declaration if it can render the native Page", () => {
    const legacy = applet(3, fromData({ blocks: [ref] }))
    for (const confirmed of [snapshot(event, legacy), snapshot(event, config, legacy)]) {
      expect(findCommunityPreviewTarget(confirmed)).toBe(legacy.id)
      expect(projectCommunityPage(confirmed, legacy.id)).toEqual(projectCommunityPage(confirmed))
    }
    for (const confirmed of [snapshot(event, applet()), snapshot(event, config, applet(3, fromData(false))),
      snapshot(event, applet(3, fromData({ noteIds: [id(1), id(4)], linkIds: [id(6)] })))])
      expect(resolveCommunityPreviewTarget(confirmed)).toEqual({ status: "invalid" })
  })

  it("uses no draft or last-seen target after removal or loss of the confirmed scope", () => {
    const confirmed = snapshot(event, config, regular)
    const unsaved = applet(4) // A local edit of the ordinary Applet has not been published.
    expect(findCommunityPreviewTarget(confirmed)).toBeNull()
    expect(findCommunityPreviewTarget(snapshot(event, config, unsaved))).toBe(unsaved.id)
    expect(resolveCommunityPreviewTarget(snapshot(event, config))).toEqual({ status: "absent" })
    expect(findCommunityPreviewTarget(null)).toBeNull()
  })
})
