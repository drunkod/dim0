import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { CommunityTemplateTransfer } from "./template-transfer"
afterEach(cleanup)

const source = "a".repeat(32), target = "b".repeat(32), frame = "c".repeat(32)
const config = { blocks: [{ blockId: "private-name", entityId: source, fields: ["title"] }] }
const choices = [{ id: target, kind: "note", title: "Новая запись" }, { id: frame, kind: "frame", title: "Сцена" }] as const
const openImport = () => fireEvent.click(screen.getByRole("button", { name: "Import template" }))
const input = () => screen.getByLabelText("Template JSON to import")
const check = () => fireEvent.click(screen.getByRole("button", { name: "Check template" }))
const apply = () => screen.getByRole("button", { name: "Apply to form" }) as HTMLButtonElement

it("exports only presentation shape and requires choosing destination records", () => {
  const onApply = vi.fn()
  render(<CommunityTemplateTransfer config={config} choices={choices} onApply={onApply} />)
  expect(screen.queryByRole("textbox")).toBeNull()
  fireEvent.click(screen.getByRole("button", { name: "Show JSON" }))
  const json = (screen.getByLabelText("JSON to export") as HTMLTextAreaElement).value
  expect(json).not.toContain(source)
  expect(json).not.toContain("private-name")
  openImport()
  expect(screen.queryByLabelText("JSON to export")).toBeNull()
  fireEvent.change(input(), { target: { value: json } })
  check()
  expect(apply().disabled).toBe(true)
  expect(screen.queryByRole("option", { name: "Сцена" })).toBeNull()
  fireEvent.change(screen.getByLabelText("Record 1"), { target: { value: target } })
  expect(screen.getByText(/Selected 1 of 1/)).toBeTruthy()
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
    expect(screen.getByRole("status").textContent).toMatch(/not recognized|too long/)
    expect(apply().disabled).toBe(true)
  }
  expect(onApply).not.toHaveBeenCalled()
})

it("bounds a long frame binding and preserves the imported identity", () => {
  const onApply = vi.fn()
  const title = "ДлинноеНазваниеРамки".repeat(8)
  render(<CommunityTemplateTransfer config={config} choices={[{ id: frame, kind: "frame", title }]} onApply={onApply} />)
  openImport()
  fireEvent.change(input(), { target: { value: '{"version":1,"template":"catalog","slot":"frame"}' } })
  check()
  const select = screen.getByLabelText<HTMLSelectElement>("Frame")
  for (const cls of ["block", "w-full", "min-w-0", "max-w-full"]) expect(select.classList.contains(cls)).toBe(true)
  expect(select.closest("fieldset")?.classList.contains("min-w-0")).toBe(true)
  expect(screen.getByRole("option", { name: title }).textContent).toBe(title)
  fireEvent.change(select, { target: { value: frame } })
  expect(select.value).toBe(frame)
  expect(onApply).not.toHaveBeenCalled()
  fireEvent.click(apply())
  expect(onApply).toHaveBeenCalledExactlyOnceWith({ template: "catalog", frameId: frame })
})

it("offers only frames for a frame slot", () => {
  render(<CommunityTemplateTransfer config={config} choices={choices} onApply={vi.fn()} />)
  openImport()
  fireEvent.change(input(), { target: { value: '{"version":1,"template":"catalog","slot":"frame"}' } })
  check()
  expect(screen.getByLabelText("Frame")).toBeTruthy()
  expect(screen.queryByRole("option", { name: "Новая запись" })).toBeNull()
})

it("imports a file without exposing raw JSON or writing before rebinding", async () => {
  const onApply = vi.fn()
  render(<CommunityTemplateTransfer config={config} choices={choices} onApply={onApply} />)
  openImport()
  const file = { size: 62, text: async () => '{"version":1,"template":"catalog","slot":"frame"}' }
  fireEvent.change(screen.getByLabelText("Choose template file"), { target: { files: [file] } })
  expect(await screen.findByLabelText("Frame")).toBeTruthy()
  expect(apply().disabled).toBe(true)
  expect(onApply).not.toHaveBeenCalled()
  fireEvent.change(screen.getByLabelText("Frame"), { target: { value: frame } })
  fireEvent.click(apply())
  expect(onApply).toHaveBeenCalledExactlyOnceWith({ template: "catalog", frameId: frame })
})
