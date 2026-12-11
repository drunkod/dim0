/** Offline command dispatcher for the single disposable #268 board. It is not an LLM.
 * It sends exactly one native code_interpreter call, and formats only the actual result. */
import type { LlmClient, LlmTurn } from "../engine/types"
const board=import.meta.env.VITE_DIM0_268_PORTABLE_BOARD_ID??""
const origin=import.meta.env.VITE_DIM0_268_PORTABLE_ORIGIN??""
export const portableDemoBoard=(id:string)=>{
 if(!board||id!==board||typeof window==="undefined"||window.location.origin!==origin)return false
 try{const u=new URL(origin);return u.protocol==="http:"&&["localhost","127.0.0.1"].includes(u.hostname)&&u.origin===origin}catch{return false}
}
export const portableDemoLocation=()=>typeof window!=="undefined"&&portableDemoBoard(window.location.pathname.split("/")[2]??"")
export const portableCommand=(question:string)=>{
 const s=question.trim().toLowerCase()
 return s==="demo"||s==="демо"?'portable_pipeline("demo")':s==="prepared"?'portable_pipeline("run")':null
}
const text=(value:string):LlmTurn=>({kind:"text",text:value})
export const portableCommandClient=(question:string):LlmClient=>{
 const code=portableCommand(question),id=crypto.randomUUID();let called=false
 return {async complete(messages,tools){
  if(!tools.length)return text("Local Portable Pipeline demo command history; no external model is used.")
  if(!code)return text("Local fixed analyzer only. Type **Demo** or **Prepared**. Arbitrary code is unavailable.")
  if(!tools.some(t=>t.name==="code_interpreter"))return text("Code Interpreter is unavailable.")
  if(!called){called=true;return {kind:"tool_calls",calls:[{id,name:"code_interpreter",arguments:JSON.stringify({code,language:"python"})}]}}
  const last=messages.at(-1)
  if(last?.role!=="tool"||last.toolCallId!==id)return text("Execution was not confirmed. Inspect the tool result.")
  try{
   const outcome=JSON.parse(last.content)
   if(outcome.ok!==true||typeof outcome.stdout!=="string")return text("Portable Pipeline — not completed. Permission may have been declined or the interpreter reported an error. No successful report is asserted.")
   const result=JSON.parse(outcome.stdout)
   if(!Array.isArray(result.reports)||result.reports.length!==3||!['Demo','Prepared'].includes(result.mode))throw Error("Invalid analyzer receipt")
   const links=result.reports.map((r:{name:string;url:string;sha256:string;bytes:number})=>{
    const u=new URL(r.url);if(u.origin!==window.location.origin||u.pathname!=="/patchboard-private/api/assistant-code/report"||u.searchParams.get("board_id")!==board)throw Error("Invalid report link")
    return `- [${r.name}](${u.href}) — ${r.bytes} bytes, SHA-256 \`${r.sha256}\``
   })
   return text([`**Portable Pipeline ${result.mode} — SUCCESS**`,"Original analyzer completed in the restricted macOS executor.","Run: `"+result.run_id+"`",...links,result.sheet_status==="updated"?"Native status Sheet updated.":result.sheet_status==="viewer-read-only"?"Viewer: shared Sheet unchanged; reports available here.":"Shared Sheet was not updated; reconcile before retrying.",...(result.prepared_reference?["Prepared provenance: "+result.prepared_reference]:[])].join("\n\n"))
  }catch{return text("Interpreter returned an invalid receipt. No successful report is asserted.")}
 }}
}
