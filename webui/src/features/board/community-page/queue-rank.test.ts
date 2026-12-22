import { describe, expect, it } from "vitest"
import { parseQueueRank, readQueueHeader, writeQueueRank } from "./queue-rank"

describe("explicit performance order", () => {
  it("only accepts whole ranks in the descriptor's supported interval", () => {
    expect(parseQueueRank("1")).toBe(1)
    expect(parseQueueRank("999999")).toBe(999999)
    for (const invalid of ["", "0", "1000000", "1.5", "-1", "+1", "1e2", " 1", "1 "]) {
      expect(writeQueueRank("original", invalid)).toBeNull()
    }
  })
  it("preserves every unrelated byte, including whitespace, the long description and CRLF", () => {
    const body = "Original body  \r\n".repeat(155)
    const source = "\r\n  пОрЯдОк:\t011  \r\n" + body
    expect(writeQueueRank(source, "3")).toBe("\r\n  пОрЯдОк:\t3  \r\n" + body)
    expect(readQueueHeader(writeQueueRank(source, "3")!.trim())?.rank).toBe(3)
  })
  it("assigns the first rank without treating prose as an existing header", () => {
    expect(writeQueueRank("Порядок: по желанию\r\n  Программа", "2")).toBe("Порядок: 2\r\nПорядок: по желанию\r\n  Программа")
    expect(writeQueueRank("", "3")).toBe("Порядок: 3")
    expect(writeQueueRank("Порядок: 0\nbody", "1")).toBe("Порядок: 1\nbody")
  })
})
