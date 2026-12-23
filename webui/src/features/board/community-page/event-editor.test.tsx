import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { applyAccountLocale, clearAccountLocale, localeSessionEpoch } from "@/i18n"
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
  it.each([["en", "Untitled"], ["ru", "Без названия"]] as const)(
    "uses the %s label only for an unnamed event",
    (locale, label) => {
      clearAccountLocale()
      applyAccountLocale(locale, 1, localeSessionEpoch())
      try {
        render(<CommunityEventEditor {...props}
          choices={[...choices, { ...choices[0], id: "unnamed", title: "" }]} onSave={vi.fn()} onClose={vi.fn()} />)
        expect(screen.getByRole<HTMLOptionElement>("option", { name: label }).value).toBe("unnamed")
        expect(screen.getByRole<HTMLOptionElement>("option", { name: "Поездка" }).value).toBe("ride")
      } finally {
        cleanup()
        clearAccountLocale()
      }
    },
  )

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

describe("opt-in schedule supplement in the Board form", () => {
  const raw = "Начало: 2027-01-15T10:00:00+05:00\r\nСбор у южных ворот."
  const choice = { ...choices[0], markdown: raw, optionalDescription: "Дополнение" }
  it("saves only on explicit submit; editing the supplement preserves ordinary note bytes", async () => {
    const onSave = vi.fn(async () => {})
    const onClose = vi.fn()
    render(<CommunityEventEditor {...props} choices={[choice]} allowSupplement onSave={onSave} onClose={onClose} />)
    input("Additional description (optional)", "Фотографии")
    expect(onSave).not.toHaveBeenCalled()
    save()
    await waitFor(() => expect(onSave).toHaveBeenCalledWith("ride", 3, raw, "Фотографии"))
  })
  it("submits a checked removal and keeps the original unnormalized content", async () => {
    const onSave = vi.fn(async () => {})
    render(<CommunityEventEditor {...props} choices={[choice]} allowSupplement onSave={onSave} onClose={vi.fn()} />)
    fireEvent.click(screen.getByLabelText("Remove saved additional description"))
    expect(onSave).not.toHaveBeenCalled()
    save()
    await waitFor(() => expect(onSave).toHaveBeenCalledWith("ride", 3, raw, null))
  })
  it("requires explicit removal and retains the draft on a concurrent update", async () => {
    const onSave = vi.fn(async () => {})
    const onClose = vi.fn()
    const { rerender } = render(<CommunityEventEditor {...props} choices={[choice]} allowSupplement onSave={onSave} onClose={onClose} />)
    input("Additional description (optional)", "")
    save()
    expect(screen.getByRole("alert").textContent).toContain("explicitly remove")
    expect(onSave).not.toHaveBeenCalled()
    fireEvent.click(screen.getByLabelText("Remove saved additional description"))
    rerender(<CommunityEventEditor {...props} choices={[{ ...choice, version: 4 }]} allowSupplement onSave={onSave} onClose={onClose} />)
    save()
    expect(screen.getByRole("alert").textContent).toContain("Your input")
    expect(onSave).not.toHaveBeenCalled()
  })
  it("keeps the existing form unchanged when disabled or showing a chronicle", () => {
    const onSave = vi.fn(async () => {}), onClose = vi.fn()
    const { rerender } = render(<CommunityEventEditor {...props} choices={[choice]} onSave={onSave} onClose={onClose} />)
    expect(screen.queryByLabelText("Additional description (optional)")).toBeNull()
    rerender(<CommunityEventEditor {...props} template="chronicle" choices={[choice]} allowSupplement onSave={onSave} onClose={onClose} />)
    fireEvent.change(screen.getByLabelText("Event"), { target: { value: "ride" } })
    expect(screen.queryByLabelText("Additional description (optional)")).toBeNull()
  })
})
