import { beforeEach, expect, it, vi } from "vitest"
import { ingestJazzDocument, isJazzPdfUploadName } from "./ingest-jazz-document"

const ports = vi.hoisted(() => ({
  parse: vi.fn(), load: vi.fn(), write: vi.fn(), billing: vi.fn(), identity: vi.fn(),
  uuids: vi.fn(), confirm: vi.fn(),
}))
vi.mock("@/features/user-settings/api/jazz-billing", () => ({ getJazzBillingSummary: ports.billing }))
vi.mock("@/features/board/jazz/jazz-auth-client", () => ({ currentJazzIdentity: ports.identity }))
vi.mock("@/features/board/jazz/jazz-canvas-api", () => ({ loadJazzCanvas: ports.load, writeJazzDocument: ports.write }))
vi.mock("@/lib/common", () => ({ generateUuid: ports.uuids }))
vi.mock("./jazz-document-parser", () => ({ parseJazzDocument: ports.parse }))

const doc = (id: string, version: number, title = "Report.pdf") => ({
  id, version, kind: "node", payload: { type: "document", label: { markdown: title } },
})
const file = new File(["%PDF- synthetic fixture"], " Report.pdf", { type: "application/pdf" })
const upload = (selected = file) => ingestJazzDocument({
  boardId: "board", rootId: "folder-a", file: selected, position: { x: 10, y: 20 }, confirmReplace: ports.confirm,
})

beforeEach(() => {
  vi.resetAllMocks()
  ports.load.mockResolvedValue({ role: "owner", entities: [] })
  ports.identity.mockResolvedValue({ id: "subject", accountId: "account" })
  ports.billing.mockResolvedValue({ plan: "free", billing_enabled: true })
  ports.parse.mockResolvedValue({ markdown: "Parsed synthetic fixture", pages: 1, page_markdown: ["Parsed synthetic fixture"] })
  ports.write.mockResolvedValue({ receiptId: "receipt" })
  ports.uuids.mockReturnValue("new-id")
  ports.confirm.mockResolvedValue(true)
})

it("uses the canonical trimmed title when creating a searchable document", async () => {
  await upload()
  expect(ports.confirm).not.toHaveBeenCalled()
  expect(ports.write).toHaveBeenCalledWith("board", expect.objectContaining({ title: "Report.pdf", expected_version: 0, parent_id: "folder-a" }), "account")
})

it("can cancel a padded-name replacement before the PDF parser receives the file", async () => {
  ports.load.mockResolvedValue({ role: "owner", entities: [doc("original", 5)] })
  ports.confirm.mockResolvedValue(false)
  await expect(upload()).resolves.toBeNull()
  expect(ports.confirm).toHaveBeenCalledWith("Report.pdf")
  expect(ports.parse).not.toHaveBeenCalled()
  expect(ports.write).not.toHaveBeenCalled()
})

it("replaces the confirmed canonical document ID and version without moving it", async () => {
  ports.load.mockResolvedValue({ role: "owner", entities: [doc("original", 5)] })
  await upload()
  expect(ports.confirm).toHaveBeenCalledWith("Report.pdf")
  expect(ports.parse).toHaveBeenCalledTimes(1)
  expect(ports.billing).not.toHaveBeenCalled()
  expect(ports.write).toHaveBeenCalledWith("board", {
    id: "original", expected_version: 5, request_id: "new-id", title: "Report.pdf",
    markdown: "Parsed synthetic fixture", pages: 1, page_markdown: ["Parsed synthetic fixture"],
  }, "account")
})

it("does not ask to replace an arbitrary document or parse bytes when the title is ambiguous", async () => {
  ports.load.mockResolvedValue({ role: "owner", entities: [doc("original", 5), doc("other", 8)] })
  await expect(upload()).rejects.toThrow("Several documents have this title")
  expect(ports.confirm).not.toHaveBeenCalled()
  expect(ports.parse).not.toHaveBeenCalled()
  expect(ports.write).not.toHaveBeenCalled()
})


it("rejects a trailing-space PDF name with a different declared MIME type before lookup or parsing", async () => {
  const mismatched = new File(["synthetic text"], "Report.pdf  ", { type: "text/plain" })
  await expect(upload(mismatched)).rejects.toThrow("Upload must be a PDF")
  expect(ports.load).not.toHaveBeenCalled()
  expect(ports.parse).not.toHaveBeenCalled()
  expect(ports.write).not.toHaveBeenCalled()
})


it("normalizes an approved padded PDF before passing it to the real parser adapter", async () => {
  const selected = new File(["%PDF- synthetic fixture"], " Report.pdf ", { lastModified: 1 })
  expect(isJazzPdfUploadName(selected.name)).toBe(true)
  const fetcher = vi.fn(async (_url: string, _init?: RequestInit) => Response.json({
    markdown: "Page one\n\nPage two", pages: 2, page_markdown: ["Page one", "Page two"],
  }))
  vi.stubGlobal("fetch", fetcher)
  try {
    const actual = await vi.importActual<typeof import("./jazz-document-parser")>("./jazz-document-parser")
    ports.parse.mockImplementation(actual.parseJazzDocument)
    const existing = doc("original", 5)
    ports.load.mockResolvedValue({ role: "owner", entities: [existing] })
    ports.confirm.mockImplementation(async () => {
      expect(ports.parse).not.toHaveBeenCalled()
      expect(ports.write).not.toHaveBeenCalled()
      return true
    })
    await expect(upload(selected)).resolves.toEqual({ receiptId: "receipt" })
    expect(ports.confirm).toHaveBeenCalledExactlyOnceWith("Report.pdf")
    expect(fetcher).toHaveBeenCalledTimes(1)
    const [url, init] = fetcher.mock.calls[0]!
    expect(url).toBe("/patchboard-private/api/document-parser?board_id=board")
    expect(init?.body).toMatchObject({ name: "Report.pdf", size: selected.size, lastModified: selected.lastModified })
    expect(ports.write).toHaveBeenCalledExactlyOnceWith("board", {
      id: "original", expected_version: 5, request_id: "new-id", title: "Report.pdf",
      markdown: "Page one\n\nPage two", pages: 2, page_markdown: ["Page one", "Page two"],
    }, "account")
  } finally { vi.unstubAllGlobals() }
})

