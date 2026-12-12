import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"
import { CodeSandboxPanel } from "./code-sandbox-panel"


vi.mock("@canvas-harness/react", () => ({
  useCanvasStore: () => ({}),
  useNode: () => ({ content: "print(42)", data: {} }),
}))
vi.mock("../../store/board-app-store", () => ({
  useBoardAppStore: () => "test-board",
}))
vi.mock("@/features/board/components/flow/code-area", () => ({
  CodeArea: ({ value }: { value: string }) => <pre>{value}</pre>,
}))
vi.mock("@/features/board/api/update-note", () => ({ updateNote: vi.fn() }))
vi.mock("@/api", () => ({ apiFetch: vi.fn() }))


describe("saved code runtime availability", () => {
  it("keeps the Jazz editor visible without offering the legacy executor", () => {
    const html = renderToStaticMarkup(<CodeSandboxPanel nodeId="note" onClose={() => {}} jazzMode />)
    expect(html).toContain("print(42)")
    expect(html).toContain("RUNTIME_UNAVAILABLE")
    expect(html).not.toContain("Execute")
    expect(html).not.toContain("Last run")
  })

  it("preserves the original Python execution action on the original backend", () => {
    const html = renderToStaticMarkup(<CodeSandboxPanel nodeId="note" onClose={() => {}} jazzMode={false} />)
    expect(html).toContain("Execute")
    expect(html).not.toContain("RUNTIME_UNAVAILABLE")
  })
})
