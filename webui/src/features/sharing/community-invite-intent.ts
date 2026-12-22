const intentKey = "community"
const pageValue = "page"

export function hasCommunityPageIntent(params: URLSearchParams): boolean {
  const values = params.getAll(intentKey)
  return values.length === 1 && values[0] === pageValue
}

export function withCommunityPageIntent(url: string): string {
  const result = new URL(url)
  result.searchParams.set(intentKey, pageValue)
  return result.href
}

/** Presentation hint only: use after definitive admission, never as proof of membership. */
export function boardHrefAfterJoin(boardId: string, params: URLSearchParams): string {
  return "/boards/" + encodeURIComponent(boardId) + (hasCommunityPageIntent(params) ? "?community=page" : "")
}
