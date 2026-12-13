const OCR_URL = "https://api.mistral.ai/v1/ocr"
const MAX_PDF_BYTES = 5 * 1024 * 1024
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024
const MAX_PAGES = 30
const MAX_TEXT_CHARS = 200_000
const TIMEOUT_MS = 60_000

export class DocumentParserError extends Error {
  constructor(public readonly status: 400 | 429 | 502 | 503, message: string) {
    super(message)
    this.name = "DocumentParserError"
  }
}

type ParserEnv = { SASH_AI_MISTRAL_OCR_KEY?: string }
type OcrPage = { index?: unknown; markdown?: unknown }
type OcrResponse = { pages?: unknown }

/** Use the same local checks for discovery and dispatch; only Mistral can verify the token. */
function usableParserKey(raw: string | undefined): string | undefined {
  const key = raw?.trim()
  return key && key.length <= 4096 && /^[!-~]+$/.test(key) ? key : undefined
}

/** Report the configured managed parser without exposing its secret. */
export function documentParserCapabilities(env: ParserEnv = process.env) {
  return { provider: "mistral" as const, managed: Boolean(usableParserKey(env.SASH_AI_MISTRAL_OCR_KEY)), byok: true as const }
}

/** Read a bounded binary PDF body without buffering an unbounded request. */
export async function readBoundedPdf(request: Request): Promise<Uint8Array> {
  const declared = Number(request.headers.get("content-length"))
  if (Number.isFinite(declared) && declared > MAX_PDF_BYTES) throw new DocumentParserError(400, "PDF exceeds the 5 MB limit")
  if (!request.body) throw new DocumentParserError(400, "PDF body is required")
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let length = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      length += value.byteLength
      if (length > MAX_PDF_BYTES) {
        await reader.cancel()
        throw new DocumentParserError(400, "PDF exceeds the 5 MB limit")
      }
      chunks.push(value)
    }
  } catch (error) {
    if (error instanceof DocumentParserError) throw error
    throw new DocumentParserError(400, "Could not read PDF body")
  }
  const bytes = new Uint8Array(length)
  let offset = 0
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength }
  if (bytes.length < 5 || new TextDecoder().decode(bytes.subarray(0, 5)) !== "%PDF-") {
    throw new DocumentParserError(400, "Upload must be a PDF")
  }
  return bytes
}

async function readBoundedResponse(response: Response): Promise<Uint8Array> {
  const declared = Number(response.headers.get("content-length"))
  if (Number.isFinite(declared) && declared > MAX_RESPONSE_BYTES) throw new DocumentParserError(502, "OCR provider returned an invalid response")
  if (!response.body) return new Uint8Array()
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let length = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    length += value.byteLength
    if (length > MAX_RESPONSE_BYTES) {
      await reader.cancel()
      throw new DocumentParserError(502, "OCR provider returned an invalid response")
    }
    chunks.push(value)
  }
  const bytes = new Uint8Array(length)
  let offset = 0
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength }
  return bytes
}

/** Submit a validated PDF to Mistral OCR and return only ordered extracted text. */
export async function parseConfiguredDocument(
  bytes: Uint8Array,
  options: { providerKey?: string; env?: ParserEnv; fetchImpl?: typeof fetch } = {},
): Promise<{ markdown: string; pages: number; page_markdown: string[] }> {
  if (bytes.byteLength > MAX_PDF_BYTES) throw new DocumentParserError(400, "PDF exceeds the 5 MB limit")
  if (bytes.length < 5 || new TextDecoder().decode(bytes.subarray(0, 5)) !== "%PDF-") throw new DocumentParserError(400, "Upload must be a PDF")
  const override = options.providerKey?.trim()
  const apiKey = usableParserKey(override || (options.env ?? process.env).SASH_AI_MISTRAL_OCR_KEY)
  if (override && !apiKey) throw new DocumentParserError(400, "Invalid provider key")
  if (!apiKey) throw new DocumentParserError(503, "Document parsing is not configured")
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const pieces: string[] = []
    const stride = 0x8000
    for (let offset = 0; offset < bytes.length; offset += stride) pieces.push(String.fromCharCode(...bytes.subarray(offset, offset + stride)))
    const binary = pieces.join("")
    const response = await (options.fetchImpl ?? fetch)(OCR_URL, {
      method: "POST", redirect: "error", signal: controller.signal,
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: "mistral-ocr-latest", document: { type: "document_url", document_url: `data:application/pdf;base64,${btoa(binary)}` }, include_image_base64: false }),
    })
    if (!response.ok) {
      if (response.status === 429) throw new DocumentParserError(429, "OCR provider is rate limited")
      throw new DocumentParserError(502, "OCR provider request failed")
    }
    let payload: OcrResponse
    try { payload = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(await readBoundedResponse(response))) as OcrResponse }
    catch (error) {
      if (error instanceof DocumentParserError) throw error
      throw new DocumentParserError(502, "OCR provider returned an invalid response")
    }
    if (!Array.isArray(payload.pages) || payload.pages.length < 1 || payload.pages.length > MAX_PAGES) throw new DocumentParserError(502, "OCR provider returned an invalid page list")
    const pages = payload.pages as OcrPage[]
    const texts: string[] = []
    for (let index = 0; index < pages.length; index++) {
      const page = pages[index]
      if (!page || page.index !== index || typeof page.markdown !== "string") throw new DocumentParserError(502, "OCR provider returned invalid page text")
      texts.push(page.markdown)
    }
    if (texts.join("\n\n").length > MAX_TEXT_CHARS || !texts.some((text) => text.trim())) throw new DocumentParserError(502, "OCR provider returned no usable text")
    return { markdown: texts.join("\n\n"), pages: texts.length, page_markdown: texts }
  } catch (error) {
    if (error instanceof DocumentParserError) throw error
    if (controller.signal.aborted) throw new DocumentParserError(503, "OCR provider timed out")
    throw new DocumentParserError(503, "OCR provider is unavailable")
  } finally { clearTimeout(timer) }
}
