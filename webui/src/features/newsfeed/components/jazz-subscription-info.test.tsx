import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import type { JazzTopicSubscription } from "../api/jazz-subscriptions"
import { JazzSubscriptionInfo } from "./jazz-subscription-info"


const identity = { id: "subject", accountId: "account", name: "Test" }
const topic: JazzTopicSubscription = {
  id: "topic", type: "subscription", version: 5, userUid: identity.accountId,
  label: { markdown: "Local tracker" }, createdAt: "now", updatedAt: "now"
}
const fields = [
  { field: "keywords", label: "Keywords", input: "Add keyword", value: "Jazz" },
  { field: "seedSources", label: "Seed sources", input: "Add seed source", value: "https://fixture.invalid/jazz" }
] as const


afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})


for (const { field, label, input, value } of fields) {
  it(`saves a pending ${field} entry without Enter and retries the same request after a lost response`, async () => {
    const client = new QueryClient()
    const existing: JazzTopicSubscription = { ...topic, properties: { [field]: { type: "multi_text", texts: ["old"] } } }
    const fetcher = vi.fn<typeof fetch>()
      .mockRejectedValueOnce(Error("Lost response"))
      .mockResolvedValueOnce(Response.json({
        accountId: identity.accountId, subscriptionId: topic.id, version: 6, deleted: false, replayed: true
      }))
    vi.stubGlobal("fetch", fetcher)

    try {
      render(<QueryClientProvider client={client}><JazzSubscriptionInfo identity={identity} topic={existing}/></QueryClientProvider>)
      fireEvent.click(screen.getByLabelText("Edit " + label))
      const entry = screen.getByLabelText(input) as HTMLInputElement
      fireEvent.change(entry, { target: { value: "  " + value + "  " } })
      fireEvent.click(screen.getByLabelText("Save"))
      await screen.findByRole("alert")
      expect(entry.disabled).toBe(true)
      const [url, init] = fetcher.mock.calls[0]
      expect(url).toBe("/patchboard-private/api/subscriptions/mutate")
      expect(JSON.parse(String(init?.body))).toEqual({
        kind: "tracker", uid: topic.id, expectedVersion: 5, requestId: expect.any(String),
        patch: { [field]: ["old", value] }
      })

      const retry = screen.getByLabelText("Retry") as HTMLButtonElement
      await waitFor(() => expect(retry.disabled).toBe(false))
      fireEvent.click(retry)
      await waitFor(() => expect(screen.queryByLabelText(input)).toBeNull())
      expect(fetcher).toHaveBeenCalledTimes(2)
      expect(fetcher.mock.calls[1][1]?.body).toBe(init?.body)
    } finally { client.clear() }
  })
}
