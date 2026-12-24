import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { CanvasStore } from "@canvas-harness/core"
import { JazzCanvasApiError, type JazzCanvasRecord } from "../jazz/jazz-canvas-api"
import type { ConfirmedBoardProjection } from "../view-data/confirmed-board"
import { configurationTitle, readAuthoring } from "./authoring"
import { resolveTemplate } from "./view-registry"
import { QueueRankSection } from "./queue-rank-editor"
import { applyAccountLocale, clearAccountLocale, localeSessionEpoch } from "@/i18n"

const mocked = vi.hoisted(() => ({ patch: vi.fn(), current: vi.fn(), state: vi.fn() }))
vi.mock("../harness/store/board-app-store", () => ({ useBoardAppStore: { getState: mocked.state } }))
vi.mock("../view-data/confirmed-board", () => ({ readConfirmedBoardProjection: mocked.current }))
vi.mock("../jazz/jazz-canvas-api", async importOriginal => ({
  ...await importOriginal<typeof import("../jazz/jazz-canvas-api")>(), patchJazzCanvasMarkdown: mocked.patch,
}))

const store = {} as CanvasStore
const frameId = "10".repeat(16), id = "20".repeat(16), another = "30".repeat(16)
const boardId = "board", accountId = "editor"
function row(id: string, type: string, x: number, title: string, markdown: string, version = 1): JazzCanvasRecord {
  return { id, version, kind: "node", boardId, updatedBy: "editor", payload: {
    id, graphUid: boardId, type: "note", style: { type }, label: { markdown: title }, content: { markdown },
    properties: { nodePosition: { position: { x, y: 0 } }, nodeSize: { size: { width: 10, height: 10 } } },
  } }
}
const configData = { template: "performance-queue", frameId }
const cfg = row("00".repeat(16), "text", 0, configurationTitle, JSON.stringify(configData))
const frame = row(frameId, "slide", 0, "Area", "")
const text = "  Long preserved markdown\r\n".repeat(105)
const performer = row(id, "rectangle", 0, "Anna", text, 7)
const excluded = row(another, "text", 5, "Out", "Порядок: 1\noutside") // right edge is excluded
const snapshot = (...notes: JazzCanvasRecord[]): ConfirmedBoardProjection =>
  ({ boardId, accountId, rootId: null, publicRead: false, records: [cfg, frame, ...notes] })
const base = snapshot(performer, excluded)
const state = { boardId, rootId: null, boardRole: "member", boardVisibility: "private", viewMode: "board", canEdit: true }
const show = (s = base) => render(<QueueRankSection store={store} snapshot={s} canConfigure={true} />)
const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name })
const open = () => fireEvent.click(button("Edit performance order"))
const rank = () => screen.getByRole<HTMLInputElement>("spinbutton", { name: "Performance rank" })
const change = (value: string) => fireEvent.change(rank(), { target: { value } })
const save = () => fireEvent.click(button("Save rank"))
beforeEach(() => {
  vi.resetAllMocks()
  mocked.current.mockReturnValue(base)
  mocked.state.mockReturnValue(state)
  mocked.patch.mockResolvedValue({})
})
afterEach(() => { cleanup(); clearAccountLocale() })

describe("queue rank authoring", () => {
  it("constrains long performer and number inputs under Russian labels without changing the saved record", () => {
    const title = "ДлинноеНазваниеИсполнителя".repeat(7)
    applyAccountLocale("ru", 1, localeSessionEpoch())
    show(snapshot(row(id, "rectangle", 0, title, "Порядок: 2\nnotes")))
    fireEvent.click(button("Изменить порядок выступлений"))
    const form = screen.getByRole("form", { name: "Изменить порядок выступлений" })
    const select = screen.getByLabelText<HTMLSelectElement>("Исполнитель")
    const input = screen.getByRole<HTMLInputElement>("spinbutton", { name: "Номер в очереди" })
    for (const control of [select, input]) {
      for (const cls of ["block", "w-full", "min-w-0", "max-w-full"]) expect(control.classList.contains(cls)).toBe(true)
    }
    expect(form.classList.contains("max-w-full")).toBe(true)
    expect(form.querySelector("fieldset")?.classList.contains("min-w-0")).toBe(true)
    expect(screen.getByRole("option", { name: title }).textContent).toBe(title)
    expect(select.value).toBe(id)
    expect(input.value).toBe("2")
    fireEvent.change(input, { target: { value: "3" } })
    expect(button("Сохранить номер").parentElement?.classList.contains("flex-wrap")).toBe(true)
    expect(mocked.patch).not.toHaveBeenCalled()
  })

  it.each(["en", "ru"] as const)("disambiguates equally named and unnamed performers, keeps sparse ranks and sends only the selected ID (%s)", async language => {
    applyAccountLocale(language, 1, localeSessionEpoch())
    const title = "A remarkably long shared name ".repeat(5).trim()
    const third = "40".repeat(16), fourth = "50".repeat(16)
    const s = snapshot(row(another, "text", 0, title, "Порядок: 70\nB", 4),
      row(id, "rectangle", 0, title, "Порядок: 2\nA", 9),
      row(fourth, "text", 1, " ", ""), row(third, "rectangle", 0, "", ""))
    mocked.current.mockReturnValue(s)
    show(s)
    fireEvent.click(button(language === "ru" ? "Изменить порядок выступлений" : "Edit performance order"))
    const select = screen.getByRole<HTMLSelectElement>("combobox")
    const ranked = language === "ru" ? "Номер 70" : "Rank 70"
    const option = screen.getByRole<HTMLOptionElement>("option", { name: ranked + " · " + title })
    expect(option.value).toBe(another)
    const unnamed = language === "ru" ? "Без названия" : "Untitled"
    const names = screen.getAllByRole<HTMLOptionElement>("option").filter(o => o.textContent?.includes(unnamed))
    expect(names).toHaveLength(2)
    expect(new Set(names.map(o => o.textContent)).size).toBe(2)
    expect(names.every(o => !o.textContent?.includes(o.value))).toBe(true)
    const nameForLeftCard = names.find(o => o.value === third)?.textContent
    expect(nameForLeftCard).toContain(language === "ru" ? "Карточка 1 из 2" : "Card 1 of 2")
    fireEvent.change(select, { target: { value: another } })
    expect(select.selectedOptions[0]).toBe(option)
    const selected = document.getElementById(select.getAttribute("aria-describedby")!)
    expect(selected?.textContent).toContain(title)
    expect(selected?.textContent).toContain(ranked)
    expect(selected?.classList.contains("break-words")).toBe(true)
    const input = screen.getByRole<HTMLInputElement>("spinbutton")
    expect(input.value).toBe("70")
    expect(mocked.patch).not.toHaveBeenCalled()
    fireEvent.change(input, { target: { value: "72" } })
    fireEvent.click(button(language === "ru" ? "Сохранить номер" : "Save rank"))
    await waitFor(() => expect(mocked.patch).toHaveBeenCalledTimes(1))
    expect(mocked.patch).toHaveBeenCalledWith(boardId, another, 4, expect.any(String),
      { content_markdown: "Порядок: 72\nB" }, accountId)
  })
  it.each(["en", "ru"] as const)("does not announce rollback when the rank acknowledgement is lost (%s)", async language => {
    applyAccountLocale(language, 1, localeSessionEpoch())
    mocked.patch.mockRejectedValue(new TypeError("fetch interrupted"))
    const view = show()
    fireEvent.click(button(language === "ru" ? "Изменить порядок выступлений" : "Edit performance order"))
    const input = screen.getByRole<HTMLInputElement>("spinbutton")
    fireEvent.change(input, { target: { value: "71" } })
    fireEvent.click(button(language === "ru" ? "Сохранить номер" : "Save rank"))
    const unknown = language === "ru" ? "Не удалось подтвердить" : "Could not confirm"
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain(unknown))
    expect(button(language === "ru" ? "Сохранить номер" : "Save rank").disabled).toBe(true)
    fireEvent.submit(screen.getByRole("form"))
    view.rerender(<QueueRankSection store={store} snapshot={snapshot({ ...performer, version: 8 })} canConfigure />)
    expect(screen.getAllByRole("alert")).toHaveLength(1)
    expect(screen.getByRole("alert").textContent).toContain(unknown)
    expect(input.value).toBe("71")
    expect(mocked.patch).toHaveBeenCalledTimes(1)
  })
  it("offers a usable recovery when the queue configuration changes (selection is disabled)", () => {
    const view = show(); open(); change("7")
    const updated = { ...base, records: [{ ...cfg, version: 2 }, frame, performer] }
    view.rerender(<QueueRankSection store={store} snapshot={updated} canConfigure />)
    expect(screen.getByRole<HTMLSelectElement>("combobox").disabled).toBe(true)
    expect(screen.getByRole("alert").textContent).toContain("Cancel and reopen")
    expect(button("Save rank").disabled).toBe(true)
    expect(rank().value).toBe("7")
    expect(mocked.patch).not.toHaveBeenCalled()
  })
  it("includes an unranked note, preserves ID/title/full markdown, projects it only after save", async () => {
    show(); open()
    expect(screen.getAllByRole("option").map(o => o.textContent)).toEqual(["Choose a performer", "Anna"])
    expect(screen.getByLabelText<HTMLSelectElement>("Performer").value).toBe(id)
    expect(button("Save rank").disabled).toBe(true)
    change("70")
    expect(mocked.patch).not.toHaveBeenCalled()
    const projection = (s: ConfirmedBoardProjection) => resolveTemplate("performance-queue")!.project(configData, readAuthoring(s).data)
    expect(projection(base)).toEqual([])
    save()
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Order saved."))
    expect(mocked.patch).toHaveBeenCalledTimes(1)
    expect(mocked.patch).toHaveBeenCalledWith(boardId, id, 7, expect.any(String),
      { content_markdown: "Порядок: 70\r\n" + text }, accountId)
    const updated = row(id, "rectangle", 0, "Anna", mocked.patch.mock.calls[0][4].content_markdown, 8)
    const other = row(another, "text", 0, "Other", "Порядок: 5\ncontent")
    const blocks = projection(snapshot(updated, other))!
    expect(blocks.map(item => item.entityId)).toEqual([another, id])
    expect(blocks[1].fields[0].value).toBe("Anna")
    expect(blocks[1].fields[1].value).not.toContain("Порядок:")
  })
  it("never guesses between multiple eligible notes and never saves on select, input or cancellation", () => {
    show(snapshot(performer, row(another, "text", 0, "Bob", "Порядок: 3\nnotes")))
    open()
    const select = screen.getByLabelText<HTMLSelectElement>("Performer")
    expect(select.value).toBe("")
    fireEvent.change(select, { target: { value: another } })
    expect(rank().value).toBe("3")
    change("4")
    fireEvent.click(button("Cancel"))
    expect(mocked.patch).not.toHaveBeenCalled()
  })
  it.each(["record update", "removed", "left frame", "viewer", "changed board", "public", "different account", "changed config", "switched to Page", "lost editing capability"] as const)(
    "revalidates on Save after %s and keeps input without any write", async reason => {
      show(); open(); change("12")
      if (reason === "record update") mocked.current.mockReturnValue(snapshot({ ...performer, version: 8 }))
      if (reason === "removed") mocked.current.mockReturnValue(snapshot())
      if (reason === "left frame") mocked.current.mockReturnValue(snapshot(row(id, "rectangle", 10, "Anna", text, 7)))
      if (reason === "viewer") mocked.state.mockReturnValue({ ...state, boardRole: "viewer" })
      if (reason === "changed board") mocked.state.mockReturnValue({ ...state, boardId: "other" })
      if (reason === "public") mocked.current.mockReturnValue({ ...base, publicRead: true })
      if (reason === "different account") mocked.current.mockReturnValue({ ...base, accountId: "other" })
      if (reason === "changed config") mocked.current.mockReturnValue({ ...base, records: [{ ...cfg, version: 2 }, frame, performer] })
      if (reason === "switched to Page") mocked.state.mockReturnValue({ ...state, viewMode: "page" })
      if (reason === "lost editing capability") mocked.state.mockReturnValue({ ...state, canEdit: false })
      save()
      expect(screen.getByRole("alert").textContent).toContain("rank was not saved")
      expect(rank().value).toBe("12")
      expect(mocked.patch).not.toHaveBeenCalled()
    })
  it("disables a known stale render until the performer is deliberately selected again", () => {
    const { rerender } = show()
    open(); change("12")
    expect(button("Save rank").disabled).toBe(false)
    const updated = snapshot(row(id, "rectangle", 0, "Anna", "Порядок: 11\n" + text, 8), excluded)
    mocked.current.mockReturnValue(updated)
    rerender(<QueueRankSection store={store} snapshot={updated} canConfigure />)
    const select = screen.getByLabelText<HTMLSelectElement>("Performer")
    expect(select.value).toBe("")
    expect(rank().value).toBe("12")
    expect(button("Save rank").disabled).toBe(true)
    expect(screen.getByRole("alert").textContent).toContain("rank was not saved")
    fireEvent.change(select, { target: { value: id } })
    expect(rank().value).toBe("11")
    expect(button("Save rank").disabled).toBe(false)
    expect(screen.queryByRole("alert")).toBeNull()
    expect(mocked.patch).not.toHaveBeenCalled()
  })
  it("server-side CAS rejects a race after the local check without retrying or rebasing the draft", async () => {
    mocked.patch.mockRejectedValue(new JazzCanvasApiError(409, "patch"))
    show(); open(); change("9"); save()
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("rank was not saved"))
    expect(rank().value).toBe("9")
    expect(button("Save rank").disabled).toBe(true)
    fireEvent.submit(screen.getByRole("form"))
    expect(mocked.patch).toHaveBeenCalledTimes(1)
    expect(mocked.patch.mock.calls[0][2]).toBe(7)
  })
  it("has no edit control for viewer, public data, other templates, and no eligible notes", () => {
    const { rerender } = render(<QueueRankSection store={store} snapshot={base} canConfigure={false} />)
    const ctl = () => screen.queryByText("Edit performance order")
    expect(ctl()).toBeNull()
    rerender(<QueueRankSection store={store} snapshot={{ ...base, publicRead: true }} canConfigure />)
    expect(ctl()).toBeNull()
    rerender(<QueueRankSection store={store} snapshot={{ ...base, records: [performer] }} canConfigure />)
    expect(ctl()).toBeNull()
    rerender(<QueueRankSection store={store} snapshot={snapshot(excluded)} canConfigure />)
    expect(button("Edit performance order").disabled).toBe(true)
    expect(screen.getByText("No performers in this frame.")).toBeTruthy()
  })
})
