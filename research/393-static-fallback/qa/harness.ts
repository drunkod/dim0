import {useSyncExternalStore} from "react"
let state: {nodes:Record<string,{content:string,data:unknown}>, selection:string[]}={nodes:{},selection:[]}
const listeners=new Set<()=>void>()
const sub=(f:()=>void)=>{listeners.add(f);return()=>listeners.delete(f)}
export function put(nodes:typeof state.nodes, selection:string[]=[]){state={nodes,selection};for(const f of listeners)f()}
export function select(id:string){put(state.nodes,[id])}
const read=()=>state
export const useNode=(id:string)=>useSyncExternalStore(sub,read).nodes[id]
export const useSelection=()=>useSyncExternalStore(sub,read).selection
export const useCanvasStore=()=>({})
