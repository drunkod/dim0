import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { CommunityViewBuilder } from "./view-builder"

const frame = "00000000000000000000000000000003"
const choices = [{ id: frame, title: "Stage", kind: "frame" }] as const

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: Error) => void
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}

function mount(props: {
  onSave?: (config: unknown) => Promise<void>
  onCheckSave?: () => Promise<string>
  saveBlocked?: boolean
} = {}) {
  const onSave = vi.fn(props.onSave ?? (async () => {}))
  const onClose = vi.fn()
  const view = render(<CommunityViewBuilder
    initialConfig={{ template: "catalog", frameId: frame, prefix: "original" }}
    choices={choices} onSave={onSave} onClose={onClose}
    saveBlocked={props.saveBlocked} onCheckSave={props.onCheckSave}
  />)
  const draft = () => screen.getByRole<HTMLInputElement>("textbox", { name: /Title prefix/ })
  return { ...view, onSave, onClose, draft }
}

afterEach(() => { cleanup(); vi.clearAllMocks() })

describe("first-save form consumer: independent edge cases", () => {
  it("keeps a newer unsent draft and blocks a second Save after an unknown receipt", async () => {
    const attempt = deferred<void>()
    const { onSave, onClose, draft, rerender } = mount({ onSave: () => attempt.promise })
    fireEvent.click(screen.getByRole("button", { name: "Save view" }))
    expect(onSave).toHaveBeenCalledOnce()
    attempt.reject(new Error("Save outcome unknown"))
    expect((await screen.findByRole("alert")).textContent).toContain("Save outcome unknown")
    fireEvent.change(draft(), { target: { value: "newer unsent draft" } })
    rerender(<CommunityViewBuilder
      initialConfig={{ template: "catalog", frameId: frame, prefix: "original" }}
      choices={choices} onSave={onSave} onClose={onClose} saveBlocked
    />)
    expect(draft().value).toBe("newer unsent draft")
    fireEvent.submit(screen.getByRole("form", { name: "Page settings" }))
    expect(onSave).toHaveBeenCalledOnce()
    expect(onClose).not.toHaveBeenCalled()
  })

  it("explicit verified refresh keeps the edited draft and never dispatches Save", async () => {
    const check = deferred<string>()
    const onCheckSave = vi.fn(() => check.promise)
    const { onSave, onClose, draft } = mount({ saveBlocked: true, onCheckSave })
    fireEvent.change(draft(), { target: { value: "local unsent changes" } })
    fireEvent.click(screen.getByRole("button", { name: "Check saved page" }))
    expect(onCheckSave).toHaveBeenCalledOnce()
    expect(screen.getByRole("button", { name: "Save view" }).hasAttribute("disabled")).toBe(true)
    check.resolve("Authoritative refresh confirmed the saved Page")
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("confirmed"))
    expect(draft().value).toBe("local unsent changes")
    expect(onSave).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
  })

  it("unknown receipt on refresh fails closed without resetting the draft or duplicating Save", async () => {
    const onCheckSave = vi.fn(async () => { throw new Error("Receipt is unknown") })
    const { onSave, onClose, draft } = mount({ saveBlocked: true, onCheckSave })
    fireEvent.change(draft(), { target: { value: "keep me" } })
    fireEvent.click(screen.getByRole("button", { name: "Check saved page" }))
    expect((await screen.findByRole("alert")).textContent).toContain("Receipt is unknown")
    fireEvent.submit(screen.getByRole("form", { name: "Page settings" }))
    expect(draft().value).toBe("keep me")
    expect(onCheckSave).toHaveBeenCalledOnce()
    expect(onSave).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
  })

  it("prevents double Save while a first submission is unresolved", async () => {
    const attempt = deferred<void>()
    const { onSave, onClose } = mount({ onSave: () => attempt.promise })
    const form = screen.getByRole("form", { name: "Page settings" })
    fireEvent.submit(form)
    fireEvent.submit(form)
    expect(onSave).toHaveBeenCalledOnce()
    attempt.resolve()
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce())
  })
})
