import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { JazzDesktopConnectionIndicator } from "./jazz-desktop-connection-indicator"
import { offlineIdentityKey } from "@/features/board/jazz/jazz-offline-identity"
import * as accountOrigin from "@/config/jazz-account-origin"
import { JazzLocaleBootstrap } from "@/i18n/jazz-locale-bootstrap"

const signedIn={signedIn:true,id:"subject",name:"Test",accountId:"account"}
const response=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json"}})
let container:HTMLDivElement,root:Root
const fetcher=vi.fn<typeof fetch>()
let online=true
const originalOnline=Object.getOwnPropertyDescriptor(window.navigator,"onLine")
const event=async(name:string)=>{await act(async()=>{window.dispatchEvent(new Event(name))})}
const mount=async()=>{await act(async()=>{root.render(<JazzDesktopConnectionIndicator/>)})}
const badge=()=>container.querySelector('[role="status"]')

describe("Jazz desktop connection indication",()=>{
  beforeEach(()=>{
    online=true
    Object.defineProperty(window.navigator,"onLine",{configurable:true,get:()=>online})
    const storage=new Map<string,string>()
    vi.stubGlobal("localStorage",{getItem:(key:string)=>storage.get(key)??null,setItem:(key:string,value:string)=>storage.set(key,value),removeItem:(key:string)=>storage.delete(key)})
    fetcher.mockReset()
    vi.stubGlobal("fetch",fetcher)
    container=document.createElement("div");document.body.appendChild(container);root=createRoot(container)
  })
  afterEach(()=>{
    act(()=>root.unmount());container.remove()
    localStorage.removeItem(offlineIdentityKey)
    if(originalOnline)Object.defineProperty(window.navigator,"onLine",originalOnline)
    else Reflect.deleteProperty(window.navigator,"onLine")
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })
  it("does not poll for an account or locale on a packaged tauri:// workspace", async () => {
    const supported = accountOrigin.canProbeJazzAccount
    vi.spyOn(accountOrigin, "canProbeJazzAccount").mockImplementation(() => supported("tauri:"))
    const poll = vi.spyOn(window, "setInterval")
    localStorage.setItem(offlineIdentityKey, JSON.stringify({ subjectId: "subject", accountId: "account" }))
    await act(async () => {
      root.render(<><JazzDesktopConnectionIndicator /><JazzLocaleBootstrap active pathname="/local" /></>)
    })
    await event("focus")
    online = false
    await event("offline")
    expect(badge()).toBeNull()
    online = true
    await event("online")
    expect(fetcher).not.toHaveBeenCalled()
    expect(poll).not.toHaveBeenCalledWith(expect.any(Function), 10000)
    expect(localStorage.getItem(offlineIdentityKey)).not.toBeNull()
  })
  it("uses the Jazz session endpoint and waits for real recovery after an offline event",async()=>{
    fetcher.mockResolvedValueOnce(response(signedIn))
    await mount();expect(badge()).toBeNull()
    expect(fetcher).toHaveBeenCalledWith("/patchboard-private/api/me",expect.objectContaining({credentials:"include",cache:"no-store"}))
    online=false;await event("offline");expect(badge()?.textContent).toContain("Offline")
    expect(fetcher).toHaveBeenCalledTimes(1)
    online=true;fetcher.mockRejectedValueOnce(Error("offline server"));await event("online")
    expect(badge()).not.toBeNull()
    fetcher.mockResolvedValueOnce(response(signedIn));await event("online");expect(badge()).toBeNull()
  })
  it("does not mistake a signed-out or forbidden session for a server outage",async()=>{
    fetcher.mockResolvedValueOnce(response(signedIn));await mount()
    fetcher.mockResolvedValueOnce(response({},503));await event("online");expect(badge()).not.toBeNull()
    fetcher.mockResolvedValueOnce(response({},403));await event("online");expect(badge()).toBeNull()
    online=false;await event("offline");expect(badge()).toBeNull()
  })
  it("shows a known device's outage after reload and ignores late superseded probes",async()=>{
    localStorage.setItem(offlineIdentityKey,JSON.stringify({subjectId:"subject",accountId:"account"}))
    online=false;await mount();expect(badge()).not.toBeNull()
    let finish:(value:Response)=>void=()=>{}
    online=true;fetcher.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve}))
    await event("online")
    fetcher.mockResolvedValueOnce(response(signedIn));await event("online");expect(badge()).toBeNull()
    await act(async()=>finish(response({},503)));expect(badge()).toBeNull()
  })
})
