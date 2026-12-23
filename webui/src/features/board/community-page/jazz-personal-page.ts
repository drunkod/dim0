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
  /** Explicit optional-description markers from the confirmed Page composition. */
  optionalDescriptions: readonly OptionalScheduleDescription[]
}>

/**
 * Project an already admitted personal snapshot, never a request or receipt.
 * The caller must replace the opaque bind on every new context and clear
 * personal state on retirement. This function is not an authorization check.
 */
export function projectJazzPersonalPage(
  model: CommunityPageModel | null,
  surface: "personal-full-page" | "shared-preview" | "board",
  { activeBind, personal, optionalDescriptions }: JazzPersonalPagePresentation,
): CommunityPageModel | null {
  if (!model || surface !== "personal-full-page" || model.template !== "schedule" ||
      !activeBind || personal?.admitted !== true || personal.bind !== activeBind ||
      personal.rules.hideOptionalDescription !== true || !optionalDescriptions.length) return model

  // Schedule isolates its free-form description, but it can hold required content.
  // Only an explicit marker for the exact shared record revision makes it optional.
  // Other templates use generic text. Wave 9 has no typed meeting-place placement;
  // the admitted meetingPlace rule must not reorder or relabel any shared record.
  let changed = false
  const blocks = model.blocks.map(block => {
    if (!block.timing || !block.fields.some(field => field.name === "text")) return block
    const markers = optionalDescriptions.filter(marker =>
      marker.blockId === block.blockId && marker.entityId === block.entityId && marker.version === block.version,
    )
    if (markers.length !== 1) return block
    changed = true
    return { ...block, fields: block.fields.filter(field => field.name !== "text") }
  })
  return changed ? { ...model, blocks } : model
}
