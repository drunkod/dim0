import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, expect, it } from "vitest"
import { useToolConfirm } from "@/features/agent/engine/tool-confirm-store"
import { ToolConfirmDialog } from "./tool-confirm-dialog"

afterEach(() => {
  cleanup()
  useToolConfirm.getState().resolve("deny")
})

it("shows the exact preview URL and resolves a declined request", async () => {
  const url = "https://example.com/fixture?mode=preview"
  const decision = useToolConfirm.getState().request({ name: "preview_link", args: { url } })
  render(<ToolConfirmDialog />)
  const modal = within(screen.getByRole("alertdialog"))
  expect(modal.getByText("Allow the assistant to preview a web page?")).toBeTruthy()
  expect(modal.getByText(url)).toBeTruthy()
  fireEvent.click(modal.getByRole("button", { name: "Don't allow" }))
  expect(await decision).toBe("deny")
  expect(useToolConfirm.getState().pending).toBeNull()
})

it("shows every exact Sheet target and numeric version and only allows this destructive call once", async () => {
  const decision = useToolConfirm.getState().request({ name: "delete_sheet_subtree", args: {
    root_id: "sheet-root", entities: [{ entity_id: "sheet-root", expected_version: 2 }, { entity_id: "owned-child", expected_version: 7 }, { entity_id: "incident-link", expected_version: 3 }],
  } })
  render(<ToolConfirmDialog />)
  const modal = within(screen.getByRole("alertdialog"))
  expect(modal.getByText("Delete this Sheet and its subtree?")).toBeTruthy()
  expect(modal.getByText(/Root: sheet-root/).textContent).toBe("Root: sheet-root\nsheet-root @ version 2\nowned-child @ version 7\nincident-link @ version 3")
  expect(modal.queryByRole("button", { name: "Allow for this request" })).toBeNull()
  fireEvent.click(modal.getByRole("button", { name: "Allow once" }))
  expect(await decision).toBe("once")
  expect(useToolConfirm.getState().pending).toBeNull()
})

it("shows the entire three-connector approval with versions and only allows once", async()=>{
  const decision=useToolConfirm.getState().request({name:"delete_canvas_entity",args:{entity_id:"note",expected_version:4,
    incident_links:[{entity_id:"first",expected_version:1},{entity_id:"second",expected_version:6},{entity_id:"third",expected_version:9}]}})
  render(<ToolConfirmDialog />)
  const modal=within(screen.getByRole("alertdialog"))
  expect(modal.getByText("Delete this note and its connectors?")).toBeTruthy()
  expect(modal.getByText(/Note: note/).textContent).toBe("Note: note @ version 4\nConnector: first @ version 1\nConnector: second @ version 6\nConnector: third @ version 9")
  expect(modal.queryByRole("button",{name:"Allow for this request"})).toBeNull()
  fireEvent.click(modal.getByRole("button",{name:"Allow once"}))
  expect(await decision).toBe("once")
})

it("identifies the exact expected current version before restoring a shared note", async () => {
  const entityId = "00000000-0000-4000-8000-000000000001"
  const decision = useToolConfirm.getState().request({
    name: "restore_latest_note_revision",
    args: { entity_id: entityId, expected_version: 12 },
  })
  render(<ToolConfirmDialog />)
  const modal = within(screen.getByRole("alertdialog"))
  expect(modal.getByText(/Expected current version:/).textContent).toBe(`${entityId}\nExpected current version: 12`)
  expect(modal.queryByRole("button", { name: "Allow for this request" })).toBeNull()
  fireEvent.click(modal.getByRole("button", { name: "Allow once" }))
  expect(await decision).toBe("once")
  expect(useToolConfirm.getState().pending).toBeNull()
})
