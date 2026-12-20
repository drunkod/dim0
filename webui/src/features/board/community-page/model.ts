import { compileApplet } from "@/features/applet/compile"
import type { JazzCanvasRecord } from "../jazz/jazz-canvas-api"
import type { CommunityPageProjection } from "./projection"


const ID = /^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i
const PAGE_NOTE_TYPES = new Set(["rectangle", "text"])
const MAX_CARDS = 12

type PageSpec = Readonly<{ noteIds: readonly string[]; linkIds: readonly string[] }>

export type CommunityPageModel = Readonly<{
  appletId: string
  steps: readonly Readonly<{
    id: string
    version: number
    title: string
    text: string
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
  if (!source.includes("communityPage") || source.length > 16_000) return null
  const compiled = compileApplet(source)
  if (!compiled.ok || !compiled.tree.scopes.data || !Object.hasOwn(compiled.tree.scopes.data, "communityPage")) return null
  return { value: compiled.tree.scopes.data.communityPage }
}


/** Recognize explicit JSX opt-in even if the declared IDs cannot be shown. */
export function isCommunityPageAppletSource(source: string): boolean {
  return declaredPage(source) !== null
}


function parseSpec(value: unknown): PageSpec | null {
  const config = object(value)
  if (!config || Object.keys(config).length !== 2) return null
  const { noteIds, linkIds } = config
  const ids = (v: unknown): v is string[] =>
    Array.isArray(v) && v.every(id => typeof id === "string" && ID.test(id)) && new Set(v).size === v.length
  if (!ids(noteIds) || !ids(linkIds) || noteIds.length < 2 || noteIds.length > MAX_CARDS ||
      linkIds.length !== noteIds.length - 1) return null
  return { noteIds, linkIds }
}


function nodeType(record: JazzCanvasRecord): unknown {
  return record.kind === "node" && record.payload.type === "note" ? object(record.payload.style)?.type : null
}


/** Build the same bounded participant view for the native page and for its one designated Applet. */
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
  const declarations = sourceRecords.flatMap(record => {
    const declaration = nodeType(record) === "applet" ? declaredPage(markdown(record.payload.content)) : null
    return declaration ? [{ id: record.id, value: declaration.value }] : []
  })
  if (declarations.length !== 1 || (previewAppletId && declarations[0].id !== previewAppletId)) return null
  const spec = parseSpec(declarations[0].value)
  if (!spec) return null

  const steps: CommunityPageModel["steps"][number][] = []
  for (const [index, id] of spec.noteIds.entries()) {
    const record = records.get(id)
    const type = record && nodeType(record)
    if (!record || typeof type !== "string" || !PAGE_NOTE_TYPES.has(type)) return null
    const nextNote = spec.noteIds[index + 1]
    const connector = nextNote === undefined ? undefined : records.get(spec.linkIds[index])
    if (nextNote !== undefined && (!connector || connector.kind !== "link" || connector.payload.type !== "link" ||
        connector.payload.source !== id || connector.payload.target !== nextNote)) return null
    steps.push({
      id, version: record.version,
      title: markdown(record.payload.label).trim().slice(0, 240),
      text: markdown(record.payload.content).trim().slice(0, 2_000),
      ...(connector ? { next: { id: connector.id, version: connector.version } } : {}),
    })
  }
  return { appletId: declarations[0].id, steps }
}
