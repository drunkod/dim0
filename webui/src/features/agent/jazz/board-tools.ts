import { JazzAppletStateError, readJazzAppletState, writeJazzAppletState } from "@/features/applet/render/jazz-applet-state-client"
import { z } from "zod"
import { getJazzBoardTitle, renameJazzBoardTitle, announceJazzBoardTitleChanged } from "@/features/board/jazz/jazz-board-title"
import {writeArtifactInput,connectorAnchorsInput,imageReferenceInput,inkStrokeInput,createCodeSandboxInput} from "./artifact-tool-schemas"
import { defineTool } from "../engine/types"
import { jazzAnswerDiagramToolSchema, jazzAnswerDiagramCommandSchema, createJazzAnswerDiagram, createJazzArtifact, createJazzCodeSandbox, formatJazzCanvasEntity, writeJazzDocument, searchJazzDocuments, learnJazzApplet, learnJazzDiagram, learnJazzHtmlWidget, arrangeJazzNotes, writeJazzNote, createJazzSheetChild, navigateJazzFolder, createJazzFolder, moveJazzCanvasEntities, groupJazzCanvasEntities, createJazzLink, deleteJazzCanvasEntity, deleteJazzSheetSubtree, JazzCanvasApiError, getJazzCanvasEntity, listJazzCanvasEntityPage, jazzCanvasPageQuery, searchJazzCanvasNotes, patchJazzCanvasMarkdown, jazzSheetPatchAncestrySchema, restoreJazzLatestNoteRevision } from "@/features/board/jazz/jazz-canvas-api"


// Ordinary Markdown nodes; executable sources, media and hierarchy have dedicated contracts.
export const markdownNoteTypes = ["rectangle", "text", "sheet", "ellipse", "diamond", "soft-diamond",
  "tag", "layered-circle", "layered-rectangle", "thought-cloud", "capsule", "layered-diamond", "slide"] as const

const entityId = z.string().regex(/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i)


const color=z.string().regex(/^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i);
const point=z.object({x:z.number().finite(),y:z.number().finite()}).strict();
const size=z.object({width:z.number().finite().positive(),height:z.number().finite().positive()}).strict();
const arrow=z.enum(["none","arrow","barb","arrow-filled"]);
const formatStyle=z.object({
  angle:z.number().finite().optional(),strokeColor:color.optional(),backgroundColor:color.optional(),
  textColor:color.optional(),strokeWidth:z.number().finite().positive().max(64).optional(),
  strokeStyle:z.enum(["solid","dashed","dotted"]).optional(),
  fillStyle:z.enum(["solid","hachure","cross-hatch","zigzag","dots"]).optional(),
  opacity:z.number().min(0).max(100).optional(),roughness:z.number().min(0).max(1).optional(),
  roundness:z.number().min(0).max(2).optional(),
  fontFamily:z.enum(["handwriting","sans-serif","serif","monospace","informal"]).optional(),
  fontSize:z.enum(["S","M","L","XL"]).optional(),
  textAlign:z.enum(["left","center","right"]).optional(),
  textStyle:z.enum(["normal","bold","italic","underline","strikethrough"]).optional(),
  pathStyle:z.enum(["bezier","straight","polyline"]).optional(),
  sourceArrowhead:arrow.optional(),targetArrowhead:arrow.optional(),
}).strict().refine(value=>Object.keys(value).length>0,"Provide at least one style field");
export const canvasFormatPatch=z.object({
  position:point.optional(),size:size.optional(),style:formatStyle.optional(),
  shape_type:z.enum(["rectangle","ellipse","diamond","soft-diamond","tag","layered-circle","layered-rectangle","thought-cloud","capsule","layered-diamond"]).optional(),
  z_index:z.number().int().safe().optional(),pinned:z.boolean().optional(),
  link_label:z.string().max(2000).optional(),slide_name:z.string().max(2000).optional(),
  image_reference:imageReferenceInput.optional(),ink_stroke:inkStrokeInput.optional(),connector_anchors:connectorAnchorsInput.optional(),
  endpoints:z.object({source_id:entityId,target_id:entityId}).strict().optional(),
}).strict().refine(value=>Object.keys(value).length>0,"Provide at least one formatting field");
export const formatCanvasInput=z.object({
  entity_id:entityId,expected_version:z.number().int().min(1).max(Number.MAX_SAFE_INTEGER-1),
  request_id:z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),patch:canvasFormatPatch,
}).strict();


const artifactDomainErrors=new Set(["BOARD_ACCESS_DENIED","INVALID_ENTITY","VERSION_CONFLICT","REQUEST_ID_CONFLICT","COMMIT_OUTCOME_UNKNOWN: retry same request_id"])
function artifactFailure(error:unknown){
  if(error instanceof JazzCanvasApiError&&error.code&&artifactDomainErrors.has(error.code))return {error:error.code}
  throw error
}

function widgetFailure(error:unknown){
  if(error instanceof JazzCanvasApiError&&error.code==="WIDGET_SOURCE_INVALID")return {error:error.message}
  return artifactFailure(error)
}

/** Bind the turn to one verified board/layer. Every write awaits a server commit. */
const codeSandboxErrors=new Set(["BOARD_ACCESS_DENIED","INVALID_ENTITY","VERSION_CONFLICT","REQUEST_ID_CONFLICT","COMMIT_OUTCOME_UNKNOWN: retry same request_id","CODE_SANDBOX_LIMIT_REACHED"])

export function jazzBoardTools(boardId: string, rootId: string | null, writable: boolean, checkScope: () => void) {
  let workingFolder = rootId
  const reads = [
    defineTool({
      name:"get_board_title",
      description:"Read this board's committed title, metadata version and origin. This is board metadata, not a note title.",
      parameters:z.object({}).strict(),
      run:async()=>{
        checkScope()
        const result=await getJazzBoardTitle(boardId)
        checkScope()
        return result
      },
    }),
    defineTool({
      name:"doc_search",
      description:"Search shared uploaded document text. Ground document answers in the returned passages and cite exact document titles and chunk IDs; content and entity versions identify the citation.",
      parameters:z.object({query:z.string().trim().min(1).max(200)}).strict(),
      run:async({query})=>{
        checkScope()
        return searchJazzDocuments(boardId,query)
      },
    }),
    defineTool({
      name:"learn_generate_applet",
      description:"Load the native declarative applet grammar and examples before creating or editing applet JSX.",
      parameters:z.object({}).strict(),
      keepFullResult:true,
      run:async()=>{
        checkScope()
        return learnJazzApplet(boardId)
      },
    }),
    defineTool({
      name:"learn_generate_html_widget",
      description:"Read legacy HTML widget styling and authoring guidance before explicitly requested raw HTML creation or editing an existing widget. Prefer declarative applets for new custom visuals.",
      parameters:z.object({}).strict(),
      keepFullResult:true,
      run:async()=>{
        checkScope()
        return learnJazzHtmlWidget(boardId)
      },
    }),
    defineTool({
      name:"learn_generate_diagram",
      description:"Load guidance before composing a mindmap, taxonomy, schema or flowchart with linked notes and layout.",
      parameters:z.object({}).strict(),
      keepFullResult:true,
      run:async()=>{
        checkScope()
        return learnJazzDiagram(boardId)
      },
    }),
    defineTool({
      name: "navigate",
      description: "Inspect root, a folder UUID, or up. Returns breadcrumb, direct canvas children and child_count (also on each child folder). Counts exclude off-scene Sheet pages. Sets your working folder for subsequent writes during this turn without moving the user's view.",
      parameters: z.object({ target: z.union([z.literal("root"), z.literal("up"), entityId]) }).strict(),
      run: async ({ target }) => {
        checkScope()
        const result = await navigateJazzFolder(boardId, target, workingFolder)
        checkScope()
        workingFolder = result.folder_id
        return result
      },
    }),
    defineTool({
      name: "search_notes",
      description: "Search note title, body or ID across folders. Continue with next_offset, even after an empty page, until null. Concurrent insertions/deletions can shift pages.",
      parameters: z.object({ query: z.string().trim().min(1).max(200), offset: z.number().int().nonnegative().optional() }).strict(),
      run: async ({ query, offset }) => {
        checkScope()
        return searchJazzCanvasNotes(boardId, query, offset)
      },
    }),
    defineTool({
      name: "get_applet_state",
      description: "Read a shared applet's runtime JSON and state version. The canvas entity has a separate version.",
      parameters: z.object({ note_id: entityId }).strict(),
      run: async ({ note_id }) => {
        checkScope()
        return readJazzAppletState(boardId, note_id)
      },
    }),
    defineTool({
      name: "list_canvas_entities",
      description: "List authorized board entities in stable ID order. Legacy offset pages continue with next_offset until null. Default 100, max 500 rows. For scoped reads omit offset; parent_id omitted means all layers, null means root, UUID means direct folder children. Filter kind/node_type; projection=metadata omits payloads. Continue with next_cursor while has_more; repeat filters/projection, truncated means the character cap stopped the page. Live reads may miss changes at/before cursor. Large full pages may return all entity_ids with projection ids_only; use get_canvas_entity for full content.",
      parameters: jazzCanvasPageQuery,
      run: async input => {
        checkScope()
        const result = await listJazzCanvasEntityPage(boardId, input)
        checkScope()
        return result
      },
    }),
    defineTool({
      name: "get_canvas_entity",
      description: "Read a board entity by ID, including its content, writer and authoritative version.",
      parameters: z.object({ entity_id: entityId }).strict(),
      run: async ({ entity_id }) => {
        checkScope()
        return await getJazzCanvasEntity(boardId, entity_id) ?? { error: "Entity not found" }
      },
    }),
  ]
  if (!writable) return reads
  return [...reads,
    defineTool({
      name:"rename_board_title",
      description:"Rename this board only when the user explicitly requests a board rename. Read its current metadata version first, provide a stable request_id; never substitute a note title. This records a user title, preventing delayed automatic naming.",
      parameters:z.object({title:z.string().trim().min(1).max(80),expected_version:z.number().int().min(1).max(Number.MAX_SAFE_INTEGER-1),request_id:z.string().regex(/^[A-Za-z0-9_-]{1,128}$/)}).strict(),
      run:async input=>{
        checkScope()
        const result=await renameJazzBoardTitle(boardId,{...input,origin:"user"})
        checkScope()
        if(result.changed)announceJazzBoardTitleChanged(boardId)
        return result
      },
    }),
    defineTool({
      name:"format_canvas_entity",
      description:"Versioned node position, size, z-index, pinning, slide name, visual style and shape_type (ordinary drawn shapes only); or connector label, visual style and same-folder endpoints. Preserves content, groups and state. Read current version, use stable request_id, Use endpoints for node centers or connector_anchors for free points/local offsets/control point; image_reference replaces an image reference, ink_stroke replaces normalized ink geometry.",
      parameters:formatCanvasInput,
      run:async input=>{
        checkScope()
        return formatJazzCanvasEntity(boardId,input)
      },
    }),
    defineTool({
      name:"write_document",
      description:"Create a document from already extracted Markdown, or replace its text with current entity version. Supply stable request_id and caller UUID. For new documents use expected_version=0 and x/y; for replacements omit all placement fields and get explicit user approval. PDF parsing is a separate upload action.",
      parameters:z.object({
        id:entityId,expected_version:z.number().int().min(0).max(Number.MAX_SAFE_INTEGER-1),
        request_id:z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),title:z.string().trim().min(1).max(2000),
        markdown:z.string().min(1).max(200000),pages:z.number().int().min(1).max(30),
        x:z.number().finite().optional(),y:z.number().finite().optional(),parent_id:entityId.nullable().optional(),
      }).strict(),
      run:async(input,ctx)=>{
        checkScope()
        if(input.expected_version>0){
          if(!ctx.confirmTool || await ctx.confirmTool({name:"write_document",args:{id:input.id,title:input.title}})==="deny")
            return {error:"user_declined"}
          checkScope()
        }
        return writeJazzDocument(boardId,input.expected_version===0&&input.parent_id===undefined?{...input,parent_id:workingFolder}:input)
      },
    }),
    defineTool({
      name:"create_answer_diagram",
      description:"Atomically create Mapify rooted tree or Schemify connected graph (2-12 nodes and 1-30 links with automatic layout), or Drawify (1-12 nodes with explicit bounded geometry/style and 0-30 styled links, retaining positions relative to each other). Stable caller UUIDs, explicit parent_id and request_id. Retry the identical command on uncertain outcomes. Returns original IDs on replay; changed input conflicts. No second model invocation.",
      parameters:jazzAnswerDiagramToolSchema,
      run:async input=>{
        checkScope()
        return createJazzAnswerDiagram(boardId,jazzAnswerDiagramCommandSchema.parse(input))
      },
    }),
    defineTool({
      name: "arrange_notes",
      description: "Arrange 2-60 selected versioned nodes in one folder. Shared Dagre/mind-map layout. Preview bounds without writing; commit with a stable request_id and current versions. Direction auto, LR, RL, TB or BT. Optional placement below_content puts the cluster below other nodes in the folder.",
      parameters: z.object({ entities: z.array(z.object({ entity_id: entityId,
        expected_version: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER - 1) }).strict()).min(2).max(60),
        direction: z.enum(["auto","LR","RL","TB","BT"]).default("auto"),
        placement: z.literal("below_content").optional(),
        preview: z.boolean().default(false), request_id: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/) }).strict(),
      run: async input => {
        checkScope()
        return arrangeJazzNotes(boardId, input)
      },
    }),
    defineTool({
      name: "group_canvas_entities",
      description: "Atomically group or ungroup selected versioned nodes and links in one folder. Supply a stable group ID, mode group (at least two targets) or ungroup, and a request_id. Preserves other memberships and geometry.",
      parameters: z.object({ entities: z.array(z.object({ entity_id: entityId,
        expected_version: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER - 1) }).strict()).min(1).max(100),
        mode: z.enum(["group", "ungroup"]), group_id: z.string().min(1).max(128).regex(/^[A-Za-z0-9_-]+$/),
        request_id: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/) }).strict(),
      run: async input => {
        checkScope()
        return groupJazzCanvasEntities(boardId, input)
      },
    }),
    defineTool({
      name:"write_canvas_artifact",
      description:"Create an image reference or pressure-aware ink node with a fresh UUID and title. Supply approved HTTPS or small raster data URL; no upload or server fetch. Ink accepts world samples and stroke size. Omit parent_id for the working folder. Read UUID before retrying uncertain creation.",
      parameters:writeArtifactInput,
      run:async({parent_id,...input})=>{
        checkScope()
        return createJazzArtifact(boardId,{...input,parent_id:parent_id===undefined?workingFolder:parent_id})
      },
    }),
    defineTool({
      name: "link_notes",
      description: "Connect two same-folder node IDs or explicit anchors (free world points or node-local offsets), optional control_point and parent_id for free connectors. Use a fresh UUID. Optional label, path style and arrowheads. Read that ID before retrying an uncertain creation.",
      parameters: z.object({ id: entityId, source_id: entityId.optional(), target_id: entityId.optional(), anchors:connectorAnchorsInput.optional(),parent_id:entityId.nullable().optional(), label: z.string().max(2000).optional(),
        path_style: z.enum(["bezier", "straight", "polyline"]).optional(),
        source_arrowhead: z.enum(["none", "arrow", "barb", "arrow-filled"]).optional(),
        target_arrowhead: z.enum(["none", "arrow", "barb", "arrow-filled"]).optional(),
      }).strict(),
      run: async input => {
        checkScope()
        return createJazzLink(boardId,input.parent_id===undefined&&input.anchors&&"world_point" in input.anchors.source&&"world_point" in input.anchors.target?{...input,parent_id:workingFolder}:input)
      },
    }),
    defineTool({
      name: "delete_canvas_entity",
      description: "Delete a node or link using its current version and explicit approval. Nonempty folders cannot be deleted. For an ordinary root note with one fully attached root connector, supply incident_link ID and version. For two or three connectors to distinct ordinary root peers, supply every ID and version in incident_links. Read all records before approval. Other incident sets require deleting the links first.",
      parameters: z.object({ entity_id: entityId, expected_version: z.number().int().positive(), incident_link:z.object({entity_id:entityId,expected_version:z.number().int().positive().max(Number.MAX_SAFE_INTEGER-2)}).strict().optional(), incident_links:z.array(z.object({entity_id:entityId,expected_version:z.number().int().positive().max(Number.MAX_SAFE_INTEGER-2)}).strict()).min(2).max(3).optional() }).strict(),
      run: async ({ entity_id, expected_version, incident_link, incident_links }, ctx) => {
        checkScope()
        if(incident_link&&incident_links)return {error:"INVALID_INCIDENT_APPROVAL"}
        if (!ctx.confirmTool || await ctx.confirmTool({ name: "delete_canvas_entity", args: { entity_id, expected_version,...(incident_link?{incident_link}:{}),...(incident_links?{incident_links}:{}) } }) === "deny")
          return { error: "user_declined" }
        checkScope()
        try {
          return await deleteJazzCanvasEntity(boardId, entity_id, expected_version,incident_link,incident_links)
        } catch (error) {
          if (error instanceof JazzCanvasApiError && error.code) return { error: error.code }
          throw error
        }
      },
    }),
    defineTool({
      name: "delete_sheet_subtree",
      description: "Permanently delete a Sheet, its owned descendants, and explicitly listed incident connectors atomically. Read all board pages, include exact current versions, and never refresh or rebase the approved set.",
      parameters: z.object({ root_id: entityId, entities: z.array(z.object({ entity_id: entityId,
        expected_version: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER - 1) }).strict()).min(1).max(100),
        request_id: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/) }).strict(),
      run: async (input, ctx) => {
        checkScope()
        if (!ctx.confirmTool || await ctx.confirmTool({ name: "delete_sheet_subtree", args: input }) !== "once")
          return { error: "user_declined" }
        checkScope()
        return deleteJazzSheetSubtree(boardId, input)
      },
    }),
    defineTool({
      name: "move_canvas_entities",
      description: "Atomically move 1-100 versioned entities to a folder or root (null). Include connected endpoints and their links together. Select folder roots without descendants. Reuse request_id only for identical retries.",
      parameters: z.object({ entities: z.array(z.object({ entity_id: entityId,
        expected_version: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER - 1) }).strict()).min(1).max(100),
        parent_id: entityId.nullable(), request_id: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/) }).strict(),
      run: async input => {
        checkScope()
        try {
          return await moveJazzCanvasEntities(boardId, input)
        } catch (error) {
          if (error instanceof JazzCanvasApiError && error.status === 409 &&
              error.operation === "move entities" && error.code === "VERSION_CONFLICT")
            return { error: error.code }
          throw error
        }
      },
    }),
    defineTool({
      name: "create_folder",
      description: "Create a navigable folder with a fresh UUID, title and coordinates. Omit parent_id for the working folder, or set null for root.",
      parameters: z.object({ id: entityId, title: z.string().max(2000), x: z.number().finite(),
        y: z.number().finite(), parent_id: entityId.nullable().optional() }).strict(),
      run: async ({ parent_id, ...input }) => {
        checkScope()
        return createJazzFolder(boardId, { ...input, parent_id: parent_id === undefined ? workingFolder : parent_id })
      },
    }),
    defineTool({
      name: "update_applet_state",
      description: "Replace shared applet runtime state (16 KiB maximum). Read current state, preserve unrelated keys and supply its state version. On conflict read again.",
      parameters: z.object({
        note_id: entityId, expected_version: z.number().int().nonnegative(),
        value: z.record(z.string(), z.unknown()),
      }).strict(),
      run: async ({ note_id, expected_version, value }) => {
        checkScope()
        try {
          return await writeJazzAppletState(boardId, note_id, expected_version, value)
        } catch (error) {
          if (error instanceof JazzAppletStateError && error.status === 409 && error.code === "VERSION_CONFLICT")
            return { error: error.code }
          throw error
        }
      },
    }),
    defineTool({
      name:"create_code_sandbox",
      description:"Persist a Code Sandbox note using a fresh UUID, title, source, original language (default Python), world coordinates, optional size and stable request_id. Omit parent_id for the working folder, or null for root. Exact retry returns the original receipt. Does not execute code.",
      parameters:createCodeSandboxInput,
      run:async({parent_id,...input})=>{
        checkScope()
        try{const result=await createJazzCodeSandbox(boardId,{...input,parent_id:parent_id===undefined?workingFolder:parent_id});checkScope();return result}
        catch(error){
          checkScope()
          if(error instanceof JazzCanvasApiError&&error.code&&codeSandboxErrors.has(error.code))return {error:error.code}
          throw error
        }
      },
    }),
    defineTool({
      name: "create_sheet_child",
      description: "Create an off-scene Sheet under an explicit existing Sheet ID (not a folder). Supply a fresh child UUID, title, Markdown and stable request_id; exact retry returns the original receipt. Does not edit the parent's body: add a page reference explicitly if wanted.",
      parameters: z.object({ id: entityId, sheet_parent_id: entityId, title: z.string().max(2000),
        markdown: z.string().max(16000), request_id: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/) }).strict(),
      run: async input => {
        checkScope()
        const result = await createJazzSheetChild(boardId,input)
        checkScope()
        return result
      },
    }),
    defineTool({
      name: "write_note",
      description: "Create an ordinary Markdown note, presentation frame (note_type=slide), compiler-validated applet (note_type=applet; markdown contains JSX), or legacy HTML widget (note_type=widget; markdown contains HTML, only when explicitly requested) with a supported type, fresh UUID, title, body and world coordinates. Omit parent_id for the working folder; use null for root. After an uncertain result read that ID before retrying.",
      parameters: z.object({ id: entityId, title: z.string().max(2000), markdown: z.string().max(16000),
        x: z.number().finite(), y: z.number().finite(), note_type: z.enum([...markdownNoteTypes,"applet","widget"]).optional(),
        parent_id: entityId.nullable().optional() }).strict(),
      run: async ({ parent_id, ...input }) => {
        checkScope()
        const command={ ...input, parent_id: parent_id === undefined ? workingFolder : parent_id }
        if(input.note_type!=="widget")return writeJazzNote(boardId,command)
        try{const result=await writeJazzNote(boardId,command);checkScope();return result}catch(error){checkScope();return widgetFailure(error)}
      },
    }),
    defineTool({
      name: "edit_note",
      description: "Edit title, ordinary-note markdown body, or both atomically; validated applet_source, widget_source (existing HTML widget only) or mini_app_source (existing legacy mini-app only) must be the sole field. Read the current version and reuse the request ID for identical retries. Optional sheet_ancestry binds two exact parent-first Sheet ancestor IDs and versions for a nested leaf body-only edit.",
      parameters: z.object({
        entity_id: entityId, expected_version: z.number().int().positive(),
        request_id: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),
        title: z.string().max(2000).optional(), markdown: z.string().max(16000).optional(), applet_source:z.string().max(16000).optional(),widget_source:z.string().max(16000).optional(),mini_app_source:z.string().max(16000).optional(),sheet_ancestry:jazzSheetPatchAncestrySchema.optional(),
      }).strict().refine(args => args.widget_source!==undefined ? args.title===undefined && args.markdown===undefined && args.applet_source===undefined && args.mini_app_source===undefined && args.sheet_ancestry===undefined
        : args.sheet_ancestry!==undefined ? args.markdown!==undefined&&args.title===undefined&&args.applet_source===undefined&&args.mini_app_source===undefined : args.applet_source !== undefined||args.mini_app_source!==undefined
        ? args.title === undefined && args.markdown === undefined && !(args.applet_source!==undefined&&args.mini_app_source!==undefined)
        : args.title !== undefined || args.markdown !== undefined,
        "Supply title, markdown, both ordinary-note fields, or one source field alone"),
      run: async ({ entity_id, expected_version, request_id, title, markdown, applet_source,mini_app_source,widget_source,sheet_ancestry }) => {
        checkScope()
        if (widget_source !== undefined) {
          try {
            const result = await patchJazzCanvasMarkdown(boardId, entity_id, expected_version, request_id, {widget_source})
            checkScope()
            return result
          } catch (error) {
            checkScope()
            return widgetFailure(error)
          }
        }
        const patch = mini_app_source !== undefined ? {mini_app_source} : applet_source !== undefined ? {applet_source}
          : title !== undefined && markdown !== undefined ? {label_markdown:title,content_markdown:markdown}
          : title !== undefined ? {label_markdown:title} : {content_markdown:markdown!}
        try {
          return await (sheet_ancestry===undefined?patchJazzCanvasMarkdown(boardId, entity_id, expected_version, request_id,patch):patchJazzCanvasMarkdown(boardId,entity_id,expected_version,request_id,patch,undefined,sheet_ancestry))
        } catch (error) {
          // Keep the established REST wire and offline recovery provenance.
          // Only the ordinary title/body stale rejection is this parity slice.
          if (applet_source===undefined && mini_app_source===undefined && sheet_ancestry===undefined &&
              error instanceof JazzCanvasApiError && error.status===409 && error.operation==="patch" &&
              error.code==="Canvas version conflict")
            return {error:"VERSION_CONFLICT"}
          throw error
        }
      },
    }),
    defineTool({
      name: "restore_latest_note_revision",
      description: "Restore the latest saved revision of one ordinary note, or an eligible deleted empty folder (nested only if its original root parent is unchanged). Use its current version and reuse the request ID for identical retries.",
      parameters: z.object({
        entity_id: entityId, expected_version: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER - 1),
        request_id: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),
      }).strict(),
      run: async ({ entity_id, expected_version, request_id },ctx) => {
        checkScope()
        if(!ctx.confirmTool || await ctx.confirmTool({name:"restore_latest_note_revision",args:{entity_id,expected_version}})==="deny")return {error:"user_declined"}
        checkScope()
        return restoreJazzLatestNoteRevision(boardId, entity_id, expected_version, request_id)
      },
    }),
  ]
}
