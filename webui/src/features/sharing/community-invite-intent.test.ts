import { describe, expect, it } from "vitest"
import { boardHrefAfterJoin, hasCommunityPageIntent, withCommunityPageIntent } from "./community-invite-intent"

describe("community invitation presentation hint", () => {
  it("adds intent to the existing signed invitation without changing its role, token or origin", () => {
    const ordinary = "https://dim0.example/board-invite?board_id=d&invite=a%2Bb&role=viewer"
    const community = new URL(withCommunityPageIntent(ordinary))
    expect(community.origin + community.pathname).toBe("https://dim0.example/board-invite")
    expect(community.searchParams.get("invite")).toBe("a+b")
    expect(community.searchParams.get("role")).toBe("viewer")
    expect(boardHrefAfterJoin("id", community.searchParams)).toBe("/boards/id?community=page")
    expect(boardHrefAfterJoin("id", new URL(ordinary).searchParams)).toBe("/boards/id")
  })

  it("ignores case variants, unrecognized or duplicate hints and does not propagate unrelated parameters", () => {
    for (const search of ["", "community=PAGE", "community=board", "community=page&community=page"]) {
      expect(hasCommunityPageIntent(new URLSearchParams(search))).toBe(false)
    }
    expect(boardHrefAfterJoin("my/id", new URLSearchParams("community=page&role=owner&invite=token")))
      .toBe("/boards/my%2Fid?community=page")
  })
})
