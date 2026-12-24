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
  it("localizes the explicit retry without enabling a fresh event Save, and keeps text copyable", async () => {
    clearAccountLocale()
    applyAccountLocale("ru", 1, localeSessionEpoch())
    const onSave = vi.fn(), onRetryOriginalSave = vi.fn(async () => {})
    try {
      render(<CommunityEventEditor {...props} saveBlocked holdMessage="Сохранение не подтверждено"
        onSave={onSave} onClose={vi.fn()} onRetryOriginalSave={onRetryOriginalSave} />)
      expect(screen.getByRole<HTMLButtonElement>("button", { name: "Сохранить событие" }).disabled).toBe(true)
      const description = screen.getByLabelText<HTMLTextAreaElement>("Описание")
      expect(description.readOnly).toBe(true)
      expect(description.disabled).toBe(false)
      fireEvent.submit(screen.getByRole("form", { name: "Редактор событий" }))
      fireEvent.click(screen.getByRole("button", { name: "Повторить исходное сохранение события" }))
      await waitFor(() => expect(onRetryOriginalSave).toHaveBeenCalledOnce())
      expect(onSave).not.toHaveBeenCalled()
    } finally { cleanup(); clearAccountLocale() }
  })

  it("keeps long event labels and datetime inputs bounded and accessible in RU", () => {
    const title = "ДлинноеНазваниеСобытия".repeat(8)
    clearAccountLocale()
    applyAccountLocale("ru", 1, localeSessionEpoch())
    const onSave = vi.fn()
    try {
      render(<CommunityEventEditor {...props} choices={[{ ...choices[0], title }]} onSave={onSave} onClose={vi.fn()} />)
      const select = screen.getByLabelText<HTMLSelectElement>("Событие")
      const date = screen.getByLabelText<HTMLInputElement>("Плановое начало")
      const description = screen.getByLabelText<HTMLTextAreaElement>("Описание")
      for (const control of [select, date, description]) {
        for (const cls of ["block", "w-full", "min-w-0", "max-w-full"]) expect(control.classList.contains(cls)).toBe(true)
      }
      expect(screen.getByRole("option", { name: title }).textContent).toBe(title)
      expect(select.value).toBe("ride")
      expect(screen.getByRole("button", { name: "Сохранить событие" }).parentElement?.classList.contains("flex-wrap")).toBe(true)
      expect(date.getAttribute("aria-describedby")).toBeTruthy()
      expect(onSave).not.toHaveBeenCalled()
    } finally { cleanup(); clearAccountLocale() }
  })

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

  it.each([["en", "Event", "Untitled", "Save event"], ["ru", "Событие", "Без названия", "Сохранить событие"]] as const)(
    "distinguishes equally named and unnamed choices without changing their identity (%s)",
    async (locale, field, fallback, saveLabel) => {
      clearAccountLocale()
      applyAccountLocale(locale, 1, localeSessionEpoch())
      const first = { ...choices[0], id: "alpha-internal", title: "Ride" }
      const second = { ...first, id: "bravo-internal", version: 8,
        markdown: first.markdown.replace("10:00:00", "12:45:00") }
      const blank = { ...first, id: "charlie-internal", title: "", markdown: "No recognized start" }
      const namedLikeFallback = { ...blank, id: "delta-internal", title: fallback }
      const onSave = vi.fn(async () => {})
      try {
        render(<CommunityEventEditor {...props} choices={[first, second, blank, namedLikeFallback]}
          onSave={onSave} onClose={vi.fn()} />)
        const select = screen.getByLabelText<HTMLSelectElement>(field)
        const options = Array.from(select.options).filter(option => option.value)
        expect(select.value).toBe("")
        expect(new Set(options.map(option => option.label)).size).toBe(options.length)
        expect(options.every(option => !option.label.includes(option.value))).toBe(true)
        expect(options[0].label).toContain("10:00")
        expect(options[1].label).toContain("12:45")
        expect(options[2].label).toContain(fallback)
        expect(options[3].label).toContain(fallback)
        fireEvent.change(select, { target: { value: options[1].value } })
        fireEvent.click(screen.getByRole("button", { name: saveLabel }))
        await waitFor(() => expect(onSave).toHaveBeenCalledOnce())
        expect(onSave).toHaveBeenCalledWith(second.id, 8, expect.stringContaining("07:45:00Z"))
      } finally { cleanup(); clearAccountLocale() }
    },
  )

  it.each([
    ["en", "Event", "Description", "Event editor", "selecting", "Close the form and open it again", "Copy"],
    ["ru", "Событие", "Описание", "Редактор событий", "выбор", "Закройте форму и откройте её снова", "Скопируйте"],
  ] as const)("gives only the recovery action available in the current context (%s)",
    (locale, field, description, form, reselect, reopen, copy) => {
      clearAccountLocale()
      applyAccountLocale(locale, 1, localeSessionEpoch())
      const onSave = vi.fn(), onClose = vi.fn()
      try {
        const { rerender } = render(<CommunityEventEditor {...props} onSave={onSave} onClose={onClose} />)
        input(description, "unsent")
        const newer = [{ ...choices[0], version: 4 }]
        rerender(<CommunityEventEditor {...props} choices={newer} onSave={onSave} onClose={onClose} />)
        expect(screen.getByLabelText<HTMLSelectElement>(field).disabled).toBe(false)
        expect(screen.getByRole("status").textContent?.toLowerCase()).toContain(reselect)
        expect(screen.getByRole("status").textContent).not.toContain(reopen)
        rerender(<CommunityEventEditor {...props} choices={newer} contextStale onSave={onSave} onClose={onClose} />)
        expect(screen.getByLabelText<HTMLSelectElement>(field).disabled).toBe(true)
        fireEvent.submit(screen.getByRole("form", { name: form }))
        const messages = [screen.getByRole("status"), ...screen.queryAllByRole("alert")]
          .map(node => node.textContent).join(" ")
        expect(messages).toContain(reopen)
        expect(messages.toLowerCase()).toContain(copy.toLowerCase())
        expect(messages.toLowerCase()).not.toContain(reselect)
        expect(screen.getByLabelText<HTMLTextAreaElement>(description).value).toBe("unsent")
        expect(onSave).not.toHaveBeenCalled()
        expect(onClose).not.toHaveBeenCalled()
      } finally { cleanup(); clearAccountLocale() }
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

  it("proactively disables a stale event save, keeps input and requires fresh selection of the same event", async () => {
    const onSave = vi.fn(async () => {})
    const onClose = vi.fn()
    const { rerender } = render(<CommunityEventEditor {...props} onSave={onSave} onClose={onClose} />)
    select()
    input("Description", "Мой черновик")
    rerender(<CommunityEventEditor {...props} choices={[{ ...choices[0], markdown: "Новое описание", version: 4 }]}
      onSave={onSave} onClose={onClose} />)
    const button = screen.getByRole<HTMLButtonElement>("button", { name: "Save event" })
    const status = screen.getByRole("status")
    expect(button.disabled).toBe(true)
    expect(button.getAttribute("aria-describedby")).toBe(status.id)
    expect(status.textContent).toContain("Your input is still in the form")
    expect(screen.getByLabelText<HTMLTextAreaElement>("Description").value).toBe("Мой черновик")
    expect(screen.getByLabelText<HTMLSelectElement>("Event").value).toBe("")
    save()
    fireEvent.submit(screen.getByRole("form", { name: "Event editor" }))
    expect(onSave).not.toHaveBeenCalled()
    select()
    expect(button.disabled).toBe(false)
    expect(screen.queryByRole("status")).toBeNull()
    input("Scheduled start", "2027-01-15T10:30")
    save()
    await waitFor(() => expect(onSave).toHaveBeenCalledOnce())
    expect((onSave.mock.calls as unknown as [string,number,string][])[0].slice(0, 2)).toEqual(["ride", 4])
  })

  it("retains the old time-zone context and draft until explicit fresh selection", () => {
    const onSave = vi.fn(async () => {}), onClose = vi.fn()
    const { rerender } = render(<CommunityEventEditor {...props} onSave={onSave} onClose={onClose} />)
    input("Description", "retained input")
    rerender(<CommunityEventEditor {...props} timeZone="UTC" onSave={onSave} onClose={onClose} />)
    const button = screen.getByRole<HTMLButtonElement>("button", { name: "Save event" })
    expect(button.disabled).toBe(true)
    expect(screen.getByText("Time zone: Asia/Yekaterinburg")).toBeTruthy()
    expect(screen.getByRole("status").textContent).toContain("Your input")
    expect(screen.getByLabelText<HTMLTextAreaElement>("Description").value).toBe("retained input")
    fireEvent.submit(screen.getByRole("form", { name: "Event editor" }))
    expect(onSave).not.toHaveBeenCalled()
    select()
    expect(button.disabled).toBe(false)
    expect(screen.getByText("Time zone: UTC")).toBeTruthy()
    expect(screen.getByLabelText<HTMLTextAreaElement>("Description").value).not.toBe("retained input")
  })

  it("blocks selection and Save while the owner view context is stale, preserving the captured draft", () => {
    const onSave = vi.fn(async () => {}), onClose = vi.fn()
    const { rerender } = render(<CommunityEventEditor {...props} onSave={onSave} onClose={onClose} />)
    input("Description", "captured unsent draft")
    rerender(<CommunityEventEditor {...props} contextStale onSave={onSave} onClose={onClose} />)
    expect(screen.getByLabelText<HTMLSelectElement>("Event").disabled).toBe(true)
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Save event" }).disabled).toBe(true)
    expect(screen.getByRole("status").textContent).toContain("Close the form and open it again")
    fireEvent.change(screen.getByLabelText("Event"), { target: { value: "" } })
    expect(screen.getByLabelText<HTMLTextAreaElement>("Description").value).toBe("captured unsent draft")
    fireEvent.submit(screen.getByRole("form", { name: "Event editor" }))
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
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Save event" }).disabled).toBe(true)
    expect(screen.getByRole("status").textContent).toContain("Your input")
    expect(screen.getByLabelText<HTMLInputElement>("Remove saved additional description").checked).toBe(true)
    save()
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
