import { beforeAll, describe, expect, it, vi } from "vitest"
import { disableBackspaceNavigation } from "./backspace-nav"


/** Dispatch through the desktop capture listener, not a direct call to a predicate. */
function press(target: HTMLElement, key = "Backspace"): boolean {
  const listener = vi.fn()
  target.addEventListener("keydown", listener)
  document.body.append(target)
  try {
    target.focus()
    expect(document.activeElement).toBe(target)
    const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })
    target.dispatchEvent(event)
    expect(listener).toHaveBeenCalledOnce()
    return event.defaultPrevented
  } finally {
    target.removeEventListener("keydown", listener)
    target.remove()
  }
}


describe("desktop Backspace navigation", () => {
  beforeAll(disableBackspaceNavigation)

  it("blocks history navigation from a focused copy-only share field but leaves Delete alone", () => {
    const field = document.createElement("input")
    field.readOnly = true
    field.value = "https://example.invalid/patchboard-private-mcp"
    expect(press(field)).toBe(true)
    expect(press(field, "Delete")).toBe(false)
  })

  it.each(["checkbox", "radio", "button"])("blocks Backspace on a %s input", (type) => {
    const input = document.createElement("input")
    input.type = type
    expect(press(input)).toBe(true)
  })

  it.each(["text", "search", "number", "date"])("keeps %s fields editable", (type) => {
    const input = document.createElement("input")
    input.type = type
    expect(press(input)).toBe(false)
  })

  it("respects the current read-only state of a text area", () => {
    const field = document.createElement("textarea")
    expect(press(field)).toBe(false)
    field.readOnly = true
    expect(press(field)).toBe(true)
  })
})
