import { describe, expect, it } from "vitest"
import { desktopMistralParse } from "./desktop-parse"


describe("desktopMistralParse", () => {
  it("posts the PDF as a base64 data-URI with the BYOK key and joins page markdown", async () => {
    const calls: { url: string; init?: RequestInit }[] = []
    const fakeFetch = (async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: url as string, init })
      return new Response(
        JSON.stringify({ pages: [{ index: 0, markdown: "# One" }, { index: 1, markdown: "Two" }] }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      )
    }) as typeof fetch

    const file = new File([new Uint8Array([1, 2, 3, 4])], "doc.pdf", { type: "application/pdf" })
    const res = await desktopMistralParse("sk-mistral", fakeFetch)(file)

    expect(res).toEqual({ markdown: "# One\n\nTwo", pages: 2, page_markdown:["# One","Two"] })
    expect(calls[0].url).toBe("https://api.mistral.ai/v1/ocr")
    expect(new Headers(calls[0].init?.headers).get("Authorization")).toBe("Bearer sk-mistral")
    const body = JSON.parse(calls[0].init?.body as string)
    expect(body.model).toBe("mistral-ocr-latest")
    expect(body.document.type).toBe("document_url")
    expect(body.document.document_url).toMatch(/^data:application\/pdf;base64,/)
  })

  it("throws with the provider status on a non-2xx reply", async () => {
    const fakeFetch = (async () => new Response("bad key", { status: 401 })) as typeof fetch
    const file = new File([new Uint8Array([0])], "doc.pdf", { type: "application/pdf" })
    await expect(desktopMistralParse("bad", fakeFetch)(file)).rejects.toThrow(/401/)
  })
})

describe("desktop PDF replacement and page provenance", () => {
  const file = new File(["%PDF-1.7 fixture"], "Report.pdf", { type: "application/pdf" })
  const parse = (pages: unknown) =>
    desktopMistralParse("synthetic", async () => Response.json({ pages }))(file)

  it("preserves blank numbered pages without inventing citations for unindexed text", async () => {
    await expect(parse([{ index: 0, markdown: "" }, { index: 1, markdown: "Second" }]))
      .resolves.toEqual({ markdown: "\n\nSecond", pages: 2, page_markdown: ["", "Second"] })
    await expect(parse([{ markdown: "One" }, { markdown: "Two" }]))
      .resolves.toEqual({ markdown: "One\n\nTwo", pages: 2 })
  })

  it("rejects incomplete, repeated, malformed and unreadable pages", async () => {
    for (const pages of [
      [{ markdown: "One" }, { index: 1, markdown: "Two" }],
      [{ index: 0, markdown: "One" }, { index: 0, markdown: "Two" }],
      [{ index: 0, markdown: "One" }, { index: 2, markdown: "Three" }],
      [{ index: 0, markdown: "One" }, { index: 1, markdown: null }],
      [{ index: 0, markdown: "  " }], [], null, Array(31).fill({ markdown: "Page" }),
      [{ markdown: "x".repeat(200_001) }],
    ]) await expect(parse(pages)).rejects.toThrow("Invalid OCR")
  })

  it("a reversed response cannot replace a saved document or its page-two search result", async () => {
    const { resetIdb } = await import("@/test/canvas")
    const { getLocalStores } = await import("@/features/local-stores")
    const { ingestDocument } = await import("@/features/agent/local/ingest-doc")
    const { DocChunkIndex } = await import("@/features/board/search/doc-index")
    const { rebuildDocIndex } = await import("@/features/board/search/use-doc-index")
    resetIdb()
    try {
      const boardId = "desktop-pdf-124"
      const save = async (pages: unknown) => ingestDocument({ boardId, title: file.name, ...await parse(pages) })
      const { docId } = await save([{ index: 0, markdown: "" }, { index: 1, markdown: "Lighthouse passage" }])
      expect(docId).toBeTruthy()
      const { docs } = await getLocalStores()
      const before = await docs.chunksForDoc(docId!)
      await expect(save([{ index: 1, markdown: "Second" }, { index: 0, markdown: "First" }]))
        .rejects.toThrow("Invalid OCR page text or order")
      expect(await docs.chunksForDoc(docId!)).toEqual(before)
      const index = new DocChunkIndex()
      await rebuildDocIndex(index, boardId)
      expect(await index.query("lighthouse")).toMatchObject([{ docId, docTitle: file.name, page: 2 }])
      expect(await index.query("second")).toEqual([])
    } finally { resetIdb() }
  })
})
