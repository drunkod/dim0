import type { AdoptionDocument } from "../persist/local/adoption-documents"
import {stableAdoptionTranscript,type AdoptionTranscriptCapture} from "../persist/local/adoption-transcript"
import type { BoardContent } from "@/features/board/model"
import type { NoteNodeData } from "../harness/convert/note-to-node"
type CanvasPayload=Record<string,unknown>
import { nodeToNote } from "../harness/convert/node-to-note"
import { edgeToLink } from "../harness/convert/edge-to-link"
import { folderNestedAdoptionTailIds,isFolderDocumentCapture,assertFrozenFolderDocumentCapture,folderDocumentTextTailIds,hasSheetSubpageCapture,sheetSubpageAdoptionTailIds,hasLinkedAdoptionCapture,linkedAdoptionWithFrozenImagesTailIds, isDirectFolderImageCapture, assertFrozenDirectFolderImageCapture } from "../../../../../integrations/patchboard/packages/jazz-schema/canvas-adoption-nested-tail"

export type JazzAdoptionCommand = {
  boardId: string
  actorId: string
  title: string
  requestId: string
  capturedSeq: number
  entities: Array<{ kind: "node" | "link"; payload: CanvasPayload }>
  documents?: AdoptionDocument[]
  transcript?:AdoptionTranscriptCapture
  image?: AdoptionImage
  images?: AdoptionImage[]
}

export type AdoptionImage = { entityId: string; mime: "image/png" | "image/jpeg"; base64: string; sha256: string; assetId: string }

/** Return the frozen image sidecars while rejecting ambiguous or invalid command shapes. */
export function adoptionCommandImages(command: Pick<JazzAdoptionCommand, "image" | "images">): readonly AdoptionImage[] {
  if (command.image !== undefined && command.images !== undefined) throw new Error("Adoption command cannot contain both image and images")
  if (command.images !== undefined && (command.images.length === 0 || command.images.length > 16)) throw new Error("Adoption image list must contain 1 to 16 images")
  return command.images ?? (command.image ? [command.image] : [])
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
  capture: () => Promise<{ content: BoardContent; seq: number; documents?: AdoptionDocument[]; transcript?:AdoptionTranscriptCapture }>
  current: () => Promise<{ content: BoardContent; seq: number; documents?: AdoptionDocument[]; transcript?:AdoptionTranscriptCapture }>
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
const canonical = (value: unknown): unknown => Array.isArray(value) ? value.map(canonical) :
  value !== null && typeof value === "object" ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => [key, canonical(child)])) : value
const stableCanonical = (value: unknown) => JSON.stringify(canonical(value))
const ordinaryRootNote = ({ kind, payload }: JazzAdoptionCommand["entities"][number]) => {
  const style = payload.style
  return kind === "node" && payload.type === "note" && payload.parentId == null && !Object.hasOwn(payload, "sheetParentId") &&
    !!style && typeof style === "object" && !Array.isArray(style) &&
    ["rectangle", "ellipse", "diamond", "text", "sticky", "note", "sheet"].includes(String((style as Record<string, unknown>).type)) &&
    !(Array.isArray((style as { groupIds?: unknown }).groupIds) && (style as { groupIds: unknown[] }).groupIds.length) &&
    !/(?:file:\/\/|blob:|asset:|data:image\/|\/patchboard-private\/api\/assets)/i.test(JSON.stringify(payload))
}
const withoutVersion = (payload: CanvasPayload): CanvasPayload => {
  const result = structuredClone(payload)
  delete result.version
  return result
}
const entityId = (row: { payload: CanvasPayload }) => String(row.payload.id)

/** Validate an asset-bearing tail against its frozen initial command and acknowledged baseline. */
export function validateProtectedAdoptionTail(
  initial: JazzAdoptionCommand,
  previous: Array<{ kind: "node" | "link"; version: number; payload: CanvasPayload }>,
  entities: JazzAdoptionCommand["entities"],
): void {
  const images = adoptionCommandImages(initial)
  if(hasLinkedAdoptionCapture([...initial.entities,...previous,...entities])){
    if(initial.documents!==undefined)throw new Error("Linked promotion cannot contain document sidecars")
    linkedAdoptionWithFrozenImagesTailIds(initial.entities,previous,entities,initial.boardId,images)
    return
  }
  if([...initial.entities,...previous,...entities].some(row=>Object.hasOwn(row.payload,"sheetParentId"))){
    if(initial.documents!==undefined||images.length)throw new Error("Sheet subpage promotion must be asset-free")
    sheetSubpageAdoptionTailIds(initial.entities,previous,entities,initial.boardId)
    return
  }
  if (images.length && initial.entities.some(row => row.payload.parentId != null)) {
    if (initial.image !== undefined || initial.documents !== undefined)
      throw new Error("Direct folder images require one or two distinct image sidecars and no documents")
    assertFrozenDirectFolderImageCapture(initial.entities, previous, entities, initial.boardId, images)
    return
  }
  if(isFolderDocumentCapture(initial.entities,initial.documents??[])){
    folderDocumentTextTailIds(initial.entities,previous,entities,initial.documents??[],images.length>0)
    return
  }
  if (initial.documents === undefined && images.length === 0) {
    // Match server admission for hierarchical asset-free tails. Root-only
    // creation/reconciliation keeps the existing behavior. A valid empty
    // folder has no writable child IDs; a sequence-only tail retains its row.
    if ([...initial.entities,...previous,...entities].some(row=>!ordinaryRootNote(row)))
      folderNestedAdoptionTailIds(initial.entities,previous,entities,true)
    return
  }

  const initialById = new Map(initial.entities.map(row => [entityId(row), row]))
  const previousById = new Map(previous.map(row => [entityId(row), row]))
  const desiredById = new Map(entities.map(row => [entityId(row), row]))
  if (initialById.size !== initial.entities.length || previousById.size !== previous.length || desiredById.size !== entities.length)
    throw new Error("Asset-bearing adoption tail contains duplicate entity IDs")

  const protectedDocuments = new Set((initial.documents ?? []).map(document => document.id))
  const protectedImages = new Set(images.map(image => image.entityId))
  const protectedIds = new Set([...protectedDocuments, ...protectedImages])
  if (protectedIds.size !== protectedDocuments.size + protectedImages.size)
    throw new Error("Asset-bearing adoption command reuses a protected entity ID")

  for (const id of protectedIds) {
    const frozen = initialById.get(id)
    const prior = previousById.get(id)
    const desired = desiredById.get(id)
    if (!frozen || !prior || !desired || frozen.kind !== prior.kind || frozen.kind !== desired.kind || prior.version !== 1 ||
      stableCanonical(withoutVersion(frozen.payload)) !== stableCanonical(withoutVersion(prior.payload)) ||
      stableCanonical(withoutVersion(frozen.payload)) !== stableCanonical(withoutVersion(desired.payload)))
      throw new Error("Protected adoption assets changed after the initial capture")
  }

  if(initialById.size!==previousById.size||initialById.size!==desiredById.size)
    throw new Error("Asset-bearing adoption tail cannot add or delete entities")
  let changedBodies = 0
  for (const [id,start] of initialById) {
    const prior=previousById.get(id),desired=desiredById.get(id)
    if(!prior||!desired||prior.payload.version!==prior.version||!Number.isSafeInteger(prior.version)||prior.version<1)
      throw new Error("Invalid asset-bearing adoption baseline")
    if(protectedIds.has(id))continue
    if(!ordinaryRootNote(start)||!ordinaryRootNote(prior)||!ordinaryRootNote(desired)||start.kind!==prior.kind||prior.kind!==desired.kind)
      throw new Error("Asset-bearing adoption tail changed ordinary entity scope")
    const body = (payload: CanvasPayload) => {
      const content = payload.content
      return content !== null && typeof content === "object" && !Array.isArray(content) ? (content as Record<string, unknown>).markdown : undefined
    }
    const stripBody = (payload: CanvasPayload) => {
      const result = withoutVersion(payload)
      const content = result.content
      if (content !== null && typeof content === "object" && !Array.isArray(content)) {
        const copy = { ...(content as Record<string, unknown>) }
        delete copy.markdown
        if (Object.keys(copy).length) result.content = copy
        else delete result.content
      }
      return result
    }
    if (stableCanonical(stripBody(start.payload)) !== stableCanonical(stripBody(prior.payload)) ||
      stableCanonical(stripBody(prior.payload)) !== stableCanonical(stripBody(desired.payload)))
      throw new Error("Asset-bearing adoption tails may change only ordinary note markdown")
    if (stableCanonical(withoutVersion(prior.payload)) !== stableCanonical(withoutVersion(desired.payload))) {
      changedBodies++
      const next = body(desired.payload)
      if (typeof next !== "string" || next===body(prior.payload) || next.length > 16000 || /(?:file:\/\/|blob:|asset:|data:image\/|\/patchboard-private\/api\/assets)/i.test(next))
        throw new Error("Ordinary note markdown is not eligible for asset-bearing adoption tails")
    }
  }
  if (changedBodies > 2) throw new Error("Asset-bearing adoption tails may change at most two ordinary note bodies")
}

/** Convert every captured harness entity into the lossless Dim0 wire snapshot. */
export function jazzAdoptionPayload(content: BoardContent, boardId: string, documents: AdoptionDocument[] = [], images: readonly AdoptionImage[] = []): JazzAdoptionCommand["entities"] {
  if(content.groups.length || content.frameOrder?.length) throw new Error("Group and frame order metadata require a separate transfer")
  if(images.length>16)throw new Error("Adoption supports at most 16 local images")
  const imageById=new Map(images.map(image=>[image.entityId,image]))
  if(imageById.size!==images.length)throw new Error("Duplicate local image sidecar")
  const nodes = new Map(content.nodes.map(node => [String(node.id), node]))
  const entities: JazzAdoptionCommand["entities"] = []
  // Select from the raw canvas first: the Text sibling can precede both
  // images, and conversion overwrites graphUid and drops local-only fields.
  const unlinkedFolderImage = !content.edges.length && content.nodes.some(node =>
    node.type === "image" && (node.data as Partial<NoteNodeData> | undefined)?.parentId != null)
  const docs = new Map(documents.map(doc => [doc.id,doc]))
  if(docs.size!==documents.length)throw new Error("Duplicate local document")
  for (const node of content.nodes) {
    const note = nodeToNote(node)
    if (unlinkedFolderImage) {
      if (note.graphUid !== "" && note.graphUid !== boardId)
        throw new Error("The folder and all its children must belong to this board")
      if (Object.hasOwn(node.data ?? {}, "sheetParentId"))
        throw new Error("Folder image sync cannot include Sheet children")
      if (node.type !== note.style.type || !["folder", "image", "text"].includes(node.type))
        throw new Error("Folder image sync supports only direct images and one optional plain Text note")
      // Flat local fields are not serialized by nodeToNote for Text. Do
      // not mistake a dropped media source or link for an asset-free note.
      if (node.type === "text" && (node.data?.src || node.data?.url || Object.keys(node.data?.props ?? {}).length ||
        Object.hasOwn(node.data ?? {}, "ink") || (node.data as Partial<NoteNodeData> | undefined)?.properties?.inkData != null))
        throw new Error("The Text note must be plain, without links, media or custom fields")
    }
    const payload = { ...note, graphUid: boardId } as CanvasPayload
    const parent=note.parentId?nodes.get(note.parentId):undefined
    if(parent&&nodeToNote(parent).style.type==="sheet"){
      if(note.style.type!=="sheet")throw new Error("Unsupported nested page format")
      payload.sheetParentId=note.parentId
      delete payload.parentId
    }
    if (note.type === "document") {
      const doc=docs.get(String(note.id))
      if(!doc||(note.parentId!=null&&(!parent||nodeToNote(parent).style.type!=="folder"))||Object.hasOwn(payload,"sheetParentId")||note.style.type!=="rectangle"||
          note.label?.markdown!==doc.title||note.properties?.status?.value!=="completed")
        throw new Error("Document node and local text do not match")
      docs.delete(String(note.id))
    }
    const sidecar=imageById.get(String(note.id))
    const sidecarImage = node.type === "image" && !!sidecar
    if ((node.type === "image" && !sidecarImage) || node.type === "icon" || (!sidecarImage && /(?:file:\/\/|blob:|asset:|data:image\/|\/patchboard-private\/api\/assets)/i.test(JSON.stringify(note.properties??{}))))
      throw new Error("Asset-backed nodes are not supported by Jazz board adoption yet")
    if(sidecarImage){
      if (note.type !== "note" || note.style.type !== "image" || note.style.groupIds?.length ||
        (note.parentId != null && (!parent || nodeToNote(parent).style.type !== "folder")) || Object.hasOwn(payload, "sheetParentId"))
        throw new Error("Images must be at root or in an existing folder")
      const originalUrl=note.properties?.imageUrl?.image?.url
      if(originalUrl!==`data:${sidecar.mime};base64,${sidecar.base64}`)throw new Error("Image node and captured sidecar do not match")
      const url=`/patchboard-private/api/assets?board_id=${boardId}&asset_id=${sidecar.assetId}`
      const props=payload.properties as Record<string,unknown>|undefined
      const imageUrl=props?.imageUrl as {type?:unknown;image?:{url?:unknown}}|undefined
      if(imageUrl?.type!=="image"||typeof imageUrl.image?.url!=="string")throw new Error("Image node must include an image URL")
      payload.properties={...props,imageUrl:{...imageUrl,image:{...imageUrl.image,url}}}
      imageById.delete(String(note.id))
    }else if(node.type==="image"){
      throw new Error("Image node is missing its captured sidecar")
    }
    entities.push({ kind: "node", payload:JSON.parse(JSON.stringify(payload)) as CanvasPayload })
  }
  if(imageById.size)throw new Error("Local image has no matching canvas node")
  if(docs.size)throw new Error("Local document has no matching canvas node")
  for (const edge of content.edges) {
    const link = edgeToLink(edge, nodes)
    // Fresh editor edges already carry a persisted creation stamp. Older
    // un-stamped local edges must not acquire a different timestamp on
    // every capture. Omit only the converter's generated fallback here.
    const payload={...link,graphUid:boardId}
    if(!(edge.data as {createdAt?:string}|undefined)?.createdAt)Reflect.deleteProperty(payload,"createdAt")
    if(payload.parentId===null)Reflect.deleteProperty(payload,"parentId")
    entities.push({ kind: "link", payload: JSON.parse(JSON.stringify(payload)) as CanvasPayload })
  }
  if (entities.length !== content.nodes.length + content.edges.length)
    throw new Error("The canvas snapshot contains entities that could not be adopted")
  if (unlinkedFolderImage && (documents.length || !isDirectFolderImageCapture(entities, boardId, images)))
    throw new Error("Without links, sync supports one root folder with one or two distinct PNG or JPEG images and at most one asset-free Text note, all direct children")
  if(isFolderDocumentCapture(entities,documents))
    assertFrozenFolderDocumentCapture(entities,entities.map(row=>({...row,version:1,payload:{...row.payload,version:1}})),entities,documents,images.length>0)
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
        const images=await serializeCapturedImages(finalCapture.content, deps.boardId)
        const documents=finalCapture.documents??[]
        const entities=jazzAdoptionPayload(finalCapture.content, deps.boardId, documents, images)
        if(hasLinkedAdoptionCapture(entities)){
          if(documents.length)throw new Error("Linked promotion cannot contain document sidecars")
          linkedAdoptionWithFrozenImagesTailIds(entities,entities.map(row=>({...row,version:1,payload:{...row.payload,version:1}})),entities,deps.boardId,images)
        }else if(hasSheetSubpageCapture(entities)){
          if(documents.length||images.length)throw new Error("Sheet subpage promotion must be asset-free")
          sheetSubpageAdoptionTailIds(entities,entities.map(row=>({...row,version:1,payload:{...row.payload,version:1}})),entities,deps.boardId)
        }
        assertAdoptionSnapshotSize(entities,documents,images,false,finalCapture.transcript)
        const command: JazzAdoptionCommand = Object.freeze({
          boardId: deps.boardId, actorId: deps.actorId, title: deps.title.trim(),
          requestId: deps.requestId(), capturedSeq: finalCapture.seq,
          entities, ...(documents.length?{documents}:{}), ...(images.length?{images}:{}),...(finalCapture.transcript?{transcript:finalCapture.transcript}:{}),
        })
        journal = { command, contentFingerprint: stableJson(finalCapture.content), state: "pending" }
        await deps.saveJournal(journal)
      }
      adoptionCommandImages(journal.command)
      if(journal.command.image!==undefined&&journal.command.documents!==undefined)
        throw new Error("Legacy image adoption commands cannot contain documents")
      if(journal.command.boardId!==deps.boardId||journal.command.actorId!==deps.actorId)
        throw new Error("Adoption journal belongs to another account or board")
      const receipt = await deps.send(structuredClone(journal.command))
      if(receipt.adopted!==true||receipt.boardId!==journal.command.boardId||receipt.capturedSeq!==journal.command.capturedSeq||
        receipt.entityCount!==journal.command.entities.length)throw new Error("Adoption receipt does not match the frozen capture")
      if(!deps.hasExclusiveWriterFence())return {status:"blocked",reason:"fence-unavailable",message:"Writer fence lost"} as const
      await deps.flushPersistence()
      const latest = await deps.current()
      const changed = {status:"blocked",reason:"newer-local-edits",message:"Local content changed after the confirmed capture. Keep this board local and reconcile before retrying."} as const
      if(latest.seq!==journal.command.capturedSeq||stableJson(latest.content)!==journal.contentFingerprint)return changed
      if(stableJson(latest.documents??[])!==stableJson(journal.command.documents??[])||
        stableAdoptionTranscript(latest.transcript)!==stableAdoptionTranscript(journal.command.transcript))return changed
      const expectedImages=await serializeCapturedImages(latest.content,deps.boardId)
      const storedImages=adoptionCommandImages(journal.command)
      if(stableJson(expectedImages)!==stableJson(storedImages))return changed
      const expectedEntities=jazzAdoptionPayload(latest.content,deps.boardId,latest.documents??[],expectedImages)
      if(stableJson(expectedEntities)!==stableJson(journal.command.entities))return changed
      await deps.saveJournal({ ...journal, state: "confirmed" })
      await deps.confirmRegistryFlip(receipt)
      return { status: "adopted", receipt }
    })
  } catch (error) {
    return { status: "failed", error } as const
  }
}

/** Freeze captured local images as verified, deterministically ordered sidecars. */
export async function serializeCapturedImages(content:BoardContent,boardId:string):Promise<AdoptionImage[]>{
  const nodes=content.nodes.filter(node=>node.type==="image").slice().sort((a,b)=>String(a.id)<String(b.id)?-1:String(a.id)>String(b.id)?1:0)
  if(nodes.length>16)throw new Error("Adoption supports at most 16 local images")
  const ids=new Set(nodes.map(node=>String(node.id)))
  if(ids.size!==nodes.length)throw new Error("Duplicate local image ID")
  const pending=nodes.map(node=>{
    const note=nodeToNote(node),url=note.properties?.imageUrl?.image?.url
    if(typeof url!=="string")throw new Error("Local image data is missing")
    const match=/^data:(image\/(?:png|jpeg));base64,([A-Za-z0-9+/]+={0,2})$/.exec(url)
    if(!match)throw new Error("Only canonical PNG or JPEG data URLs can be adopted")
    return {entityId:String(note.id),mime:match[1] as AdoptionImage["mime"],base64:match[2]!}
  })
  if(pending.reduce((total,image)=>total+image.base64.length,0)>2*1024*1024)throw new Error("Local images exceed adoption size limit")
  const result:AdoptionImage[]=[]
  for(const image of pending){
    const {entityId,mime,base64}=image
    const binary=atob(base64),bytes=Uint8Array.from(binary,char=>char.charCodeAt(0))
    if(btoa(binary)!==base64||bytes.length===0||bytes.length>5*1024*1024)throw new Error("Local image bytes are invalid")
    const png=mime==="image/png"&&bytes.length>=8&&[137,80,78,71,13,10,26,10].every((value,index)=>bytes[index]===value)
    const jpeg=mime==="image/jpeg"&&bytes.length>=3&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255
    if(!png&&!jpeg)throw new Error("Local image signature does not match its MIME type")
    const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",bytes))
    const sha256=[...digest].map(value=>value.toString(16).padStart(2,"0")).join("")
    const assetId=await deterministicAssetId(boardId,sha256)
    result.push({entityId,mime,base64,sha256,assetId})
  }
  return result
}

/** Enforce the exact serialized snapshot limit before persisting a command. */
export function assertAdoptionSnapshotSize(entities:JazzAdoptionCommand["entities"],documents:AdoptionDocument[]=[],images:readonly AdoptionImage[]=[],legacyImage=false,transcript?:AdoptionTranscriptCapture){
  if(legacyImage&&(images.length!==1||documents.length>0))throw new Error("Invalid legacy image capture")
  const shape=legacyImage?{entities,image:images[0]}:
    images.length&&documents.length?{entities,documents,images}:
    images.length?{entities,images}:
    documents.length?{entities,documents}:entities
  const full=transcript?{...(Array.isArray(shape)?{entities}:shape),transcript}:shape
  if(entities.length>500||new TextEncoder().encode(JSON.stringify(full)).byteLength>2*1024*1024)
    throw new Error("This board exceeds the supported sync size. Your board is still local.")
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
        const images = await serializeCapturedImages(capture.content, deps.boardId)
        const documents = capture.documents ?? []
        const sortedDocuments = documents.slice().sort((a, b) => a.id.localeCompare(b.id))
        if (stableCanonical(sortedDocuments) !== stableCanonical((deps.initial.documents ?? []).slice().sort((a, b) => a.id.localeCompare(b.id))) ||
          stableCanonical(images) !== stableCanonical(adoptionCommandImages(deps.initial))||
          stableAdoptionTranscript(capture.transcript)!==stableAdoptionTranscript(deps.initial.transcript))
          throw new Error("Asset-bearing adoption sidecars changed after the initial capture")
        const entities = jazzAdoptionPayload(capture.content, deps.boardId, documents, images)
        assertAdoptionSnapshotSize(entities, documents, images, deps.initial.image !== undefined,capture.transcript)
        validateProtectedAdoptionTail(deps.initial, deps.previous, entities)
        journal = { state: "pending", command: Object.freeze({ initial: structuredClone(deps.initial), previousCapturedSeq: deps.previousCapturedSeq, previous: structuredClone(deps.previous),
          capturedSeq: capture.seq, requestId: deps.requestId(), entities }) }
        await deps.saveReconcileJournal(journal)
      }
      if(journal.command.initial.boardId!==deps.boardId||journal.command.initial.actorId!==deps.actorId||
         stableJson(journal.command.initial)!==stableJson(deps.initial)||journal.command.previousCapturedSeq!==deps.previousCapturedSeq||
         stableCanonical(journal.command.previous)!==stableCanonical(deps.previous)||journal.command.capturedSeq<=journal.command.previousCapturedSeq)
        throw new Error("Reconcile journal scope changed")
      validateProtectedAdoptionTail(journal.command.initial, journal.command.previous, journal.command.entities)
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
