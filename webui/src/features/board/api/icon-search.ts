import { useQuery } from "@tanstack/react-query"
import { apiFetch } from "@/api"
import camelcaseKeys from "camelcase-keys"
import type { IconifyIcon } from "./types"


/**
 * Search for icons using the Iconify API.
 * @param query The search query.
 * @returns A promise that resolves to an array of IconifyIcon objects.
 */
export const searchIcons = async (query: string): Promise<IconifyIcon[]> => {
  if (import.meta.env.VITE_DIM0_JAZZ_CANVAS === "1") {
    const trimmedQuery = query.trim()
    if (!trimmedQuery) return []

    const params = new URLSearchParams({
      query: trimmedQuery,
      limit: "100",
      prefixes: "arcticons,bi,devicon,duo-icons,dinkie-icons,fluent-color,fluent-emoji-flat,fluent-emoji-high-contrast,hugeicons,logos,lucide,material-icon-theme,material-symbols,memory,mingcute,mynaui,openmoji,skill-icons,solar,streamline-color,streamline-emojis,streamline-freehand,streamline-freehand-color,streamline-logos,streamline-pixel,streamline-stickies-color,streamline-ultimate,streamline-ultimate-color,tabler,twemoji,uil,vscode-icons",
    })
    const response = await fetch(`https://api.iconify.design/search?${params}`, {
      credentials: "omit",
      signal: AbortSignal.timeout(10000),
    })
    if (!response.ok) throw new Error("Icon search unavailable")
    const payload: unknown = await response.json()
    if (!payload || typeof payload !== "object" || !("icons" in payload)) throw new Error("Icon search unavailable")
    const icons = (payload as { icons?: unknown }).icons
    if (!Array.isArray(icons)) throw new Error("Icon search unavailable")
    return icons.filter((name): name is string =>
      typeof name === "string" && /^[a-z0-9-]+:[a-z0-9-]+$/i.test(name)
    ).slice(0, 100).map((name) => ({
      name,
      url: `https://api.iconify.design/${name}.svg`,
    }))
  }

  const resp = await apiFetch<{ data: Record<string, unknown> }>({
    path: `/utils/icons/search`,
    method: "GET",
    params: { query },
  })
  const data = camelcaseKeys(resp.data, { deep: true })
  return data.icons as IconifyIcon[]
}


/**
 * Custom hook to search for icons.
 */
export const useSearchIcons = ({
  query
}: { query: string }) => {
  return useQuery<IconifyIcon[]>({
    queryKey: ["iconSearch", query],
    queryFn: () => searchIcons(query),
    enabled: query.length > 0,
    staleTime: 1000 * 60 * 60 // 1 hour
  })
}
