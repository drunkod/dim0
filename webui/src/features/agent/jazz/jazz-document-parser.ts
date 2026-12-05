import {jazzServiceRunHeaders,type JazzServiceTurnContext} from "./jazz-service-turn-context"

export type JazzDocumentParserCapabilities = { provider: "mistral"; managed: boolean; byok: true }
export type JazzDocumentParseResponse = { markdown: string; pages: number; page_markdown: string[] }

const PARSER_PATH = "/patchboard-private/api/document-parser"
const MAX_PDF_BYTES = 5 * 1024 * 1024

/** Read the server's non-secret parser availability for the selected board. */
export async function getJazzDocumentParserCapabilities(boardId: string): Promise<JazzDocumentParserCapabilities> {
  const response = await fetch(`${PARSER_PATH}?board_id=${encodeURIComponent(boardId)}`, { credentials: "include", cache: "no-store" })
  if (!response.ok) throw new Error("Could not check document parser availability")
  const value = await response.json() as Partial<JazzDocumentParserCapabilities>
  if (value.provider !== "mistral" || typeof value.managed !== "boolean" || value.byok !== true) throw new Error("Invalid document parser capabilities")
  return value as JazzDocumentParserCapabilities
}

/** Send one PDF to the authorized Jazz parser; the optional key lives only on this request. */
export async function parseJazzDocument(boardId: string, file: File, providerKey?: string, turn?:JazzServiceTurnContext): Promise<JazzDocumentParseResponse> {
  if (file.size > MAX_PDF_BYTES) throw new Error("Document must be under 5 MB")
  if (!file.name.toLowerCase().endsWith(".pdf") || (file.type && file.type !== "application/pdf")) throw new Error("Upload must be a PDF")
  if(turn){
    if(boardId==="global")throw Error("Document parser requires a board")
    turn.assertScope({...turn.scope,boardId})
    await turn.verifyOrigin()
  }
  const response = await fetch(`${PARSER_PATH}?board_id=${encodeURIComponent(boardId)}`, {
    method: "POST", credentials: "include", cache: "no-store", ...(turn?{redirect:"error" as const}:{}),
    headers: { "Content-Type": "application/pdf", ...jazzServiceRunHeaders(turn,turn?.scope.accountId), ...(providerKey?.trim() ? { "x-provider-key": providerKey.trim() } : {}) },
    body: file,
  })
  if(turn)await turn.verifyOrigin()
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { error?: string } | null
    throw new Error(body?.error || "Document parsing failed")
  }
  const result = await response.json() as Partial<JazzDocumentParseResponse>
  if (typeof result.markdown !== "string" || !Number.isInteger(result.pages) || !Array.isArray(result.page_markdown) ||
      result.page_markdown.some((page) => typeof page !== "string") || result.page_markdown.length !== result.pages || result.page_markdown.join("\n\n") !== result.markdown || result.page_markdown.length < 1 || result.page_markdown.length > 30 || result.markdown.length > 200000) throw new Error("Invalid document parser response")
  if(turn)await turn.verifyOrigin()
  return result as JazzDocumentParseResponse
}
