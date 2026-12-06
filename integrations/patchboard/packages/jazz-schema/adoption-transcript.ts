/** Shared, browser/server-safe wire contract for bounded board-local
 * conversation adoption. This is not a second thread persistence path. */
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const LOCAL_MESSAGE=/^local-[0-9]{1,16}-[0-9]{1,12}$/
export const adoptedMessageId=(value:unknown):value is string=>typeof value==="string"&&(UUID.test(value)||LOCAL_MESSAGE.test(value))
export function adoptionThreadId(value:string):string{
  const id=/^[a-f0-9]{32}$/i.test(value)?[value.slice(0,8),value.slice(8,12),value.slice(12,16),value.slice(16,20),value.slice(20)].join("-"):value
  if(!UUID.test(id))throw new Error("Unsupported local conversation ID")
  return id.toLowerCase()
}
type Json=string|number|boolean|null|Json[]|{[key:string]:Json}
export type AdoptionMessage={
  id:string
  role:"user"|"assistant"
  content:{markdown:string}
  chatUid:string
  properties:{[key:string]:Json}
  createdAt?:string
  updatedAt?:string
  sentAt?:string
  isDeepResearch?:false
}
export type AdoptionTranscript={
  sourceChatId:string
  threadId:string
  label:string
  createdAtEpochMs:number
  updatedAtEpochMs:number
  messages:AdoptionMessage[]
}
const object=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==="object"&&!Array.isArray(value)&&
  (Object.getPrototypeOf(value)===Object.prototype||Object.getPrototypeOf(value)===null)
const exactKeys=(value:Record<string,unknown>,allowed:readonly string[])=>Object.keys(value).every(key=>allowed.includes(key))
const json=(value:unknown,depth=0):boolean=>{
  if(depth>32)return false
  if(value===null||typeof value==="string"||typeof value==="boolean")return true
  if(typeof value==="number")return Number.isFinite(value)
  if(Array.isArray(value))return value.every(item=>json(item,depth+1))
  return object(value)&&Object.entries(value).every(([key,child])=>!(/^(api.?key|provider.?key|authorization|token|access.?token|image_url|images|data.?url)$/i.test(key))&&json(child,depth+1))
}
const assetText=/(?:file:\/\/|blob:|data:image\/|data:application\/)/i
const fail=():never=>{throw new Error("Only completed local text conversations within the message and snapshot limits can be synced; unsupported assistant transcripts remain on this device.")}
export function parseAdoptionTranscript(value:unknown):AdoptionTranscript{
  if(!object(value)||!exactKeys(value,["sourceChatId","threadId","label","createdAtEpochMs","updatedAtEpochMs","messages"]))return fail()
  if(typeof value.sourceChatId!=="string"||typeof value.threadId!=="string"||adoptionThreadId(value.sourceChatId)!==value.threadId||
    typeof value.label!=="string"||value.label.length>120||!Number.isSafeInteger(value.createdAtEpochMs)||!Number.isSafeInteger(value.updatedAtEpochMs)||
    Number(value.createdAtEpochMs)<0||Number(value.updatedAtEpochMs)<Number(value.createdAtEpochMs)||
    !Array.isArray(value.messages)||value.messages.length<2||value.messages.length>500||value.messages.length%2!==0)return fail()
  const ids=new Set<string>()
  for(const [index,m] of value.messages.entries()){
    if(!object(m)||!exactKeys(m,["id","role","content","chatUid","properties","createdAt","updatedAt","sentAt","isDeepResearch"])||
      !adoptedMessageId(m.id)||ids.has(m.id)||m.role!==(index%2===0?"user":"assistant")||m.chatUid!==value.threadId||
      !object(m.content)||!exactKeys(m.content,["markdown"])||typeof m.content.markdown!=="string"||!m.content.markdown.trim()||
      !object(m.properties)||!exactKeys(m.properties,["context","reasoning"])||!json(m.properties)||
      m.isDeepResearch!==undefined&&m.isDeepResearch!==false)return fail()
    if(m.properties.context!==undefined&&(!object(m.properties.context)||!exactKeys(m.properties.context,["type","text"])||
      m.properties.context.type!=="text"||typeof m.properties.context.text!=="string"))return fail()
    if(m.properties.reasoning!==undefined){
      const reasoning=m.properties.reasoning
      if(!object(reasoning)||!exactKeys(reasoning,["type","reasoning"])||reasoning.type!=="reasoning"||!Array.isArray(reasoning.reasoning)||
        reasoning.reasoning.some(step=>!object(step)||step.type!=="reasoning_step"&&step.type!=="tool_call"||
          step.type==="tool_call"&&step.state!=="completed"&&step.state!=="failed"))return fail()
    }
    for(const key of ["createdAt","updatedAt","sentAt"])if(m[key]!==undefined&&(typeof m[key]!=="string"||m[key].length>64))return fail()
    if(assetText.test(JSON.stringify(m)))return fail()
    ids.add(m.id)
  }
  if(new TextEncoder().encode(JSON.stringify(value)).byteLength>2*1024*1024)return fail()
  return structuredClone(value) as AdoptionTranscript
}
/** Equality is structural; arrays (especially message order) stay ordered. */
export function stableAdoptionTranscript(value:unknown):string{
  const canonical=(item:unknown):unknown=>Array.isArray(item)?item.map(canonical):object(item)?
    Object.fromEntries(Object.entries(item).sort(([a],[b])=>a.localeCompare(b)).map(([key,child])=>[key,canonical(child)])):item
  return JSON.stringify(canonical(value??null))
}

/** The Wave118 object and Wave119 two-element array wire shapes remain
 * byte-compatible. Multiple conversations use the same array shape. An absent field means no transcript.
 * IDs are already normalized lowercase UUIDs; compare by ASCII code unit, not
 * recency, locale, insertion order, or mutable conversation labels. */
export type AdoptionTranscriptCapture=AdoptionTranscript|AdoptionTranscript[]
export function adoptionTranscripts(value:AdoptionTranscriptCapture|undefined):readonly AdoptionTranscript[]{
  return value===undefined?[]:Array.isArray(value)?value:[value]
}
export function parseAdoptionTranscriptCapture(value:unknown):AdoptionTranscriptCapture{
  if(!Array.isArray(value))return parseAdoptionTranscript(value)
  // Every valid conversation contains at least two messages, so 250
  // is derived from the existing 500-message budget, not a new cap.
  if(value.length<2||value.length>250)return fail()
  const parsed:AdoptionTranscript[]=[]
  let count=0
  for(const raw of value){
    const transcript=parseAdoptionTranscript(raw)
    if(parsed.length&&parsed[parsed.length-1]!.threadId>=transcript.threadId)return fail()
    count+=transcript.messages.length
    if(count>500)return fail()
    parsed.push(transcript)
  }
  if(new TextEncoder().encode(JSON.stringify(value)).byteLength>2*1024*1024)return fail()
  return parsed
}
/** No response shape change for Wave118 receipts (including absence). */
export function adoptionTranscriptVerification(value:AdoptionTranscriptCapture|undefined):{threadId?:string;threadIds?:string[]}{
  if(value===undefined)return {}
  return Array.isArray(value)?{threadIds:value.map(row=>row.threadId)}:{threadId:value.threadId}
}
