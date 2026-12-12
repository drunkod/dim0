import { act } from "react"
import { createRoot } from "react-dom/client"
import { expect, it, vi } from "vitest"
import type { BoardMeta } from "@/features/board/model"
import { LocalBoardCard } from "./local-dashboard"

vi.mock("@/components/sidebar/confirm-delete-board", () => ({
  ConfirmDeleteBoardAlert: ({ open }: { open: boolean }) => open ? <div role="alertdialog" /> : null,
}))

it("exposes separate accessible actions for opening, syncing and deleting a local board", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  const host = document.createElement("div")
  document.body.append(host)
  const root = createRoot(host)
  const onOpen = vi.fn(), onDelete = vi.fn(), onEnableSync = vi.fn()
  try {
    await act(async () => root.render(<LocalBoardCard
      board={{ id: "local", kind: "local-only", title: "Test board" } as BoardMeta}
      onOpen={onOpen} onDelete={onDelete} onRename={vi.fn()} onEnableSync={onEnableSync} />))
    const button = (label: string) => host.querySelector<HTMLButtonElement>('button[aria-label="' + label + '"]')!
    expect(host.querySelector('[role="button"] button, button button')).toBeNull()
    await act(async () => button("Test board").click())
    expect(onOpen).toHaveBeenCalledTimes(1)
    expect(host.querySelector('[role="alertdialog"]')).toBeNull()
    await act(async () => button("Enable sync").click())
    expect(onEnableSync).toHaveBeenCalledTimes(1)
    await act(async () => button("Delete board").click())
    expect(host.querySelector('[role="alertdialog"]')).not.toBeNull()
    expect(onDelete).not.toHaveBeenCalled()
    expect(onOpen).toHaveBeenCalledTimes(1)
  } finally {
    await act(async () => root.unmount())
    host.remove()
    vi.unstubAllGlobals()
  }
})
