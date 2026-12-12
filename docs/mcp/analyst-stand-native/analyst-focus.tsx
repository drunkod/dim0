import { useLayoutEffect, useRef, useState, type ReactNode } from "react"
import { useCanvasStore } from "@canvas-harness/react"
import { portableDemoBoard } from "@/features/agent/jazz/portable-mac-demo"
import "./analyst-focus.css"


/** Read native navigation from a sibling Sheet. Never turn arbitrary Markdown into links. */
function nativeLinks(board: string, lines: string[]) {
  const links: { name: string, href: string }[] = []
  const scope = "/boards/" + board
  const allowed = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/
  for (const line of lines) {
    for (const m of line.matchAll(/\[([^\]]{1,100})\]\((https?:\/\/[^)\s]+)\)/g)) {
      let url: URL
      try { url = new URL(m[2]) } catch { continue }
      if (url.origin !== location.origin || url.username || url.password) continue
      const sheet = url.pathname.startsWith(scope + "/sheets/") &&
        allowed.test(url.pathname.slice((scope + "/sheets/").length))
      const view = url.pathname === scope && allowed.test(url.searchParams.get("center") ?? "") &&
        allowed.test(url.searchParams.get("root_id") ?? "")
      if (!sheet && !view) continue
      if (!links.some(a => a.href === url.href)) links.push({ name: m[1], href: url.href })
    }
  }
  return links
}


/** Promote the same native editor, never a second stateful Preview or writer. */
function FocusDialog({ title, board, children }: { title: string, board: string, children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  const [expanded, setExpanded] = useState(true)
  const store = useCanvasStore()
  const guide = store.getAllNodes().find(n => n.type === "sheet" && n.content?.startsWith("# Навигация · ") &&
    (n.content.includes("center=" + new URLSearchParams(location.search).get("center")) || n.content.startsWith("# Навигация · общий пульт")))
  const links = nativeLinks(board, guide?.content?.split("\n").slice(1, 4) ?? [])

  useLayoutEffect(() => {
    const node = ref.current
    if (!node) return
    if (expanded) node.showModal()
    else node.show()
    toggle.current?.focus({ preventScroll: true })
    const isolate = (e: Event) => e.stopPropagation()
    const events = ["wheel", "pointerdown", "touchstart", "touchmove", "dblclick"]
    for (const name of events) node.addEventListener(name, isolate, { passive: true })
    return () => {
      for (const name of events) node.removeEventListener(name, isolate)
      node.close()
    }
  }, [expanded])

  return <dialog ref={ref} aria-label={title} className="analyst-focus"
    onKeyDown={e => e.stopPropagation()} onKeyUp={e => e.stopPropagation()}
    onCancel={e => { e.preventDefault(); setExpanded(false) }}>
    <header>
      <strong>{title}</strong>
      <button ref={toggle} type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        {expanded ? "На холст" : "Развернуть"}
      </button>
    </header>
    {expanded && <nav aria-label="Материалы задания">
      {links.map(({ name, href }) =>
        <a key={href} href={href} target="_blank" rel="noopener noreferrer" title="Откроется в новой вкладке. Для возврата закройте её.">{name}</a>)}
      <small>↗ Ссылки откроются в новой вкладке. Закройте её, чтобы вернуться к текущему шагу.</small>
    </nav>}
    {children}
  </dialog>
}


/** Only an explicit single-node link on this disposable loopback board opts in. */
export function AnalystFocus({ board, id, label, children }: {
  board?: string, id: string, label?: string, children: ReactNode
}) {
  if (!board || !portableDemoBoard(board) || new URLSearchParams(location.search).get("center") !== id)
    return <>{children}</>
  return <FocusDialog title={label || "Рабочий вид"} board={board}>{children}</FocusDialog>
}
