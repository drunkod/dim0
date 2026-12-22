import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { CommunityTemplateTransfer } from "./template-transfer"
afterEach(cleanup)

const source = "a".repeat(32), target = "b".repeat(32), frame = "c".repeat(32)
const config = { blocks: [{ blockId: "private-name", entityId: source, fields: ["title"] }] }
const choices = [{ id: target, kind: "note", title: "Новая запись" }, { id: frame, kind: "frame", title: "Сцена" }] as const
const openImport = () => fireEvent.click(screen.getByRole("button", { name: "Импортировать шаблон" }))
const input = () => screen.getByLabelText("JSON шаблона для импорта")
const check = () => fireEvent.click(screen.getByRole("button", { name: "Проверить шаблон" }))
const apply = () => screen.getByRole("button", { name: "Применить к форме" }) as HTMLButtonElement

it("exports only presentation shape and requires choosing destination records", () => {
  const onApply = vi.fn()
  render(<CommunityTemplateTransfer config={config} choices={choices} onApply={onApply} />)
  expect(screen.queryByRole("textbox")).toBeNull()
  fireEvent.click(screen.getByRole("button", { name: "Показать JSON" }))
  const json = (screen.getByLabelText("JSON для экспорта") as HTMLTextAreaElement).value
  expect(json).not.toContain(source)
  expect(json).not.toContain("private-name")
  openImport()
  expect(screen.queryByLabelText("JSON для экспорта")).toBeNull()
  fireEvent.change(input(), { target: { value: json } })
  check()
  expect(apply().disabled).toBe(true)
  expect(screen.queryByRole("option", { name: "Сцена" })).toBeNull()
  fireEvent.change(screen.getByLabelText("Запись 1"), { target: { value: target } })
  expect(screen.getByText(/Выбрано 1 из 1/)).toBeTruthy()
  fireEvent.click(apply())
  expect(onApply).toHaveBeenCalledWith({ blocks: [{ blockId: "block-1", entityId: target, fields: ["title"] }] })
  expect(apply().disabled).toBe(true)
})

it("rejects malformed, oversized and unknown template JSON", () => {
  const onApply = vi.fn()
  render(<CommunityTemplateTransfer config={config} choices={choices} onApply={onApply} />)
  openImport()
  for (const value of ["{", '{"version":2,"template":"catalog","slot":"frame"}', "x".repeat(8193)]) {
    fireEvent.change(input(), { target: { value } })
    check()
    expect(screen.getByRole("status").textContent).toMatch(/не распознан|слишком длинный/)
    expect(apply().disabled).toBe(true)
  }
  expect(onApply).not.toHaveBeenCalled()
})

it("offers only frames for a frame slot", () => {
  render(<CommunityTemplateTransfer config={config} choices={choices} onApply={vi.fn()} />)
  openImport()
  fireEvent.change(input(), { target: { value: '{"version":1,"template":"catalog","slot":"frame"}' } })
  check()
  expect(screen.getByLabelText("Рамка")).toBeTruthy()
  expect(screen.queryByRole("option", { name: "Новая запись" })).toBeNull()
})
