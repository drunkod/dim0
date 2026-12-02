import { describe, expect, it, vi } from "vitest"
import { getJazzDocumentParserCapabilities, parseJazzDocument } from "./jazz-document-parser"

describe("Jazz document parser client", () => {
  it("sends the board scope and keeps a supplied key on the single PDF request", async () => {
    const fetchImpl = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ markdown: "read", pages: 1, page_markdown: ["read"] })))
    try {
      await parseJazzDocument("board/1", new File(["%PDF-"], "a.pdf", { type: "application/pdf" }), "temporary-key")
      expect(fetchImpl).toHaveBeenCalledWith("/patchboard-private/api/document-parser?board_id=board%2F1", expect.objectContaining({
        method: "POST", headers: { "Content-Type": "application/pdf", "x-provider-key": "temporary-key" },
      }))
    } finally { fetchImpl.mockRestore() }
  })

  it("reads only the managed availability capability", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(new Response(JSON.stringify({ provider: "mistral", managed: true, byok: true })))
    try { await expect(getJazzDocumentParserCapabilities("b")).resolves.toEqual({ provider: "mistral", managed: true, byok: true }) }
    finally { vi.restoreAllMocks() }
  })
})
