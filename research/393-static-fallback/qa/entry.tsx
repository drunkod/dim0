import React from "react"
import {createRoot} from "react-dom/client"
import {flushSync} from "react-dom"
import {createCanvasStore, asNodeId} from "@canvas-harness/core"
import {exportSelectionSvgWithApplets} from "../webui/src/features/board/harness/export/export-selection-image"
import {AppletNodeView} from "../webui/src/features/board/harness/node-types/applet/view"
import {AppletPanel} from "../webui/src/features/board/harness/chrome/node-surface-host/applet-panel"
import {put} from "./harness"
import {counts} from "./io"
const fixed='<Widget renderer="explicit-save-v1" />', legacy='<Widget><p>Legacy applet control</p></Widget>'
const id=asNodeId('iso-393'), host=document.getElementById("root")!
async function test(kind:string){
  const source=kind.includes("legacy")?legacy:fixed
  counts.reads=counts.writes=counts.deletes=0
  const root=createRoot(host)
  const data={label:{markdown:"QA393"}}
  put({[id]:{content:source,data}},[id])
  const css=".applet-root"
  let body="", controls=0, scripts=0, overlay=false, rawSource=false, rasterSHA=""
  if(kind.includes("export")){
    const store=createCanvasStore()
    const n=store.addNode({id,type:"applet",z:1,groups:[],x:10,y:15,w:320,h:128,angle:0,content:source,style:{autoFit:false}, data} as any);store.setSelection([n])
    const ob=new MutationObserver(()=>{const el=document.querySelector('[data-applet-export] .applet-root'); if(el){body=el.textContent||""; controls=el.querySelectorAll("input,button,textarea,select").length;scripts=el.querySelectorAll("script").length}})
    ob.observe(document.body,{subtree:true,childList:true})
    const live=document.createElement("div")
    if(kind.includes("live")){live.dataset.nodeId=id;live.innerHTML='<div class="applet-root"><button>UNSAVED_DRAFT_QA</button></div>';document.body.appendChild(live)}
    const svg=await exportSelectionSvgWithApplets(store)
    live.remove()
    ob.disconnect()
    const png=new DOMParser().parseFromString(svg,"image/svg+xml").querySelector("image")?.getAttribute("href")||""
    if(png.startsWith("data:image/png;base64,")) {
      overlay=true
      const data=Uint8Array.from(atob(png.split(",")[1]),c=>c.charCodeAt(0))
      rasterSHA=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",data)), b=>b.toString(16).padStart(2,"0")).join("")
    }
    rawSource=[...new DOMParser().parseFromString(svg,"image/svg+xml").querySelectorAll("text")].some(t=>(t.textContent||"").includes("<Widget"))
  } else {
    flushSync(()=>root.render(kind.includes("inspect")?<AppletPanel nodeId={id} onClose={()=>{}}/>:<AppletNodeView id={id}/>))
    for(let i=0;i<100&&!host.querySelector(css);i++)await new Promise(r=>setTimeout(r,25))
    const el=host.querySelector(css)
    if(el){body=el.textContent||"";controls=el.querySelectorAll("input,button,textarea,select").length; scripts=el.querySelectorAll("script").length}
  }
  root.unmount()
  return {kind,body,controls,scripts,...counts,overlay,rawSource,rasterSHA}
}
window.run393=test
