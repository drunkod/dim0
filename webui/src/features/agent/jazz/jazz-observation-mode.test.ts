import {describe,expect,it,vi} from "vitest"
import {createJazzObservationMode,isJazzObservationEnabled,jazzObservationScopeKey} from "./jazz-observation-mode"

const scope={subjectId:"subject",accountId:"account",boardId:"board",conversationId:"thread"}
describe("tab-local MCP observation mode",()=>{
  it("flag is strictly opt-in and disabled controller cannot enter mode",()=>{
    try{
      for(const value of [undefined,"","0","true"]){vi.stubEnv("VITE_SASHAI_MCP_OBSERVE",value);expect(isJazzObservationEnabled()).toBe(false)}
      vi.stubEnv("VITE_SASHAI_MCP_OBSERVE","1");expect(isJazzObservationEnabled()).toBe(true)
      const off=createJazzObservationMode(false),key=jazzObservationScopeKey(scope)
      expect(off.change(key,"observe_external_mcp",false)).toBe(false)
      expect(off.isObserving(key)).toBe(false)
    }finally{vi.unstubAllEnvs()}
  })
  it("requires explicit current scope and refuses busy switches, isolates board/account and tabs",()=>{
    const mode=createJazzObservationMode(true),otherTab=createJazzObservationMode(true)
    const key=jazzObservationScopeKey(scope),listener=vi.fn(),stop=mode.subscribe(listener)
    expect(mode.getSnapshot()).toBeNull()
    expect(mode.change(null,"observe_external_mcp",false)).toBe(false)
    expect(mode.change(key,"observe_external_mcp",true)).toBe(false)
    expect(listener).not.toHaveBeenCalled()
    expect(mode.change(key,"observe_external_mcp",false)).toBe(true)
    expect(mode.isObserving(key)).toBe(true)
    expect(mode.isObserving(jazzObservationScopeKey({...scope,conversationId:"other"}))).toBe(true)
    for(const different of [{...scope,subjectId:"other"},{...scope,accountId:"other"},{...scope,boardId:"other"}])
      expect(mode.isObserving(jazzObservationScopeKey(different))).toBe(false)
    expect(otherTab.isObserving(key)).toBe(false)
    expect(mode.change(key,"embedded",true)).toBe(false)
    expect(mode.isObserving(key)).toBe(true)
    expect(mode.change(key,"embedded",false)).toBe(true)
    expect(mode.getSnapshot()).toBeNull()
    expect(listener).toHaveBeenCalledTimes(2)
    mode.change(key,"observe_external_mcp",false);mode.reset();mode.reset()
    expect(mode.isObserving(key)).toBe(false)
    stop();mode.change(key,"observe_external_mcp",false)
    expect(listener).toHaveBeenCalledTimes(4)
  })
})
