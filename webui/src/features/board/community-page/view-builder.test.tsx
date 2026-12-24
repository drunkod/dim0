import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { CommunityViewBuilder, type CommunityViewDraft } from "./view-builder"
import { applyAccountLocale, clearAccountLocale, localeSessionEpoch } from "@/i18n"

const one = "00000000000000000000000000000001"
const two = "00000000000000000000000000000002"
const frame = "00000000000000000000000000000003"
const choices = [
  { id: one, title: "Сбор", kind: "note" },
  { id: two, title: "Маршрут", kind: "note" },
  { id: frame, title: "Сцена", kind: "frame" },
] as const
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }))

afterEach(() => { cleanup(); clearAccountLocale() })

describe("community view authoring", () => {
  it("keeps long note and frame labels bounded without changing draft values", () => {
    const longTitle = "ДлинноеНазвание".repeat(10)
    const onSave = vi.fn()
    render(<CommunityViewBuilder initialConfig={null}
      choices={choices.map(choice => ({ ...choice, title: longTitle + choice.id }))} onSave={onSave} onClose={vi.fn()} />)
    click("Add block")
    const note = screen.getByRole<HTMLSelectElement>("combobox", { name: "Note" })
    expect(screen.getByRole("option", { name: longTitle + one }).textContent).toBe(longTitle + one)
    fireEvent.change(note, { target: { value: one } })
    expect(note.value).toBe(one)
    for (const fieldset of screen.getByRole("form", { name: "Page settings" }).querySelectorAll("fieldset"))
      expect(fieldset.classList.contains("min-w-0")).toBe(true)
    expect(note.classList.contains("max-w-full")).toBe(true)
    expect(note.classList.contains("w-full")).toBe(true)
    act(() => applyAccountLocale("ru", 1, localeSessionEpoch()))
    fireEvent.change(screen.getByRole("combobox", { name: "Шаблон" }), { target: { value: "schedule" } })
    const frameSelect = screen.getByRole<HTMLSelectElement>("combobox", { name: "Рамка" })
    const timeZone = screen.getByRole<HTMLInputElement>("textbox", { name: "Часовой пояс" })
    for (const control of [frameSelect, timeZone]) {
      for (const cls of ["block", "w-full", "min-w-0", "max-w-full"]) expect(control.classList.contains(cls)).toBe(true)
    }
    fireEvent.change(frameSelect, { target: { value: frame } })
    fireEvent.change(timeZone, { target: { value: "Asia/Yekaterinburg" } })
    expect(frameSelect.value).toBe(frame)
    expect(timeZone.value).toBe("Asia/Yekaterinburg")
    expect(onSave).not.toHaveBeenCalled()
  })

  it("labels closing as retaining the draft in EN/RU, without submitting", () => {
    const onSave = vi.fn()
    const onClose = vi.fn()
    const onDraftChange = vi.fn()
    render(<CommunityViewBuilder initialConfig={null} choices={choices} onSave={onSave}
      onClose={onClose} onDraftChange={onDraftChange} />)
    const close = screen.getByRole("button", { name: "Close and keep draft" })
    const hint = document.getElementById(close.getAttribute("aria-describedby") ?? "")
    expect(hint?.textContent).toContain("Drafts stay in this editor only.")
    expect(hint?.textContent).toContain("Reloading, leaving the board or changing its view can clear them.")
    expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull()
    click("Add block")
    const lastDraft = onDraftChange.mock.lastCall?.[0]
    act(() => applyAccountLocale("ru", 1, localeSessionEpoch()))
    expect(hint?.textContent).toContain("Черновики хранятся только в этом редакторе.")
    click("Закрыть и сохранить черновик")
    expect(onClose).toHaveBeenCalledOnce()
    expect(onSave).not.toHaveBeenCalled()
    expect(onDraftChange.mock.lastCall?.[0]).toEqual(lastDraft)
  })

  it("chooses notes by title, selects fields, reorders, and saves references only", async () => {
    const onSave = vi.fn(async () => {})
    const onClose = vi.fn()
    render(<CommunityViewBuilder initialConfig={null} choices={choices} onSave={onSave} onClose={onClose} />)
    click("Add block")
    click("Add block")
    const first = within(screen.getByRole("group", { name: "Block 1" }))
    const second = within(screen.getByRole("group", { name: "Block 2" }))
    fireEvent.change(first.getByRole("combobox", { name: "Note" }), { target: { value: one } })
    fireEvent.change(second.getByRole("combobox", { name: "Note" }), { target: { value: two } })
    fireEvent.click(first.getByRole("checkbox", { name: "Text" }))
    click("Move block 2 up")
    click("Save view")
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce())
    expect(onSave).toHaveBeenCalledExactlyOnceWith({ blocks: [
      { blockId: "block-2", entityId: two, fields: ["title", "text"] },
      { blockId: "block-1", entityId: one, fields: ["title"] },
    ] })
  })

  it("retains the catalog draft and displays a save conflict", async () => {
    const onSave = vi.fn(async () => { throw new Error("Настройка изменилась. Переоткройте форму.") })
    const onClose = vi.fn()
    render(<CommunityViewBuilder initialConfig="bad" choices={choices} onSave={onSave} onClose={onClose} />)
    expect(screen.getByRole("status")).toBeTruthy()
    fireEvent.change(screen.getByRole("combobox", { name: "Template" }), { target: { value: "catalog" } })
    fireEvent.change(screen.getByRole("combobox", { name: "Frame" }), { target: { value: frame } })
    const prefix = screen.getByRole<HTMLInputElement>("textbox", { name: /Title prefix/ })
    fireEvent.change(prefix, { target: { value: " Велоклуб " } })
    click("Save view")
    expect((await screen.findByRole("alert")).textContent).toContain("Настройка изменилась")
    expect(onSave).toHaveBeenCalledExactlyOnceWith({ template: "catalog", frameId: frame, prefix: "Велоклуб" })
    expect(prefix.value).toBe(" Велоклуб ")
    expect(onClose).not.toHaveBeenCalled()
  })

  it("reopens incomplete local input without submitting it or clearing other fields", () => {
    const onSave = vi.fn()
    let retained: CommunityViewDraft | null = null
    const open = () => render(<CommunityViewBuilder initialConfig={null} initialDraft={retained}
      choices={choices} onSave={onSave} onClose={() => {}}
      onDraftChange={draft => { retained = draft }} />)

    const first = open()
    click("Add block")
    click("Add block")
    const firstBlock = within(screen.getByRole("group", { name: "Block 1" }))
    const incompleteBlock = within(screen.getByRole("group", { name: "Block 2" }))
    fireEvent.change(firstBlock.getByRole("combobox", { name: "Note" }), { target: { value: one } })
    fireEvent.click(incompleteBlock.getByRole("checkbox", { name: "Title" }))
    fireEvent.click(incompleteBlock.getByRole("checkbox", { name: "Text" }))
    first.unmount()

    const reopened = open()
    const savedBlock = within(screen.getByRole("group", { name: "Block 1" }))
    const unfinishedBlock = within(screen.getByRole("group", { name: "Block 2" }))
    expect(savedBlock.getByRole<HTMLSelectElement>("combobox", { name: "Note" }).value).toBe(one)
    expect(unfinishedBlock.getByRole<HTMLSelectElement>("combobox", { name: "Note" }).value).toBe("")
    expect(unfinishedBlock.getByRole<HTMLInputElement>("checkbox", { name: "Title" }).checked).toBe(false)
    expect(unfinishedBlock.getByRole<HTMLInputElement>("checkbox", { name: "Text" }).checked).toBe(false)
    click("Save view")
    expect(screen.getByRole("alert").textContent).toContain("Choose a note and at least one field")
    expect(onSave).not.toHaveBeenCalled()

    fireEvent.change(screen.getByRole("combobox", { name: "Template" }), { target: { value: "schedule" } })
    fireEvent.change(screen.getByRole("combobox", { name: "Frame" }), { target: { value: frame } })
    fireEvent.change(screen.getByRole("textbox", { name: "Time zone" }), { target: { value: "Asia/" } })
    reopened.unmount()

    open()
    expect(screen.getByRole<HTMLSelectElement>("combobox", { name: "Frame" }).value).toBe(frame)
    expect(screen.getByRole<HTMLInputElement>("textbox", { name: "Time zone" }).value).toBe("Asia/")
    click("Save view")
    expect(screen.getByRole("alert").textContent).toContain("Enter an IANA time zone")
    expect(onSave).not.toHaveBeenCalled()
  })

  it("does not save a reference to a deleted note", () => {
    const onSave = vi.fn()
    render(<CommunityViewBuilder initialConfig={{ blocks: [{ blockId: "gone", entityId: one, fields: ["text"] }] }}
      choices={[]} onSave={onSave} onClose={() => {}} />)
    click("Save view")
    expect(screen.getByRole("alert")).toBeTruthy()
    expect(onSave).not.toHaveBeenCalled()
  })
})
