import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { CommunityEventEditor } from "./event-editor"

const choices = [{
  id: "ride", title: "Поездка", version: 3,
  markdown: "Начало: 2027-01-15T10:00:00+05:00\n\nОписание",
}]
const props = { choices, template: "schedule", timeZone: "Asia/Yekaterinburg" } as const
const select = () => fireEvent.change(screen.getByLabelText("Event"), { target: { value: "ride" } })
const input = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const save = () => fireEvent.click(screen.getByRole("button", { name: "Save event" }))
afterEach(cleanup)

describe("event editor", () => {
  it("uses explicit zone and only saves the chosen version on submit", async () => {
    const onSave = vi.fn(async () => {})
    const onClose = vi.fn()
    render(<CommunityEventEditor {...props} onSave={onSave} onClose={onClose} />)
    expect(screen.getByText(/Asia\/Yekaterinburg/)).toBeTruthy()
    expect(screen.getByLabelText<HTMLSelectElement>("Event").value).toBe("ride")
    input("Scheduled start", "2027-01-15T10:30")
    expect(onSave).not.toHaveBeenCalled()
    save()
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce())
    const call = (onSave.mock.calls as unknown as [string,number,string][])[0]
    expect(call.slice(0, 2)).toEqual(["ride", 3])
    expect(call[2]).toMatch(/(05:30:00(?:\.000)?Z|10:30:00\+05:00)/)
  })

  it("does not guess between candidates or auto-select after arrival", () => {
    const onSave = vi.fn(async () => {})
    const onClose = vi.fn()
    const { rerender } = render(<CommunityEventEditor {...props} choices={[]} onSave={onSave} onClose={onClose} />)
    const button = screen.getByRole<HTMLButtonElement>("button", { name: "Save event" })
    expect(button.disabled).toBe(true)
    expect(screen.getByRole("status").textContent).toContain("No events are available")
    rerender(<CommunityEventEditor {...props} choices={[...choices, { ...choices[0], id: "other" }]} onSave={onSave} onClose={onClose} />)
    expect(screen.getByLabelText<HTMLSelectElement>("Event").value).toBe("")
    expect(screen.getByRole("status").textContent).toContain("Select an event")
    select()
    expect(button.disabled).toBe(false)
    expect(onSave).not.toHaveBeenCalled()
  })

  it("keeps all entered values when another account updates the event", () => {
    const onSave = vi.fn(async () => {})
    const onClose = vi.fn()
    const { rerender } = render(<CommunityEventEditor {...props} onSave={onSave} onClose={onClose} />)
    select()
    input("Description", "Мой черновик")
    rerender(<CommunityEventEditor {...props} choices={[{ ...choices[0], markdown: "Новое описание", version: 4 }]}
      onSave={onSave} onClose={onClose} />)
    save()
    expect(screen.getByRole("alert").textContent).toContain("Your input")
    expect(screen.getByLabelText<HTMLTextAreaElement>("Description").value).toBe("Мой черновик")
    expect(onSave).not.toHaveBeenCalled()
  })

  it("renders chronicle phases and preserves input on a conflict from the host", async () => {
    const onSave = vi.fn(async () => { throw new Error("Событие изменилось") })
    const onClose = vi.fn()
    render(<CommunityEventEditor {...props} template="chronicle"
      choices={[{ ...choices[0], markdown: "Фаза: planned\n" + choices[0].markdown }]} onSave={onSave} onClose={onClose} />)
    select()
    expect(screen.queryByLabelText("Actual start")).toBeNull()
    input("Phase", "archived")
    input("Actual start", "2027-01-15T10:05")
    input("Actual end", "2027-01-15T12:05")
    save()
    expect((await screen.findByRole("alert")).textContent).toBe("Событие изменилось")
    expect(screen.getByLabelText<HTMLSelectElement>("Phase").value).toBe("archived")
    expect(onClose).not.toHaveBeenCalled()
  })
})
