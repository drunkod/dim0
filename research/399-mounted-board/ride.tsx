import {createContext,useContext,useState,useRef} from 'react'
import type {Node} from '@canvas-harness/core'
import type {JazzCanvasRecord} from '@/features/board/jazz/jazz-canvas-api'
import {patchJazzCanvasMarkdown} from '@/features/board/jazz/jazz-canvas-api'
type SessionScope={board:string,account:string,role:'owner'|'member'|'viewer',records:ReadonlyMap<string,JazzCanvasRecord>}
export const Scope=createContext<SessionScope|null>(null)
const format=/^Meeting \(UTC\): (\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ)\n\nMeet: ([^\r\n]+)\n\nRoute: ([^\r\n]+)$/
/** Accept exactly the supported UTC format, with no Date rollover. */
const valid=(s:string)=>{const d=new Date(s);return Number.isFinite(d.getTime())&&d.toISOString().replace('.000Z','Z')===s}
export function supportsRide(node:Node){
 if(node.type!=='rect'||typeof node.content!=='string')return false
 const result=format.exec(node.content)
 return !!result&&result[0]===node.content&&valid(result[1])
}
export function RideForSelection({node}:{node:Node}){
 const scope=useContext(Scope),rec=scope?.records.get(String(node.id))
 if(!scope||!rec||rec.boardId!==scope.board||rec.payload.graphUid!==scope.board||rec.id!==node.id||rec.id!==rec.payload.id||rec.kind!=='node'||rec.payload.type!=='note')return null
 const body=(rec.payload.content as {markdown?:unknown}|undefined)?.markdown
 if(typeof body!=='string')return null
 const m=format.exec(body);if(!m||m[0]!==body||!valid(m[1]))return null
 return <Ride key={JSON.stringify([scope.board,scope.account,scope.role,rec.id])} {...{scope,rec,body}} meeting={m[1]} place={m[2]} route={m[3]}/>
}
function Ride({scope,rec,body,meeting,place,route}:{scope:SessionScope,rec:JazzCanvasRecord,body:string,meeting:string,place:string,route:string}){
 const key='dim0.research399.layout:'+JSON.stringify([scope.account,scope.board])
 const [first,layout]=useState(()=>localStorage.getItem(key)==='route'?'route':'details')
 const [draft,setDraft]=useState<{body:string,v:number,next:string}|null>(null)
 const [error,setError]=useState(''),working=useRef(false)
 const member=scope.role!=='owner'
 async function save(){
  if(member||!draft||working.current||!valid(draft.next)||draft.body!==body||draft.v!==rec.version)return
  working.current=true
  try{await patchJazzCanvasMarkdown(scope.board,rec.id,draft.v,crypto.randomUUID(),{content_markdown:draft.body.replace(format,()=> 'Meeting (UTC): '+draft.next+'\n\nMeet: '+place+'\n\nRoute: '+route)},scope.account);setDraft(null)}
  catch(e){setError(String(e))}
  finally{working.current=false}
 }
 const parts={details:<div key="details" data-part="details">{meeting} · {place}</div>,route:<div key="route" data-part="route">{route}</div>}
 return <aside aria-label={member?'Member':'Organizer'} data-note={rec.id} data-version={rec.version}>
 {(first==='route'?[parts.route,parts.details]:[parts.details,parts.route])}
 <button onClick={()=>{const next=first==='route'?'details':'route';localStorage.setItem(key,next);layout(next)}}>Change local layout</button>
 {!member&&<><input aria-label="Meeting UTC" value={draft?.next??meeting} onChange={e=>setDraft({body:draft?.body??body,v:draft?.v??rec.version,next:e.target.value})}/><button onClick={save} disabled={!draft||!valid(draft.next)||draft.body!==body||draft.v!==rec.version}>Save</button></>}
 {error&&<p role="alert">{error}</p>}</aside>
}
