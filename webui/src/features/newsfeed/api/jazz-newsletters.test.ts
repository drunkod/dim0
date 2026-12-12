import {afterEach,beforeEach,describe,expect,it,vi} from "vitest"
import {listJazzNewsletters,readJazzNewsletter,generateJazzNewsletter,mutateJazzNewsletter,jazzNewsletterRoot,initialNewsletterId} from "./jazz-newsletters"

const a={id:"subject-a",accountId:"account-a",name:"A"} as const
const b={id:"subject-b",accountId:"account-b",name:"B"} as const
const subscriptionId="topic-id",uid="issue-id",input={subscriptionId,uid}
const row={id:uid,subscriptionId,type:"newsfeed",userUid:a.accountId,version:2,status:"ready",failure:"",createdAt:"2026-12-04T00:00:00Z",updatedAt:"2026-12-04T00:00:00Z"}
const response=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status})
describe("Jazz newsletter API",()=>{
  const fetch=vi.fn()
  beforeEach(()=>{fetch.mockReset();vi.stubGlobal("fetch",fetch)})
  afterEach(()=>vi.unstubAllGlobals())
  it("isolates identity cache and requests, omits article in list, reads exact detail",async()=>{
    expect(jazzNewsletterRoot(a)).not.toEqual(jazzNewsletterRoot(b))
    fetch.mockResolvedValueOnce(response({accountId:a.accountId,subscriptionId,issues:[row]}))
    expect(await listJazzNewsletters(a,subscriptionId)).toEqual([row])
    expect(fetch.mock.calls[0][1].headers["x-expected-account-id"]).toBe(a.accountId)
    fetch.mockResolvedValueOnce(response({accountId:a.accountId,subscriptionId,issues:[{...row,content:{markdown:"not a summary"}}]}))
    await expect(listJazzNewsletters(a,subscriptionId)).rejects.toThrow("Invalid newsletter list")
    const issue={...row,content:{markdown:"full article"}}
    fetch.mockResolvedValueOnce(response({accountId:a.accountId,subscriptionId,issue}))
    expect(await readJazzNewsletter(a,subscriptionId,uid)).toEqual(issue)
    fetch.mockResolvedValueOnce(response({accountId:b.accountId,subscriptionId,issue}))
    await expect(readJazzNewsletter(a,subscriptionId,uid)).rejects.toThrow("Account changed")
    fetch.mockResolvedValueOnce(response({accountId:a.accountId,subscriptionId,issues:[{...row,userUid:b.accountId}]}))
    await expect(listJazzNewsletters(a,subscriptionId)).rejects.toThrow("Invalid newsletter list")
  })
  it("reuses exact ID after lost response and checks mutation receipt",async()=>{
    fetch.mockRejectedValueOnce(Error("lost response")).mockResolvedValueOnce(response({accountId:a.accountId,subscriptionId,issue:row,replayed:true}))
    await expect(generateJazzNewsletter(a,input)).rejects.toThrow("lost response")
    expect((await generateJazzNewsletter(a,input)).replayed).toBe(true)
    expect(fetch.mock.calls[0][1].body).toBe(fetch.mock.calls[1][1].body)
    const command={...input,kind:"edit" as const,article:"edited",expectedVersion:2,requestId:"req"}
    fetch.mockResolvedValueOnce(response({accountId:a.accountId,subscriptionId,issueId:uid,version:3,deleted:false,replayed:false}))
    expect((await mutateJazzNewsletter(a,command)).version).toBe(3)
    fetch.mockResolvedValueOnce(response({error:"STALE_VERSION"},409))
    await expect(mutateJazzNewsletter(a,command)).rejects.toMatchObject({status:409,code:"STALE_VERSION"})
  })
  it.each([
    {status:429,error:"PROVIDER_QUOTA"},{status:503,error:"PROVIDER_UNAVAILABLE"},
    {status:409,error:"TOPIC_CHANGED"},{status:502,error:"GENERATION_FAILED"},
  ])("returns a committed failed issue on HTTP $status without retrying",async({status,error})=>{
    const issue={...row,status:"failed",generated:false,failure:error}
    const receipt={accountId:a.accountId,subscriptionId,issue,replayed:false}
    fetch.mockResolvedValueOnce(response({...receipt,error},status))
    await expect(generateJazzNewsletter(a,input)).resolves.toMatchObject(receipt)
    expect(fetch).toHaveBeenCalledOnce()
  })
  it("keeps unknown, contradictory and mismatched failures on the rejection path",async()=>{
    const error="PROVIDER_UNAVAILABLE",issue={...row,status:"failed",generated:false,failure:error}
    const receipt={accountId:a.accountId,subscriptionId,issue,replayed:false,error}
    for(const body of [
      {error},{error:"COMMIT_OUTCOME_UNKNOWN",retry_same_request_only:true},
      {...receipt,retry_same_request_only:true},{...receipt,replayed:true},
      {...receipt,accountId:b.accountId},{...receipt,subscriptionId:"other"},
      {...receipt,issue:{...issue,userUid:b.accountId}},{...receipt,issue:{...issue,subscriptionId:"other"}},
      {...receipt,issue:{...issue,id:"other"}},{...receipt,issue:{...issue,status:"pending"}},
      {...receipt,issue:{...issue,version:1}},{...receipt,issue:{...issue,failure:"TOPIC_CHANGED"}},
    ]){
      fetch.mockResolvedValueOnce(response(body,503))
      await expect(generateJazzNewsletter(a,input)).rejects.toThrow()
    }
    fetch.mockResolvedValueOnce(response(receipt,429))
    await expect(generateJazzNewsletter(a,input)).rejects.toThrow()
  })
  it("first issue ID is stable per original topic and 32 lowercase hex",async()=>{
    const first=await initialNewsletterId("topic-a")
    expect(first).toMatch(/^[a-f0-9]{32}$/)
    expect(await initialNewsletterId("topic-a")).toBe(first)
    expect(await initialNewsletterId("topic-b")).not.toBe(first)
  })
})
