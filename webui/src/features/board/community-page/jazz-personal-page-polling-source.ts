import {
  createBoundPersonalPageSnapshotMapper,
  type BoundPersonalPageRead,
  type VerifiedPersonalPageBinding,
} from "./jazz-personal-page-bound-snapshot.ts"
import { createConfirmedPersonalPagePollingPort } from "./jazz-personal-page-polling-port.ts"
import { createVerifiedPersonalPageReadSource } from "./jazz-personal-page-read-source.ts"
import type { PrivatePageUiScope, VerifiedPersonalPageSource } from "./jazz-personal-page-source"

// This composes an already verified first-party client binding. The product
// caller must associate each same-origin read with the binding at dispatch,
// retire the source on authorization loss, and supply a new source/revision
// for reacquisition. No endpoint, credentials, Watch, or product mount here.
export function createVerifiedPersonalPagePollingSource({
  binding, rootId, read, schedule, acceptSnapshot,
}: Readonly<{
  binding: VerifiedPersonalPageBinding
  rootId: PrivatePageUiScope["rootId"]
  read: (signal: AbortSignal) => Promise<BoundPersonalPageRead | null>
  schedule?: NonNullable<Parameters<typeof createConfirmedPersonalPagePollingPort>[0]["schedule"]>
  acceptSnapshot?: NonNullable<Parameters<typeof createBoundPersonalPageSnapshotMapper>[1]>
}>): VerifiedPersonalPageSource {
  const expected = Object.freeze({ ...binding })
  const map = createBoundPersonalPageSnapshotMapper(expected, acceptSnapshot)
  let owner: AbortSignal | undefined
  return createVerifiedPersonalPageReadSource({
    authorityRevision: expected.authorityRevision,
    open(scope) {
      if (scope.accountId !== expected.accountId ||
          scope.boardId !== expected.boardId || scope.rootId !== rootId ||
          (owner && !owner.aborted)) return null
      const port = createConfirmedPersonalPagePollingPort({
        schedule,
        read: async signal => {
          const result = await read(signal)
          return signal.aborted ? null : map(result)
        },
      })
      return {
        read: port.read,
        async poll(signal, observer) {
          if (owner && !owner.aborted) throw new Error("Personal Page already has a polling lease")
          owner = signal
          try {
            const close = await port.poll(signal, observer)
            return () => {
              if (owner === signal) owner = undefined
              close()
            }
          } catch (error) {
            if (owner === signal) owner = undefined
            throw error
          }
        },
      }
    },
  })
}
