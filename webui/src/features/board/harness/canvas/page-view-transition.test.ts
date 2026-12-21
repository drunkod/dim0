import { asNodeId, type EditorAdapterFactory, type Node } from "@canvas-harness/core"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createPageViewTransition } from "./page-view-transition"
import { createHarnessTextareaEditor, createPageTransitionEditor } from "./text-editor-adapter"

const node: Node = {
  id: asNodeId("meeting"), type: "text", x: 0, y: 0, w: 100, h: 40, angle: 0,
  z: 0, groups: [], content: "Published 10:00",
}
const mount = (factory: EditorAdapterFactory, commit = vi.fn(), data = node) => {
  const container = document.body.appendChild(document.createElement("div"))
  const editor = factory({ node: data, container, camera: { x: 0, y: 0, z: 1 }, dpr: 1,
    onCommit: commit, onCancel: vi.fn() })
  const ta = container.querySelector("textarea")!
  return { editor, ta, commit }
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
afterEach(() => { vi.unstubAllGlobals(); document.body.replaceChildren() })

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

  it("keeps the previous Files/List commit behaviour and ignores a detached scope", () => {
    const t = createPageViewTransition()
    const { editor, ta, commit } = mount(createPageTransitionEditor(t))
    paint()
    ta.value = "files"
    t.beginMenu()
    button(true).focus()
    t.selectView("files")
    expect(commit).toHaveBeenCalledExactlyOnceWith("files")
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

  it("does not change blur handling when the feature is off", () => {
    const { ta, editor, commit } = mount(createHarnessTextareaEditor)
    paint()
    ta.value = "legacy blur"
    button(true).focus()
    expect(commit).toHaveBeenCalledExactlyOnceWith("legacy blur")
    editor.destroy()
  })
})
