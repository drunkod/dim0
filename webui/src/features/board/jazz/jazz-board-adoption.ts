import type { AdoptionDocument } from "../persist/local/adoption-documents"
import type { BoardContent } from "@/features/board/model"
import type { NoteNodeData } from "../harness/convert/note-to-node"
type CanvasPayload=Record<string,unknown>
import { nodeToNote } from "../harness/convert/node-to-note"
import { edgeToLink } from "../harness/convert/edge-to-link"

export type JazzAdoptionCommand = {
  boardId: string
  actorId: string
  title: string
  requestId: string
  capturedSeq: number
  entities: Array<{ kind: "node" | "link"; payload: CanvasPayload }>
  documents?: AdoptionDocument[]
  image?: { entityId: string; mime: "image/png" | "image/jpeg"; base64: string; sha256: string; assetId: string }
}

export type JazzAdoptionReceipt = {
  boardId: string
  adopted: true
  capturedSeq: number
  entityCount: number
}

export type JazzAdoptionOutcome =
  | { status: "adopted"; receipt: JazzAdoptionReceipt }
  | { status: "blocked"; reason: "fence-unavailable" | "newer-local-edits"; message: string }
  | { status: "failed"; error: unknown }

export type JazzAdoptionJournal = { command: JazzAdoptionCommand; contentFingerprint: string; state: "pending" | "confirmed" }

export type JazzAdoptionReconcileCommand = {
  initial: JazzAdoptionCommand
  previousCapturedSeq: number
  previous: Array<{ kind: "node" | "link"; version: number; payload: CanvasPayload }>
  capturedSeq: number
  requestId: string
  entities: Array<{ kind: "node" | "link"; payload: CanvasPayload }>
}

export type JazzAdoptionReconcileJournal = { command: JazzAdoptionReconcileCommand; state: "pending" | "confirmed" }

export type JazzBoardAdoptionDependencies = {
  boardId: string
  actorId: string
  title: string
  hasExclusiveWriterFence: () => boolean
  withWriterFence: <T>(run: () => Promise<T>) => Promise<T>
  flushPersistence: () => Promise<void>
  capture: () => Promise<{ content: BoardContent; seq: number }>
  current: () => Promise<{ content: BoardContent; seq: number }>
  requestId: () => string
  loadJournal: () => Promise<JazzAdoptionJournal | undefined>
  saveJournal: (journal: JazzAdoptionJournal) => Promise<void>
  send: (command: JazzAdoptionCommand) => Promise<JazzAdoptionReceipt>
  confirmRegistryFlip: (receipt: JazzAdoptionReceipt) => Promise<void>
}

export type JazzBoardReconcileDependencies = Pick<JazzBoardAdoptionDependencies,
  "boardId" | "actorId" | "hasExclusiveWriterFence" | "withWriterFence" | "flushPersistence" | "capture" | "requestId"> & {
  initial: JazzAdoptionCommand
  previousCapturedSeq: number
  previous: JazzAdoptionReconcileCommand["previous"]
  loadReconcileJournal: () => Promise<JazzAdoptionReconcileJournal | undefined>
  saveReconcileJournal: (journal: JazzAdoptionReconcileJournal) => Promise<void>
  sendReconcile: (command: JazzAdoptionReconcileCommand) => Promise<{ receiptId: string; capturedSeq: number; replayed: boolean; snapshotHash: string }>
}

const stableJson = (value: unknown) => JSON.stringify(value)

/** Convert every captured harness entity into the lossless Dim0 wire snapshot. */
export function jazzAdoptionPayload(content: BoardContent, boardId: string, documents: AdoptionDocument[] = [], image?: JazzAdoptionCommand["image"]): JazzAdoptionCommand["entities"] {
  if(content.groups.length || content.frameOrder?.length) throw new Error("Group and frame order metadata require a separate transfer")
  const nodes = new Map(content.nodes.map(node => [String(node.id), node]))
  const entities: JazzAdoptionCommand["entities"] = []
  const docs = new Map(documents.map(doc => [doc.id,doc]))
  if(docs.size!==documents.length)throw new Error("Duplicate local document")
  for (const node of content.nodes) {
    const note = nodeToNote(node)
    const payload = { ...note, graphUid: boardId } as CanvasPayload
    const parent=note.parentId?nodes.get(note.parentId):undefined
    if(parent&&nodeToNote(parent).style.type==="sheet"){
      if(note.style.type!=="sheet")throw new Error("Unsupported nested page format")
      payload.sheetParentId=note.parentId
      delete payload.parentId
    }
    if (note.type === "document") {
      const doc=docs.get(String(note.id))
      if(!doc||note.parentId!=null||Object.hasOwn(payload,"sheetParentId")||note.style.type!=="rectangle"||
          note.label?.markdown!==doc.title||note.properties?.status?.value!=="completed")
        throw new Error("Document node and local text do not match")
      docs.delete(String(note.id))
    }
    const sidecarImage = node.type === "image" && image?.entityId === String(note.id)
    if ((node.type === "image" && !sidecarImage) || node.type === "icon" || (!sidecarImage && /(?:file:\/\/|blob:|asset:|data:image\/|\/patchboard-private\/api\/assets)/i.test(JSON.stringify(note.properties??{}))))
      throw new Error("Asset-backed nodes are not supported by Jazz board adoption yet")
    if(sidecarImage){
      if(note.parentId!=null||parent&&nodeToNote(parent).style.type==="sheet")throw new Error("Only a root image node can be adopted")
      const url=`/patchboard-private/api/assets?board_id=${boardId}&asset_id=${image.assetId}`
      const props=payload.properties as Record<string,unknown>|undefined
      const imageUrl=props?.imageUrl as {type?:unknown;image?:{url?:unknown}}|undefined
      if(imageUrl?.type!=="image"||typeof imageUrl.image?.url!=="string")throw new Error("Image node must include an image URL")
      payload.properties={...props,imageUrl:{...imageUrl,image:{...imageUrl.image,url}}}
    }else if(node.type==="image"){
      throw new Error("Image node is missing its captured sidecar")
    }
    entities.push({ kind: "node", payload:JSON.parse(JSON.stringify(payload)) as CanvasPayload })
  }
  if(image&&!entities.some(row=>row.kind==="node"&&row.payload.id===image.entityId))throw new Error("Local image has no matching canvas node")
  if(docs.size)throw new Error("Local document has no matching canvas node")
  for (const edge of content.edges) {
    const link = edgeToLink(edge, nodes)
    entities.push({ kind: "link", payload: JSON.parse(JSON.stringify({...link,graphUid:boardId})) as CanvasPayload })
  }
  if (entities.length !== content.nodes.length + content.edges.length)
    throw new Error("The canvas snapshot contains entities that could not be adopted")
  return entities
}

/** Adopt a frozen final capture while a caller-provided exclusive writer fence is held. */
export async function adoptCapturedJazzBoard(deps: JazzBoardAdoptionDependencies): Promise<JazzAdoptionOutcome> {
  if (!deps.hasExclusiveWriterFence()) return {
    status: "blocked", reason: "fence-unavailable",
    message: "Adoption requires a genuine exclusive local writer fence; board registry remains local.",
  }
  try {
    return await deps.withWriterFence(async () => {
      if(!deps.hasExclusiveWriterFence())return {status:"blocked",reason:"fence-unavailable",message:"Writer fence lost"} as const
      await deps.flushPersistence()
      let journal = await deps.loadJournal()
      if (!journal) {
        const finalCapture = await deps.capture()
        if (finalCapture.content.nodes.some(node => {const parent=(node.data as Partial<NoteNodeData>|undefined)?.parentId;return parent!=null&&!finalCapture.content.nodes.some(candidate=>String(candidate.id)===parent)}))
          throw new Error("This local snapshot contains a nested page whose parent is missing")
        const image=await serializeCapturedImage(finalCapture.content, deps.boardId)
        const command: JazzAdoptionCommand = Object.freeze({
          boardId: deps.boardId, actorId: deps.actorId, title: deps.title.trim(),
          requestId: deps.requestId(), capturedSeq: finalCapture.seq,
          entities: jazzAdoptionPayload(finalCapture.content, deps.boardId, [], image), ...(image?{image}:{}),
        })
        journal = { command, contentFingerprint: stableJson(finalCapture.content), state: "pending" }
        await deps.saveJournal(journal)
      }
      if(journal.command.boardId!==deps.boardId||journal.command.actorId!==deps.actorId)
        throw new Error("Adoption journal belongs to another account or board")
      const receipt = await deps.send(structuredClone(journal.command))
      if(receipt.adopted!==true||receipt.boardId!==journal.command.boardId||receipt.capturedSeq!==journal.command.capturedSeq||
        receipt.entityCount!==journal.command.entities.length)throw new Error("Adoption receipt does not match the frozen capture")
      if(!deps.hasExclusiveWriterFence())return {status:"blocked",reason:"fence-unavailable",message:"Writer fence lost"} as const
      await deps.flushPersistence()
      const latest = await deps.current()
      const expectedEntities=jazzAdoptionPayload(latest.content,deps.boardId,[],journal.command.image)
      if (latest.seq !== journal.command.capturedSeq ||
          stableJson(latest.content) !== journal.contentFingerprint ||
          stableJson(expectedEntities)!==stableJson(journal.command.entities)) {
        return { status: "blocked", reason: "newer-local-edits",
          message: "Local content changed after the confirmed capture. Keep this board local and reconcile before retrying." }
      }
      await deps.saveJournal({ ...journal, state: "confirmed" })
      await deps.confirmRegistryFlip(receipt)
      return { status: "adopted", receipt }
    })
  } catch (error) {
    return { status: "failed", error } as const
  }
}

/** Freeze the single supported local image as a verified transfer sidecar. */
export async function serializeCapturedImage(content:BoardContent,boardId:string):Promise<NonNullable<JazzAdoptionCommand["image"]>|undefined>{
  const images=content.nodes.filter(node=>node.type==="image")
  if(images.length===0)return undefined
  if(images.length!==1)throw new Error("Adoption supports at most one local image")
  const node=images[0]!,note=nodeToNote(node),url=note.properties?.imageUrl?.image?.url
  if(typeof url!=="string")throw new Error("Local image data is missing")
  const match=/^data:(image\/(?:png|jpeg));base64,([A-Za-z0-9+/]+={0,2})$/.exec(url)
  if(!match)throw new Error("Only canonical PNG or JPEG data URLs can be adopted")
  const mime=match[1] as "image/png"|"image/jpeg",base64=match[2]!
  if(base64.length>2*1024*1024)throw new Error("Local image exceeds adoption size limit")
  const binary=atob(base64),bytes=Uint8Array.from(binary,char=>char.charCodeAt(0))
  if(btoa(binary)!==base64||bytes.length===0||bytes.length>5*1024*1024)throw new Error("Local image bytes are invalid")
  const png=mime==="image/png"&&bytes.length>=8&&[137,80,78,71,13,10,26,10].every((value,index)=>bytes[index]===value)
  const jpeg=mime==="image/jpeg"&&bytes.length>=3&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255
  if(!png&&!jpeg)throw new Error("Local image signature does not match its MIME type")
  const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",bytes))
  const sha256=[...digest].map(value=>value.toString(16).padStart(2,"0")).join("")
  const assetId=await deterministicAssetId(boardId,sha256)
  return {entityId:String(note.id),mime,base64,sha256,assetId}
}

async function deterministicAssetId(boardId:string,sha256:string){
  const seed=`dim0.canvas-asset.v1:${boardId}:${sha256}`
  const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(seed)))
  const chars=[...digest.slice(0,16)].map(value=>value.toString(16).padStart(2,"0")).join("").split("")
  chars[12]="5";chars[16]=((parseInt(chars[16]!,16)&3)|8).toString(16)
  const raw=chars.join("");return `${raw.slice(0,8)}-${raw.slice(8,12)}-${raw.slice(12,16)}-${raw.slice(16,20)}-${raw.slice(20)}`
}

/** Journal and retry a frozen tail command without changing the board registry. */
export async function reconcileCapturedJazzBoardTail(deps: JazzBoardReconcileDependencies) {
  if (!deps.hasExclusiveWriterFence()) return { status: "blocked", reason: "fence-unavailable" } as const
  try {
    return await deps.withWriterFence(async () => {
      if (!deps.hasExclusiveWriterFence()) return { status: "blocked", reason: "fence-unavailable" } as const
      await deps.flushPersistence()
      let journal = await deps.loadReconcileJournal()
      if (!journal) {
        const capture = await deps.capture()
        if (capture.seq <= deps.previousCapturedSeq) throw new Error("Reconcile capture must advance beyond initial adoption")
        journal = { state: "pending", command: Object.freeze({ initial: structuredClone(deps.initial), previousCapturedSeq: deps.previousCapturedSeq, previous: structuredClone(deps.previous),
          capturedSeq: capture.seq, requestId: deps.requestId(), entities: jazzAdoptionPayload(capture.content, deps.boardId) }) }
        await deps.saveReconcileJournal(journal)
      }
      if(journal.command.initial.boardId!==deps.boardId||journal.command.initial.actorId!==deps.actorId||
         stableJson(journal.command.initial)!==stableJson(deps.initial)||journal.command.previousCapturedSeq!==deps.previousCapturedSeq)
        throw new Error("Reconcile journal scope changed")
      const receipt = await deps.sendReconcile(structuredClone(journal.command))
      if (receipt.capturedSeq !== journal.command.capturedSeq || !receipt.receiptId || !/^[a-f0-9]{64}$/.test(receipt.snapshotHash)) throw new Error("Reconcile receipt does not match the journaled capture")
      if (!deps.hasExclusiveWriterFence()) return { status: "blocked", reason: "fence-unavailable" } as const
      await deps.saveReconcileJournal({ ...journal, state: "confirmed" })
      return { status: "reconciled", receipt } as const
    })
  } catch (error) {
    return { status: "failed", error } as const
  }
}
