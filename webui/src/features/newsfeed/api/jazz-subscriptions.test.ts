import {afterEach,expect,it,vi} from "vitest"
import {createJazzSubscription,jazzSubscriptionsKey,listJazzSubscriptions,mutateJazzSubscription,type TopicMutationInput} from "./jazz-subscriptions"
const a={id:"subject-a",accountId:"account-a",name:"A"},b={id:"subject-b",accountId:"account-b",name:"B"}
const row={id:"topic-id",type:"subscription",version:1,label:{markdown:"Topic"},properties:{},userUid:a.accountId,createdAt:"now",updatedAt:"now"}
const response=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json"}})
afterEach(()=>vi.unstubAllGlobals())
it("scopes list keys by both verified subject and account, and fences every private fetch",async()=>{
  const fetcher=vi.fn<typeof fetch>().mockResolvedValueOnce(response({accountId:a.accountId,subscriptions:[row]}))
    .mockResolvedValueOnce(response({accountId:b.accountId,subscriptions:[]}))
  vi.stubGlobal("fetch",fetcher)
  expect(jazzSubscriptionsKey(a)).not.toEqual(jazzSubscriptionsKey(b))
  expect(jazzSubscriptionsKey({...a,id:b.id})).not.toEqual(jazzSubscriptionsKey(a))
  expect(jazzSubscriptionsKey({...a,accountId:b.accountId})).not.toEqual(jazzSubscriptionsKey(a))
  expect(await listJazzSubscriptions(a)).toEqual([row]);expect(await listJazzSubscriptions(b)).toEqual([])
  expect(fetcher).toHaveBeenNthCalledWith(1,"/patchboard-private/api/subscriptions",expect.objectContaining({method:"GET",credentials:"include",headers:{"x-expected-account-id":a.accountId}}))
  expect(fetcher).toHaveBeenNthCalledWith(2,"/patchboard-private/api/subscriptions",expect.objectContaining({headers:{"x-expected-account-id":b.accountId}}))
})
it("refuses a response or individual row from another account",async()=>{
  vi.stubGlobal("fetch",vi.fn<typeof fetch>().mockResolvedValueOnce(response({accountId:b.accountId,subscriptions:[]}))
    .mockResolvedValueOnce(response({accountId:a.accountId,subscriptions:[{...row,userUid:b.accountId}]})))
  await expect(listJazzSubscriptions(a)).rejects.toThrow("Account changed")
  await expect(listJazzSubscriptions(a)).rejects.toThrow("Topic account mismatch")
})
it("uses the frozen caller ID and rejects wrong account or ID on creation",async()=>{
  const command={uid:row.id,topic:"Topic",rawDescription:"Details"}
  const fetcher=vi.fn<typeof fetch>().mockResolvedValueOnce(response({accountId:a.accountId,subscription:row,replayed:false}))
    .mockResolvedValueOnce(response({accountId:a.accountId,subscription:{...row,id:"wrong"},replayed:false}))
    .mockResolvedValueOnce(response({},403))
  vi.stubGlobal("fetch",fetcher)
  expect(await createJazzSubscription(a,command)).toEqual(row)
  expect(fetcher).toHaveBeenCalledWith("/patchboard-private/api/subscriptions",expect.objectContaining({method:"POST",body:JSON.stringify(command),headers:{"x-expected-account-id":a.accountId,"content-type":"application/json"}}))
  await expect(createJazzSubscription(a,command)).rejects.toThrow("Topic account or identity mismatch")
  await expect(createJazzSubscription(a,command)).rejects.toThrow("403")
})

it("mutate uses expected account and exact command; validates committed identity, version and deletion",async()=>{
  const input:TopicMutationInput={uid:row.id,kind:"edit",expectedVersion:1,requestId:"edit-once",topic:"New",rawDescription:"Details"}
  const receipt={accountId:a.accountId,subscriptionId:row.id,version:2,deleted:false,replayed:false}
  const fetcher=vi.fn<typeof fetch>().mockResolvedValueOnce(response(receipt))
    .mockResolvedValueOnce(response({...receipt,accountId:b.accountId}))
    .mockResolvedValueOnce(response({...receipt,version:3}))
    .mockResolvedValueOnce(response({...receipt,deleted:true}))
    .mockResolvedValueOnce(response({error:"STALE_VERSION"},409))
  vi.stubGlobal("fetch",fetcher)
  expect(await mutateJazzSubscription(a,input)).toEqual(receipt)
  expect(fetcher).toHaveBeenCalledWith("/patchboard-private/api/subscriptions/mutate",expect.objectContaining({method:"POST",body:JSON.stringify(input),headers:{"x-expected-account-id":a.accountId,"content-type":"application/json"}}))
  await expect(mutateJazzSubscription(a,input)).rejects.toThrow("Account changed")
  await expect(mutateJazzSubscription(a,input)).rejects.toThrow("Topic mutation receipt mismatch")
  await expect(mutateJazzSubscription(a,input)).rejects.toThrow("Topic mutation receipt mismatch")
  await expect(mutateJazzSubscription(a,input)).rejects.toMatchObject({status:409,code:"STALE_VERSION"})
})
