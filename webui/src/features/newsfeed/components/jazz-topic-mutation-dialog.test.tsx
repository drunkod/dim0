import {QueryClient,QueryClientProvider} from "@tanstack/react-query"
import {act,cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react"
import {afterEach,expect,it,vi} from "vitest"
import {JazzTopicMutationDialog} from "./jazz-topic-mutation-dialog"
import {jazzSubscriptionsKey,type JazzTopicSubscription,type TopicMutationInput} from "../api/jazz-subscriptions"

const a={id:"subject-a",accountId:"account-a",name:"A"},b={id:"subject-b",accountId:"account-b",name:"B"}
const row:JazzTopicSubscription={id:"same-id",type:"subscription",version:1,userUid:a.accountId,label:{markdown:"Original A"},properties:{rawDescription:{type:"text",text:"A description"}},createdAt:"now",updatedAt:"now"}
const other:JazzTopicSubscription={...row,userUid:b.accountId,label:{markdown:"Original B"}}
const response=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json"}})
const cache=()=>new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}})
afterEach(()=>{cleanup();vi.unstubAllGlobals()})

it("cancel edit and cancel delete dispatch no write or cache change",()=>{
  const c=cache(),fetcher=vi.fn(),cancel=vi.fn(),complete=vi.fn()
  vi.stubGlobal("fetch",fetcher);c.setQueryData(jazzSubscriptionsKey(a),[row])
  try{
    const ui=render(<QueryClientProvider client={c}><JazzTopicMutationDialog key="edit" identity={a} row={row} kind="edit" onCancel={cancel} onComplete={complete}/></QueryClientProvider>)
    fireEvent.change(screen.getByLabelText("Topic",{exact:true}),{target:{value:"Cancelled draft"}})
    fireEvent.click(screen.getByRole("button",{name:"Cancel"}))
    ui.rerender(<QueryClientProvider client={c}><JazzTopicMutationDialog key="delete" identity={a} row={row} kind="delete" onCancel={cancel} onComplete={complete}/></QueryClientProvider>)
    fireEvent.click(screen.getByRole("button",{name:"Cancel"}))
    expect(cancel).toHaveBeenCalledTimes(2);expect(complete).not.toHaveBeenCalled();expect(fetcher).not.toHaveBeenCalled()
    expect(c.getQueryData(jazzSubscriptionsKey(a))).toEqual([row])
  }finally{c.clear()}
})

it("stale edit freezes the original version despite rerender and requires reopening",async()=>{
  const c=cache(),cancel=vi.fn(),complete=vi.fn()
  const fetcher=vi.fn<typeof fetch>().mockResolvedValue(response({error:"STALE_VERSION"},409))
  vi.stubGlobal("fetch",fetcher)
  try{
    const ui=render(<QueryClientProvider client={c}><JazzTopicMutationDialog identity={a} row={row} kind="edit" onCancel={cancel} onComplete={complete}/></QueryClientProvider>)
    fireEvent.change(screen.getByLabelText("Topic",{exact:true}),{target:{value:"My draft"}})
    ui.rerender(<QueryClientProvider client={c}><JazzTopicMutationDialog identity={a} row={{...row,version:2,label:{markdown:"Remote edit"}}} kind="edit" onCancel={cancel} onComplete={complete}/></QueryClientProvider>)
    expect((screen.getByLabelText("Topic",{exact:true}) as HTMLInputElement).value).toBe("My draft")
    fireEvent.click(screen.getByRole("button",{name:"Save"}))
    expect((await screen.findByRole("alert")).textContent).toContain("Topic changed")
    const command=JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body)) as TopicMutationInput
    expect(command).toMatchObject({kind:"edit",uid:row.id,expectedVersion:1,topic:"My draft",rawDescription:"A description"})
    expect((screen.getByRole("button",{name:"Save"}) as HTMLButtonElement).disabled).toBe(true)
    expect(complete).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole("button",{name:"Cancel"}));expect(cancel).toHaveBeenCalledOnce()
  }finally{c.clear()}
})

it("unknown commit retries the exact request and does not optimistically write the receipt to the cache",async()=>{
  const c=cache(),complete=vi.fn(),cancel=vi.fn()
  c.setQueryData(jazzSubscriptionsKey(a),[row])
  const fetcher=vi.fn<typeof fetch>().mockRejectedValueOnce(Error("response lost")).mockResolvedValueOnce(response({accountId:a.accountId,subscriptionId:row.id,version:2,deleted:false,replayed:true}))
  vi.stubGlobal("fetch",fetcher)
  try{
    render(<QueryClientProvider client={c}><JazzTopicMutationDialog identity={a} row={row} kind="edit" onCancel={cancel} onComplete={complete}/></QueryClientProvider>)
    fireEvent.change(screen.getByLabelText("Topic",{exact:true}),{target:{value:"Edited A"}})
    fireEvent.click(screen.getByRole("button",{name:"Save"}))
    expect((await screen.findByRole("alert")).textContent).toContain("Retry the same request")
    expect((screen.getByLabelText("Topic",{exact:true}) as HTMLInputElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole("button",{name:"Save"}))
    await waitFor(()=>expect(complete).toHaveBeenCalledOnce())
    expect(fetcher.mock.calls[0]?.[1]?.body).toBe(fetcher.mock.calls[1]?.[1]?.body)
    expect(c.getQueryData(jazzSubscriptionsKey(a))).toEqual([row])
  }finally{c.clear()}
})

it("a late delete receipt from unmounted account A cannot navigate or populate B's same-ID cache",async()=>{
  const c=cache(),aComplete=vi.fn(),bComplete=vi.fn(),cancel=vi.fn()
  c.setQueryData(jazzSubscriptionsKey(a),[row]);c.setQueryData(jazzSubscriptionsKey(b),[other])
  let release:(value:Response)=>void=()=>{throw Error("No pending request")}
  const fetcher=vi.fn<typeof fetch>().mockImplementation(()=>new Promise(resolve=>{release=resolve}))
  vi.stubGlobal("fetch",fetcher)
  try{
    const ui=render(<QueryClientProvider client={c}><JazzTopicMutationDialog key={a.id} identity={a} row={row} kind="delete" onCancel={cancel} onComplete={aComplete}/></QueryClientProvider>)
    fireEvent.click(screen.getByRole("button",{name:"Delete"}))
    await waitFor(()=>expect(fetcher).toHaveBeenCalledOnce())
    ui.rerender(<QueryClientProvider client={c}><JazzTopicMutationDialog key={b.id} identity={b} row={other} kind="edit" onCancel={cancel} onComplete={bComplete}/></QueryClientProvider>)
    await act(async()=>{release(response({accountId:a.accountId,subscriptionId:row.id,version:2,deleted:true,replayed:false}))})
    await waitFor(()=>expect(c.getQueryState(jazzSubscriptionsKey(a))?.isInvalidated).toBe(true))
    expect(aComplete).not.toHaveBeenCalled();expect(bComplete).not.toHaveBeenCalled()
    expect(c.getQueryState(jazzSubscriptionsKey(b))?.isInvalidated).toBe(false)
    expect(c.getQueryData(jazzSubscriptionsKey(b))).toEqual([other])
    expect((screen.getByLabelText("Topic",{exact:true}) as HTMLInputElement).value).toBe("Original B")
  }finally{c.clear()}
})

it("stale edit, cancel, reopen v2, edit both fields and retry immutable v3 command",async()=>{
  const c=cache(),cancel=vi.fn(),complete=vi.fn()
  const v2:JazzTopicSubscription={...row,version:2,label:{markdown:"Remote title"},properties:{rawDescription:{type:"text",text:"Remote description"}}}
  const receipt={accountId:a.accountId,subscriptionId:row.id,version:3,deleted:false,replayed:true}
  const fetcher=vi.fn<typeof fetch>().mockResolvedValueOnce(response({error:"STALE_VERSION"},409))
    .mockRejectedValueOnce(Error("acknowledgement lost")).mockResolvedValueOnce(response(receipt))
  vi.stubGlobal("fetch",fetcher)
  const form=(value:JazzTopicSubscription)=><QueryClientProvider client={c}><JazzTopicMutationDialog key={value.version} identity={a} row={value} kind="edit" onCancel={cancel} onComplete={complete}/></QueryClientProvider>
  try{
    const ui=render(form(row))
    fireEvent.change(screen.getByLabelText("Topic",{exact:true}),{target:{value:"Stale title"}})
    fireEvent.click(screen.getByRole("button",{name:"Save"}))
    expect((await screen.findByRole("alert")).textContent).toContain("Topic changed")
    fireEvent.click(screen.getByRole("button",{name:"Cancel"}))
    expect(cancel).toHaveBeenCalledOnce()
    ui.rerender(form(v2))
    const title=screen.getByLabelText("Topic",{exact:true}) as HTMLInputElement
    const description=screen.getByLabelText("Description (optional)",{exact:true}) as HTMLTextAreaElement
    expect(title.value).toBe("Remote title");expect(description.value).toBe("Remote description")
    fireEvent.change(title,{target:{value:"Wave63 revised title"}})
    fireEvent.change(description,{target:{value:"Wave63 revised description"}})
    expect(title.value).toBe("Wave63 revised title");expect(description.value).toBe("Wave63 revised description")
    fireEvent.click(screen.getByRole("button",{name:"Save"}))
    expect((await screen.findByRole("alert")).textContent).toContain("Retry the same request")
    const command=JSON.parse(String(fetcher.mock.calls[1]?.[1]?.body)) as TopicMutationInput
    expect(command).toEqual({kind:"edit",uid:row.id,expectedVersion:2,requestId:expect.any(String),topic:"Wave63 revised title",rawDescription:"Wave63 revised description"})
    expect(title.disabled).toBe(true);expect(description.disabled).toBe(true)
    fireEvent.click(screen.getByRole("button",{name:"Save"}))
    await waitFor(()=>expect(complete).toHaveBeenCalledWith(receipt))
    expect(fetcher.mock.calls[2]?.[1]?.body).toBe(fetcher.mock.calls[1]?.[1]?.body)
    expect(fetcher).toHaveBeenCalledTimes(3)
  }finally{c.clear()}
})
