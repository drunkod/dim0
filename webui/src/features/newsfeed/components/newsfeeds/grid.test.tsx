import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import type { UrlAnnotation } from "@/features/agent/types/tool-outputs"
import { NewsfeedGrid } from "./grid"

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const source = (title: string, publishedAt?: string): UrlAnnotation => ({
  type: "url", title, publishedAt, url: "https://fixture.invalid/" + title,
})

it.each(["grid", "linear"] as const)("keeps undated sources last without broken date labels in %s view", viewMode => {
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    disconnect() {}
  })
  const older = source("older", "2026-03-15T12:00:00Z")
  const invalid = source("unparseable", "date unavailable")
  const newest = source("newest", "2026-06-21T12:30:00Z")
  const missing = source("missing")
  const tie = source("same-time", "2026-06-21T14:30:00+02:00")
  const epoch = source("epoch", "1970-01-01T00:00:00Z")
  const annotations = [older, invalid, newest, missing, tie, epoch]
  const original = structuredClone(annotations)

  render(<NewsfeedGrid annotations={annotations} viewMode={viewMode} />)

  const links = screen.getAllByRole("link")
  expect(links.map(link => link.getAttribute("href"))).toEqual(
    [newest, tie, older, epoch, invalid, missing].map(item => item.url)
  )
  expect(screen.queryByText(/undefined|NaN/)).toBeNull()
  expect(links.map(link => link.querySelector("p") !== null)).toEqual([true, true, true, true, false, false])
  expect(annotations).toEqual(original)
})
