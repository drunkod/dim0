import assert from "node:assert/strict"
import test from "node:test"
import { jazzCalculationNote } from "../src/features/agent/jazz/jazz-calculation-note.ts"

const result = { ok: true, stdout: "42\n", stderr: "private diagnostic" }
const trace = {
  type: "tool_call", name: "code_interpreter", state: "completed",
  arguments: { input: "private input" }, output: JSON.stringify(result),
}
const project = overrides => jazzCalculationNote({ ...trace, ...overrides }, "Code interpreter")

test("projects only the exact numeric stdout without converting it to a JS number", () => {
  for (const value of ["42", "-0.0120", "9007199254740993", "+1.23e-18"]) {
    const output = JSON.stringify({ ...result, stdout: value + "\n" })
    assert.equal(project({ output }), "Code interpreter\n\n`" + value + "`")
  }
})

test("never offers a partial, failed, malformed, or unrelated trace", () => {
  for (const change of [
    { state: "failed" }, { state: "started" }, { name: "fetch" }, { type: "text" },
    { output: "not JSON" }, { output: result }, { output: "null" },
    { output: JSON.stringify({ ...result, ok: false }) },
    { output: JSON.stringify({ ...result, error: "timeout" }) },
    { output: JSON.stringify({ ...result, stderr: "x".repeat(16_000) }) },
  ]) assert.equal(project(change), null)
})

test("does not export reports, markup, multiple results, or oversized values", () => {
  for (const stdout of ["", " ", "42\n43", "42`", "[42](example)", "{\"reports\":[]}", "9".repeat(129)]) {
    assert.equal(project({ output: JSON.stringify({ ...result, stdout }) }), null)
  }
})
