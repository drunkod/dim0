import { asNodeId, type EditorAdapterFactory, type Node } from "@canvas-harness/core"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { applyAccountLocale, clearAccountLocale, localeSessionEpoch } from "@/i18n"
import { createPageViewTransition } from "./page-view-transition"
import { createHarnessTextareaEditor, createPageTransitionEditor } from "./text-editor-adapter"

const node: Node = {
  id: asNodeId("meeting"), type: "text", x: 0, y: 0, w: 100, h: 40, angle: 0,
  z: 0, groups: [], content: "Published 10:00",
}
const mount = (factory: EditorAdapterFactory, commit = vi.fn(), data = node) => {
  const container = document.body.appendChild(document.createElement("div"))
  const cancel = vi.fn()
  const editor = factory({ node: data, container, camera: { x: 0, y: 0, z: 1 }, dpr: 1,
    onCommit: commit, onCancel: cancel })
  const ta = container.querySelector("textarea")!
  return { editor, ta, commit, cancel, container }
}
const button = (control = false) => {
  const b = document.body.appendChild(document.createElement("button"))
  if (control) b.dataset.pageViewControl = ""
  return b
}

let frames: FrameRequestCallback[] = []
function paint() { for (const fn of frames.splice(0)) fn(0) }

beforeEach(() => {
  frames = []
  vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => frames.push(fn))
})
afterEach(() => { vi.unstubAllGlobals(); document.body.replaceChildren(); clearAccountLocale() })

describe("native change view: unsaved canvas text", () => {
  it("does not override a selection made before the first editor animation frame", () => {
    const { editor, ta } = mount(createPageTransitionEditor(createPageViewTransition()))
    ta.focus()
    ta.select()
    paint()
    expect(ta.selectionStart).toBe(0)
    expect(ta.selectionEnd).toBe(node.content!.length)
    editor.destroy()
  })

  it.each(["pointer", "keyboard"] as const)("returns the draft and caret, not the server value, after %s navigation", via => {
    const transition = createPageViewTransition()
    const factory = createPageTransitionEditor(transition)
    const trigger = button(true)
    transition.bindTrigger(trigger)
    const { editor, ta, commit } = mount(factory)
    paint()
    ta.value = "Private draft 10:45"
    ta.setSelectionRange(8, 13, "backward")
    if (via === "pointer") {
      transition.beginMenu() // pointerdown capture precedes Radix + focus change
      ta.blur() // browsers may report null instead of the trigger
    } else {
      ta.dispatchEvent(new KeyboardEvent("keydown", { key: "V", code: "KeyV", altKey: true, shiftKey: true, bubbles: true }))
      expect(document.activeElement).toBe(trigger)
      transition.beginMenu() // Enter on already focused trigger
    }
    transition.selectView("page")
    editor.destroy() // EditorMount unmount on Board -> Page
    expect(transition.closeMenu()).toBe(false)
    expect(commit).not.toHaveBeenCalled()

    transition.beginMenu()
    transition.selectView("board")
    const updated = { ...node, content: "Published 10:30" }
    const remount = mount(factory, commit, updated)
    remount.editor.destroy() // React StrictMode effect probe before first frame
    const back = mount(factory, commit, updated)
    transition.closeMenu()
    paint()
    expect(document.activeElement).toBe(back.ta)
    expect([back.ta.value, back.ta.selectionStart, back.ta.selectionEnd, back.ta.selectionDirection])
      .toEqual(["Private draft 10:45", 8, 13, "backward"])
    expect(commit).not.toHaveBeenCalled()
    button().focus() // unrelated subsequent blur is a real commit
    expect(commit).toHaveBeenCalledExactlyOnceWith("Private draft 10:45")
    back.editor.destroy()
  })

  it("opening and dismissing only the native menu leaves editing intact", () => {
    const transition = createPageViewTransition()
    const { editor, ta, commit } = mount(createPageTransitionEditor(transition))
    paint()
    ta.value = "still uncommitted"
    const trigger = button(true)
    trigger.focus() // native Tab can blur the textarea before opening
    transition.beginMenu()
    button(true).focus() // Radix content portal
    expect(transition.closeMenu()).toBe(true)
    expect(document.activeElement).toBe(ta)
    expect(ta.value).toBe("still uncommitted")
    expect(commit).not.toHaveBeenCalled()
    ta.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true }))
    expect(commit).toHaveBeenCalledExactlyOnceWith("still uncommitted")
    editor.destroy()
  })

  it("keeps ordinary commit when tabbing past the trigger without opening its menu", () => {
    const t = createPageViewTransition()
    const { editor, ta, commit } = mount(createPageTransitionEditor(t))
    paint()
    ta.value = "ordinary blur"
    button(true).focus()
    expect(commit).not.toHaveBeenCalled()
    button().focus()
    expect(commit).toHaveBeenCalledExactlyOnceWith("ordinary blur")
    editor.destroy()
  })

  it.each(["files", "list"] as const)("keeps ordinary %s commit behaviour and ignores a detached scope", nextView => {
    const t = createPageViewTransition()
    const { editor, ta, commit } = mount(createPageTransitionEditor(t))
    paint()
    ta.value = nextView
    t.beginMenu()
    button(true).focus()
    t.selectView(nextView)
    expect(commit).toHaveBeenCalledExactlyOnceWith(nextView)
    editor.destroy()
    const newScope = createPageViewTransition()
    const other = mount(createPageTransitionEditor(newScope))
    paint()
    expect(other.ta.value).toBe("Published 10:00")
    other.editor.destroy()
  })

  it("never applies a parked draft to a different target or another board with the same id", () => {
    const t = createPageViewTransition()
    const { editor, ta, commit } = mount(createPageTransitionEditor(t))
    paint()
    ta.value = "confidential draft"
    t.beginMenu()
    t.selectView("page")
    editor.destroy()
    const separate = mount(createPageTransitionEditor(createPageViewTransition()))
    paint()
    expect(separate.ta.value).toBe(node.content)
    separate.editor.destroy()
    t.selectView("board")
    const otherTarget = mount(createPageTransitionEditor(t), commit, { ...node, id: asNodeId("another") })
    expect(otherTarget.ta.value).toBe(node.content)
    otherTarget.editor.destroy()
  })

  it("a suspended editor can recover local text without committing to the canvas", () => {
    const t = createPageViewTransition()
    let canEdit = true
    const factory = createPageTransitionEditor(t, () => canEdit)
    const { ta, editor, commit } = mount(factory)
    paint()
    ta.value = "conflicting draft"
    t.beginMenu()
    t.selectView("page")
    editor.destroy()
    canEdit = false
    t.selectView("board")
    const back = mount(factory, commit)
    t.closeMenu()
    paint()
    expect(back.ta.value).toBe("conflicting draft")
    button().focus()
    back.ta.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", metaKey: true }))
    expect(commit).not.toHaveBeenCalled()
    back.editor.destroy()
  })

  it.each([2, null])("keeps a restored draft local when the confirmed version is now %s", (freshVersion) => {
    let confirmed: number | null = 1
    const transition = createPageViewTransition(() => confirmed)
    const factory = createPageTransitionEditor(transition)
    const original = mount(factory)
    paint()
    original.ta.value = "older local draft"
    transition.selectView("page")
    original.editor.destroy()
    confirmed = freshVersion
    transition.selectView("board")
    const first = mount(factory, original.commit, { ...node, content: "Other editor's saved text" })
    first.editor.destroy()
    const restored = mount(factory, original.commit, { ...node, content: "Other editor's saved text" })
    paint()
    expect(restored.ta.value).toBe("older local draft")
    expect(document.querySelector('[role="status"]')?.textContent).toContain("changed")
    restored.ta.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true }))
    button().focus()
    expect(original.commit).not.toHaveBeenCalled()

    // Returning repeatedly must never rebase the draft onto the new version.
    transition.selectView("page")
    restored.editor.destroy()
    transition.selectView("board")
    const again = mount(factory, original.commit)
    paint()
    again.ta.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))
    expect(again.ta.value).toBe("older local draft")
    expect(original.commit).not.toHaveBeenCalled()
    again.editor.destroy()
  })

  it.each(["en", "ru"] as const)("localizes the stale draft recovery in %s without replacing or translating the draft on a locale change", language => {
    const copy = {
      en: {
        warning: "This note changed since you started editing. Copy your draft or discard it before reopening the note.",
        discard: "Discard local draft",
      },
      ru: {
        warning: "Заметку изменили, пока вы её редактировали. Скопируйте черновик или отбросьте его перед повторным открытием заметки.",
        discard: "Отбросить локальный черновик",
      },
    }
    const epoch = localeSessionEpoch()
    applyAccountLocale(language, 1, epoch)
    let confirmed = 1
    const transition = createPageViewTransition(() => confirmed)
    const factory = createPageTransitionEditor(transition)
    const original = mount(factory)
    // Includes an authored UI label deliberately: user content must never be translated.
    const input = "Черновик — Discard local draft · 10:45"
    let restored: ReturnType<typeof mount> | undefined
    try {
      paint()
      original.ta.value = input
      original.ta.setSelectionRange(2, 8, "backward")
      transition.selectView("page")
      original.editor.destroy()
      confirmed = 2
      transition.selectView("board")
      restored = mount(factory, original.commit, { ...node, content: "Other editor's saved text" })
      paint()
      const warning = restored.container.querySelector('[role="status"]')!
      const action = restored.container.querySelector("button")!
      const assertRecovery = (expectedLanguage: "en" | "ru") => {
        expect(warning.textContent).toBe(copy[expectedLanguage].warning)
        expect(action.textContent).toBe(copy[expectedLanguage].discard)
        expect(restored!.container.querySelector("textarea")).toBe(restored!.ta)
        expect(restored!.ta.value).toBe(input)
        expect([restored!.ta.selectionStart, restored!.ta.selectionEnd, restored!.ta.selectionDirection]).toEqual([2, 8, "backward"])
        expect(restored!.ta.ownerDocument.activeElement).toBe(restored!.ta)
        expect(original.commit).not.toHaveBeenCalled()
        expect(restored!.cancel).not.toHaveBeenCalled()
      }
      assertRecovery(language)
      const other = language === "en" ? "ru" : "en"
      applyAccountLocale(other, 2, epoch)
      assertRecovery(other)
      restored.ta.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))
      restored.ta.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true }))
      assertRecovery(other)
      action.click()
      // The DOM click listener passes its event to the existing cancel callback.
      expect(restored.cancel).toHaveBeenCalledTimes(1)
      expect(original.commit).not.toHaveBeenCalled()
      // Destroyed editors must not retain an active copy listener.
      restored.editor.destroy()
      restored = undefined
      applyAccountLocale(language, 3, epoch)
      expect(warning.textContent).toBe(copy[other].warning)
      expect(action.textContent).toBe(copy[other].discard)
    } finally {
      original.editor.destroy()
      restored?.editor.destroy()
    }
  })

  it("still saves a draft restored onto its original confirmed version", () => {
    const transition = createPageViewTransition(() => 1)
    const factory = createPageTransitionEditor(transition)
    const original = mount(factory)
    paint()
    original.ta.value = "safe to save"
    transition.selectView("page")
    original.editor.destroy()
    transition.selectView("board")
    const restored = mount(factory, original.commit)
    paint()
    restored.ta.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true }))
    expect(original.commit).toHaveBeenCalledExactlyOnceWith("safe to save")
    restored.editor.destroy()
  })

  it.each([
    [2, "Escape"], [2, "Ctrl+Enter"], [2, "blur"],
    [null, "Escape"], [null, "Ctrl+Enter"], [null, "blur"],
  ] as const)("holds an active dirty textarea when confirmed version is %s via %s", (freshVersion, action) => {
    let confirmed: number | null = 1
    const transition = createPageViewTransition(() => confirmed)
    const active = mount(createPageTransitionEditor(transition))
    paint()
    active.ta.value = "unsaved draft"
    confirmed = freshVersion
    if (action === "blur") button().focus()
    else active.ta.dispatchEvent(new KeyboardEvent("keydown", action === "Escape" ?
      { key: "Escape" } : { key: "Enter", ctrlKey: true }))
    expect(active.ta.value).toBe("unsaved draft")
    expect(active.commit).not.toHaveBeenCalled()
    expect(active.cancel).not.toHaveBeenCalled()
    expect(document.querySelector('[role="status"]')?.textContent).toContain("changed")
    active.editor.destroy()
  })

  it.each(["files", "list"] as const)("parks a stale active draft rather than losing it when switching to %s", nextView => {
    let confirmed = 1
    const transition = createPageViewTransition(() => confirmed)
    const factory = createPageTransitionEditor(transition)
    const before = mount(factory)
    paint()
    before.ta.value = "unsaved text"
    before.ta.setSelectionRange(2, 6, "backward")
    confirmed = 2
    transition.beginMenu()
    transition.selectView(nextView)
    before.editor.destroy()
    expect(before.commit).not.toHaveBeenCalled()
    expect(before.cancel).not.toHaveBeenCalled()
    transition.selectView("board")
    const back = mount(factory, before.commit, { ...node, content: "Published 10:30" })
    transition.closeMenu()
    paint()
    expect([back.ta.value, back.ta.selectionStart, back.ta.selectionEnd, back.ta.selectionDirection])
      .toEqual(["unsaved text", 2, 6, "backward"])
    expect(document.querySelector('[role="status"]')?.textContent).toContain("changed")
    back.ta.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))
    expect(before.commit).not.toHaveBeenCalled()
    expect(back.cancel).not.toHaveBeenCalled()
    back.editor.destroy()
  })

  it("closes an untouched active editor without writing when the peer advances", () => {
    let confirmed = 1
    const transition = createPageViewTransition(() => confirmed)
    const active = mount(createPageTransitionEditor(transition))
    paint()
    confirmed = 2
    active.ta.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))
    expect(active.commit).not.toHaveBeenCalled()
    expect(active.cancel).toHaveBeenCalledExactlyOnceWith()
    active.editor.destroy()
  })

  it.each(["Escape", "Ctrl+Enter", "blur"] as const)("reopens an untouched Page-parked editor onto the peer-confirmed content and closes via %s without writing", action => {
    let confirmed = 1
    const transition = createPageViewTransition(() => confirmed)
    const factory = createPageTransitionEditor(transition)
    const original = mount(factory)
    let back: ReturnType<typeof mount> | undefined
    try {
      paint()
      expect(original.ta.value).toBe(node.content)
      // Selecting text is not an edit; preserve the real pointer/menu ordering.
      original.ta.setSelectionRange(2, 6, "backward")
      transition.beginMenu()
      button(true).focus()
      transition.selectView("page")
      original.editor.destroy()
      expect(transition.closeMenu()).toBe(false)
      expect(original.commit).not.toHaveBeenCalled()

      // Simulates the confirmed read while the ordinary Canvas is unmounted;
      // remount gets the refreshed node, as the real EditorMount does.
      confirmed = 2
      const fresh = { ...node, content: "Published 10:30" }
      transition.beginMenu()
      transition.selectView("board")
      back = mount(factory, original.commit, fresh)
      transition.closeMenu()
      paint()
      const recoveryStatus = back.container.querySelector('[role="status"]')
      const statusVisible = !!recoveryStatus && !recoveryStatus.closest("[hidden]")
      if (action === "blur") button().focus()
      else back.ta.dispatchEvent(new KeyboardEvent("keydown", action === "Escape" ?
        { key: "Escape" } : { key: "Enter", ctrlKey: true }))
      console.info("PARKED_DRAFT_EVIDENCE", JSON.stringify({ scenario: "untouched-page-peer-advance", action,
        confirmedVersion: confirmed, canonicalText: fresh.content, textareaText: back.ta.value,
        recoveryStatusVisible: statusVisible, commits: original.commit.mock.calls.length, cancels: back.cancel.mock.calls.length }))
      expect(original.commit).not.toHaveBeenCalled()
      expect.soft(back.ta.value).toBe(fresh.content)
      expect.soft(statusVisible).toBe(false)
      expect.soft(back.cancel).toHaveBeenCalledExactlyOnceWith()
    } finally {
      original.editor.destroy()
      back?.editor.destroy()
    }
  })

  it.each(["files", "list"] as const)("retains a same-version dirty draft when a still-readable scope becomes read-only before switching to %s", nextView => {
    const confirmed = 1 // The note is still readable at its exact confirmed version.
    let canEdit = true
    const transition = createPageViewTransition(() => confirmed)
    const factory = createPageTransitionEditor(transition, () => canEdit)
    const original = mount(factory)
    let back: ReturnType<typeof mount> | undefined
    try {
      paint()
      const draft = "unsaved local draft"
      original.ta.value = draft
      original.ta.setSelectionRange(2, 6, "backward")
      // Only may-edit changes, not membership/readability or Board/layer identity.
      // A wholly revoked scope has a different teardown boundary and is not simulated here.
      canEdit = false
      transition.beginMenu()
      button(true).focus()
      transition.selectView(nextView)
      original.editor.destroy()
      expect(transition.closeMenu()).toBe(false)
      expect(original.commit).not.toHaveBeenCalled()
      expect(original.cancel).not.toHaveBeenCalled()

      transition.beginMenu()
      transition.selectView("board")
      back = mount(factory, original.commit, node)
      transition.closeMenu()
      paint()
      const selection = [back.ta.selectionStart, back.ta.selectionEnd, back.ta.selectionDirection]
      back.ta.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true }))
      console.info("PARKED_DRAFT_EVIDENCE", JSON.stringify({ scenario: "same-version-read-only-navigation", nextView,
        canEdit, confirmedVersion: confirmed, canonicalText: node.content, textareaText: back.ta.value,
        selection, commits: original.commit.mock.calls.length, cancels: back.cancel.mock.calls.length }))
      expect(original.commit).not.toHaveBeenCalled()
      expect(back.cancel).not.toHaveBeenCalled()
      expect.soft(back.ta.value).toBe(draft)
      expect.soft(selection).toEqual([2, 6, "backward"])
      // A genuine return of edit access at the unchanged confirmed version
      // permits only this subsequent explicit commit, not the navigation.
      canEdit = true
      back.ta.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true }))
      expect(original.commit).toHaveBeenCalledExactlyOnceWith(draft)
      expect(back.cancel).not.toHaveBeenCalled()
    } finally {
      original.editor.destroy()
      back?.editor.destroy()
    }
  })

  it("does not park a DOM-normalized draft with no net input change", () => {
    let confirmed = 1
    const transition = createPageViewTransition(() => confirmed)
    const factory = createPageTransitionEditor(transition)
    const original = mount(factory, vi.fn(), { ...node, content: "Published\r\n10:00" })
    let back: ReturnType<typeof mount> | undefined
    try {
      paint()
      const normalized = original.ta.value
      expect(normalized).toBe("Published\n10:00")
      original.ta.value = "temporary input"
      original.ta.dispatchEvent(new Event("input"))
      original.ta.value = normalized
      original.ta.dispatchEvent(new Event("input"))
      transition.beginMenu()
      transition.selectView("page")
      original.editor.destroy()
      confirmed = 2
      transition.selectView("board")
      back = mount(factory, original.commit, { ...node, content: "Published 10:30" })
      transition.closeMenu()
      paint()
      expect(back.ta.value).toBe("Published 10:30")
      expect(back.container.querySelector('[role="status"]')?.closest("[hidden]")).toBeTruthy()
      back.ta.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))
      expect(original.commit).not.toHaveBeenCalled()
      expect(back.cancel).toHaveBeenCalledExactlyOnceWith()
    } finally {
      original.editor.destroy()
      back?.editor.destroy()
    }
  })

  it("keeps a genuine stale parked draft guarded even if the peer-confirmed text equals it", () => {
    let confirmed = 1
    const transition = createPageViewTransition(() => confirmed)
    const factory = createPageTransitionEditor(transition)
    const original = mount(factory)
    let back: ReturnType<typeof mount> | undefined
    try {
      paint()
      original.ta.value = "local input"
      transition.selectView("page")
      original.editor.destroy()
      confirmed = 2
      transition.selectView("board")
      back = mount(factory, original.commit, { ...node, content: "local input" })
      paint()
      expect(back.ta.value).toBe("local input")
      expect(back.container.querySelector('[role="status"]')?.closest("[hidden]")).toBeNull()
      back.ta.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))
      expect(original.commit).not.toHaveBeenCalled()
      expect(back.cancel).not.toHaveBeenCalled()
    } finally {
      original.editor.destroy()
      back?.editor.destroy()
    }
  })

  it("does not carry a role-blocked Files draft into another scope after the old owner is evicted", () => {
    let confirmed: number | null = 1
    let canEdit = true
    const previousScope = createPageViewTransition(() => confirmed)
    const original = mount(createPageTransitionEditor(previousScope, () => canEdit))
    let unrelated: ReturnType<typeof mount> | undefined
    try {
      paint()
      original.ta.value = "unsaved in old readable scope"
      canEdit = false
      previousScope.selectView("files")
      original.editor.destroy()
      // The product's full read removal evicts the Board owner and its
      // confirmed projection. A new Board/layer gets a new transition owner.
      confirmed = null
      const nextScope = createPageViewTransition(() => 1)
      unrelated = mount(createPageTransitionEditor(nextScope), vi.fn(), node)
      paint()
      expect(unrelated.ta.value).toBe(node.content)
      expect(unrelated.container.querySelector('[role="status"]')?.closest("[hidden]")).toBeTruthy()
      expect(original.commit).not.toHaveBeenCalled()
      expect(original.cancel).not.toHaveBeenCalled()
    } finally {
      original.editor.destroy()
      unrelated?.editor.destroy()
    }
  })

  it("retains the independent role fence for an active edit at the same version", () => {
    let canEdit = true
    const active = mount(createPageTransitionEditor(createPageViewTransition(() => 1), () => canEdit))
    paint()
    active.ta.value = "unsaved text"
    canEdit = false
    active.ta.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true }))
    expect(active.commit).not.toHaveBeenCalled()
    expect(active.cancel).not.toHaveBeenCalled()
    expect(active.ta.value).toBe("unsaved text")
    active.editor.destroy()
  })

  it("does not change blur handling when the feature is off", () => {
    const { ta, editor, commit } = mount(createHarnessTextareaEditor)
    paint()
    ta.value = "legacy blur"
    button(true).focus()
    expect(commit).toHaveBeenCalledExactlyOnceWith("legacy blur")
    editor.destroy()
  })
})
