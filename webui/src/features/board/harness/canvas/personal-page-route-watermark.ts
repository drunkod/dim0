import type { VerifiedPersonalPageBinding } from "../../community-page/jazz-personal-page-bound-snapshot"
import type { ConfirmedPersonalPageRead } from "../../community-page/jazz-personal-page-read-source"
import type { NativePersonalPageSelection } from "./personal-page-native-owner"

type Evidence = {
  boardId: string | null | undefined
  rootId: string | null
  sessionRevision: object | null | undefined
  accountId?: string | null
  expectedPageId?: string | null
}
type Snapshot = ConfirmedPersonalPageRead["snapshot"]
export type PersonalPageVersionGate = Readonly<{
  accept(snapshot: Snapshot): boolean
  close(): void
}>

/** Remember only the most recent version and equality fingerprint for the verified route binding. */
export function createNativePersonalPageVersionWatermark() {
  let selection: NativePersonalPageSelection | null = null
  let watermark: {
    lifetimeId: string
    membershipEpoch: string
    last: { version: number; fingerprint: string } | null
  } | null = null
  let activeGate: object | null = null

  function observeRoute(next: Evidence) {
    if (selection && (next.boardId !== selection.boardId || next.rootId !== selection.rootId ||
        next.sessionRevision !== selection.sessionRevision ||
        (next.accountId !== undefined && next.accountId !== selection.accountId) ||
        (next.expectedPageId !== undefined && next.expectedPageId !== selection.expectedPageId))) {
      selection = null
      watermark = null
      activeGate = null
    }
  }

  return {
    observeRoute,
    observeSelection(next: NativePersonalPageSelection) {
      observeRoute(next)
      selection = next
    },
    bind(binding: VerifiedPersonalPageBinding): PersonalPageVersionGate {
      if (!selection || binding.accountId !== selection.accountId || binding.boardId !== selection.boardId ||
          binding.canonicalPageId !== selection.expectedPageId) return { accept: () => false, close: () => {} }
      if (!watermark || watermark.lifetimeId !== binding.lifetimeId || watermark.membershipEpoch !== binding.membershipEpoch) {
        watermark = { lifetimeId: binding.lifetimeId, membershipEpoch: binding.membershipEpoch, last: null }
      }
      const mark = watermark
      const token = {}
      activeGate = token
      return {
        accept(snapshot) {
          if (activeGate !== token || watermark !== mark || snapshot.membershipEpoch !== mark.membershipEpoch) return false
          const { version, rules } = snapshot
          const fingerprint = JSON.stringify([rules.hideOptionalDescription, rules.meetingPlace])
          if (mark.last && (version < mark.last.version ||
              (version === mark.last.version && fingerprint !== mark.last.fingerprint))) return false
          mark.last = { version, fingerprint }
          return true
        },
        close() { if (activeGate === token) activeGate = null },
      }
    },
  }
}

export type NativePersonalPageVersionWatermark = ReturnType<typeof createNativePersonalPageVersionWatermark>
