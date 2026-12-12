/** Bring a partially visible field, not just its caret, inside the native scroll owner.
 * This module is included only by the isolated Vite preview. No document text, identifiers
 * or values are read. It never writes application state or handles the key itself. */
function revealFocus(event) {
  const control = event.target
  if (!(control instanceof HTMLElement) || !control.matches(":focus-visible")) return
  const root = control.closest("dialog.analyst-focus:modal .applet-root, .analyst-preview .applet-root")
  const owner = root?.parentElement
  if (!owner || !/auto|scroll/.test(getComputedStyle(owner).overflowY)) return
  const field = control.getBoundingClientRect()
  const viewport = owner.getBoundingClientRect()
  const top = viewport.top + owner.clientTop + 6
  const bottom = top + owner.clientHeight - 12
  if (field.top >= top && field.bottom <= bottom) return
  if (field.height > bottom - top) return
  owner.scrollBy({top: field.top < top ? Math.floor(field.top - top) : Math.ceil(field.bottom - bottom),
    behavior: "instant"})
}

document.addEventListener("focusin", revealFocus)
