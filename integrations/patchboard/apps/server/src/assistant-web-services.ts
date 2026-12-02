/** Fixed-provider web search and extraction for the Jazz assistant. */
export class WebServiceError extends Error {
  constructor(public readonly status: 400 | 429 | 502 | 503, message: string) {
    super(message)
    this.name = "WebServiceError"
  }
}

type Engine = "linkup" | "tavily" | "perplexity" | "exa"
type Env = Record<string, string | undefined>
type Fetcher = (input: string | URL, init?: RequestInit) => Promise<Response>
type SearchResult = { url: string; title?: string; content?: string }

const KEYS: Record<Engine, string> = {
  linkup: "LINKUP_API_KEY",
  tavily: "TAVILY_API_KEY",
  perplexity: "PERPLEXITY_API_KEY",
  exa: "EXA_API_KEY",
}

/** Returns configured provider names without exposing credentials. */
export const webServiceCapabilities = (env: Env = process.env): { search: Engine[]; fetch: boolean; preview: boolean } => ({
  search: (Object.keys(KEYS) as Engine[]).filter((engine) => Boolean(env[KEYS[engine]]?.trim())),
  fetch: Boolean(env.TAVILY_API_KEY?.trim()),
  preview: Boolean(env.TAVILY_API_KEY?.trim()),
})

const safeUrl = (value: unknown): string | null => {
  if (typeof value !== "string" || value.length > 2048) return null
  try {
    const url = new URL(value)
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return null
    return url.toString()
  } catch { return null }
}

const targetIsUnsafe = (url: URL): boolean => {
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "")
  if (host.includes(":") || !host.includes(".") || host.endsWith(".internal") || host.endsWith(".home") || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host === "metadata.google.internal") return true
  if (!/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) return false
  const octets = host.split(".").map(Number)
  if (octets.some((part) => part > 255)) return true
  const a=octets[0]!, b=octets[1]!
  return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a >= 224
}

const readJson = async (response: Response): Promise<unknown> => {
  const length = Number(response.headers.get("content-length") ?? 0)
  if (length > 2 * 1024 * 1024) throw new WebServiceError(502, "Provider response was invalid")
  if (!response.body) throw new WebServiceError(502, "Provider response was invalid")
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > 2 * 1024 * 1024) {
      await reader.cancel()
      throw new WebServiceError(502, "Provider response was invalid")
    }
    chunks.push(value)
  }
  try {
    const bytes = new Uint8Array(total)
    let offset = 0
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength }
    return JSON.parse(new TextDecoder().decode(bytes)) as unknown
  } catch { throw new WebServiceError(502, "Provider response was invalid") }
}

const record = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {}

/** Searches only the selected configured provider and bounds its response. */
export const searchConfiguredWeb = async (
  query: string,
  engine: string,
  options: { env?: Env; fetcher?: Fetcher } = {},
): Promise<{ answer: ""; results: SearchResult[] }> => {
  if (typeof query !== "string" || !query.trim() || query.length > 2000) throw new WebServiceError(400, "Invalid search query")
  if (!Object.hasOwn(KEYS,engine)) throw new WebServiceError(503, "Search provider is unavailable")
  const selected = engine as Engine
  const env = options.env ?? process.env
  const key = env[KEYS[selected]]?.trim()
  if (!key) throw new WebServiceError(503, "Search provider is unavailable")
  const endpoints: Record<Engine, string> = {
    linkup: "https://api.linkup.so/v1/search",
    tavily: "https://api.tavily.com/search",
    perplexity: "https://api.perplexity.ai/search",
    exa: "https://api.exa.ai/search",
  }
  const payloads: Record<Engine, unknown> = {
    linkup: { q: query, outputType: "searchResults", depth: "standard" },
    tavily: { query, max_results: 10, search_depth: "advanced", auto_parameters: true },
    perplexity: { query, max_results: 10, max_tokens_per_page: 1200 },
    exa: { query, type: "fast", numResults: 10, contents: { context: true } },
  }
  const headers: Record<string, string> = { "Content-Type": "application/json" }
  if (selected === "exa") headers["x-api-key"] = key
  else headers.Authorization = `Bearer ${key}`
  let response: Response
  try {
    response = await (options.fetcher ?? fetch)(endpoints[selected], {
      method: "POST", headers, body: JSON.stringify(payloads[selected]), redirect: "error", signal: AbortSignal.timeout(15000),
    })
  } catch { throw new WebServiceError(502, "Search provider request failed") }
  if (response.status === 429) throw new WebServiceError(429, "Search provider quota exceeded")
  if (!response.ok) throw new WebServiceError(502, "Search provider request failed")
  const body = record(await readJson(response))
  if (!Array.isArray(body.results)) throw new WebServiceError(502, "Provider response was invalid")
  const results: SearchResult[] = []
  for (const value of (Array.isArray(body.results) ? body.results : []).slice(0, 10)) {
    const item = record(value)
    const url = safeUrl(item.url)
    if (!url) continue
    const title = selected === "linkup" ? item.name : item.title
    const content = selected === "perplexity" ? item.snippet : selected === "exa" ? (item.text ?? item.summary) : item.content
    results.push({ url, ...(typeof title === "string" ? { title: title.slice(0, 500) } : {}), ...(typeof content === "string" ? { content: content.slice(0, 12000) } : {}) })
  }
  return { answer: "", results }
}

/** Extracts a URL through Tavily only; the server never connects to that URL. */
export const fetchConfiguredWeb = async (
  requestedUrl: string,
  options: { env?: Env; fetcher?: Fetcher } = {},
): Promise<{ url: string; title: string | null; text: string }> => {
  const normalized = safeUrl(requestedUrl)
  if (!normalized) throw new WebServiceError(400, "Invalid URL")
  const target = new URL(normalized)
  if (targetIsUnsafe(target)) throw new WebServiceError(400, "Invalid URL")
  const key = (options.env ?? process.env).TAVILY_API_KEY?.trim()
  if (!key) throw new WebServiceError(503, "Fetch provider is unavailable")
  let response: Response
  try {
    response = await (options.fetcher ?? fetch)("https://api.tavily.com/extract", {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({ urls: normalized, extract_depth: "basic" }), redirect: "error", signal: AbortSignal.timeout(15000),
    })
  } catch { throw new WebServiceError(502, "Fetch provider request failed") }
  if (response.status === 429) throw new WebServiceError(429, "Fetch provider quota exceeded")
  if (!response.ok) throw new WebServiceError(502, "Fetch provider request failed")
  const body = record(await readJson(response))
  if (!Array.isArray(body.results)) throw new WebServiceError(502, "Provider response was invalid")
  const item = body.results.map(record).find(item => safeUrl(item.url) === normalized)
  const raw = item?.raw_content
  if (!item || typeof raw !== "string" || !raw.trim()) throw new WebServiceError(502, "Provider response was invalid")
  return { url: normalized, title: typeof item.title === "string" ? item.title.slice(0, 500) : null, text: raw.slice(0, 20000) }
}

/** Bounded, explicitly configured preview. Never fetch the requested URL directly. */
export const previewConfiguredWeb = async (
  requestedUrl: string,
  options: { env?: Env; fetcher?: Fetcher } = {},
): Promise<{ url: string; title: string | null; description: string }> => {
  const page = await fetchConfiguredWeb(requestedUrl, options)
  return { url: page.url, title: page.title, description: page.text.slice(0, 500) }
}
