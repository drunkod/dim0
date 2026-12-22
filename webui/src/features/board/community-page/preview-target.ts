import type { ConfirmedBoardProjection } from "../view-data/confirmed-board"
import { kindOf, markdown } from "../view-data/fields"
import { configurationRows } from "./authoring"
import { isCommunityPageAppletSource, projectCommunityPage } from "./model"

/** Native creation opts into the ordinary Page renderer; no entity IDs or copied data in the JSX. */
export const COMMUNITY_PAGE_PREVIEW_SOURCE = "<Widget data={{ communityPage: true }}><div /></Widget>"

export type CommunityPreviewTarget =
  | { status: "unavailable" | "absent" | "ambiguous" | "invalid" }
  | { status: "existing"; id: string }

/**
 * Give the action a target only from the current host-admitted, accepted snapshot.
 * An absent target permits creation only after a native Page has been configured.
 * Keep the projector's one-declaration policy; never choose a duplicate by order.
 */
export function resolveCommunityPreviewTarget(snapshot: ConfirmedBoardProjection | null): CommunityPreviewTarget {
  if (!snapshot || snapshot.publicRead || !snapshot.accountId) return { status: "unavailable" }

  let id: string | undefined
  for (const record of configurationRows(snapshot)) {
    if (!Number.isSafeInteger(record.version) || record.version < 1 || kindOf(record) !== "applet" ||
        !isCommunityPageAppletSource(markdown(record.payload.content))) continue
    if (id !== undefined) return { status: "ambiguous" }
    id = record.id
  }

  if (id === undefined) return { status: projectCommunityPage(snapshot) ? "absent" : "unavailable" }
  // With a valid standalone config this is the same model as Page; otherwise only a
  // legacy declaration that actually supplies the native Page may serve as its preview.
  return projectCommunityPage(snapshot, id) ? { status: "existing", id } : { status: "invalid" }
}

/** Read-only convenience. Do not treat null as permission to create; use the status above. */
export function findCommunityPreviewTarget(snapshot: ConfirmedBoardProjection | null): string | null {
  const target = resolveCommunityPreviewTarget(snapshot)
  return target.status === "existing" ? target.id : null
}
