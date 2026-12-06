import { act, cleanup, render, renderHook, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import type { PropsWithChildren } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ api: vi.fn(), signedIn: true }))
vi.mock("@/api", () => ({ apiFetch: mocks.api }))
vi.mock("@/lib/auth", () => ({ useIsSignedIn: () => mocks.signedIn }))
import { deviceModelChoices, useModelCatalog } from "./use-model-catalog"
import { useListAvailableServices } from "./list-available-services"
import { JazzLocalAgentMode, isJazzLocalPath } from "../local/jazz-local-agent-mode"
import { jazzPublicModelCatalog } from "../jazz/jazz-model-catalog"
import { JazzModelIdInput } from "../jazz/jazz-model-id-input"
import { ByokKeyForm } from "../byok/byok-key-form"
import { useByokStore } from "../byok/byok-store"
import { useChatStore } from "../store/chat-store"
import { useHasUsableModel } from "../services/use-agent-availability"

const legacyCatalog = [{ id:"legacy-model", label:"Legacy model", family:"openai", routes:[{via:"openai",model:"legacy-provider-model"}] }]
let query: QueryClient
const wrapper = (local: boolean) => function Wrapper({children}: PropsWithChildren) {
  return <QueryClientProvider client={query}><JazzLocalAgentMode.Provider value={local}>{children}</JazzLocalAgentMode.Provider></QueryClientProvider>
}
const useDiscovery = () => ({ catalog: useModelCatalog(), services: useListAvailableServices(), usable: useHasUsableModel() })
const initialChat = useChatStore.getState()

describe("device-local Jazz discovery", () => {
  beforeEach(() => {
    query = new QueryClient({defaultOptions:{queries:{retry:false,gcTime:0}}})
    mocks.api.mockReset()
    mocks.api.mockImplementation(({path}: {path:string}) => {
      if (path === "/ai/models") return Promise.resolve({data:{llm:legacyCatalog}})
      if (path === "/utils/services") return Promise.resolve({data:{llm:[],search:["tavily"],navigate:[],code:[],image_generation:[]}})
      throw Error("Unexpected route "+path)
    })
    mocks.signedIn = true
    useByokStore.getState().clear()
    useChatStore.setState(initialChat)
  })
  afterEach(() => {
    cleanup();query.clear();useByokStore.getState().clear();useChatStore.setState(initialChat)
  })

  it("uses explicit local board mode, not the global Jazz flag or a similarly named route", () => {
    expect(isJazzLocalPath(true,"/local/board/sheets/note")).toBe(true)
    expect(isJazzLocalPath(true,"/local")).toBe(true)
    expect(isJazzLocalPath(true,"/boards/synced")).toBe(false)
    expect(isJazzLocalPath(true,"/localization")).toBe(false)
    expect(isJazzLocalPath(false,"/local/board")).toBe(false)
  })

  it("uses pinned provider suggestions, excludes mismatched routes and preserves manual IDs", () => {
    for(const provider of ["openai","openrouter"] as const) {
      const expected = [...new Set(jazzPublicModelCatalog.flatMap(entry=>entry.routes.filter(route=>route.via===provider).map(route=>route.model)))]
      const choices = deviceModelChoices(jazzPublicModelCatalog,provider,"custom/fixture-model")
      expect(choices.map(option=>option.name)).toEqual([...expected,"custom/fixture-model"])
      expect(choices.every(option=>option.provider===provider && option.available)).toBe(true)
      expect(deviceModelChoices(jazzPublicModelCatalog,provider,expected[0]).map(option=>option.name)).toEqual(expected)
    }
  })

  it("never fetches or overwrites legacy state in local mode, even with cached data and stale legacy sign-in", async () => {
    query.setQueryData(["aiModels"],legacyCatalog)
    query.setQueryData(["listAvailableServices"],{llm:[],search:[],fetch:[],code:[],imageGeneration:[]})
    useChatStore.getState().setModelCatalog(legacyCatalog)
    useChatStore.getState().setLlmModel("legacy-model")
    const { result } = renderHook(useDiscovery,{wrapper:wrapper(true)})
    expect(result.current.catalog).toBe(jazzPublicModelCatalog)
    expect(result.current.usable).toBe(false)
    expect(result.current.services.deviceResolutions?.llm.mode).toBe("off")
    expect(result.current.services.deviceResolutions?.fetch.mode).toBe("off")
    act(()=>useByokStore.getState().setLlm({provider:"openai",apiKey:"synthetic",model:"manual-test"}))
    expect(result.current.usable).toBe(true)
    expect(result.current.services.deviceResolutions?.llm.mode).toBe("byok")
    expect(result.current.services.availableServices?.llm.map(model=>model.name)).toEqual(["manual-test"])
    act(()=>useByokStore.getState().setSearchKey("tavily","synthetic-search"))
    expect(result.current.services.deviceResolutions?.search.mode).toBe("off")
    expect(result.current.services.availableServices?.search.find(row=>row.name==="tavily")?.available).toBe(false)
    act(()=>useByokStore.getState().setCode({apiKey:"synthetic-code"}))
    act(()=>useByokStore.getState().setParse({apiKey:"synthetic-parse"}))
    expect(result.current.services.deviceResolutions?.code.mode).toBe("off")
    expect(result.current.services.deviceResolutions?.parse.mode).toBe("off")
    act(()=>useByokStore.getState().setSearchEngine("parallel"))
    expect(result.current.services.deviceResolutions?.search.mode).toBe("keyless")
    const network=vi.spyOn(navigator,"onLine","get").mockReturnValue(false)
    await act(async()=>{window.dispatchEvent(new Event("offline"))})
    expect(result.current.services.deviceResolutions?.search.mode).toBe("off")
    network.mockReturnValue(true)
    await act(async()=>{window.dispatchEvent(new Event("online"))})
    expect(result.current.services.deviceResolutions?.search.mode).toBe("keyless")
    network.mockRestore()
    act(()=>useByokStore.getState().clear())
    expect(result.current.usable).toBe(false)
    expect(result.current.services.deviceResolutions?.code.mode).toBe("off")
    await act(async()=>{ await Promise.resolve() })
    expect(mocks.api).not.toHaveBeenCalled()
    expect(useChatStore.getState().llmCatalog).toEqual(legacyCatalog)
    expect(useChatStore.getState().llmModel).toBe("legacy-model")
  })

  it("preserves original signed-in catalog/service discovery and signed-out public catalog", async () => {
    const { result, unmount } = renderHook(useDiscovery,{wrapper:wrapper(false)})
    await waitFor(()=>expect(result.current.catalog).toEqual(legacyCatalog))
    await waitFor(()=>expect(result.current.services.availableServices?.search.find(row=>row.name==="tavily")?.available).toBe(true))
    expect(mocks.api.mock.calls.map(([arg])=>arg.path).sort()).toEqual(["/ai/models","/utils/services"])
    expect(useChatStore.getState().services.llm.map(row=>row.name)).toEqual(["auto","legacy-model"])
    expect(result.current.services.deviceResolutions).toBeUndefined()
    unmount();query.clear();mocks.api.mockClear();mocks.signedIn=false
    const signedOut=renderHook(useDiscovery,{wrapper:wrapper(false)})
    await waitFor(()=>expect(signedOut.result.current.catalog).toEqual(legacyCatalog))
    expect(mocks.api.mock.calls.map(([arg])=>arg.path)).toEqual(["/ai/models"])
  })

  it("renders manual entry plus Jazz suggestions only in device-local mode; synced Jazz keeps its shared input", () => {
    useByokStore.getState().setLlm({provider:"openai",apiKey:"synthetic",model:"custom-manual"})
    const local=render(<JazzLocalAgentMode.Provider value={true}><ByokKeyForm /></JazzLocalAgentMode.Provider>)
    const input=local.getByLabelText("Model",{exact:true}) as HTMLInputElement
    expect(input.value).toBe("custom-manual")
    const list=document.getElementById(input.getAttribute("list")!)
    expect(list?.querySelectorAll("option").length).toBeGreaterThan(0)
    local.unmount()
    const original=render(<JazzLocalAgentMode.Provider value={false}><ByokKeyForm /></JazzLocalAgentMode.Provider>)
    expect(original.getByLabelText("Model",{exact:true}).getAttribute("list")).toBeNull()
    original.unmount()
    const native=render(<JazzModelIdInput provider="openai" value="custom-manual" onChange={()=>{}} label="Synced Jazz model" />)
    const nativeInput=native.getByLabelText("Synced Jazz model") as HTMLInputElement
    expect(nativeInput.value).toBe("custom-manual")
    expect(document.getElementById(nativeInput.getAttribute("list")!)?.querySelectorAll("option").length).toBeGreaterThan(0)
    expect(mocks.api).not.toHaveBeenCalled()
  })
})
