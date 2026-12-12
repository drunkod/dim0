import {QueryClient,QueryClientProvider} from "@tanstack/react-query"
import {cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react"
import {afterEach,expect,it,vi} from "vitest"
import {JazzNewsfeedPanel} from "./jazz-newsfeed-panel"
import type {JazzTopicSubscription} from "../api/jazz-subscriptions"
import type {NewsletterMutation} from "../api/jazz-newsletters"

vi.mock("@tanstack/react-router",()=>({useNavigate:()=>vi.fn()}))
vi.mock("@/components/markdown/markdown-view",()=>({MarkdownView:({content}:{content:string})=><p>{content}</p>}))
vi.mock("@/features/agent/components/chat/actions/copy-answer",()=>({CopyAnswer:()=>null}))
vi.mock("./newsletter-board-actions",()=>({NewsletterBoardActions:()=>null}))
vi.mock("./jazz-subscription-info",()=>({JazzSubscriptionInfo:()=>null}))
vi.mock("./newsfeeds/card",()=>({NewsletterCardSurface:()=>null}))
vi.mock("./newsfeeds/create-new",()=>({CreateNewsfeedTileSurface:()=>null}))
vi.mock("./newsfeeds/grid",()=>({NewsfeedGrid:()=>null}))
vi.mock("./newsfeeds/top-panel",()=>({TopViewPanel:()=>null}))

const identity={id:"subject-a",accountId:"account-a",name:"A"}
const time="2026-12-11T00:00:00Z"
const topic:JazzTopicSubscription={id:"topic",type:"subscription",version:1,userUid:identity.accountId,label:{markdown:"Topic"},createdAt:time,updatedAt:time}
const base={accountId:identity.accountId,subscriptionId:topic.id}
const response=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json"}})
const button=(name:string)=>screen.getByRole("button",{name}) as HTMLButtonElement
const field=()=>screen.getByLabelText("Newsletter article") as HTMLTextAreaElement

afterEach(()=>{cleanup();vi.unstubAllGlobals()})

it("preserves an article draft through a stale write, requiring review and a separate save on the refreshed version",async()=>{
  const client=new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}})
  const original="Original issue",mine="My revision [source](https://example.invalid/a)",theirs="Another device's edit"
  const posts:NewsletterMutation[]=[]
  let version=2,markdown=original
  const root="/patchboard-private/api/subscriptions/newsfeeds"
  vi.stubGlobal("fetch",vi.fn<typeof fetch>(async(url,init)=>{
    expect((init?.headers as Record<string,string>)["x-expected-account-id"]).toBe(identity.accountId)
    const issue={id:"old-issue",type:"newsfeed",subscriptionId:topic.id,userUid:identity.accountId,
      version,status:"ready",failure:"",createdAt:time,updatedAt:time}
    if(url===root+"/capabilities")return response({...base,available:false})
    if(url===root+"?subscription_id=topic")return response({...base,issues:[issue]})
    if(url===root+"/read?subscription_id=topic&issue_id=old-issue")return response({...base,issue:{...issue,content:{markdown}}})
    if(url===root+"/mutate"&&init?.method==="POST"){
      const command=JSON.parse(String(init.body))
      posts.push(command)
      if(posts.length===1){version=3;markdown=theirs;return response({error:"STALE_VERSION"},409)}
      markdown=command.article;version++
      return response({...base,issueId:issue.id,version,deleted:false,replayed:false})
    }
    throw Error("Unexpected request")
  }))
  try{
    render(<QueryClientProvider client={client}><JazzNewsfeedPanel identity={identity} topic={topic} issueId="old-issue"/></QueryClientProvider>)
    await screen.findByText(original)
    fireEvent.click(button("Edit newsletter"))
    fireEvent.change(field(),{target:{value:mine}})
    fireEvent.click(button("Save"))
    await screen.findByRole("alert")
    expect(field().value).toBe(mine)
    expect(button("Save").disabled).toBe(true)
    expect(screen.getByText(theirs)).toBeDefined()
    fireEvent.click(button("Use latest version for this draft"))
    expect(posts).toHaveLength(1)
    expect(field().value).toBe(mine)
    fireEvent.click(button("Save"))
    await waitFor(()=>expect(screen.queryByLabelText("Newsletter article")).toBeNull())
    expect(screen.getByText(mine)).toBeDefined()
    expect(posts).toHaveLength(2)
    expect(posts[0]).toMatchObject({kind:"edit",uid:"old-issue",expectedVersion:2,article:mine})
    expect(posts[1]).toMatchObject({kind:"edit",uid:"old-issue",expectedVersion:3,article:mine})
    expect(posts[1].requestId).not.toBe(posts[0].requestId)
  }finally{client.clear()}
})
