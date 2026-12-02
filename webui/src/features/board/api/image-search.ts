import { useQuery } from "@tanstack/react-query"
import { apiFetch } from "@/api"
import type { WebPhoto } from "./types"
import camelcaseKeys from "camelcase-keys"


export const IMAGE_SEARCH_ENGINES = ["unsplash", "serper", "linkup"] as const

export type ImageSearchEngine = (typeof IMAGE_SEARCH_ENGINES)[number]


/**
 * Search for images using the Unsplash API.
 * @param query The search query.
 * @returns A promise that resolves to an array of WebPhoto objects.
 */
export async function searchImages(query: string, engine: ImageSearchEngine = "unsplash"): Promise<WebPhoto[]> {
  if (import.meta.env.VITE_DIM0_JAZZ_CANVAS === "1") {
    const trimmedQuery = query.trim()
    if (!trimmedQuery) return []
    const params = new URLSearchParams({ query: trimmedQuery, engine })
    const response = await fetch(`/patchboard-private/api/utils/images/search?${params}`, {
      credentials: "include",
      cache: "no-store",
    })
    const payload: unknown = await response.json().catch(() => undefined)
    if (!response.ok) {
      const message = payload && typeof payload === "object" && "error" in payload &&
        typeof payload.error === "string" ? payload.error : "Image search unavailable"
      throw new Error(message)
    }
    if (!payload || typeof payload !== "object" || !("images" in payload) || !Array.isArray(payload.images)) {
      throw new Error("Image search unavailable")
    }
    return payload.images as WebPhoto[]
  }

  const resp = await apiFetch<{ data: Record<string, unknown> }>({
    path: `/utils/images/search`,
    method: "GET",
    params: { query, engine },
  })
  const data = camelcaseKeys(resp.data, { deep: true })
  return data.images as WebPhoto[]
}


/**
 * Custom hook to search for images.
 */
export const useSearchImages = ({
  query,
  engine = "unsplash"
}: { query: string, engine?: ImageSearchEngine }) => {
  return useQuery<WebPhoto[]>({
    queryKey: ["imageSearch", query, engine],
    queryFn: () => searchImages(query, engine),
    enabled: query.length > 0,
    staleTime: 1000 * 60 * 60 * 24 // 24 hours
  })
}
