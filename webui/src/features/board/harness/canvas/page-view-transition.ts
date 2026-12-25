import { createContext, useContext } from "react"
import type { ConfirmedDraftBase, OwnCreateDraftState } from "../../view-data/confirmed-board"

type OwnCreateDraft = () => OwnCreateDraftState
type CaptureDraftBase = (id: string, initialValue: string) => ConfirmedDraftBase | undefined
type View = "board" | "page" | "files" | "list"
type Editor = { id: string; input: HTMLTextAreaElement; commit: () => void; canCommit?: () => boolean }
type Draft = { id: string; baseVersion: number | null; ownCreate?: OwnCreateDraft; paintedCurrent?: () => boolean; unresolved?: boolean; value: string; start: number; end: number; direction: "forward" | "backward" | "none" }

const isControl = (target: EventTarget | null): target is Element =>
  target instanceof Element && target.closest("[data-page-view-control]") !== null

/** One instance per readable board/layer. Never store textarea drafts in Jazz,
 * the confirmed Page projection, persistent storage, or a module singleton. */
export function createPageViewTransition(
  readVersion: (id: string) => number | null = () => null,
  captureDraftBase?: CaptureDraftBase,
) {
  let view: View = "board"
  let menu = false
  let editor: Editor | null = null
  let baseVersion: number | null = null
  let activeOwnCreate: OwnCreateDraft | undefined
  let activePaintedCurrent: (() => boolean) | undefined
  let activeUnresolved = false
  let activeDraftStale: (() => boolean) | null = null
  let activeHasDraft: (() => boolean) | null = null
  let parked: Draft | null = null
  let trigger: HTMLButtonElement | null = null

  return {
    bindTrigger(el: HTMLButtonElement | null) { trigger = el },
    focusTrigger(): boolean {
      if (!trigger?.isConnected) return false
      trigger.focus({ preventScroll: true })
      return trigger.ownerDocument.activeElement === trigger
    },
    beginMenu() { menu = true },
    selectView(next: View) {
      if (view === "board" && editor && next !== "board") {
        // Only a genuinely changed or previously parked draft needs parking.
        // An untouched Page editor remounts with the current canonical text.
        // Keep a dirty edit that cannot commit on Files/List, including a
        // same-version role downgrade with a still-confirmed readable record.
        // An absent read is not proof of that role-only case; scope eviction
        // and the independent stale-version guard remain unchanged.
        if (activeHasDraft?.() && (next === "page" || activeDraftStale?.() ||
            (editor.canCommit?.() === false && readVersion(editor.id) !== null))) {
          const { id, input } = editor
          parked = { id, baseVersion, ownCreate: activeOwnCreate, paintedCurrent: activePaintedCurrent, unresolved: activeUnresolved, value: input.value, start: input.selectionStart, end: input.selectionEnd, direction: input.selectionDirection }
        } else if (next !== "page") {
          // Files/List retain their normal blur-to-commit behaviour.
          editor.commit()
        }
      }
      view = next
    },
    closeMenu(): boolean {
      menu = false
      if (view !== "board" || !editor) return false
      editor.input.focus({ preventScroll: true })
      return true
    },
    attach(current: Editor) {
      editor = current
      const { input, commit } = current
      const draft = parked?.id === current.id ? parked : null
      // Use the initial DOM-normalized text, before restoring any parked draft.
      const initialValue = input.value
      // Capture the original version even for an active textarea. A later
      // canonical refresh may update the scene without replacing its editor.
      const captured = draft ? undefined : captureDraftBase?.(current.id, initialValue)
      const attachedBaseVersion = draft ? draft.baseVersion :
        captured?.kind === "painted" ? captured.version : captured ? null : readVersion(current.id)
      baseVersion = attachedBaseVersion
      const ownCreate = draft ? draft.ownCreate : captured?.kind === "own-create" ? captured.read : undefined
      const paintedCurrent = draft ? draft.paintedCurrent : captured?.kind === "painted" ? captured.isCurrent : undefined
      const unresolved = draft ? draft.unresolved === true : captured?.kind === "unresolved"
      activeOwnCreate = ownCreate
      activePaintedCurrent = paintedCurrent
      activeUnresolved = unresolved
      const hasDraft = () => draft !== null || input.value !== initialValue
      const isDraftStale = () => {
        if (!hasDraft()) return false
        if (unresolved || (paintedCurrent && !paintedCurrent())) return true
        const confirmed = readVersion(current.id)
        if (attachedBaseVersion !== null || !ownCreate) return confirmed !== attachedBaseVersion
        // A pending local Note may become v1 while its initial textarea is
        // open. Only that editor's own create ACK + matching confirmed row
        // resolves this special case; a coincidental v1 must stay blocked.
        const evidence = ownCreate()
        return evidence === "confirmed" ? confirmed !== 1 : evidence !== "pending" || confirmed !== null
      }
      activeHasDraft = hasDraft
      activeDraftStale = isDraftStale
      let draftApplied = false
      parked = null
      if (draft) {
        input.value = draft.value
        input.setSelectionRange(draft.start, draft.end, draft.direction)
      }

      // Tabbing to the trigger blurs the textarea *before* Radix opens.
      // If the user simply tabs past the trigger, preserve ordinary blur.
      let waitingOn: Element | null = null
      const release = () => {
        waitingOn?.removeEventListener("focusout", onControlExit)
        waitingOn = null
      }
      const onControlExit = (event: Event) => {
        release()
        const to = (event as FocusEvent).relatedTarget
        if (!menu && view === "board" && to !== input && !isControl(to)) commit()
      }

      return {
        restored: !!draft,
        // Keep the existing adapter port; it now guards both restored and
        // active dirty drafts. An untouched active editor may close as a no-op.
        isRestoredDraftStale: isDraftStale,
        mayFocus: () => !menu && view === "board" && !waitingOn,
        holdBlur(to: EventTarget | null): boolean {
          release()
          if (isControl(to)) {
            waitingOn = to
            to.addEventListener("focusout", onControlExit)
            return true
          }
          return menu || view === "page"
        },
        detach() {
          release()
          if (editor !== current) return
          // StrictMode can re-run EditorMount's effect on returning to Board.
          // Keep the *restored* draft until the textarea actually gains focus.
          if (draft && !draftApplied && !parked) parked = draft
          editor = null
          activeOwnCreate = undefined
          activePaintedCurrent = undefined
          activeUnresolved = false
          activeHasDraft = null
          activeDraftStale = null
        },
        applied() { draftApplied = true },
      }
    },
  }
}

export type PageViewTransition = ReturnType<typeof createPageViewTransition>
export const PageViewTransitionContext = createContext<PageViewTransition | null>(null)
export const usePageViewTransition = () => useContext(PageViewTransitionContext)
