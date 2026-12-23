import type { CommunityPageModel } from "./model"

export type JazzPersonalPageRules = Readonly<{
  hideOptionalDescription: boolean
  meetingPlace: "normal" | "first"
}>

export type OptionalScheduleDescription = Readonly<{
  blockId: string
  entityId: string
  version: number
}>

export type JazzPersonalPagePresentation = Readonly<{
  /** Identity of the currently mounted authenticated bridge context. */
  activeBind: object | null
  personal: Readonly<{
    bind: object
    admitted: true
    rules: JazzPersonalPageRules
  }> | null
  /** Legacy read-port shape only; these markers never make shared generic text optional. */
  optionalDescriptions: readonly OptionalScheduleDescription[]
}>

type ScheduleViewBlock = CommunityPageModel["blocks"][number]

function typedScheduleMarker(block: ScheduleViewBlock): OptionalScheduleDescription | null {
  if (!block.timing) return null
  const fields = block.fields.filter(field => field.name === "optionalDescription")
  if (fields.length !== 1 || typeof fields[0]?.value !== "string" || !fields[0].value.trim()) return null
  return { blockId: block.blockId, entityId: block.entityId, version: block.version }
}

/** Shared projection only. Neither personal GET snapshots nor text supply markers. */
export function projectTypedOptionalDescriptionMarkers(
  model: CommunityPageModel | null,
): readonly OptionalScheduleDescription[] {
  return model?.template === "schedule"
    ? model.blocks.flatMap(block => {
      const marker = typedScheduleMarker(block)
      return marker ? [marker] : []
    })
    : []
}

const markerKey = ({ blockId, entityId, version }: OptionalScheduleDescription) =>
  JSON.stringify([blockId, entityId, version])

/**
 * Project an already admitted personal snapshot, never a request or receipt.
 * The caller must replace the opaque bind on every context change and clear
 * personal state on retirement. This function is not an authorization check.
 */
export function projectJazzPersonalPage(
  model: CommunityPageModel | null,
  surface: "personal-full-page" | "shared-preview" | "board",
  { activeBind, personal }: JazzPersonalPagePresentation,
): CommunityPageModel | null {
  if (!model || surface !== "personal-full-page" || model.template !== "schedule" ||
      !activeBind || personal?.admitted !== true || personal.bind !== activeBind ||
      personal.rules.hideOptionalDescription !== true) return model

  // The shared Schedule producer validates and projects this separately
  // authored slot on the current record. Generic text may contain the required
  // meeting place. Never use an old marker or the meetingPlace preference to
  // remove, relabel or move shared information.
  const markers = new Set(projectTypedOptionalDescriptionMarkers(model).map(markerKey))
  if (!markers.size) return model
  let changed = false
  const blocks = model.blocks.map(block => {
    const marker = typedScheduleMarker(block)
    if (!marker || !markers.has(markerKey(marker))) return block
    changed = true
    return { ...block, fields: block.fields.filter(field => field.name !== "optionalDescription") }
  })
  return changed ? { ...model, blocks } : model
}
