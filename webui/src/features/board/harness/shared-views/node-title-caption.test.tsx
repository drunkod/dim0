import type { NodeId } from "@canvas-harness/core"
import { cleanup, render } from "@testing-library/react"
import { compile } from "tailwindcss"
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import { NodeTitleCaption } from "./node-title-caption"

vi.mock("@canvas-harness/react", () => ({ useCanvasStore: () => ({}) }))
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({}) }))
vi.mock("../store/board-app-store", () => ({ useBoardAppStore: () => false }))

describe("NodeTitleCaption layout", () => {
  const nodeId = "caption" as NodeId
  const label = "Состояние A / Very long title\nSecond line"
  const style = document.createElement("style")

  beforeAll(async () => {
    // Use the actual cascade: ordering classes in JSX cannot settle conflicts.
    const utilities = await compile("@tailwind utilities;")
    style.textContent = utilities.build(["truncate", "whitespace-normal", "break-words"])
    document.head.appendChild(style)
  })
  afterEach(cleanup)
  afterAll(() => style.remove())

  it("ellipsizes in a one-line slot without losing the full tooltip", () => {
    const { getByRole } = render(<NodeTitleCaption nodeId={nodeId} label={label} maxLines={1} />)
    const button = getByRole("button")
    const css = getComputedStyle(button)
    expect(css.whiteSpace).toBe("nowrap")
    expect(css.textOverflow).toBe("ellipsis")
    expect(css.overflow).toBe("hidden")
    expect(button.title).toBe(label)
    expect(button.textContent).toBe(label)
  })

  it("retains normal wrapping in multi-line slots", () => {
    const { getByRole } = render(<NodeTitleCaption nodeId={nodeId} label={label} maxLines={2} />)
    const css = getComputedStyle(getByRole("button"))
    expect(css.whiteSpace).toBe("normal")
    expect(css.overflowWrap).toBe("break-word")
  })
})
