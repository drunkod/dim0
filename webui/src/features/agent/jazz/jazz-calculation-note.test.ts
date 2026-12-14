import { describe, expect, it } from "vitest"
import type { ToolCallStep } from "../types/stream"
import { jazzCalculationNote } from "./jazz-calculation-note"


const result = { ok: true, stdout: "42\n", stderr: "private diagnostic" }
const trace: ToolCallStep = {
  type: "tool_call", id: "calculation", name: "code_interpreter", state: "completed", thought: "", eventMessages: [],
  arguments: { input: "private input" }, output: JSON.stringify(result),
}


describe("Jazz calculation note", () => {
  it("preserves exact digits without converting to a JS number", () => {
    for (const value of ["42", "-0.0120", "9007199254740993", "+1.23e-18"]) {
      const output = JSON.stringify({ ...result, stdout: value + "\n" })
      expect(jazzCalculationNote({ ...trace, output }, "Code interpreter")).toBe("Code interpreter\n\n`" + value + "`")
    }
  })

  it("withholds partial, failed, malformed, or unrelated results", () => {
    const changes: Partial<ToolCallStep>[] = [
      { state: "failed" }, { state: "started" }, { name: "web_search" },
      { output: "not JSON" }, { output: "null" }, { output: JSON.stringify({ ...result, ok: false }) },
      { output: JSON.stringify({ ...result, error: "timeout" }) },
      { output: JSON.stringify({ ...result, stderr: "x".repeat(16_000) }) },
    ]
    for (const change of changes) expect(jazzCalculationNote({ ...trace, ...change }, "Result")).toBeNull()
  })

  it("rejects reports, markup, multiple results and oversized values", () => {
    for (const stdout of ["", " ", "42\n43", "42`", "[42](example)", "{\"reports\":[]}", "9".repeat(129)]) {
      const output = JSON.stringify({ ...result, stdout })
      expect(jazzCalculationNote({ ...trace, output }, "Result")).toBeNull()
    }
  })
})
