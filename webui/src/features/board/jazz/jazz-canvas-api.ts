import {z} from "zod"
import type {writeArtifactInput,connectorAnchorsInput,createCodeSandboxInput} from "@/features/agent/jazz/artifact-tool-schemas"
/**
 * Dim0 <-> Patchboard bridge. This is an authenticated HTTP transport over a
 * Jazz-backed domain service, never a second business-data store.
 *
 * Mounted by the opt-in CanvasStore Jazz hook; REST writes are guarded by
 * optimistic versions, while Jazz live-query snapshots arrive via SSE.
 */
export type JazzCanvasRecord = {
  id: string
  boardId: string
  kind: "node" | "link"
  payload: Record<string, unknown>
  version: number
  updatedBy: string
}

export type JazzCanvasSnapshot = {
  board_id: string
  role?: "owner" | "member" | "viewer"
  entities: JazzCanvasRecord[]
  visibility?: "private"|"public"
  visibility_version?:number
  title?:string
  public_read?:boolean
  generation?: { active: boolean; revision: number }
}

export type SheetSubtreeCommand = {
  root_id: string
  entities: { entity_id: string; expected_version: number }[]
  request_id: string
}

export type SheetSubtreeReceipt = {
  receiptId: string
  entities: { id: string; version: number; updatedBy: string; deleted: true }[]
  replayed: boolean
}

/** Filters supported by the shared canvas page reader; board scope is bound separately. */
export const jazzCanvasPageQuery = z.object({
  offset: z.number().int().nonnegative().safe().optional(),
  limit: z.number().int().min(1).max(500).optional(),
  parent_id: z.union([z.string().regex(/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i), z.null()]).optional(),
  kind: z.enum(["node", "link"]).optional(),
  node_type: z.string().regex(/^[a-z][a-z0-9_-]{0,63}$/).optional(),
  projection: z.enum(["full", "metadata"]).optional(),
  cursor: z.string().regex(/^[A-Za-z0-9_.-]{1,160}$/).nullable().optional(),
}).strict()
export type JazzCanvasPageQuery = z.infer<typeof jazzCanvasPageQuery>

export type JazzCanvasMetadata = {
  id: string; boardId: string; kind: "node" | "link"; version: number; updatedBy: string
  parent_id: string | null; sheet_parent_id: string | null; node_type: string | null; title: string | null
}
export type JazzCanvasEntityPage =
  | { board_id: string; entities: JazzCanvasRecord[]; next_offset: number | null }
  | { board_id: string; entities: (JazzCanvasRecord | JazzCanvasMetadata)[]; next_offset: null;
      projection: "full" | "metadata"; next_cursor: string | null; has_more: boolean; truncated: boolean }

export class JazzCanvasApiError extends Error {
  readonly status: number
  readonly operation: string

  readonly code?: string

  constructor(status: number, operation: string, code?: string, detail?:string) {
    super(detail ? code+": "+detail : code ?? `Jazz ${operation} failed with HTTP ${status}`)
    this.code = code
    this.name = "JazzCanvasApiError"
    this.status = status
    this.operation = operation
  }
}

/** Network rejection at the board snapshot fetch boundary, not an HTTP or decode failure. */
export class JazzCanvasReadNetworkError extends Error {
  constructor(cause: TypeError) {
    super(cause.message, { cause })
    this.name = "JazzCanvasReadNetworkError"
  }
}

const API_ROOT = "/patchboard-private/api/canvas"

/** All requests use the same-origin Better Auth session and no-store caching. */
async function jsonRequest<T>(
  operation: string,
  path: string,
  request?: { method: "POST"; data: Record<string, unknown> },
  expectedAccountId?:string,
): Promise<T> {
  const response = await fetch(API_ROOT + path, {
    ...(request ? {
      method: request.method,
      body: JSON.stringify(request.data),
    } : { method: "GET" }),
    headers:{...(request?{"Content-Type":"application/json"}:{}),...(expectedAccountId?{"X-Expected-Account-Id":expectedAccountId}:{})},
    credentials: "include",
    cache: "no-store",
  }).catch((error: unknown) => {
    if (operation === "load" && !request && error instanceof TypeError) {
      throw new JazzCanvasReadNetworkError(error)
    }
    throw error
  })
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { error?: string; detail?:string } | null
    const code = body?.error
    const fieldPatch=request?.data.field_patch
    const widgetCommand=(operation==="write note"&&request?.data.note_type==="widget")||
      (operation==="patch"&&fieldPatch!==null&&typeof fieldPatch==="object"&&Object.hasOwn(fieldPatch,"widget_source"))
    if (widgetCommand || (path === "/create-code-sandbox" && operation === "create Code Sandbox")) {
      const mapped = code === "Canvas access denied" && response.status === 403 ? "BOARD_ACCESS_DENIED"
        : (code === "Invalid canvas payload" || code === "Invalid input") && response.status === 400 ? "INVALID_ENTITY"
        : code === "Canvas version conflict" && response.status === 409 ? "VERSION_CONFLICT"
        : code === "Request ID conflict" && response.status === 409 ? "REQUEST_ID_CONFLICT"
        : code === "Commit outcome unknown" && response.status === 503 ? "COMMIT_OUTCOME_UNKNOWN: retry same request_id"
        : undefined
      if (mapped) throw new JazzCanvasApiError(response.status, operation, mapped)
    }
    if (path === "/move" && operation === "move entities" && response.status === 409 && code === "VERSION_CONFLICT")
      throw new JazzCanvasApiError(response.status, operation, code)
    if (operation === "first Page create" && path === "/community-page/first-create" &&
        ((response.status === 400 && code === "INVALID_PAGE_CONFIGURATION") ||
         (response.status === 409 && code === "PAGE_CREATE_CONFLICT") ||
         (response.status === 404 && code === "PAGE_UNAVAILABLE")))
      throw new JazzCanvasApiError(response.status, operation, code)
    if (code === "NOTE_REVISION_NOT_FOUND" || code === "DOCUMENT_LIMIT_REACHED" || code === "APPLET_LIMIT_REACHED" || code === "MINI_APP_LIMIT_REACHED" || code === "CODE_SANDBOX_LIMIT_REACHED") throw new JazzCanvasApiError(response.status, operation, code)
    if(code==="APPLET_SOURCE_INVALID"||code==="MINI_APP_SOURCE_INVALID"||(code==="WIDGET_SOURCE_INVALID"&&response.status===400))throw new JazzCanvasApiError(response.status,operation,code,typeof body?.detail==="string"?body.detail.slice(0,600):undefined)
    // A standalone Sheet recovery requires proof of a canonical version
    // rejection, not just HTTP 409 (request-ID conflicts and local parent
    // checks must remain distinguishable).
    if(response.status===409&&operation==="patch"&&(code==="Canvas version conflict"||code==="SHEET_ANCESTRY_CHANGED"))
      throw new JazzCanvasApiError(response.status,operation,code)
    // Surface only documented domain errors, never arbitrary server content.
    throw new JazzCanvasApiError(response.status, operation,
      code && ["USE_MOVE_CANVAS_ENTITIES", "FOLDER_NOT_EMPTY", "FOLDER_TYPE_IMMUTABLE", "ENTITY_HAS_LINKS", "DIAGRAM_REQUEST_CANCELED"].includes(code) ? code : undefined)
  }
  return response.json() as Promise<T>
}

/** Fetch a complete Jazz snapshot for the current authenticated board. */
export function loadJazzCanvas(boardId: string,expectedAccountId?:string): Promise<JazzCanvasSnapshot> {
  return jsonRequest("load", "?board_id=" + encodeURIComponent(boardId),undefined,expectedAccountId)
}

/** Page assistant reads through the same bounded service as external MCP. */
export function listJazzCanvasEntityPage(boardId: string, input: JazzCanvasPageQuery = {}) {
  const scoped = [input.parent_id, input.kind, input.node_type, input.projection, input.cursor]
    .some(value => value !== undefined)
  const params = new URLSearchParams({ board_id: boardId })
  if (scoped) {
    for (const key of ["parent_id", "kind", "node_type", "projection", "cursor", "offset", "limit"] as const) {
      const value = input[key]
      if (value !== undefined) params.set(key, value === null ? "null" : String(value))
    }
  } else {
    params.set("offset", String(input.offset ?? 0))
    params.set("limit", String(input.limit ?? 100))
  }
  return jsonRequest<JazzCanvasEntityPage>("list entities", "/page?" + params)
}

/** Receive the authenticated Jazz live-query snapshots over a same-origin SSE bridge.
 * EventSource reconnects automatically; snapshots include deletions, not just upserts.
 */
export function subscribeJazzCanvas(
  boardId: string,
  onSnapshot: (snapshot: JazzCanvasSnapshot) => void,
  onError?: (error: Error) => void,
): () => void {
  const source = new EventSource(
    API_ROOT + "/stream?board_id=" + encodeURIComponent(boardId),
    { withCredentials: true },
  )
  source.addEventListener("snapshot", (event) => {
    try {
      const snapshot = JSON.parse((event as MessageEvent<string>).data) as JazzCanvasSnapshot
      if (snapshot.board_id !== boardId) throw new Error("Jazz stream board mismatch")
      splitJazzCanvasEntities(snapshot)
      onSnapshot(snapshot)
    } catch (error) {
      onError?.(error instanceof Error ? error : new Error("Invalid Jazz stream data"))
    }
  })
  source.addEventListener("error", () => {
    onError?.(new Error("Jazz live stream disconnected; reconnect pending"))
  })
  return () => source.close()
}

/** Create a Dim0 node or link in Jazz, retaining its original ID and payload. */
export function createJazzCanvasEntity(
  boardId: string,
  kind: JazzCanvasRecord["kind"],
  payload: JazzCanvasRecord["payload"],
  expectedAccountId?: string,
): Promise<JazzCanvasRecord> {
  return jsonRequest("create", "/create", {
    method: "POST",
    data: { board_id: boardId, kind, payload },
  }, expectedAccountId)
}

/** CAS update: prevent concurrent agents from silently overwriting human edits. */
export function updateJazzCanvasEntity(
  boardId: string,
  id: string,
  expectedVersion: number,
  payload: JazzCanvasRecord["payload"],
): Promise<JazzCanvasRecord> {
  return jsonRequest("update", "/update", {
    method: "POST",
    data: { board_id: boardId, entity_id: id, expected_version: expectedVersion, payload },
  })
}

/** Delete only if the caller still has the current Jazz entity revision. */
export function deleteJazzCanvasEntity(
  boardId: string,
  id: string,
  expectedVersion: number,
  incidentLink?:{entity_id:string;expected_version:number},
  incidentLinks?:{entity_id:string;expected_version:number}[],
): Promise<{ id: string; deleted: true }> {
  return jsonRequest("delete", "/delete", {
    method: "POST",
    data: { board_id: boardId, entity_id: id, expected_version: expectedVersion,...(incidentLink?{incident_link:incidentLink}:{}),...(incidentLinks?{incident_links:incidentLinks}:{}) },
  })
}

/** Permanently delete one approved Sheet subtree as a single server command. */
export function deleteJazzSheetSubtree(boardId: string, input: SheetSubtreeCommand): Promise<SheetSubtreeReceipt> {
  return jsonRequest("delete Sheet subtree", "/delete-sheet-subtree", {
    method: "POST", data: { board_id: boardId, ...input },
  })
}

/** Build Dim0's canonical note/link lists without dropping mini-app properties. */
export function splitJazzCanvasEntities(snapshot: JazzCanvasSnapshot): {
  notes: Record<string, unknown>[]
  links: Record<string, unknown>[]
} {
  const notes: Record<string, unknown>[] = []
  const links: Record<string, unknown>[] = []
  for (const entity of snapshot.entities) {
    if (entity.boardId !== snapshot.board_id || entity.payload.graphUid !== snapshot.board_id ||
        entity.payload.id !== entity.id) throw new Error("Jazz canvas scope mismatch")
    if (entity.kind === "link") {
      if (entity.payload.type !== "link") throw new Error("Invalid Jazz link")
      links.push(entity.payload)
    } else {
      if (entity.payload.type !== "note" && entity.payload.type !== "document") {
        throw new Error("Invalid Jazz node")
      }
      notes.push(entity.payload)
    }
  }
  return { notes, links }
}


/** Read the same committed record as the external get_canvas_entity tool. */
export function getJazzCanvasEntity(boardId: string, id: string,expectedAccountId?:string): Promise<JazzCanvasRecord | null> {
  const query = new URLSearchParams({ board_id: boardId, entity_id: id })
  return jsonRequest("get", "/entity?" + query,undefined,expectedAccountId)
}


export type JazzCanvasPatchReceipt = JazzCanvasRecord & {
  receiptId: string
  eventId: string
  previousVersion: number
  replayed: boolean
}


export const jazzSheetPatchAncestrySchema=z.array(z.object({id:z.string().regex(/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i),
  version:z.number().int().min(1).max(Number.MAX_SAFE_INTEGER-1)}).strict()).length(2)
export type JazzSheetPatchAncestry=readonly {readonly id:string;readonly version:number}[]

/** Edit title, body, or both ordinary-note fields with one version and receipt. */
export function patchJazzCanvasMarkdown(boardId: string, id: string, version: number, requestId: string,
  patch: { label_markdown: string } | { content_markdown: string } | { label_markdown: string; content_markdown: string } | { applet_source:string } | { mini_app_source:string } | { widget_source:string }, expectedAccountId?:string,sheetAncestry?:JazzSheetPatchAncestry): Promise<JazzCanvasPatchReceipt> {
  return jsonRequest("patch", "/patch", { method: "POST", data: {
    board_id: boardId, entity_id: id, expected_version: version,
    request_id: requestId, field_patch: patch,
    ...(sheetAncestry===undefined?{}:{sheet_ancestry:sheetAncestry.map(a=>({id:a.id,version:a.version}))}),
  } },expectedAccountId)
}

/** Board-only schedule command. The service validates note and configuration versions together. */
export function patchJazzScheduleSupplement(input: {
  board_id: string; entity_id: string; expected_version: number; request_id: string
  config_id: string; expected_config_version: number
  field_patch: { schedule_optional_description: string | null; content_markdown?: string }
}, expectedAccountId: string): Promise<JazzCanvasPatchReceipt> {
  return jsonRequest("schedule event", "/community-schedule-event", { method: "POST", data: input }, expectedAccountId)
}

/** Restore the latest saved note revision through the shared server command. */
export function restoreJazzLatestNoteRevision(boardId: string, id: string, version: number,
  requestId: string): Promise<{entity: JazzCanvasRecord; replayed: boolean}> {
  return jsonRequest("restore note revision", "/restore-latest", { method: "POST", data: {
    board_id: boardId, entity_id: id, expected_version: version, request_id: requestId,
  } })
}


export function searchJazzCanvasNotes(boardId: string, query: string, offset?: number) {
  return jsonRequest("search", "/search", { method: "POST", data: { board_id: boardId, query, offset } })
}


/** A server-confirmed, currently scoped Board first-create capability.
 * It must come from the ordinary authenticated Board owner/dispatcher, never
 * from local storage, a feature flag, a Page projection, or a guessed URL.
 * This value is an admission precondition, not an authorization credential.
 */
export type JazzBoardPageFirstCreateCapability = Readonly<{
  enabled: true
  boardId: string
  accountId: string
  layerId: string | null
}>

export type JazzBoardPageFirstCreateCommand = Readonly<{
  layer_id: string | null
  markdown: string
  request_id: string
}>

export type JazzBoardPageFirstCreateReceipt = Readonly<{
  kind: "historical_commit"
  receiptId: string
  pageId: string
  bornLifetimeId: string
  replayed: boolean
}>

export type JazzBoardPageFirstCreateResult =
  | { kind: "committed"; receipt: JazzBoardPageFirstCreateReceipt }
  | { kind: "outcome_unknown"; readBeforeRetry: true }
  | { kind: "conflict" | "invalid" | "unavailable" }

const boardPageFirstCreateId = /^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i
const boardPageFirstCreateUuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i
const boardPageFirstCreateAccountId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/
const boardPageFirstCreateRequestId = /^[A-Za-z0-9_-]{1,128}$/
const boardPageFirstCreatePath = "/community-page/first-create"

function boardPageFirstCreateReceipt(value: unknown): JazzBoardPageFirstCreateReceipt | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null
  const result = value as Record<string, unknown>
  if (result.kind !== "historical_commit" ||
      typeof result.receiptId !== "string" || !result.receiptId ||
      typeof result.pageId !== "string" || !boardPageFirstCreateId.test(result.pageId) ||
      typeof result.bornLifetimeId !== "string" || !boardPageFirstCreateUuid.test(result.bornLifetimeId) ||
      typeof result.replayed !== "boolean") return null
  return {
    kind: "historical_commit",
    receiptId: result.receiptId,
    pageId: result.pageId,
    bornLifetimeId: result.bornLifetimeId,
    replayed: result.replayed,
  }
}

/** Opt-in Board first-create wire helper; no route discovery or activation.
 * A caller must first obtain capability from the ordinary authenticated Board
 * service for the exact account/Board/layer, then recheck its live scope before invoking.
 * The expected account must already be the canonical lowercase UUID from the
 * verified identity; do not normalize an incompatible identity here.
 * A dispatched request is NEVER followed by a legacy note write or an
 * automatic retry, including network rejection or an unrecognised response.
 */
export async function createJazzBoardPageFirst(
  boardId: string,
  input: JazzBoardPageFirstCreateCommand,
  expectedAccountId: string,
  capability: JazzBoardPageFirstCreateCapability | null | undefined,
): Promise<JazzBoardPageFirstCreateResult> {
  if (!capability || capability.enabled !== true ||
      capability.boardId !== boardId || capability.accountId !== expectedAccountId ||
      capability.layerId !== input.layer_id || !boardPageFirstCreateAccountId.test(expectedAccountId))
    return { kind: "unavailable" }

  if (!boardPageFirstCreateUuid.test(boardId) ||
      (input.layer_id !== null && !boardPageFirstCreateId.test(input.layer_id)) ||
      typeof input.markdown !== "string" || input.markdown.length > 16_000 ||
      !boardPageFirstCreateRequestId.test(input.request_id))
    return { kind: "invalid" }

  // This is the existing same-origin cookie + X-Expected-Account-Id transport.
  // jsonRequest throws on non-2xx; map only proven denials.
  let response: unknown
  try {
    response = await jsonRequest<unknown>(
      "first Page create", boardPageFirstCreatePath,
      { method: "POST", data: {
        board_id: boardId, layer_id: input.layer_id,
        markdown: input.markdown, request_id: input.request_id,
      } },
      expectedAccountId,
    )
  } catch (error) {
    if (error instanceof JazzCanvasApiError) {
      // Only exact documented statuses with a recognized first-create code
      // prove a definite denial; generic 404/409 and decode failures do not.
      if (error.status === 400 && error.code === "INVALID_PAGE_CONFIGURATION")
        return { kind: "invalid" }
      if (error.status === 409 && error.code === "PAGE_CREATE_CONFLICT")
        return { kind: "conflict" }
      if (error.status === 404 && error.code === "PAGE_UNAVAILABLE")
        return { kind: "unavailable" }
    }
    // A transport failure, 503 or undecodable server response cannot prove
    // absence. Keep the original request_id for an explicit later check.
    return { kind: "outcome_unknown", readBeforeRetry: true }
  }
  const receipt = boardPageFirstCreateReceipt(response)
  return receipt ? { kind: "committed", receipt } :
    { kind: "outcome_unknown", readBeforeRetry: true }
}

/** Create a typed ordinary note using the same semantic operation as OAuth MCP. */
export function writeJazzNote(boardId: string, input: {
  id: string; title: string; markdown: string; x: number; y: number;
  note_type?: string; parent_id?: string | null;
},expectedAccountId?:string): Promise<JazzCanvasRecord> {
  return jsonRequest("write note", "/write-note", { method: "POST", data: { board_id: boardId, ...input } },expectedAccountId)
}


/** Persist the original Code Sandbox note and receipt; never run it. */
export type CodeSandboxReceipt={receiptId:string;entities:{id:string;version:1;updatedBy:string}[];replayed:boolean}
export function createJazzCodeSandbox(boardId:string,input:z.input<typeof createCodeSandboxInput>):Promise<CodeSandboxReceipt>{
  return jsonRequest("create Code Sandbox","/create-code-sandbox",{method:"POST",data:{board_id:boardId,...input}})
}

/** Create an off-scene Sheet child; the parent's Markdown is not modified. */
export type SheetChildCommand = { id: string; sheet_parent_id: string; title: string; markdown: string; request_id: string }
export type SheetChildReceipt = { receiptId: string; entities: { id: string; sheetParentId: string; version: 1; updatedBy: string }[]; replayed: boolean }
export function createJazzSheetChild(boardId: string, input: SheetChildCommand): Promise<SheetChildReceipt> {
  return jsonRequest("create Sheet child", "/create-sheet-child", { method: "POST", data: { board_id: boardId, ...input } })
}


/** Resolve one authorized folder, with explicit caller-local context. */
export type JazzFolderNavigation = {
  folder_id: string | null
  parent_id: string | null
  child_count: number
  breadcrumb: { id: string; title: string }[]
  children: { id: string; kind: "node" | "link"; version: number; type: unknown; title: string; child_count?: number }[]
}

export function navigateJazzFolder(boardId: string, target: string, currentFolder: string | null) {
  return jsonRequest<JazzFolderNavigation>(
    "navigate", "/navigate", { method: "POST", data: { board_id: boardId, target, current_folder: currentFolder } })
}

/** Create a folder using the same semantic operation as OAuth MCP. */
export function createJazzFolder(boardId: string, input: {
  id: string; title: string; x: number; y: number; parent_id?: string | null;
}): Promise<JazzCanvasRecord> {
  return jsonRequest("create folder", "/create-folder", { method: "POST", data: { board_id: boardId, ...input } })
}


/** Atomically reparent versioned entities using the shared Jazz batch command. */
export function moveJazzCanvasEntities(boardId: string, input: {
  entities: { entity_id: string; expected_version: number }[];
  parent_id: string | null; request_id: string;
}) {
  return jsonRequest("move entities", "/move", { method: "POST", data: { board_id: boardId, ...input } })
}

/** Create a canonical image or ink node. */
export function createJazzArtifact(boardId:string,input:z.infer<typeof writeArtifactInput>):Promise<JazzCanvasRecord>{
  return jsonRequest("create artifact","/create-artifact",{method:"POST",data:{board_id:boardId,...input}})
}

/** Create a connection using the same semantic operation as OAuth MCP. */
export function createJazzLink(boardId: string, input: {
  id:string; source_id?:string; target_id?:string; anchors?:z.infer<typeof connectorAnchorsInput>;parent_id?:string|null;label?:string;
  path_style?: "bezier" | "straight" | "polyline";
  source_arrowhead?: "none" | "arrow" | "barb" | "arrow-filled";
  target_arrowhead?: "none" | "arrow" | "barb" | "arrow-filled";
}): Promise<JazzCanvasRecord> {
  return jsonRequest("link notes", "/create-link", { method: "POST", data: { board_id: boardId, ...input } })
}

/** Atomically change the existing per-entity group membership. */
export function groupJazzCanvasEntities(boardId: string, input: {
  entities: { entity_id: string; expected_version: number }[];
  mode: "group" | "ungroup"; group_id: string; request_id: string;
}) {
  return jsonRequest("group entities", "/group", { method: "POST", data: { board_id: boardId, ...input } })
}

const diagramId=z.string().uuid()
const diagramColor=z.string().regex(/^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/)
export const drawNodeStyle=z.object({
  backgroundColor:diagramColor,strokeColor:diagramColor,textColor:diagramColor,
  strokeWidth:z.number().finite().min(0).max(24),strokeStyle:z.enum(["solid","dashed","dotted"]),
  fillStyle:z.literal("solid"),fontSize:z.enum(["S","M","L","XL"]),
  textAlign:z.enum(["left","center","right"]),roundness:z.number().finite().min(0).max(12),
}).strict()
export const drawLinkStyle=z.object({
  strokeColor:diagramColor,strokeWidth:z.number().finite().min(0).max(24),
  strokeStyle:z.enum(["solid","dashed","dotted"]),pathStyle:z.enum(["bezier","straight","polyline"]),
  sourceArrowhead:z.enum(["none","arrow","barb","arrow-filled"]),targetArrowhead:z.enum(["none","arrow","barb","arrow-filled"]),
}).strict()
const plainDiagramNode=z.object({id:diagramId,title:z.string().min(1).max(200),markdown:z.string().max(1000)}).strict()
const plainDiagramLink=z.object({id:diagramId,source_id:diagramId,target_id:diagramId,label:z.string().max(200)}).strict()
export const drawDiagramNode=plainDiagramNode.extend({
  x:z.number().finite().min(-100000).max(100000),y:z.number().finite().min(-100000).max(100000),
  width:z.number().finite().min(20).max(4000),height:z.number().finite().min(20).max(4000),
  node_type:z.enum(["rectangle","ellipse","diamond","text"]),style:drawNodeStyle,
}).strict()
const drawDiagramLink=plainDiagramLink.extend({style:drawLinkStyle}).strict()
const diagramEntityId=z.string().regex(/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i)
const diagramBase={request_id:z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),parent_id:diagramEntityId.nullable(),
  source_versions:z.array(z.object({entity_id:diagramEntityId,expected_version:z.number().int().positive().max(Number.MAX_SAFE_INTEGER)}).strict()).min(1).max(100).optional()}
export const jazzDrawifyCommandSchema=z.object({...diagramBase,kind:z.literal("Drawify"),nodes:z.array(drawDiagramNode).min(1).max(12),links:z.array(drawDiagramLink).max(30)}).strict()
const jazzPlainDiagramCommandSchema=z.object({...diagramBase,kind:z.enum(["Mapify","Schemify"]),nodes:z.array(plainDiagramNode).min(2).max(12),links:z.array(plainDiagramLink).min(1).max(30)}).strict()
export const jazzAnswerDiagramCommandSchema=z.discriminatedUnion("kind",[jazzPlainDiagramCommandSchema,jazzDrawifyCommandSchema])
export type JazzDrawifyCommand=z.infer<typeof jazzDrawifyCommandSchema>
export type JazzAnswerDiagramCommand=z.infer<typeof jazzAnswerDiagramCommandSchema>
export const jazzAnswerDiagramToolSchema=z.object({...diagramBase,kind:z.enum(["Mapify","Schemify","Drawify"]),
  nodes:z.array(z.union([drawDiagramNode,plainDiagramNode])).min(1).max(12),links:z.array(z.union([drawDiagramLink,plainDiagramLink])).max(30)}).strict()

export type JazzAnswerDiagramReceipt = {
  receiptId:string;entities:{id:string;kind:"node"|"link";version:number;updatedBy:string}[];replayed:boolean
}
export type JazzAnswerDiagramResolution =
  | {status:"committed";receipt:JazzAnswerDiagramReceipt}
  | {status:"pending_original_folder"}
  | {status:"canceled";receiptId:string;requestId:string}

/** Resolve an exact pending command; no canvas entities are created.
 * A missing target is fenced by a durable server receipt before retargeting.
 */
export function resolveJazzAnswerDiagram(boardId:string,command:JazzAnswerDiagramCommand,expectedAccountId?:string) {
  return jsonRequest<JazzAnswerDiagramResolution>(
    "resolve answer diagram","/resolve-answer-diagram",{method:"POST",data:{board_id:boardId,...command}},expectedAccountId)
}

/** All nodes, links and layout plus receipt commit in one authorized Jazz transaction. */
export function createJazzAnswerDiagram(boardId:string,command:JazzAnswerDiagramCommand,expectedAccountId?:string) {
  return jsonRequest<JazzAnswerDiagramReceipt>(
    "create answer diagram","/create-answer-diagram",{method:"POST",data:{board_id:boardId,...command}},expectedAccountId)
}

/** Preview or commit the shared versioned board layout. */
export function arrangeJazzNotes(boardId: string, input: {
  entities: { entity_id: string; expected_version: number }[];
  direction?: "auto" | "LR" | "RL" | "TB" | "BT"; request_id: string; preview?: boolean; placement?: "below_content";
}) {
  return jsonRequest("arrange notes", "/arrange", { method: "POST", data: { board_id: boardId, ...input } })
}

/** Load versioned diagram guidance from the same authorized board service as MCP. */
export function learnJazzDiagram(boardId:string):Promise<{version:number;guidance:string}> {
  return jsonRequest("learn diagram", "/learn-diagram?board_id="+encodeURIComponent(boardId))
}

export function learnJazzApplet(boardId:string):Promise<{version:number;guidance:string}> {
  return jsonRequest("learn applet", "/learn-applet?board_id="+encodeURIComponent(boardId))
}

/** Load legacy HTML widget styling and current capability limits. */
export function learnJazzHtmlWidget(boardId:string):Promise<{version:number;guidance:string}> {
  return jsonRequest("learn HTML widget", "/learn-html-widget?board_id="+encodeURIComponent(boardId))
}

export type JazzDocumentInput = {
  id: string; expected_version: number; request_id: string; title: string; markdown: string; pages: number;
  page_markdown?: string[];
  x?: number; y?: number; parent_id?: string | null;
}
export type JazzDocumentReceipt = {
  id: string; version: number; updatedBy: string; documentVersion: number; chunkCount: number;
  pages: number; receiptId: string; replayed: boolean;
}
export function writeJazzDocument(boardId: string, input: JazzDocumentInput, expectedAccountId?:string): Promise<JazzDocumentReceipt> {
  return jsonRequest("write document", "/write-document", {method:"POST",data:{board_id:boardId,...input}},expectedAccountId)
}
export function searchJazzDocuments(boardId: string, query: string): Promise<{results:{
  chunkId:string; docId:string; docTitle:string; text:string; documentVersion:number; entityVersion:number
}[]}> {
  return jsonRequest("search documents", "/doc-search", {method:"POST",data:{board_id:boardId,query}})
}


/** Typed formatting preserves unrelated committed entity fields. */
export type JazzFormatReceipt = { receiptId: string; entities: { id: string; version: number; updatedBy: string }[]; replayed: boolean }
export function formatJazzCanvasEntity(boardId:string,input:Record<string,unknown>,expectedAccountId?:string):Promise<JazzFormatReceipt>{
  return jsonRequest<JazzFormatReceipt>("format entity","/format",{method:"POST",data:{board_id:boardId,...input}},expectedAccountId)
}


/** Native board context and external list_boards use the same authorized descriptor. */
export async function describeJazzBoard(boardId:string):Promise<{board_id:string;title:string}>{
  const result=await jsonRequest<{board_id:string;title:string}>("board context","/board-context?board_id="+encodeURIComponent(boardId))
  if(result.board_id!==boardId||typeof result.title!=="string")throw new Error("Jazz board context mismatch")
  return result
}
