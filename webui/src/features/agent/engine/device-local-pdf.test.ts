import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { devicePdfAvailable } from "./services/device-local-policy"
import { resolveParseClient } from "./doc-parse"

const mocks=vi.hoisted(()=>({desktop:false,relay:vi.fn(),native:vi.fn()}))
vi.mock("@/api",()=>({fetchWithAuthRaw:mocks.relay}))
vi.mock("@/platform",()=>({isTauri:()=>mocks.desktop}))
vi.mock("./services/desktop-http",async importOriginal=>{
  const original=await importOriginal<typeof import("./services/desktop-http")>()
  return {...original,providerPostJson:async(url:string,body:unknown,headers:Record<string,string>)=>{
    const response=await mocks.native(url,{method:"POST",headers,body:JSON.stringify(body)})
    if(!response.ok)throw Error("OCR provider refused "+response.status)
    return response.json()
  }}
})
const pdf=()=>new File(["%PDF-1.4 fixture"],"doc.pdf",{type:"application/pdf"})
beforeEach(()=>{
  mocks.desktop=false;mocks.relay.mockReset();mocks.native.mockReset()
  vi.spyOn(navigator,"onLine","get").mockReturnValue(true)
})
afterEach(()=>vi.restoreAllMocks())

describe("device-only PDF parser",()=>{
  it("browser key alone or stale auth never enables the legacy parser",()=>{
    for(const signedIn of [true,false]){
      expect(resolveParseClient({signedIn,byokKey:"synthetic",deviceLocal:true})).toBeNull()
      expect(devicePdfAvailable("synthetic",{online:true,desktop:false})).toBe(false)
    }
    expect(resolveParseClient({signedIn:false,byokKey:"synthetic"})).not.toBeNull()
    expect(mocks.relay).not.toHaveBeenCalled();expect(mocks.native).not.toHaveBeenCalled()
  })
  it("desktop BYOK uses existing direct Mistral adapter with ordered text and no relay",async()=>{
    mocks.desktop=true
    mocks.native.mockResolvedValueOnce(new Response(JSON.stringify({pages:[{index:0,markdown:"Page one"},{index:1,markdown:"Page two"}]})))
    expect(devicePdfAvailable("synthetic")).toBe(true)
    const parser=resolveParseClient({signedIn:true,byokKey:" synthetic ",deviceLocal:true})
    expect(await parser?.parse(pdf())).toEqual({markdown:"Page one\n\nPage two",pages:2,page_markdown:["Page one","Page two"]})
    const [url,request]=mocks.native.mock.calls[0] as [string,RequestInit]
    expect(url).toBe("https://api.mistral.ai/v1/ocr")
    expect(new Headers(request.headers).get("Authorization")).toBe("Bearer synthetic")
    expect(JSON.parse(request.body as string).document.document_url).toMatch(/^data:application\/pdf;base64,/)
    expect(mocks.relay).not.toHaveBeenCalled()
  })
  it("desktop offline, missing key, and offline after selection fail without dispatch",async()=>{
    mocks.desktop=true
    expect(resolveParseClient({signedIn:true,deviceLocal:true,byokKey:" "})).toBeNull()
    const parser=resolveParseClient({signedIn:true,deviceLocal:true,byokKey:"synthetic"})
    vi.spyOn(navigator,"onLine","get").mockReturnValue(false)
    expect(resolveParseClient({signedIn:true,deviceLocal:true,byokKey:"synthetic"})).toBeNull()
    await expect(parser!.parse(pdf())).rejects.toThrow("offline")
    expect(mocks.native).not.toHaveBeenCalled();expect(mocks.relay).not.toHaveBeenCalled()
  })
  it("desktop provider failure never invokes legacy relay",async()=>{
    mocks.desktop=true
    mocks.native.mockResolvedValueOnce(new Response("error",{status:503}))
    const parser=resolveParseClient({signedIn:true,deviceLocal:true,byokKey:"synthetic"})
    await expect(parser!.parse(pdf())).rejects.toThrow("503")
    expect(mocks.native).toHaveBeenCalledTimes(1);expect(mocks.relay).not.toHaveBeenCalled()
  })
})
