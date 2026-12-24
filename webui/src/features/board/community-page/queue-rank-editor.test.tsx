import { createHash } from "node:crypto"
import { useState } from "react"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { CanvasStore } from "@canvas-harness/core"
import { JazzCanvasApiError, type JazzCanvasRecord } from "../jazz/jazz-canvas-api"
import type { ConfirmedBoardProjection } from "../view-data/confirmed-board"
import { configurationTitle, readAuthoring } from "./authoring"
import { resolveTemplate } from "./view-registry"
import { QueueRankSection } from "./queue-rank-editor"
import { useQueueRankAttemptOwner } from "./queue-rank-save"
import { applyAccountLocale, clearAccountLocale, localeSessionEpoch, translateCopy } from "@/i18n"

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
// Independent receipt derivation from the existing server contract, not an
// echo of the implementation's return or an arbitrary successful response.
function receiptUuid(...parts: string[]) {
  const b = createHash("sha256").update(parts.join("\0")).digest().subarray(0, 16)
  b[6] = (b[6] & 15) | 80; b[8] = (b[8] & 63) | 128
  const h = b.toString("hex")
  return [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20)].join("-")
}
function receipt(args: unknown[], replayed = false) {
  const [boardId, id, previousVersion, requestId, patch, accountId] = args as [string, string, number, string, { content_markdown: string }, string]
  const version = previousVersion + 1
  const receiptId = receiptUuid("dim0:canvas-patch:receipt:v1", boardId, accountId, requestId)
  return { id, boardId, kind: "node", version, updatedBy: accountId, previousVersion, replayed, receiptId,
    eventId: receiptUuid("dim0:canvas-patch:event:v1", receiptId), payload: { id, graphUid: boardId, version,
      type: "note", style: { type: "rectangle" }, content: { markdown: patch.content_markdown } } }
}
beforeEach(() => {
  vi.resetAllMocks()
  mocked.current.mockReturnValue(base)
  mocked.state.mockReturnValue(state)
  mocked.patch.mockImplementation(async (...args) => receipt(args))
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
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Order saved. Waiting for the current Board."))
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
    mocked.patch.mockRejectedValue(new JazzCanvasApiError(409, "patch", "Canvas version conflict"))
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
  it("never dispatches Save when the native Viewer projection precedes the still-editable chrome", () => {
    show(); open(); change("12")
    mocked.current.mockReturnValue({ ...base, nativeRole: "viewer" })
    save()
    expect(mocked.patch).not.toHaveBeenCalled()
    expect(rank().value).toBe("12")
  })
  it("does not discard an unknown rank outcome on blank-to-same-performer reselection", async () => {
    mocked.patch.mockRejectedValueOnce(new TypeError("lost response"))
    show(); open(); change("12"); save()
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Could not confirm"))
    const select = screen.getByLabelText<HTMLSelectElement>("Performer")
    fireEvent.change(select, { target: { value: "" } })
    fireEvent.change(select, { target: { value: id } })
    change("13")
    expect(button("Save rank").disabled).toBe(true)
    fireEvent.submit(screen.getByRole("form"))
    expect(mocked.patch).toHaveBeenCalledTimes(1)
  })

  it("replays exactly the original rank after a lost response despite a different new selection and input", async () => {
    const other = row(another, "text", 1, "Bob", "Порядок: 70\nB", 5)
    const current = { ...snapshot(performer, other), nativeRole: "member" as const }
    mocked.current.mockReturnValue(current)
    mocked.patch.mockRejectedValueOnce(new TypeError("lost response"))
    const view = show(current); open()
    const select = screen.getByLabelText<HTMLSelectElement>("Performer")
    fireEvent.change(select, { target: { value: id } }); change("12"); save()
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Original rank: 12"))
    const original = [...mocked.patch.mock.calls[0]]
    fireEvent.change(select, { target: { value: another } }); change("73")
    expect(button("Save rank").disabled).toBe(true)
    mocked.patch.mockImplementationOnce(async (...args) => receipt(args, true))
    fireEvent.click(button("Retry original rank save"))
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("original rank save was confirmed"))
    expect(mocked.patch.mock.calls).toEqual([original, original])
    expect(rank().value).toBe("73")
    expect(button("Save rank").disabled).toBe(false)
    save()
    await waitFor(() => expect(mocked.patch).toHaveBeenCalledTimes(3))
    expect(mocked.patch.mock.calls[2][1]).toBe(another)
    expect(mocked.patch.mock.calls[2][3]).not.toBe(original[3])
    view.unmount()
  })
  it("retains an unknown outcome across Cancel and owner-preserved close/reopen", async () => {
    function Host() {
      const owner = useQueueRankAttemptOwner()
      const [visible, setVisible] = useState(true)
      return <><button onClick={() => setVisible(!visible)}>Toggle host</button>
        {visible && <QueueRankSection store={store} snapshot={base} canConfigure owner={owner} />}</>
    }
    mocked.patch.mockRejectedValueOnce(new TypeError("lost response"))
    render(<Host />); open(); change("12"); save()
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Original rank: 12"))
    fireEvent.click(button("Cancel"))
    expect(screen.getByRole("alert").textContent).toContain("Original rank: 12")
    fireEvent.click(button("Toggle host")); fireEvent.click(button("Toggle host"))
    expect(screen.getByRole("alert").textContent).toContain("Original rank: 12")
    open(); change("13")
    expect(button("Save rank").disabled).toBe(true)
    mocked.patch.mockImplementationOnce(async (...args) => receipt(args, false))
    fireEvent.click(button("Retry original rank save"))
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("original rank save was confirmed"))
    expect(mocked.patch.mock.calls[1]).toEqual(mocked.patch.mock.calls[0])
    expect(rank().value).toBe("13")
    expect(button("Save rank").disabled).toBe(true) // no newer confirmed row yet
  })
  it.each(["en", "ru"] as const)("keeps the original receipt visible after collapsed retry, owner-preserved reopen and current projection (%s)", async language => {
    applyAccountLocale(language, 1, localeSessionEpoch())
    const t = (copy: string) => translateCopy(language, copy)
    function Host({ current }: { current: ConfirmedBoardProjection }) {
      const owner = useQueueRankAttemptOwner()
      const [visible, setVisible] = useState(true)
      return <><button onClick={() => setVisible(!visible)}>Toggle host</button>
        {visible && <QueueRankSection store={store} snapshot={current} canConfigure owner={owner} />}</>
    }
    mocked.patch.mockRejectedValueOnce(new TypeError("lost response"))
    const view = render(<Host current={base} />)
    const openLocalized = () => fireEvent.click(button(t("Edit performance order")))
    openLocalized()
    fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "12" } })
    fireEvent.click(button(t("Save rank")))
    await waitFor(() => expect(button(t("Retry original rank save"))).toBeTruthy())
    fireEvent.click(button(t("Cancel")))
    expect(screen.queryByRole("form")).toBeNull()
    mocked.patch.mockImplementationOnce(async (...args) => receipt(args, true))
    fireEvent.click(button(t("Retry original rank save")))
    await waitFor(() => {
      expect(screen.getByRole("status").textContent).toContain(t("The original rank save was confirmed."))
      expect(screen.getByRole("status").textContent).toContain(t("Waiting for the current Board."))
      if (language === "ru") expect(screen.getByRole("status").textContent).toContain("Исходное сохранение номера подтверждено. Ожидание обновления доски.")
    })
    expect(mocked.patch.mock.calls).toEqual([mocked.patch.mock.calls[0], mocked.patch.mock.calls[0]])
    expect(screen.queryByRole("alert")).toBeNull()
    fireEvent.click(button("Toggle host")); fireEvent.click(button("Toggle host"))
    expect(screen.getByRole("status").textContent).toContain(t("The original rank save was confirmed."))
    expect(screen.getByRole("status").textContent).toContain(t("Waiting for the current Board."))
    const body = mocked.patch.mock.calls[0][4].content_markdown
    const current = snapshot(row(id, "rectangle", 0, "Anna", body, 8), excluded)
    mocked.current.mockReturnValue(current)
    view.rerender(<Host current={current} />)
    expect(screen.getByRole("status").textContent).toContain(t("The original rank save was confirmed."))
    expect(screen.getByRole("status").textContent).not.toContain(t("Waiting for the current Board."))
    openLocalized()
    expect(screen.getByRole<HTMLInputElement>("spinbutton").value).toBe("12")
    expect(mocked.patch).toHaveBeenCalledTimes(2)
  })

  function StatusHost({ current }: { current: ConfirmedBoardProjection }) {
    const owner = useQueueRankAttemptOwner()
    const [visible, setVisible] = useState(true)
    return <><button onClick={() => setVisible(!visible)}>Toggle host</button>
      {visible && <QueueRankSection store={store} snapshot={current} canConfigure owner={owner} />}</>
  }
  it.each([
    ["en", false], ["en", true], ["ru", false], ["ru", true],
  ] as const)("distinguishes rejection of B from A's prior receipt across reopen (%s, close while pending=%s)", async (language, closeWhilePending) => {
    applyAccountLocale(language, 1, localeSessionEpoch())
    const t = (copy: string, values?: Record<string, string>) => translateCopy(language, copy, values)
    const bob = row(another, "text", 0, "Bob", "Порядок: 3\nB", 9)
    const initial = snapshot(performer, bob)
    mocked.current.mockReturnValue(initial)
    const view = render(<StatusHost current={initial} />)
    const edit = (target: string, input: string) => {
      fireEvent.click(button(t("Edit performance order")))
      fireEvent.change(screen.getByRole("combobox"), { target: { value: target } })
      fireEvent.change(screen.getByRole("spinbutton"), { target: { value: input } })
      fireEvent.click(button(t("Save rank")))
    }
    edit(id, "12")
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain(t("Order saved.")))
    const original = mocked.patch.mock.calls[0]
    const observed = snapshot(row(id, "rectangle", 0, "Anna", original[4].content_markdown, 8), bob)
    mocked.current.mockReturnValue(observed)
    view.rerender(<StatusHost current={observed} />)
    let reject!: (reason: unknown) => void
    mocked.patch.mockImplementationOnce(() => new Promise((_resolve, fail) => { reject = fail }))
    edit(another, "4")
    await waitFor(() => expect(mocked.patch).toHaveBeenCalledTimes(2))
    expect(mocked.patch.mock.calls[1][1]).toBe(another)
    expect(mocked.patch.mock.calls[1][3]).not.toBe(original[3])
    if (closeWhilePending) fireEvent.click(button("Toggle host"))
    reject(new JazzCanvasApiError(409, "patch", "Canvas version conflict"))
    if (closeWhilePending) fireEvent.click(button("Toggle host"))
    const sentRejected = t("Rank {{rank}} for {{performer}} was sent, but the server rejected it.", { rank: "4", performer: "Bob" })
    const verify = async () => {
      await waitFor(() => expect(screen.getByRole("alert").textContent).toContain(sentRejected))
      expect(screen.getByRole("status").textContent).toContain(t("The previous rank save was confirmed."))
      expect(screen.queryByText(t("The previous rank save was confirmed. Your current input was not submitted."), { exact: false })).toBeNull()
      expect(screen.queryByText(t("Order saved."), { exact: false })).toBeNull()
      expect(screen.queryByRole("button", { name: t("Retry original rank save") })).toBeNull()
      expect(mocked.patch).toHaveBeenCalledTimes(2)
    }
    await verify()
    if (!closeWhilePending) {
      expect(screen.getByRole<HTMLInputElement>("spinbutton").value).toBe("4")
      expect(button(t("Save rank")).disabled).toBe(true)
      fireEvent.submit(screen.getByRole("form"))
      fireEvent.click(button("Toggle host")); fireEvent.click(button("Toggle host"))
      await verify()
    }
  })
  it.each(["en", "ru"] as const)("separates locally unsent oversized B from A's prior receipt (%s)", async language => {
    applyAccountLocale(language, 1, localeSessionEpoch())
    const t = (copy: string) => translateCopy(language, copy)
    const bob = row(another, "text", 0, "Bob", "X".repeat(15990), 9)
    const initial = snapshot(performer, bob)
    mocked.current.mockReturnValue(initial)
    show(initial)
    const uuid = vi.spyOn(crypto, "randomUUID")
    try {
      fireEvent.click(button(t("Edit performance order")))
      fireEvent.change(screen.getByRole("combobox"), { target: { value: id } })
      fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "12" } })
      fireEvent.click(button(t("Save rank")))
      await waitFor(() => expect(screen.getByRole("status").textContent).toContain(t("Order saved.")))
      fireEvent.click(button(t("Edit performance order")))
      fireEvent.change(screen.getByRole("combobox"), { target: { value: another } })
      fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "1" } })
      const before = uuid.mock.calls.length
      fireEvent.click(button(t("Save rank")))
      expect(screen.getByRole("alert").textContent).toContain(t("The note is too long to save this rank (limit: 16000). No rank change was sent. Choose another performer or a shorter number."))
      expect(screen.getByRole("status").textContent).toContain(t("The previous rank save was confirmed."))
      expect(screen.getByRole("status").textContent).not.toContain(t("The previous rank save was confirmed. Your current input was not submitted."))
      expect(uuid.mock.calls.length).toBe(before)
      expect(mocked.patch).toHaveBeenCalledTimes(1)
      expect(screen.getByRole<HTMLInputElement>("spinbutton").value).toBe("1")
    } finally { uuid.mockRestore() }
  })
  it.each(["en", "ru"] as const)("removes resolved Queue controls on a nonqueue template, but retains unknown recovery (%s)", async language => {
    applyAccountLocale(language, 1, localeSessionEpoch())
    const t = (copy: string) => translateCopy(language, copy)
    const view = render(<StatusHost current={base} />)
    const edit = () => {
      fireEvent.click(button(t("Edit performance order")))
      fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "12" } })
      fireEvent.click(button(t("Save rank")))
    }
    const withoutQueue = (s: ConfirmedBoardProjection): ConfirmedBoardProjection => ({
      ...s, records: s.records.map(r => r.id === cfg.id ? { ...r, version: 2,
        payload: { ...r.payload, content: { markdown: JSON.stringify({ template: "catalog", frameId }) } } } : r),
    })
    edit()
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain(t("Order saved.")))
    const observed = snapshot(row(id, "rectangle", 0, "Anna", mocked.patch.mock.calls[0][4].content_markdown, 8), excluded)
    mocked.current.mockReturnValue(observed)
    view.rerender(<StatusHost current={observed} />)
    const nonqueue = withoutQueue(observed)
    mocked.current.mockReturnValue(nonqueue)
    view.rerender(<StatusHost current={nonqueue} />)
    const noControls = () => {
      expect(screen.queryByRole("button", { name: t("Edit performance order") })).toBeNull()
      expect(screen.queryByText(t("No performers in this frame."))).toBeNull()
    }
    noControls()
    fireEvent.click(button("Toggle host")); fireEvent.click(button("Toggle host"))
    noControls()
    expect(screen.queryByRole("status")).toBeNull()
    // Start again from a genuine queue and lose the next acknowledgement.
    mocked.current.mockReturnValue(observed)
    view.rerender(<StatusHost current={observed} />)
    mocked.patch.mockRejectedValueOnce(new TypeError("lost response"))
    edit()
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain(t("Could not confirm the save. The original rank change is kept. Check the current rank on the Board before saving again.")))
    fireEvent.click(button(t("Cancel")))
    mocked.current.mockReturnValue(nonqueue)
    view.rerender(<StatusHost current={nonqueue} />)
    noControls()
    expect(screen.getByRole("alert").textContent).toContain(t("Could not confirm the save. The original rank change is kept. Check the current rank on the Board before saving again."))
    fireEvent.click(button("Toggle host")); fireEvent.click(button("Toggle host"))
    noControls()
    expect(screen.getByRole("alert")).toBeTruthy()
    expect(screen.queryByRole("button", { name: t("Retry original rank save") })).toBeNull()
    expect(mocked.patch).toHaveBeenCalledTimes(2)
  })

  it("preserves A's still-pending projection fence when a fresh command for B is definitively rejected", async () => {
    const bob = row(another, "text", 0, "Bob", "Порядок: 3\nB", 9)
    const current = snapshot(performer, bob)
    mocked.current.mockReturnValue(current)
    const view = render(<StatusHost current={current} />)
    const pick = (target: string, value: string) => {
      open()
      fireEvent.change(screen.getByRole("combobox"), { target: { value: target } })
      change(value)
    }
    pick(id, "12"); save()
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Waiting for the current Board."))
    mocked.patch.mockRejectedValueOnce(new JazzCanvasApiError(409, "patch", "Canvas version conflict"))
    pick(another, "4"); save()
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Rank 4 for Bob was sent"))
    expect(screen.getByRole("status").textContent).toContain("Waiting for the current Board.")
    fireEvent.click(button("Toggle host")); fireEvent.click(button("Toggle host"))
    pick(id, "13")
    expect(button("Save rank").disabled).toBe(true)
    fireEvent.submit(screen.getByRole("form"))
    expect(mocked.patch).toHaveBeenCalledTimes(2)
    const observed = snapshot(row(id, "rectangle", 0, "Anna", mocked.patch.mock.calls[0][4].content_markdown, 8), bob)
    mocked.current.mockReturnValue(observed)
    view.rerender(<StatusHost current={observed} />)
    fireEvent.change(screen.getByRole("combobox"), { target: { value: id } })
    change("13")
    expect(button("Save rank").disabled).toBe(false)
    expect(screen.getByRole("status").textContent).not.toContain("Waiting for the current Board.")
    expect(mocked.patch).toHaveBeenCalledTimes(2)
  })
  it("keeps pending, unknown and blocked recovery without fake queue controls when the queue is removed", async () => {
    const view = render(<StatusHost current={base} />)
    let reject!: (reason: unknown) => void
    mocked.patch.mockImplementationOnce(() => new Promise((_resolve, fail) => { reject = fail }))
    open(); change("12"); save()
    await waitFor(() => expect(mocked.patch).toHaveBeenCalledTimes(1))
    fireEvent.click(button("Toggle host"))
    const noQueue = { ...base, records: [performer] }
    mocked.current.mockReturnValue(noQueue)
    view.rerender(<StatusHost current={noQueue} />)
    fireEvent.click(button("Toggle host"))
    const noControls = () => {
      expect(screen.queryByRole("button", { name: "Edit performance order" })).toBeNull()
      expect(screen.queryByText("No performers in this frame.")).toBeNull()
    }
    noControls()
    expect(screen.getByRole("status").textContent).toBe("Saving…")
    reject(new TypeError("lost response"))
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Original rank: 12"))
    noControls()
    mocked.current.mockReturnValue(base)
    view.rerender(<StatusHost current={base} />)
    mocked.patch.mockRejectedValueOnce(new JazzCanvasApiError(409, "patch", "Canvas version conflict"))
    fireEvent.click(button("Retry original rank save"))
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Original rank: 12"))
    expect(screen.queryByRole("button", { name: "Retry original rank save" })).toBeNull()
    expect(mocked.patch.mock.calls[1]).toEqual(mocked.patch.mock.calls[0])
    mocked.current.mockReturnValue(noQueue)
    view.rerender(<StatusHost current={noQueue} />)
    noControls()
    expect(screen.getByRole("alert").textContent).toContain("Original rank: 12")
    expect(mocked.patch).toHaveBeenCalledTimes(2)
  })
  it("keeps a filled stale draft actionable for recovery when the queue has gone", () => {
    const view = show(); open(); change("12")
    const noQueue = { ...base, records: [performer] }
    mocked.current.mockReturnValue(noQueue)
    view.rerender(<QueueRankSection store={store} snapshot={noQueue} canConfigure />)
    expect(screen.getByRole("alert").textContent).toContain("Cancel and reopen")
    expect(rank().value).toBe("12")
    expect(button("Save rank").disabled).toBe(true)
    fireEvent.submit(screen.getByRole("form"))
    expect(mocked.patch).not.toHaveBeenCalled()
    fireEvent.click(button("Cancel"))
    expect(screen.queryByRole("form")).toBeNull()
    expect(screen.queryByRole("button", { name: "Edit performance order" })).toBeNull()
  })

  it("waits for the saved canonical row separately from its receipt, including an equal-version body mismatch", async () => {
    const view = show(); open(); change("12"); save()
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Waiting for the current Board."))
    const wrong = snapshot(row(id, "rectangle", 0, "Anna", "Порядок: 99\nwrong body", 8))
    mocked.current.mockReturnValue(wrong)
    view.rerender(<QueueRankSection store={store} snapshot={wrong} canConfigure />)
    expect(screen.getByRole("status").textContent).toContain("Waiting for the current Board.")
    open(); change("14")
    expect(button("Save rank").disabled).toBe(true)
    fireEvent.submit(screen.getByRole("form"))
    expect(mocked.patch).toHaveBeenCalledTimes(1)
    const actual = snapshot(row(id, "rectangle", 0, "Anna", mocked.patch.mock.calls[0][4].content_markdown, 8))
    mocked.current.mockReturnValue(actual)
    view.rerender(<QueueRankSection store={store} snapshot={actual} canConfigure />)
    expect(screen.getByRole("status").textContent).not.toContain("Waiting for the current Board.")
    expect(button("Save rank").disabled).toBe(false)
    expect(rank().value).toBe("14")
    expect(mocked.patch).toHaveBeenCalledTimes(1)
  })

  it("accepts a rank payload exactly at the ordinary server's 16000-unit markdown limit", async () => {
    const original = "A".repeat(15989)
    const s = snapshot(row(id, "text", 0, "Anna", original, 7))
    mocked.current.mockReturnValue(s)
    show(s); open(); change("1"); save()
    await waitFor(() => expect(mocked.patch).toHaveBeenCalledTimes(1))
    expect(mocked.patch.mock.calls[0][4].content_markdown).toBe("Порядок: 1\n" + original)
    expect(mocked.patch.mock.calls[0][4].content_markdown.length).toBe(16000)
  })

  it.each(["en", "ru"] as const)("rejects an oversized rank locally without UUID or POST, preserves input and permits another eligible performer (%s)", async language => {
    applyAccountLocale(language, 1, localeSessionEpoch())
    const t = (copy: string) => translateCopy(language, copy)
    // Non-BMP glyphs also exercise JS/Zod's UTF-16 length, not glyph count.
    const long = language === "ru" ? "🚴".repeat(7995) : "A".repeat(15990)
    expect(long.length).toBe(15990)
    const target = row(id, "rectangle", 0, "Anna", long, 7)
    const bob = row(another, "text", 1, "Bob", "Порядок: 3\nB", 9)
    const s = snapshot(target, bob)
    mocked.current.mockReturnValue(s)
    show(s)
    fireEvent.click(button(t("Edit performance order")))
    const select = screen.getByRole<HTMLSelectElement>("combobox")
    const input = screen.getByRole<HTMLInputElement>("spinbutton")
    fireEvent.change(select, { target: { value: id } })
    fireEvent.change(input, { target: { value: "1" } })
    const uuid = vi.spyOn(crypto, "randomUUID")
    try {
      fireEvent.click(button(t("Save rank")))
      expect(screen.getByRole("alert").textContent).toContain(t("The note is too long to save this rank (limit: 16000). No rank change was sent. Choose another performer or a shorter number."))
      if (language === "ru") expect(screen.getByRole("alert").textContent).toContain("Изменение номера не отправлено.")
      expect(button(t("Save rank")).disabled).toBe(true)
      fireEvent.submit(screen.getByRole("form"))
      expect(uuid).not.toHaveBeenCalled()
      expect(mocked.patch).not.toHaveBeenCalled()
      expect(input.value).toBe("1")
      expect(target.payload.content).toEqual({ markdown: long })
      expect(screen.queryByRole("button", { name: t("Retry original rank save") })).toBeNull()
      fireEvent.change(select, { target: { value: another } })
      fireEvent.change(input, { target: { value: "4" } })
      expect(button(t("Save rank")).disabled).toBe(false)
      fireEvent.click(button(t("Save rank")))
      await waitFor(() => expect(mocked.patch).toHaveBeenCalledTimes(1))
      expect(mocked.patch.mock.calls[0][1]).toBe(another)
      expect(mocked.patch.mock.calls[0][4].content_markdown).toBe("Порядок: 4\nB")
    } finally { uuid.mockRestore() }
  })

  it("checks the full existing header replacement and preserves CRLF and every unrelated byte when a shorter rank fits", async () => {
    const header = "  Порядок: 9 \r\n"
    const tail = "Z".repeat(16000 - header.length)
    const original = header + tail
    const s = snapshot(row(id, "rectangle", 0, "Anna", original, 7))
    mocked.current.mockReturnValue(s)
    show(s); open(); change("999999"); save()
    expect(screen.getByRole("alert").textContent).toContain("The note is too long")
    expect(mocked.patch).not.toHaveBeenCalled()
    expect(rank().value).toBe("999999")
    change("8")
    expect(button("Save rank").disabled).toBe(false)
    save()
    await waitFor(() => expect(mocked.patch).toHaveBeenCalledTimes(1))
    expect(mocked.patch.mock.calls[0][4].content_markdown).toBe("  Порядок: 8 \r\n" + tail)
  })

  it("does not apply the new-write length limit to recomputed later-revision content when replaying the original valid patch", async () => {
    mocked.patch.mockRejectedValueOnce(new TypeError("lost response"))
    const view = show(); open(); change("12"); save()
    await waitFor(() => expect(button("Retry original rank save")).toBeTruthy())
    const original = mocked.patch.mock.calls[0]
    const long = snapshot(row(id, "rectangle", 0, "Anna", "A".repeat(16000), 9))
    mocked.current.mockReturnValue(long)
    view.rerender(<QueueRankSection store={store} snapshot={long} canConfigure />)
    mocked.patch.mockImplementationOnce(async (...args) => receipt(args, true))
    fireEvent.click(button("Retry original rank save"))
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("original rank save was confirmed"))
    expect(mocked.patch.mock.calls).toEqual([original, original])
  })
  it.each(["native Viewer", "changed account", "changed layer", "changed queue"] as const)("never retries the old command on a stale control after %s", async reason => {
    mocked.patch.mockRejectedValueOnce(new TypeError("lost response"))
    show(); open(); change("12"); save()
    await waitFor(() => expect(button("Retry original rank save")).toBeTruthy())
    if (reason === "native Viewer") mocked.current.mockReturnValue({ ...base, nativeRole: "viewer" })
    if (reason === "changed account") mocked.current.mockReturnValue({ ...base, accountId: "other" })
    if (reason === "changed layer") mocked.current.mockReturnValue({ ...base, rootId: "other" })
    if (reason === "changed queue") mocked.current.mockReturnValue({ ...base, records: [{ ...cfg, version: 2 }, frame, performer] })
    fireEvent.click(button("Retry original rank save"))
    expect(mocked.patch).toHaveBeenCalledTimes(1)
    expect(screen.getByRole("alert").textContent).toContain("Could not confirm")
  })
  it("holds a wrong receipt as unknown and does not infer a rollback from the exact retry conflict", async () => {
    mocked.patch.mockImplementationOnce(async (...args) => ({ ...receipt(args), updatedBy: "another-account" }))
    show(); open(); change("12"); save()
    await waitFor(() => expect(button("Retry original rank save")).toBeTruthy())
    mocked.patch.mockRejectedValueOnce(new JazzCanvasApiError(409, "patch", "Canvas version conflict"))
    fireEvent.click(button("Retry original rank save"))
    await waitFor(() => expect(screen.queryByRole("button", { name: "Retry original rank save" })).toBeNull())
    expect(screen.getByRole("alert").textContent).toContain("Could not confirm")
    expect(screen.getByText(/earlier outcome is still unknown/)).toBeTruthy()
    expect(button("Save rank").disabled).toBe(true)
    expect(mocked.patch.mock.calls[1]).toEqual(mocked.patch.mock.calls[0])
  })
  it("treats a generic 409 as unconfirmed, not as the documented pre-write version rejection", async () => {
    mocked.patch.mockRejectedValueOnce(new JazzCanvasApiError(409, "patch"))
    show(); open(); change("12"); save()
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Could not confirm"))
    expect(button("Retry original rank save")).toBeTruthy()
    expect(mocked.patch).toHaveBeenCalledTimes(1)
  })

  it("replays a historical receipt at a newer confirmed rank without rebasing the original version or body", async () => {
    mocked.patch.mockRejectedValueOnce(new TypeError("lost response"))
    const view = show(); open(); change("12"); save()
    await waitFor(() => expect(button("Retry original rank save")).toBeTruthy())
    const old = [...mocked.patch.mock.calls[0]]
    const updated = snapshot(row(id, "rectangle", 0, "Anna", "Порядок: 99\n" + text, 9), excluded)
    mocked.current.mockReturnValue(updated)
    view.rerender(<QueueRankSection store={store} snapshot={updated} canConfigure />)
    mocked.patch.mockImplementationOnce(async (...args) => receipt(args, true))
    fireEvent.click(button("Retry original rank save"))
    await waitFor(() => expect(screen.getByText(/original rank save was confirmed/)).toBeTruthy())
    expect(mocked.patch.mock.calls).toEqual([old, old])
    expect(mocked.patch.mock.calls[1][2]).toBe(7)
    expect(button("Save rank").disabled).toBe(true) // old draft version still stale
    expect(screen.getByRole("alert").textContent).not.toContain("was not saved")
    expect(screen.getByRole("alert").textContent).toContain("Select their current card")
    expect(rank().value).toBe("12")
  })
  it("does not retry at an equal version with a different confirmed preimage even if the derived patch would match", async () => {
    const before = snapshot(row(id, "rectangle", 0, "Anna", "Порядок: 5\n"+text, 7), excluded)
    mocked.current.mockReturnValue(before)
    mocked.patch.mockRejectedValueOnce(new TypeError("lost response"))
    show(before); open(); change("12"); save()
    await waitFor(() => expect(button("Retry original rank save")).toBeTruthy())
    mocked.current.mockReturnValue(snapshot(row(id, "rectangle", 0, "Anna", "Порядок: 6\n"+text, 7), excluded))
    fireEvent.click(button("Retry original rank save"))
    expect(mocked.patch).toHaveBeenCalledTimes(1)
    expect(screen.getByRole("alert").textContent).toContain("Could not confirm")
  })

})

it.each(["en", "ru"] as const)("keeps all performer labels distinct including literal rank and placeholder captions (%s)", async language => {
  applyAccountLocale(language, 1, localeSessionEpoch())
  const t = (copy: string, values?: Record<string, string | number>) => translateCopy(language, copy, values)
  const titles = ["Café", "  Cafe\u0301  ", t("Rank {{rank}}", { rank: 2 }) + " · Café",
    "  ", "", t("Untitled"), t("Choose a performer"), "Solo"]
  const peers = titles.map((title, i) => row((100 + i).toString(16).padStart(32, "0"), "text", 0,
    title, "Порядок: " + (i === 0 ? 2 : i === 1 ? 70 : i + 10) + "\nbody-" + i, 7))
  const s = snapshot(...peers)
  mocked.current.mockReturnValue(s)
  const view = show(s)
  fireEvent.click(button(t("Edit performance order")))
  const select = screen.getByRole<HTMLSelectElement>("combobox")
  const labels = () => new Map(Array.from(select.options, o => [o.value, o.textContent!]))
  const before = labels()
  const normalize = (label: string) => label.trim().replace(/\s+/g, " ").normalize("NFC")
  expect(new Set([...before.values()].map(normalize)).size).toBe(before.size)
  expect(before.get(peers[1].id)).toContain(t("Rank {{rank}}", { rank: 70 }))
  expect(before.get(peers.at(-1)!.id)).toBe("Solo")
  expect(peers.every(p => !before.get(p.id)?.includes(p.id))).toBe(true)
  fireEvent.change(select, { target: { value: peers[1].id } })
  const reversed = snapshot(...[...peers].reverse())
  mocked.current.mockReturnValue(reversed)
  view.rerender(<QueueRankSection store={store} snapshot={reversed} canConfigure />)
  expect(select.value).toBe(peers[1].id)
  for (const p of peers) expect(labels().get(p.id)).toBe(before.get(p.id))
  expect(mocked.patch).not.toHaveBeenCalled()
  const input = screen.getByRole<HTMLInputElement>("spinbutton")
  expect(input.value).toBe("70")
  fireEvent.change(input, { target: { value: "72" } })
  fireEvent.click(button(t("Save rank")))
  await waitFor(() => expect(mocked.patch).toHaveBeenCalledTimes(1))
  expect(mocked.patch).toHaveBeenCalledWith(boardId, peers[1].id, 7, expect.any(String),
    { content_markdown: "Порядок: 72\nbody-1" }, accountId)
})
