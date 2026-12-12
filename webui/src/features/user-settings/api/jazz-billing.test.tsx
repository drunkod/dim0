// @vitest-environment jsdom
import {act,cleanup,render,screen,waitFor} from "@testing-library/react"
import {afterEach,describe,expect,it,vi} from "vitest"
import {currentJazzIdentity,type JazzIdentity} from "@/features/board/jazz/jazz-auth-client"
import {offlineIdentityEvent} from "@/features/board/jazz/jazz-offline-identity"
import {getJazzBillingSummary,syncedBoardQuotaReached,JazzStripeCheckoutExpired,openJazzStripeTestSession,type JazzBillingSummary} from "./jazz-billing"
import {useJazzBilling} from "./jazz-billing-context"
import {JazzBillingScopeProvider} from "./jazz-billing-scope"

vi.mock("@/features/board/jazz/jazz-auth-client",()=>({currentJazzIdentity:vi.fn()}))
const a:JazzIdentity={id:"subject-a",accountId:"11111111-1111-4111-8111-111111111111",name:"A"}
const b:JazzIdentity={id:"subject-b",accountId:"22222222-2222-4222-8222-222222222222",name:"B"}
const summary=(identity:JazzIdentity,plan:"free"|"basic"|"plus"="free"):JazzBillingSummary=>({
  account_id:identity.accountId,billing_enabled:true,plan,status:"active",cancel_at_period_end:false,current_period_start:null,current_period_end:null,checkout_available:false,portal_available:false,owned_boards:5,owned_board_limit:plan==="free"?5:null
})
const response=(value:JazzBillingSummary)=>new Response(JSON.stringify(value),{status:200})
function Probe(){const {status,summary}=useJazzBilling();return <div>{summary?.plan??status}</div>}
afterEach(()=>{cleanup();vi.unstubAllGlobals();vi.resetAllMocks()})
describe("verified Jazz billing scope",()=>{
  it("binds the summary to the expected account and derives quota only when enabled",async()=>{
    const fetcher=vi.fn().mockResolvedValue(response(summary(a)))
    vi.stubGlobal("fetch",fetcher)
    const result=await getJazzBillingSummary(a)
    expect(fetcher).toHaveBeenCalledWith("/patchboard-private/api/billing/summary",expect.objectContaining({headers:{"X-Expected-Account-Id":a.accountId},cache:"no-store"}))
    expect(syncedBoardQuotaReached(result)).toBe(true)
    expect(syncedBoardQuotaReached({...result,billing_enabled:false})).toBe(false)
    fetcher.mockResolvedValue(response(summary(b,"plus")))
    await expect(getJazzBillingSummary(a)).rejects.toThrow("Account changed")
  })
  it("lets a slow account summary finish between polls and replaces a stalled one", async () => {
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible")
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "performance"] })
    try {
      vi.mocked(currentJazzIdentity).mockResolvedValue(a)
      const pending: Array<{ signal: AbortSignal; resolve: (value: Response) => void }> = []
      const fetcher = vi.fn((_url: string, options: RequestInit) =>
        new Promise<Response>(resolve => pending.push({ signal: options.signal!, resolve })))
      vi.stubGlobal("fetch", fetcher)
      render(<JazzBillingScopeProvider active pathname="/settings/billing"><Probe /></JazzBillingScopeProvider>)
      const tick = async (ms: number) => {
        await act(async () => { await vi.advanceTimersByTimeAsync(ms) })
      }
      await tick(10_000)
      expect(pending).toHaveLength(1)
      expect(pending[0].signal.aborted).toBe(false)
      await tick(2_000)
      await act(async () => pending[0].resolve(response(summary(a, "basic"))))
      expect(screen.getByText("basic")).toBeTruthy()

      await tick(8_000)
      expect(pending).toHaveLength(2)
      await tick(20_000)
      expect(pending).toHaveLength(2)
      await tick(10_000)
      expect(pending).toHaveLength(3)
      expect(pending[1].signal.aborted).toBe(true)
      await act(async () => pending[2].resolve(response(summary(a, "free"))))
      await act(async () => pending[1].resolve(response(summary(a, "plus"))))
      expect(screen.getByText("free")).toBeTruthy()
    } finally {
      cleanup()
      vi.useRealTimers()
      visibility.mockRestore()
    }
  })
  it("ignores an earlier account's delayed plan after identity changes",async()=>{
    let identity=a
    vi.mocked(currentJazzIdentity).mockImplementation(async()=>identity)
    let release:(value:Response)=>void=()=>{}
    const delayed=new Promise<Response>(resolve=>{release=resolve})
    const fetcher=vi.fn().mockImplementation((_url,options:RequestInit)=>((options.headers as Record<string,string>)["X-Expected-Account-Id"]===a.accountId?delayed:Promise.resolve(response(summary(b,"basic")))))
    vi.stubGlobal("fetch",fetcher)
    render(<JazzBillingScopeProvider active pathname="/settings"><Probe/></JazzBillingScopeProvider>)
    await waitFor(()=>expect(fetcher).toHaveBeenCalled())
    identity=b
    act(()=>window.dispatchEvent(new Event(offlineIdentityEvent)))
    await screen.findByText("basic")
    await act(async()=>{release(response(summary(a,"plus")));await delayed})
    expect(screen.queryByText("plus")).toBeNull()
    expect(screen.getByText("basic")).toBeTruthy()
  })
  it("distinguishes confirmed checkout expiry and sends an explicit account-bound replacement",async()=>{
    const fetcher=vi.fn().mockResolvedValueOnce(Response.json({error:"CHECKOUT_EXPIRED"},{status:409}))
      .mockResolvedValueOnce(Response.json({checkout_url:"https://checkout.stripe.com/c/pay/cs_test_fixture"}))
      .mockResolvedValueOnce(Response.json({error:"STRIPE_TEST_REQUEST_UNCONFIRMED"},{status:503}))
    vi.stubGlobal("fetch",fetcher)
    await expect(openJazzStripeTestSession(a,{request_id:"old",plan:"basic"})).rejects.toBeInstanceOf(JazzStripeCheckoutExpired)
    const replacement={request_id:"new",plan:"basic" as const,replace_expired_request_id:"old"}
    await expect(openJazzStripeTestSession(a,replacement)).resolves.toBe("https://checkout.stripe.com/c/pay/cs_test_fixture")
    expect(fetcher).toHaveBeenLastCalledWith("/patchboard-private/api/billing/checkout-session",expect.objectContaining({body:JSON.stringify(replacement),headers:expect.objectContaining({"X-Expected-Account-Id":a.accountId})}))
    await expect(openJazzStripeTestSession(a,replacement)).rejects.toThrow("Stripe test session unavailable")
  })
  it("does not fetch an entitlement in a local workspace",()=>{
    const fetcher=vi.fn()
    vi.stubGlobal("fetch",fetcher)
    render(<JazzBillingScopeProvider active={false} pathname="/local"><Probe/></JazzBillingScopeProvider>)
    expect(screen.getByText("checking")).toBeTruthy()
    expect(fetcher).not.toHaveBeenCalled()
    expect(currentJazzIdentity).not.toHaveBeenCalled()
  })
})
