import {QueryClient,QueryClientProvider} from "@tanstack/react-query"
import {cleanup,fireEvent,render,screen,waitFor,within} from "@testing-library/react"
import {afterEach,expect,it,vi} from "vitest"
import {JazzSubscriptionsScreen} from "./jazz-subscriptions"
import {TopicScopeContext} from "../api/jazz-topic-context"
import {jazzSubscriptionsKey,type JazzTopicSubscription} from "../api/jazz-subscriptions"

const a={id:"subject-a",accountId:"account-a",name:"A"},b={id:"subject-b",accountId:"account-b",name:"B"}
const id="same-id"
vi.mock("@tanstack/react-router",async original=>({...await original<typeof import("@tanstack/react-router")>(),useNavigate:()=>vi.fn(),useRouterState:()=>"/subscriptions/same-id"}))
vi.mock("@/features/agent/components/chat/welcome-message",()=>({ThemedWelcome:()=>null}))
vi.mock("../components/jazz-newsfeed-panel",()=>({JazzNewsfeedPanel:()=>null}))
vi.mock("../components/create-subscription-dialog",()=>({CreateSubscriptionDialog:()=>null}))
vi.mock("../api/jazz-newsletters",()=>({useJazzGenerateNewsletter:()=>({isPending:false,isError:false}),getJazzNewsletterCapabilities:()=>Promise.resolve(false),initialNewsletterId:()=>Promise.resolve("fixture")}))
const row:JazzTopicSubscription={id,type:"subscription",version:2,userUid:a.accountId,label:{markdown:"Remote title"},properties:{rawDescription:{type:"text",text:"Remote description"}},createdAt:"now",updatedAt:"now"}
const revised:JazzTopicSubscription={...row,version:3,label:{markdown:"Wave63 revised title"},properties:{rawDescription:{type:"text",text:"Wave63 revised description"}}}
const other:JazzTopicSubscription={...row,userUid:b.accountId,label:{markdown:"B title"},properties:{rawDescription:{type:"text",text:"B description"}}}
const response=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json"}})
afterEach(()=>{cleanup();vi.unstubAllGlobals()})

it("selected card uses canonical v3 account list after lost edit acknowledgement and replay",async()=>{
  const c=new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}})
  let canonical=row,posts=0
  const fetcher=vi.fn<typeof fetch>().mockImplementation(async(_input,init)=>{
    expect((init?.headers as Record<string,string>)["x-expected-account-id"]).toBe(a.accountId)
    if(init?.method==="GET")return response({accountId:a.accountId,subscriptions:[canonical]})
    posts++
    const command=JSON.parse(String(init?.body))
    expect(command).toEqual({uid:id,expectedVersion:2,requestId:expect.any(String),kind:"edit",topic:revised.label.markdown,rawDescription:revised.properties?.rawDescription?.text})
    if(posts===1){canonical=revised;throw Error("lost acknowledgement")}
    return response({accountId:a.accountId,subscriptionId:id,version:3,deleted:false,replayed:true})
  })
  vi.stubGlobal("fetch",fetcher)
  c.setQueryData(jazzSubscriptionsKey(b),[other])
  try{
    render(<QueryClientProvider client={c}><TopicScopeContext.Provider value={{identity:a,status:"ready"}}><JazzSubscriptionsScreen/></TopicScopeContext.Provider></QueryClientProvider>)
    await screen.findByText("Remote description",{exact:true})
    fireEvent.click(screen.getByRole("button",{name:"Edit topic"}))
    fireEvent.change(screen.getByLabelText("Topic",{exact:true}),{target:{value:revised.label.markdown}})
    fireEvent.change(screen.getByLabelText("Description (optional)",{exact:true}),{target:{value:revised.properties?.rawDescription?.text}})
    fireEvent.click(screen.getByRole("button",{name:"Save"}))
    expect((await screen.findByRole("alert")).textContent).toContain("Retry the same request")
    fireEvent.click(screen.getByRole("button",{name:"Save"}))
    await waitFor(()=>expect(screen.queryByRole("dialog")).toBeNull())
    const title=await screen.findByText("Wave63 revised title",{exact:true})
    const card=title.closest("button");expect(card).not.toBeNull()
    expect(within(card!).getByText("Wave63 revised description",{exact:true})).toBeDefined()
    expect(screen.queryByText("Remote description",{exact:true})).toBeNull()
    expect(c.getQueryData(jazzSubscriptionsKey(a))).toEqual([revised])
    expect(c.getQueryData(jazzSubscriptionsKey(b))).toEqual([other])
    expect(posts).toBe(2)
    const commands=fetcher.mock.calls.filter(([,init])=>init?.method==="POST").map(([,init])=>init?.body)
    expect(commands[0]).toBe(commands[1])
  }finally{c.clear()}
})
