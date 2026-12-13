import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import TradingCard from "./trading-card"

vi.mock("@/api", () => ({ apiFetch: vi.fn() }))

// The real card, query hook and API adapter run together. Stub only the chart
// measurement dependency because JSDOM cannot supply real layout dimensions.
vi.mock("recharts", () => ({
  ResponsiveContainer: () => null,
  AreaChart: () => null, Area: () => null, Tooltip: () => null,
  ReferenceLine: () => null, XAxis: () => null, YAxis: () => null,
  CartesianGrid: () => null,
}))

describe("Jazz trading card", () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it("requests the selected symbol and range and shows unavailable quotes", async () => {
    vi.stubEnv("VITE_DIM0_JAZZ_CANVAS", "1")
    const requests: string[] = []
    const fetcher = vi.fn(async (input: string) => {
      const url = new URL(input, "https://fixture.invalid")
      expect(url.pathname).toBe("/patchboard-private/api/finance/trading")
      const symbol = url.searchParams.get("symbol")
      const range = url.searchParams.get("range")
      requests.push(`${symbol}:${range}`)
      if (symbol === "MSFT" && range === "5d") {
        return new Response(JSON.stringify({ error: "Trading provider is not configured" }), { status: 503 })
      }
      const price = symbol === "AAPL" ? 101.11 : 202.22
      return new Response(JSON.stringify({ trading_data: {
        points: [{ t: 1700000000, v: price }],
        snapshot: {
          ticker: symbol, currency: "USD", price, change: 1, change_pct: 1,
          prev_close: price - 1, as_of: "2023-11-14T22:13:20.000Z",
        },
      }}))
    })
    vi.stubGlobal("fetch", fetcher)
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    try {
      render(<QueryClientProvider client={client}><TradingCard symbols={["AAPL", "MSFT"]} initialRange="1d" /></QueryClientProvider>)
      await waitFor(() => expect(screen.getAllByText(/101\.11/).length).toBeGreaterThan(0))
      fireEvent.click(screen.getByRole("button", { name: "MSFT" }))
      await waitFor(() => expect(screen.getAllByText(/202\.22/).length).toBeGreaterThan(0))
      expect(screen.queryAllByText(/101\.11/)).toHaveLength(0)
      fireEvent.click(screen.getByRole("button", { name: "5D" }))
      expect((await screen.findByRole("alert")).textContent).toContain("Trading provider is not configured")
      expect(screen.queryAllByText(/202\.22/)).toHaveLength(0)
      expect(requests).toEqual(["AAPL:1d", "MSFT:1d", "MSFT:5d"])
      // A failed range must not trap a user on an unavailable quote.
      expect(screen.getByRole("button", { name: "5D", pressed: true })).toBeTruthy()
      fireEvent.click(screen.getByRole("button", { name: "1MO" }))
      await waitFor(() => expect(screen.getAllByText(/202\.22/).length).toBeGreaterThan(0))
      expect(screen.queryByRole("alert")).toBeNull()
      expect(screen.getByRole("button", { name: "1MO", pressed: true })).toBeTruthy()
      expect(requests).toEqual(["AAPL:1d", "MSFT:1d", "MSFT:5d", "MSFT:1mo"])
    } finally {
      client.clear()
    }
  })

  it.each([
    [503, "Trading provider is not configured"],
    [502, "Trading provider request failed"],
  ] as const)("retries the same Jazz quote after a %i without switching range", async (status, error) => {
    vi.stubEnv("VITE_DIM0_JAZZ_CANVAS", "1")
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ error }, { status }))
      .mockResolvedValueOnce(Response.json({ trading_data: {
        points: [{ t: 1700000000, v: 202.22 }],
        snapshot: {
          ticker: "MSFT", currency: "USD", price: 202.22, change: 1, change_pct: 1,
          prev_close: 201.22, as_of: "2023-11-14T22:13:20.000Z",
        },
      }}))
    vi.stubGlobal("fetch", fetcher)
    const client = new QueryClient()
    try {
      render(<QueryClientProvider client={client}><TradingCard symbols={["MSFT"]} initialRange="5d" /></QueryClientProvider>)
      expect((await screen.findByRole("alert")).textContent).toBe(error)
      expect(fetcher).toHaveBeenCalledTimes(1)
      fireEvent.click(screen.getByRole("button", { name: "Retry" }))
      await waitFor(() => expect(screen.getAllByText(/202\.22/).length).toBeGreaterThan(0))
      expect(screen.queryByRole("alert")).toBeNull()
      expect(screen.queryByRole("button", { name: "Retry" })).toBeNull()
      expect(screen.getByRole("button", { name: "5D", pressed: true })).toBeTruthy()
      expect(fetcher).toHaveBeenCalledTimes(2)
      expect(fetcher.mock.calls[1]).toEqual(fetcher.mock.calls[0])
      expect(fetcher).toHaveBeenCalledWith(
        "/patchboard-private/api/finance/trading?symbol=MSFT&range=5d",
        { credentials: "include", cache: "no-store" },
      )
    } finally {
      client.clear()
    }
  })
})
