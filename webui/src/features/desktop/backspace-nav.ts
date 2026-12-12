/**
 * Desktop-only: stop Backspace from navigating the webview back a page.
 *
 * The Tauri macOS WKWebView still treats Backspace (outside a text field) as
 * "history back" — a webview default that Chrome/Firefox dropped years ago, so
 * only the desktop app hits it. The symptom: pressing Backspace to delete
 * selected board nodes instead navigates to the previous route. canvas-harness's
 * delete handler runs regardless (it doesn't stop propagation), so cancelling
 * the default here removes the navigation without affecting deletion — and it
 * covers the no-selection case too.
 */


const nonEditingTypes = new Set([
  "button", "checkbox", "color", "file", "hidden", "image", "radio", "range", "reset", "submit",
])


/** Copy-only share links and input buttons can receive focus, but cannot erase text. */
function canErase(target: EventTarget | null): boolean {
  if (target instanceof HTMLInputElement) {
    return !target.readOnly && !target.disabled && !nonEditingTypes.has(target.type)
  }
  if (target instanceof HTMLTextAreaElement) return !target.readOnly && !target.disabled
  return (target as HTMLElement | null)?.isContentEditable === true
}


/**
 * Cancel Backspace's default back-navigation whenever focus is not an editable
 * field (so typing/erasing in inputs, textareas, and contenteditable is
 * untouched). Capture phase so it wins before anything that might stop
 * propagation. Runs for the app's lifetime; no teardown needed.
 */
export function disableBackspaceNavigation(): void {
  if (typeof window === "undefined") return
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Backspace" && !canErase(e.target)) e.preventDefault()
    },
    { capture: true },
  )
}
