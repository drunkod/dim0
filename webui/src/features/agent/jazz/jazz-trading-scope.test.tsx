import { QueryClientProvider } from "@tanstack/react-query"
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { queryClient } from "@/query-client"
import type { ToolCallStep } from "../types/stream"
import { JazzTradingAttachment } from "./jazz-trading-attachment"


vi.mock("@/api", () => ({ apiFetch: vi.fn() }))
vi.mock("@/components/icons", () => ({
  InfoIcon: () => null, TimeClockIcon: () => null,
  TrendingDownIcon: () => null, TrendingUpIcon: () => null,
}))
vi.mock("recharts", () => ({
  ResponsiveContainer: () => null, AreaChart: () => null, Area: () => null, Tooltip: () => null,
  ReferenceLine: () => null, XAxis: () => null, YAxis: () => null, CartesianGrid: () => null,
}))


const first = { subjectId: "subject-A", accountId: "account-A" }
const second = { subjectId: "subject-B", accountId: "account-B" }
const step: ToolCallStep = {
  type: "tool_call", id: "fake-tool", name: "display_stock_widget", thought: "",
  output: JSON.stringify({ type: "display_stock_widget", symbol: "SYN" }), state: "completed", eventMessages: [],
}


/** The provider outlives transcript replacement when another tab changes the session. */
function mounted(scope: typeof first | null, withTranscript = true) {
  return <QueryClientProvider client={queryClient}>
    {withTranscript && <JazzTradingAttachment scope={scope} steps={[step]} />}
  </QueryClientProvider>
}


function openAttachment() {
  fireEvent.click(screen.getByRole("button", { name: "Trading attachment · SYN", expanded: false }))
}


function quote(price: number) {
  return Response.json({ trading_data: {
    points: [{ t: 1700000000, v: price }],
    snapshot: { ticker: "SYN", currency: "USD", price, change: 1, change_pct: 1,
      prev_close: price - 1, as_of: "2023-11-14T22:13:20.000Z" },
  } })
}


describe("Jazz trading attachment session changes", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_DIM0_JAZZ_CANVAS", "1")
  })

  afterEach(() => {
    cleanup()
    queryClient.clear()
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it.each([
    { ...first, accountId: second.accountId },
    { ...first, subjectId: second.subjectId },
  ])("rechecks the same fresh quote for $subjectId / $accountId after transcript replacement", async next => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(quote(101.11))
      .mockResolvedValueOnce(Response.json({ error: "No quote available for B" }, { status: 503 }))
    vi.stubGlobal("fetch", fetcher)
    const view = render(mounted(first))
    openAttachment()
    await waitFor(() => expect(screen.getAllByText(/101\.11/).length).toBeGreaterThan(0))

    view.rerender(mounted(null, false))
    expect(screen.queryAllByText(/101\.11/)).toHaveLength(0)
    view.rerender(mounted(next))
    expect(fetcher).toHaveBeenCalledTimes(1)
    openAttachment()
    expect(screen.queryAllByText(/101\.11/)).toHaveLength(0)
    expect((await screen.findByRole("alert")).textContent).toBe("No quote available for B")
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
      "/patchboard-private/api/finance/trading?symbol=SYN&range=1d",
      "/patchboard-private/api/finance/trading?symbol=SYN&range=1d",
    ])
  })

  it("does not display a quote with unresolved identity; reuses only the same verified pair", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(quote(101.11))
    vi.stubGlobal("fetch", fetcher)
    const view = render(mounted(first))
    openAttachment()
    await waitFor(() => expect(screen.getAllByText(/101\.11/).length).toBeGreaterThan(0))

    view.rerender(mounted(null))
    expect(screen.queryAllByText(/101\.11/)).toHaveLength(0)
    expect(fetcher).toHaveBeenCalledTimes(1)
    view.rerender(mounted(first))
    openAttachment()
    await waitFor(() => expect(screen.getAllByText(/101\.11/).length).toBeGreaterThan(0))
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it("requires another click and ignores a late quote from the previous scope", async () => {
    let finish!: (response: Response) => void
    const late = new Promise<Response>(resolve => { finish = resolve })
    const fetcher = vi.fn<typeof fetch>().mockReturnValueOnce(late).mockResolvedValueOnce(quote(202.22))
    vi.stubGlobal("fetch", fetcher)
    const view = render(mounted(first))
    openAttachment()
    expect(await screen.findByRole("status")).toBeTruthy()

    view.rerender(mounted(second))
    expect(fetcher).toHaveBeenCalledTimes(1)
    openAttachment()
    await waitFor(() => expect(screen.getAllByText(/202\.22/).length).toBeGreaterThan(0))
    await act(async () => { finish(quote(101.11)) })
    await waitFor(() => expect(queryClient.isFetching()).toBe(0))
    expect(screen.queryAllByText(/101\.11/)).toHaveLength(0)
    expect(screen.getAllByText(/202\.22/).length).toBeGreaterThan(0)
    expect(fetcher).toHaveBeenCalledTimes(2)
  })
})
