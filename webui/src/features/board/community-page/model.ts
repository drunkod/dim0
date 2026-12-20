import { compileApplet } from "@/features/applet/compile"
import type { JazzCanvasRecord } from "../jazz/jazz-canvas-api"
import type { CommunityPageProjection } from "./projection"


const ID = /^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i
const BLOCK_ID = /^[a-zA-Z0-9_-]{1,64}$/
const PAGE_NOTE_TYPES = new Set(["rectangle", "text"])
const STANDALONE_TITLE = "DIM0 Community Page"
const MAX_DECLARATION_LENGTH = 16_000
const MAX_CARDS = 12

type Field = "title" | "text"
type BlockRef = Readonly<{ blockId: string; entityId: string; fields: readonly Field[] }>
type PageSpec = Readonly<{
  blocks: readonly BlockRef[]
  /** Only the original chain format requires connector validation. */
  legacyLinkIds?: readonly string[]
}>

export type CommunityPageModel = Readonly<{
  appletId?: string
  blocks: readonly Readonly<{
    blockId: string
    entityId: string
    version: number
    fields: readonly Readonly<{ name: Field; value: string }>[]
    next?: Readonly<{ id: string; version: number }>
  }>[]
}>


function object(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null
}


function markdown(value: unknown): string {
  const text = object(value)?.markdown
  return typeof text === "string" ? text : ""
}


function declaredPage(source: string): { value: unknown } | null {
  if (!source.includes("communityPage") || source.length > MAX_DECLARATION_LENGTH) return null
  const compiled = compileApplet(source)
  if (!compiled.ok || !compiled.tree.scopes.data || !Object.hasOwn(compiled.tree.scopes.data, "communityPage")) return null
  return { value: compiled.tree.scopes.data.communityPage }
}


/** Recognize explicit JSX opt-in even if the declared IDs cannot be shown. */
export function isCommunityPageAppletSource(source: string): boolean {
  return declaredPage(source) !== null
}


function isEntityId(value: unknown): value is string {
  return typeof value === "string" && ID.test(value)
}


function parseBlocks(value: unknown): BlockRef[] | null {
  if (!Array.isArray(value) || value.length < 1 || value.length > MAX_CARDS) return null
  const blocks: BlockRef[] = []
  const blockIds = new Set<string>()
  for (const entry of value) {
    const block = object(entry)
    if (!block || Object.keys(block).length !== 3) return null
    const { blockId, entityId, fields } = block
    if (typeof blockId !== "string" || !BLOCK_ID.test(blockId) || blockIds.has(blockId) ||
        !isEntityId(entityId) || !Array.isArray(fields) || fields.length < 1 || fields.length > 2 ||
        !fields.every((field): field is Field => field === "title" || field === "text") ||
        new Set(fields).size !== fields.length) return null
    blockIds.add(blockId)
    blocks.push({ blockId, entityId, fields })
  }
  return blocks
}


function parseBlockSpec(config: Record<string, unknown>): PageSpec | null {
  if (!Object.hasOwn(config, "blocks") || Object.keys(config).length !== 1) return null
  const blocks = parseBlocks(config.blocks)
  return blocks ? { blocks } : null
}


function parseSpec(value: unknown): PageSpec | null {
  const config = object(value)
  if (!config) return null
  if (Object.hasOwn(config, "blocks")) return parseBlockSpec(config)

  // Existing Applets may declare noteIds/linkIds. Keep their strict all-or-nothing chain.
  if (Object.keys(config).length !== 2) return null
  const { noteIds, linkIds } = config
  const ids = (v: unknown): v is string[] =>
    Array.isArray(v) && v.every(isEntityId) && new Set(v).size === v.length
  if (!ids(noteIds) || !ids(linkIds) || noteIds.length < 2 || noteIds.length > MAX_CARDS ||
      linkIds.length !== noteIds.length - 1) return null
  return {
    blocks: noteIds.map(entityId => ({ blockId: entityId, entityId, fields: ["title", "text"] })),
    legacyLinkIds: linkIds,
  }
}


function nodeType(record: JazzCanvasRecord): unknown {
  return record.kind === "node" && record.payload.type === "note" ? object(record.payload.style)?.type : null
}


function isPageNote(record: JazzCanvasRecord): boolean {
  const type = nodeType(record)
  return typeof type === "string" && PAGE_NOTE_TYPES.has(type)
}


function parseStandalone(source: string): PageSpec | null {
  if (source.length > MAX_DECLARATION_LENGTH) return null
  try {
    const config = object(JSON.parse(source))
    return config ? parseBlockSpec(config) : null
  } catch {
    return null
  }
}


/** Read declarations only from Applet sources already accepted in the same scope. */
function findAppletDeclarations(records: readonly JazzCanvasRecord[]) {
  return records.flatMap(record => {
    const declaration = nodeType(record) === "applet" ? declaredPage(markdown(record.payload.content)) : null
    return declaration ? [{ id: record.id, value: declaration.value }] : []
  })
}


/** A read-only view over the latest accepted records, not another entity store. */
export function projectCommunityPage(
  snapshot: CommunityPageProjection | null,
  previewAppletId?: string,
): CommunityPageModel | null {
  if (!snapshot) return null
  const sourceRecords = snapshot.records.filter(record =>
    record.boardId === snapshot.boardId && record.payload.graphUid === snapshot.boardId &&
    record.payload.id === record.id && Number.isSafeInteger(record.version) && record.version >= 1 &&
    (record.payload.parentId ?? null) === snapshot.rootId && !Object.hasOwn(record.payload, "sheetParentId"),
  )
  const records = new Map(sourceRecords.map(record => [record.id, record]))
  if (records.size !== sourceRecords.length) return null
  const configurations = sourceRecords.filter(record =>
    isPageNote(record) && markdown(record.payload.label).trim() === STANDALONE_TITLE)
  if (configurations.length > 1) return null
  const configuration = configurations[0]

  // With a standalone composition, the native page does not depend on JSX
  // discovery at all. Only a host asking for a preview must prove its opt-in.
  let appletId: string | undefined
  let spec: PageSpec | null
  if (configuration) {
    spec = parseStandalone(markdown(configuration.payload.content))
    if (previewAppletId !== undefined) {
      const declarations = findAppletDeclarations(sourceRecords)
      if (declarations.length !== 1 || declarations[0].id !== previewAppletId ||
          (declarations[0].value !== true && !parseSpec(declarations[0].value))) return null
    }
  } else {
    const declarations = findAppletDeclarations(sourceRecords)
    if (declarations.length !== 1 || (previewAppletId !== undefined && declarations[0].id !== previewAppletId)) return null
    appletId = declarations[0].id
    spec = parseSpec(declarations[0].value)
  }
  if (!spec) return null

  const blocks: CommunityPageModel["blocks"][number][] = []
  for (const [index, ref] of spec.blocks.entries()) {
    const record = records.get(ref.entityId)
    if (!record || record.id === configuration?.id || !isPageNote(record)) {
      if (spec.legacyLinkIds) return null
      continue // Removed or out of scope: omit every reference, without hiding other blocks.
    }
    const nextNote = spec.blocks[index + 1]
    let next: { id: string; version: number } | undefined
    if (nextNote && spec.legacyLinkIds) {
      const link = records.get(spec.legacyLinkIds[index])
      if (!link || link.kind !== "link" || link.payload.type !== "link" ||
          link.payload.source !== ref.entityId || link.payload.target !== nextNote.entityId) return null
      next = { id: link.id, version: link.version }
    }
    blocks.push({
      blockId: ref.blockId, entityId: record.id, version: record.version,
      fields: ref.fields.map(name => ({
        name, value: name === "title"
          ? markdown(record.payload.label).trim().slice(0, 240)
          : markdown(record.payload.content).trim().slice(0, 2_000),
      })),
      ...(next ? { next } : {}),
    })
  }
  return { ...(appletId !== undefined ? { appletId } : {}), blocks }
}
