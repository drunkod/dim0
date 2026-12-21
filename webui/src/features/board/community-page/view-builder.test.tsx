import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { CommunityViewBuilder } from "./view-builder"

const one = "00000000000000000000000000000001"
const two = "00000000000000000000000000000002"
const frame = "00000000000000000000000000000003"
const choices = [
  { id: one, title: "Сбор", kind: "note" },
  { id: two, title: "Маршрут", kind: "note" },
  { id: frame, title: "Сцена", kind: "frame" },
] as const
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name, exact: true }))

afterEach(cleanup)

describe("community view authoring", () => {
  it("chooses notes by title, selects fields, reorders, and saves references only", async () => {
    const onSave = vi.fn(async () => {})
    const onClose = vi.fn()
    render(<CommunityViewBuilder initialConfig={null} choices={choices} onSave={onSave} onClose={onClose} />)
    click("Добавить блок")
    click("Добавить блок")
    const first = within(screen.getByRole("group", { name: "Блок 1" }))
    const second = within(screen.getByRole("group", { name: "Блок 2" }))
    fireEvent.change(first.getByRole("combobox", { name: "Заметка" }), { target: { value: one } })
    fireEvent.change(second.getByRole("combobox", { name: "Заметка" }), { target: { value: two } })
    fireEvent.click(first.getByRole("checkbox", { name: "Текст" }))
    click("Поднять блок 2")
    click("Сохранить вид")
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
    fireEvent.change(screen.getByRole("combobox", { name: "Шаблон" }), { target: { value: "catalog" } })
    fireEvent.change(screen.getByRole("combobox", { name: "Рамка" }), { target: { value: frame } })
    const prefix = screen.getByRole<HTMLInputElement>("textbox", { name: /Начало заголовка/ })
    fireEvent.change(prefix, { target: { value: " Велоклуб " } })
    click("Сохранить вид")
    expect((await screen.findByRole("alert")).textContent).toContain("Настройка изменилась")
    expect(onSave).toHaveBeenCalledExactlyOnceWith({ template: "catalog", frameId: frame, prefix: "Велоклуб" })
    expect(prefix.value).toBe(" Велоклуб ")
    expect(onClose).not.toHaveBeenCalled()
  })

  it("does not save a reference to a deleted note", () => {
    const onSave = vi.fn()
    render(<CommunityViewBuilder initialConfig={{ blocks: [{ blockId: "gone", entityId: one, fields: ["text"] }] }}
      choices={[]} onSave={onSave} onClose={() => {}} />)
    click("Сохранить вид")
    expect(screen.getByRole("alert")).toBeTruthy()
    expect(onSave).not.toHaveBeenCalled()
  })
})
