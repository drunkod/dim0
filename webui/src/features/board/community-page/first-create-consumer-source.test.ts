import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"

// Source-only boundary verification, NOT evidence of a mounted server capability.
// Keep this separate from the 11 existing helper and reconciliation tests.
const authoring = readFileSync(new URL("./community-board-authoring.tsx", import.meta.url), "utf8")
const builder = readFileSync(new URL("./view-builder.tsx", import.meta.url), "utf8")
const helper = readFileSync(new URL("../jazz/jazz-canvas-api.ts", import.meta.url), "utf8")

describe("B3 source-only first-create consumer boundary", () => {
  it("exports the typed helper without asserting production activation", () => {
    expect(helper).toMatch(/export async function createJazzBoardPageFirst\s*\(/)
    expect(helper).toMatch(/export type JazzBoardPageFirstCreateCapability\s*=/)
    expect(helper).toMatch(/export type JazzBoardPageFirstCreateResult\s*=/)
  })

  it("keeps the existing form's explicit refresh and duplicate-Save gates", () => {
    expect(builder).toContain("if (busy.current || saveBlocked) return")
    expect(builder).toContain("if (busy.current || !onCheckSave) return")
    expect(builder).toContain("disabled={saving || checking || saveBlocked}")
    expect(authoring).toContain("const fresh = await loadJazzCanvas(snapshot.boardId, snapshot.accountId)")
    expect(authoring).toContain("firstPageSaveCanSubmit(prior, id, body)")
  })

  it("reports the existing legacy consumer as not yet wired to the typed helper", () => {
    // This verifies the actual inspected source state, not the intended B-lane
    // implementation. Update this check when the separate owner wires it.
    expect(authoring).not.toMatch(/\bcreateJazzBoardPageFirst\s*\(/)
    expect(authoring).toMatch(/await writeJazzNote\s*\(/)
  })
})
