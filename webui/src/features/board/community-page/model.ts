import { compileApplet } from "@/features/applet/compile"
import type { JazzCanvasRecord } from "../jazz/jazz-canvas-api"
import type { ConfirmedBoardProjection as CommunityPageProjection } from "../view-data/confirmed-board"
import { object, markdown, kindOf as nodeType, isPageNote, createViewReadPort } from "../view-data/fields"
import { resolveTemplate, isEntityId, parseBlocks, type BlockRef, type ViewBlock } from "./view-registry"
import { scheduleSupplementEnabled } from "./schedule-supplement-flag"

const STANDALONE_TITLE = "DIM0 Community Page"
const MAX_DECLARATION_LENGTH = 16_000
const MAX_CARDS = 12

type PageSpec = Readonly<{
  blocks: readonly BlockRef[]
  /** Only the original chain format requires connector validation. */
  legacyLinkIds?: readonly string[]
}>

export type CommunityPageModel = Readonly<{
  appletId?: string
  template?: string
  chronicleRead?: Readonly<{ id: string; version: number }>
  blocks: readonly ViewBlock[]
}>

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


function parseStandalone(source: string): Record<string, unknown> | null {
  if (source.length > MAX_DECLARATION_LENGTH) return null
  try { return object(JSON.parse(source)) } catch { return null }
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
  const data = createViewReadPort(sourceRecords, configuration?.id,
    scheduleSupplementEnabled && snapshot.rootId === null && !snapshot.publicRead)
  let spec: PageSpec | null
  if (configuration) {
    const config = parseStandalone(markdown(configuration.payload.content))
    if (!config) return null
    if (previewAppletId !== undefined) {
      const declarations = findAppletDeclarations(sourceRecords)
      if (declarations.length !== 1 || declarations[0].id !== previewAppletId ||
          (declarations[0].value !== true && !parseSpec(declarations[0].value))) return null
    }
    const template = Object.hasOwn(config, "template") ? config.template : "cards"
    const blocks = resolveTemplate(template)?.project(config, data)
    return blocks && typeof template === "string" ? {
      ...(template !== "cards" ? { template } : {}),
      ...(template === "chronicle" ? { chronicleRead: { id: configuration.id, version: configuration.version } } : {}),
      blocks,
    } : null
  } else {
    const declarations = findAppletDeclarations(sourceRecords)
    if (declarations.length !== 1 || (previewAppletId !== undefined && declarations[0].id !== previewAppletId)) return null
    appletId = declarations[0].id
    spec = parseSpec(declarations[0].value)
  }
  if (!spec) return null

  const blocks: CommunityPageModel["blocks"][number][] = []
  for (const [index, ref] of spec.blocks.entries()) {
    const record = data.get(ref.entityId)
    if (!record || record.type !== "note") {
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
      fields: record.fields(ref.fields),
      ...(next ? { next } : {}),
    })
  }
  return { ...(appletId !== undefined ? { appletId } : {}), blocks }
}
