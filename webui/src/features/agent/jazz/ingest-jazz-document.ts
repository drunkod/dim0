import {getJazzBillingSummary} from "@/features/user-settings/api/jazz-billing"
import {jazzDocumentLimit} from "../../../../../integrations/patchboard/packages/jazz-schema/document-plan-limit"
import { generateUuid } from "@/lib/common"
import { currentJazzIdentity } from "@/features/board/jazz/jazz-auth-client"
import { loadJazzCanvas, writeJazzDocument } from "@/features/board/jazz/jazz-canvas-api"
import { parseJazzDocument } from "./jazz-document-parser"
import type {JazzServiceTurnContext} from "./jazz-service-turn-context"

/** Parsed uploads and text files share the server's canonical native chunker.
 * Do not create a speculative canvas node: the authoritative Jazz live query
 * delivers it only after document metadata and chunks have committed together.
 */
const normalizeJazzUploadName = (name:string) => name.trim()
export const isJazzPdfUploadName = (name:string) => /\.pdf$/i.test(normalizeJazzUploadName(name))

export async function ingestJazzDocument(options: {
  boardId: string; rootId: string | null; file: File; position: {x:number;y:number};
  providerKey?:string; serviceTurn?:JazzServiceTurnContext; confirmReplace: (title:string) => boolean | Promise<boolean>;
}) {
  const {boardId,rootId,file,position,providerKey,confirmReplace,serviceTurn}=options
  const identity=await currentJazzIdentity()
  if(!identity)throw new Error("Sign in to upload a shared document")
  if(serviceTurn){
    serviceTurn.assertScope({subjectId:identity.id,accountId:identity.accountId,boardId,conversationId:serviceTurn.scope.conversationId})
    await serviceTurn.verifyOrigin()
  }
  // The canonical write schema trims the title before checking uniqueness.
  const title=normalizeJazzUploadName(file.name)
  const pdfName=isJazzPdfUploadName(file.name)
  if(!title||title.length>2000)throw new Error("Document title must contain 1 to 2000 characters")
  if(file.size>5*1024*1024)throw new Error("Document must be under 5 MB")
  if(pdfName&&(file.type&&file.type!=="application/pdf"))throw new Error("Upload must be a PDF")
  const snapshot=await loadJazzCanvas(boardId,identity.accountId)
  if(snapshot.role==="viewer")throw new Error("Document upload requires edit permission")
  const matching=snapshot.entities.filter(entity=>{
    const label=entity.payload.label
    return entity.kind==="node" && entity.payload.type==="document" &&
      typeof label==="object" && label!==null && "markdown" in label && label.markdown===title
  })
  // A caption edit can leave multiple old rows with this label. The server
  // cannot replace an arbitrary one while another document has the same title.
  if(matching.length>1)throw new Error("Several documents have this title. Rename one before replacing it.")
  const [existing]=matching
  if(existing&&!(await confirmReplace(title)))return null
  if(!existing){
    const billing=await getJazzBillingSummary(identity)
    const limit=jazzDocumentLimit(billing.plan,billing.billing_enabled)
    if(limit!==null&&snapshot.entities.filter(e=>e.kind==="node"&&e.payload.type==="document").length>=limit)throw Error("DOCUMENT_LIMIT_REACHED")
  }
  let parsed:{markdown:string;pages:number;page_markdown?:string[]}
  if(/\.(md|markdown|txt)$/i.test(file.name))parsed={markdown:await file.text(),pages:1}
  else if(pdfName||file.type==="application/pdf"){
    const pdf=file.name===title?file:new File([file],title,{type:file.type,lastModified:file.lastModified})
    parsed=await parseJazzDocument(boardId,pdf,providerKey,serviceTurn)
  }else throw new Error("Upload a PDF, Markdown or text file")
  if(!parsed.markdown.trim())throw new Error("No readable text found")
  if(parsed.markdown.length>200000||parsed.pages<1||parsed.pages>30)
    throw new Error("Document must have at most 30 pages and 200,000 extracted characters")
  const current=await currentJazzIdentity()
  if(current?.id!==identity.id||current.accountId!==identity.accountId)throw new Error("Account changed during upload")
  if(serviceTurn)await serviceTurn.verifyOrigin()
  return writeJazzDocument(boardId,{
    id:existing?.id??generateUuid(),expected_version:existing?.version??0,request_id:generateUuid(),
    title,markdown:parsed.markdown,pages:parsed.pages,...(parsed.page_markdown?{page_markdown:parsed.page_markdown}:{}),
    ...(!existing?{...position,parent_id:rootId}:{}),
  },identity.accountId)
}
