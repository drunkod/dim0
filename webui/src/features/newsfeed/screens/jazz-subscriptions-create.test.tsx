import {webcrypto} from "node:crypto"
import {QueryClient,QueryClientProvider} from "@tanstack/react-query"
import {act,cleanup,fireEvent,render,screen,waitFor,within} from "@testing-library/react"
import {afterEach,expect,it,vi} from "vitest"
import {JazzSubscriptionsScreen} from "./jazz-subscriptions"
import {TopicScopeContext} from "../api/jazz-topic-context"
import type {JazzTopicSubscription,TopicCreateInput} from "../api/jazz-subscriptions"
import {initialNewsletterId} from "../api/jazz-newsletters"

const router=vi.hoisted(()=>({path:"/subscriptions"}))
vi.mock("@tanstack/react-router",async original=>({...await original<typeof import("@tanstack/react-router")>(),useNavigate:()=>vi.fn(),useRouterState:()=>router.path}))
vi.mock("@/features/agent/components/chat/welcome-message",()=>({ThemedWelcome:()=>null}))
vi.mock("../components/jazz-newsfeed-panel",()=>({JazzNewsfeedPanel:()=>null}))
const a={id:"subject-a",accountId:"account-a",name:"A"},b={id:"subject-b",accountId:"account-b",name:"B"}
const root="/patchboard-private/api/subscriptions"
const response=(body:unknown)=>new Response(JSON.stringify(body),{headers:{"content-type":"application/json"}})

afterEach(()=>{cleanup();vi.unstubAllGlobals();router.path="/subscriptions"})

it.each(["stay","account-away-and-back","route-away-and-back","unmount"] as const)(
  "a confirmed topic closes before the optional capability reply; then %s",async transition=>{
    const client=new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}})
    const rows:JazzTopicSubscription[]=[],generated:{account:string;subscriptionId:string;uid:string}[]=[]
    const unexpected:string[]=[]
    let probes=0,creates=0,release!:()=>void
    const held=new Promise<void>(resolve=>{release=resolve})
    vi.stubGlobal("crypto",webcrypto)
    vi.stubGlobal("ResizeObserver",class{observe(){} unobserve(){} disconnect(){}})
    let probeSignal:AbortSignal|null|undefined
    vi.stubGlobal("fetch",async(input:RequestInfo|URL,init?:RequestInit)=>{
      const url=String(input),method=init?.method,account=new Headers(init?.headers).get("x-expected-account-id")
      if(url===root&&method==="GET"&&(account===a.accountId||account===b.accountId))
        return response({accountId:account,subscriptions:rows.filter(row=>row.userUid===account)})
      if(url===root&&method==="POST"&&account===a.accountId){
        const {uid,topic}=JSON.parse(String(init?.body)) as TopicCreateInput
        creates++
        const row:JazzTopicSubscription={id:uid,type:"subscription",version:1,userUid:account,label:{markdown:topic},createdAt:"now",updatedAt:"now"}
        rows.push(row)
        return response({accountId:account,subscription:row,replayed:false})
      }
      if(url===root+"/newsfeeds/capabilities"&&method==="GET"&&account===a.accountId){
        probes++;probeSignal=init?.signal;await held // Deliberately ignores abort: an already-in-flight response can still resolve.
        return response({accountId:account,available:true})
      }
      if(url===root+"/newsfeeds/generate"&&method==="POST"&&(account===a.accountId||account===b.accountId)){
        const {subscriptionId,uid}=JSON.parse(String(init?.body)) as {subscriptionId:string;uid:string}
        generated.push({account,subscriptionId,uid})
        return response({accountId:account,subscriptionId,replayed:false,issue:{id:uid,type:"newsfeed",status:"ready",version:2,userUid:account,subscriptionId}})
      }
      unexpected.push(method+" "+url);throw Error("Unexpected fixture request")
    })
    const view=(identity:typeof a)=><QueryClientProvider client={client}><TopicScopeContext.Provider value={{identity,status:"ready"}}><JazzSubscriptionsScreen/></TopicScopeContext.Provider></QueryClientProvider>
    const mounted=render(view(a))
    try{
      fireEvent.click(await screen.findByRole("button",{name:"Create"}))
      const dialog=await screen.findByRole("dialog")
      fireEvent.change(within(dialog).getByLabelText("Topic",{exact:true}),{target:{value:"Fixture topic"}})
      fireEvent.click(within(dialog).getByRole("button",{name:"Create"}))
      await waitFor(()=>expect(probes).toBe(1))
      await waitFor(()=>expect(screen.queryByRole("dialog")).toBeNull())
      await screen.findByText("Fixture topic",{exact:true})
      expect(creates).toBe(1);expect(generated).toEqual([])
      if(transition==="account-away-and-back"){mounted.rerender(view(b));mounted.rerender(view(a))}
      if(transition==="route-away-and-back"){router.path="/subscriptions/other";mounted.rerender(view(a));router.path="/subscriptions";mounted.rerender(view(a))}
      if(transition==="unmount")mounted.unmount()
      expect(probeSignal?.aborted).toBe(transition!=="stay")
      await act(async()=>{release();await held})
      if(transition==="stay"){
        const uid=await initialNewsletterId(rows[0].id)
        await waitFor(()=>expect(generated).toEqual([{account:a.accountId,subscriptionId:rows[0].id,uid}]))
      }else{
        // Flush the optional ID derivation + React Query mutation microtasks before checking absence.
        await act(async()=>{await initialNewsletterId(rows[0].id);await new Promise(resolve=>setTimeout(resolve,0))})
        expect(generated).toEqual([])
      }
      expect(creates).toBe(1);expect(probes).toBe(1);expect(unexpected).toEqual([])
    }finally{release();mounted.unmount();client.clear()}
  })
