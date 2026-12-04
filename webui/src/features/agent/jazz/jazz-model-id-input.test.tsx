import { act } from "react"
import { createRoot } from "react-dom/client"
import { expect, it } from "vitest"
import { JazzModelIdInput } from "./jazz-model-id-input"
import { jazzPublicModelCatalog } from "./jazz-model-catalog"

it("both shared model inputs have distinct datalists, matching provider routes and free text",()=>{
  const container=document.createElement("div")
  document.body.appendChild(container)
  const root=createRoot(container)
  const changes:string[]=[]
  const render=(provider:"openai"|"openrouter",value:string)=>act(()=>root.render(<>
    <JazzModelIdInput provider={provider} value={value} label="Board model" onChange={v=>changes.push(v)} />
    <JazzModelIdInput provider={provider} value={value} label="Global model" onChange={v=>changes.push(v)} />
  </>))
  const options=()=>Array.from(container.querySelectorAll("input")).map(input=>{
    const list=document.getElementById(input.getAttribute("list")!)
    expect(list?.tagName).toBe("DATALIST")
    return Array.from(list!.querySelectorAll("option")).map(option=>({value:option.value,label:option.textContent}))
  })
  try{
    for(const provider of ["openai","openrouter"] as const){
      render(provider,"custom/not-in-catalog")
      const expected=jazzPublicModelCatalog.flatMap(entry=>entry.routes.filter(route=>route.via===provider).map(route=>({value:route.model,label:entry.label})))
      expect(expected.length).toBeGreaterThan(0)
      expect(options()).toEqual([expected,expected])
      const inputs=Array.from(container.querySelectorAll("input"))
      expect(inputs[0].getAttribute("list")).not.toBe(inputs[1].getAttribute("list"))
      expect(inputs.every(input=>input.value==="custom/not-in-catalog"&&input.maxLength===256)).toBe(true)
      expect(changes).toEqual([])
    }
  }finally{act(()=>root.unmount());container.remove()}
})
