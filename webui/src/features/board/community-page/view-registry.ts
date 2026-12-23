import { inQueueFrame, readQueueHeader } from "./queue-rank"
import { isScheduleTimeZone, projectSchedule } from "./schedule"
import { projectCatalog } from "./catalog"
import { object, type AllowedField, type ProjectedField, type ViewReadPort } from "../view-data/fields"

/** Presentation-only slot for separately authored supplemental prose; not a readable board field. */
export type ViewField = ProjectedField | Readonly<{ name: "optionalDescription"; value: string }>

export type ViewBlock = Readonly<{
  blockId: string; entityId: string; version: number; fields: readonly ViewField[]
  /** Queue number from the canonical record, independent of view ordering. */
  officialRank?: number
  next?: Readonly<{ id: string; version: number }>
  timing?: Readonly<{ start: string; end?: string; scheduledStart?: string; timeZone: string }>
  phase?: "planned" | "live" | "archived"
}>
type Presentation = Readonly<{ title: string; caption: string; numbered: boolean }>
type Descriptor = Readonly<{
  presentation: Presentation
  project(config: Record<string, unknown>, data: ViewReadPort): readonly ViewBlock[] | null
}>
const allFields: readonly AllowedField[] = ["title", "text"]
export const cardsPresentation: Presentation = {
  title: "Community program", caption: "Records from the board", numbered: false,
}
const ID = /^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i
const BLOCK_ID = /^[a-zA-Z0-9_-]{1,64}$/
const MAX_CARDS = 12
type Field = AllowedField
export type BlockRef = Readonly<{ blockId: string; entityId: string; fields: readonly Field[] }>
export function isEntityId(value: unknown): value is string {
  return typeof value === "string" && ID.test(value)
}


export function parseBlocks(value: unknown): BlockRef[] | null {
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


const cards: Descriptor = {
  presentation: cardsPresentation,
  project(config, data) {
    if (Object.keys(config).some(k => k !== "blocks" && k !== "template")) return null
    const refs = parseBlocks(config.blocks)
    return refs && refs.flatMap(ref => {
      const row = data.get(ref.entityId)
      return row?.type === "note" ? [{ blockId: ref.blockId, entityId: row.id, version: row.version, fields: row.fields(ref.fields) }] : []
    })
  },
}
const queue: Descriptor = {
  presentation: { title: "Performance queue", caption: "Performance order", numbered: true },
  project(config, data) {
    if (Object.keys(config).length !== 2 || typeof config.frameId !== "string") return null
    const frame = data.get(config.frameId)
    if (!frame?.bounds || frame.type !== "frame") return null
    const chosen: (ViewBlock & { officialRank: number })[] = []
    for (const row of data.rows()) {
      if (!inQueueFrame(row, frame.bounds)) continue
      const fields = row.fields(allFields)
      const text = fields.find(f => f.name === "text")?.value ?? ""
      const token = readQueueHeader(text)
      if (!token) continue
      chosen.push({
        blockId: row.id, entityId: row.id, version: row.version, officialRank: token.rank,
        fields: fields.map(f => f.name === "text" ? { ...f, value: f.value.slice(token.length).trim() } : f),
      })
    }
    chosen.sort((a, b) => a.officialRank - b.officialRank ||
      (a.entityId < b.entityId ? -1 : a.entityId === b.entityId ? 0 : 1))
    return chosen
  },
}
const registry: ReadonlyMap<string, Descriptor> = new Map([["cards", cards], ["performance-queue", queue], ["catalog", {
  presentation: { title: "Community catalog", caption: "Records from the frame", numbered: false }, project: projectCatalog,
}], ["schedule", {
  presentation: { title: "Community schedule", caption: "Events from the board", numbered: false }, project: projectSchedule,
}], ["chronicle", {
  presentation: { title: "Community chronicle", caption: "From preparation to archive", numbered: false },
  // The host reads actual rows only from the private server DTO. This descriptor
  // merely validates presentation configuration, never reads raw note text.
  project(config, data) {
    return config.template === "chronicle" && Object.keys(config).length === 3 && typeof config.frameId === "string" &&
      data.get(config.frameId)?.type === "frame" && isScheduleTimeZone(config.timeZone) ? [] : null
  },
}]])
export function resolveTemplate(id: unknown): Descriptor | undefined {
  return typeof id === "string" ? registry.get(id) : undefined
}
