import type { ConfirmedPersonalPageRead } from "./jazz-personal-page-read-source"

/**
 * This type describes evidence supplied by an already verified first-party
 * port. It is not authority, and may not be made from rootId, raw GET JSON,
 * a signal, or a cached presentation. Rotate the opaque revision on each
 * new activation (including reacquisition of the same tuple).
 */
export type VerifiedPersonalPageBinding = Readonly<{
  accountId: string
  boardId: string
  canonicalPageId: string
  lifetimeId: string
  membershipEpoch: string
  authorityRevision: object
}>

/** Attach the binding captured for this request, not the binding current when it resolves. */
export type BoundPersonalPageRead = Readonly<{
  binding: VerifiedPersonalPageBinding
  value: unknown
}>

const bindingFields = ["accountId", "boardId", "canonicalPageId", "lifetimeId", "membershipEpoch"] as const
const noSharedMarkers: ConfirmedPersonalPageRead["optionalDescriptions"] = Object.freeze([])
const object = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

function complete(binding: VerifiedPersonalPageBinding): boolean {
  return object(binding) && object(binding.authorityRevision) &&
    bindingFields.every(field => typeof binding[field] === "string" && binding[field].trim().length > 0)
}

/**
 * Use privately inside a single trusted port, once per confirmed binding.
 * The current pilot read contains only epoch, version and personal rules;
 * it cannot confirm identity on its own or supply shared description marks.
 * Null hides subordinate presentation but does not erase the version fence.
 */
export function createBoundPersonalPageSnapshotMapper(
  binding: VerifiedPersonalPageBinding,
  acceptSnapshot?: (snapshot: ConfirmedPersonalPageRead["snapshot"]) => boolean,
) {
  const expected = complete(binding) ? Object.freeze({ ...binding }) : null
  let last: ConfirmedPersonalPageRead["snapshot"] | undefined

  return (read: BoundPersonalPageRead | null): ConfirmedPersonalPageRead | null => {
    if (!expected || !read || !complete(read.binding) ||
        read.binding.authorityRevision !== expected.authorityRevision ||
        !bindingFields.every(field => read.binding[field] === expected[field]) ||
        !object(read.value)) return null

    const { membershipEpoch, version, rules } = read.value
    if (membershipEpoch !== expected.membershipEpoch ||
        typeof version !== "number" || !Number.isInteger(version) ||
        version < 0 || version > 2_147_483_647 || !object(rules)) return null

    const { hideOptionalDescription, meetingPlace } = rules
    if (typeof hideOptionalDescription !== "boolean" ||
        (meetingPlace !== "normal" && meetingPlace !== "first")) return null

    if (last && (version < last.version ||
        (version === last.version && (last.rules.hideOptionalDescription !== hideOptionalDescription ||
          last.rules.meetingPlace !== meetingPlace)))) return null

    const snapshot = Object.freeze({
      membershipEpoch,
      version,
      rules: Object.freeze({ hideOptionalDescription, meetingPlace }),
    })
    if (acceptSnapshot && !acceptSnapshot(snapshot)) return null
    last = snapshot
    // "meetingPlace" is carried as a rule only. Do not infer a placement,
    // a marker, or any shared time/place/order/rank from this snapshot.
    return { snapshot, optionalDescriptions: noSharedMarkers }
  }
}
