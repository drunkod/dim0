export type ImageSearchEngine = "unsplash" | "serper" | "linkup"

export type WebPhoto = { url: string; description?: string }

export class AssetSearchError extends Error {
  constructor(readonly status: 503 | 502, message: string) {
    super(message)
  }
}

type UnknownRecord = Record<string, unknown>

function record(value: unknown): UnknownRecord | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as UnknownRecord
    : undefined
}

function safeImageUrl(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined
  try {
    const url = new URL(value)
    if (url.protocol !== "https:" || !url.hostname || url.username || url.password) return undefined
    return url.href
  } catch {
    return undefined
  }
}

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined
}

/** Searches a configured image provider and returns only safe public image URLs. */
export async function searchAssetImages(
  query: string,
  engine: ImageSearchEngine,
  limit: number,
  options: { fetcher?: typeof fetch; env?: NodeJS.ProcessEnv } = {},
): Promise<WebPhoto[]> {
  const env = options.env ?? process.env
  const fetcher = options.fetcher ?? fetch
  const keyName = engine === "unsplash" ? "UNSPLASH_ACCESS_KEY"
    : engine === "serper" ? "SERPER_API_KEY" : "LINKUP_API_KEY"
  const key = env[keyName]
  if (!key) throw new AssetSearchError(503, "Image search provider is not configured")

  let url: string
  let init: RequestInit
  if (engine === "unsplash") {
    url = new URL("https://api.unsplash.com/search/photos").href
    const endpoint = new URL(url)
    endpoint.searchParams.set("query", query)
    endpoint.searchParams.set("per_page", String(limit))
    url = endpoint.href
    init = { method: "GET", headers: { Authorization: `Client-ID ${key}` }, redirect: "error", signal: AbortSignal.timeout(10000) }
  } else if (engine === "serper") {
    url = "https://google.serper.dev/images"
    init = {
      method: "POST",
      headers: { "X-API-KEY": key, "Content-Type": "application/json" },
      body: JSON.stringify({ q: query, num: limit, tbs: "qdr:y", gl: "us" }),
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    }
  } else {
    url = "https://api.linkup.so/v1/search"
    init = {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ q: query, outputType: "searchResults", depth: "standard", includeImages: true }),
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    }
  }

  try {
    const response = await fetcher(url, init)
    if (!response.ok) throw new Error("upstream failure")
    const payload: unknown = await response.json()
    const root = record(payload)
    if (!root) throw new Error("invalid upstream response")

    if (engine === "unsplash") {
      if (!Array.isArray(root.results)) throw new Error("invalid upstream response")
      return root.results.flatMap((item): WebPhoto[] => {
        const photo = record(item)
        const urls = record(photo?.urls)
        const raw = safeImageUrl(urls?.raw)
        if (!raw) return []
        const resized = new URL(raw)
        resized.searchParams.set("w", "600")
        resized.searchParams.set("h", "400")
        resized.searchParams.set("fit", "crop")
        const user = record(photo?.user)
        const author = text(user?.name)
        const baseDescription = text(photo?.description) ?? text(photo?.alt_description) ?? "Untitled"
        const cleaned = baseDescription.replace(/\.+$/, "")
        return [{ url: resized.href, description: `${cleaned}.${author ? ` — Photo by ${author} on Unsplash` : ""}` }]
      }).slice(0, limit)
    }

    if (engine === "serper") {
      if (!Array.isArray(root.images)) throw new Error("invalid upstream response")
      return root.images.flatMap((item): WebPhoto[] => {
        const image = record(item)
        const imageUrl = safeImageUrl(image?.imageUrl)
        const description = text(image?.title)
        return imageUrl ? [{ url: imageUrl, ...(description ? { description } : {}) }] : []
      }).slice(0, limit)
    }

    if (!Array.isArray(root.results)) throw new Error("invalid upstream response")
    return root.results.flatMap((item): WebPhoto[] => {
      const result = record(item)
      const imageUrl = result?.type === "image" ? safeImageUrl(result.url) : undefined
      const description = text(result?.name)
      return imageUrl ? [{ url: imageUrl, ...(description ? { description } : {}) }] : []
    }).slice(0, limit)
  } catch {
    throw new AssetSearchError(502, "Image search provider unavailable")
  }
}
