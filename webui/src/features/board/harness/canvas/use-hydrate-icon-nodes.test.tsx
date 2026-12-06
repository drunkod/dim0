import { act, cleanup, renderHook, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { asNodeId, type Node, type OpBatch } from "@canvas-harness/core"
import { freshStore } from "@/test/canvas"
import { makeBatch } from "@/features/board/harness/make-batch"
import { useHydrateIconNodes } from "./use-hydrate-icon-nodes"
import { fetchIconSvg } from "./use-add-icon"

vi.mock("./use-add-icon",()=>({fetchIconSvg:vi.fn()}))
const fetch=vi.mocked(fetchIconSvg)
const id=asNodeId("icon-1")
const data=(name:string,src?:string,alt?:string)=>({properties:{iconData:{type:"icon",icon:{type:"icon",icon:name}}},...(src?{src,alt}:{})})
const node=(name:string):Node=>({id,type:"icon",x:4,y:5,w:220,h:220,z:0,angle:0,groups:[],data:data(name)})
const svg=(name:string)=>"<svg>"+name+"</svg>"
const deferred=()=>{let resolve!:(v:string|null)=>void;const promise=new Promise<string|null>(r=>{resolve=r});return {promise,resolve}}
afterEach(()=>{cleanup();fetch.mockReset()})

describe("live Iconify hydration",()=>{
  it("hydrates a remotely created icon and changed canonical name, ignores an older response, and emits remote-only cache writes",async()=>{
    const store=freshStore()
    const old=deferred(),newer=deferred(),seen:OpBatch[]=[]
    fetch.mockImplementation(n=>n==="lucide:home"?old.promise:newer.promise)
    store.subscribe("change",b=>seen.push(b))
    renderHook(()=>useHydrateIconNodes(store,"board",null,true))
    const first=node("lucide:home")
    act(()=>store.applyBatch(makeBatch(store,"remote",[{type:"node.add",node:first}])))
    await waitFor(()=>expect(fetch).toHaveBeenCalledWith("lucide:home"))
    const change={data:data("lucide:star")}
    act(()=>store.applyBatch(makeBatch(store,"remote",[{type:"node.update",id,prev:store.getNode(id)!,patch:change}])))
    await waitFor(()=>expect(fetch).toHaveBeenCalledWith("lucide:star"))
    await act(async()=>{newer.resolve(svg("star"));await newer.promise})
    await waitFor(()=>expect(store.getNode(id)?.data).toMatchObject({alt:"lucide:star",src:svg("star")}))
    await act(async()=>{old.resolve(svg("home"));await old.promise})
    expect(store.getNode(id)?.data).toMatchObject({alt:"lucide:star",src:svg("star")})
    expect(seen.every(b=>b.origin==="remote")).toBe(true)
    expect(seen).toHaveLength(3)
    expect(fetch).toHaveBeenCalledTimes(2)
  })
  it("clears a mismatched cached SVG, caches failure for this scope, and does not apply after unmount",async()=>{
    const store=freshStore(),late=deferred()
    fetch.mockImplementation(n=>n==="lucide:star"?Promise.resolve(null):late.promise)
    store.addNode({...node("lucide:star"),data:data("lucide:star",svg("home"),"lucide:home")})
    const hook=renderHook(()=>useHydrateIconNodes(store,"board",null,true))
    await waitFor(()=>expect(store.getNode(id)?.data).not.toHaveProperty("src"))
    expect(fetch).toHaveBeenCalledTimes(1)
    act(()=>store.applyBatch(makeBatch(store,"remote",[{type:"node.update",id,prev:store.getNode(id)!,patch:{x:10}}])))
    await act(async()=>{})
    expect(fetch).toHaveBeenCalledTimes(1)
    act(()=>store.applyBatch(makeBatch(store,"remote",[{type:"node.update",id,prev:store.getNode(id)!,patch:{data:data("lucide:circle")}}])))
    await waitFor(()=>expect(fetch).toHaveBeenCalledWith("lucide:circle"))
    hook.unmount()
    await act(async()=>{late.resolve(svg("circle"));await late.promise})
    expect(store.getNode(id)?.data).not.toHaveProperty("src")
  })
})
