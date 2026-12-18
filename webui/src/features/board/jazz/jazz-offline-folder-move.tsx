import { useState } from "react"
import { Button } from "@/components/ui/button"
import { useCopy } from "@/i18n"
import type { JazzBoardReplicaRecord } from "../persist/local/idb"
import { offlineNodeTitle } from "./jazz-offline-access"
import { readOfflineIdentity, sameOfflineIdentity } from "./jazz-offline-identity"
import { reparentOverlay, reparentTargets } from "./jazz-offline-reparent-journal"
import type { ReplicaScope } from "./jazz-offline-replica"
import { ownsCopy, scopeId, type FolderMove } from "./use-offline-folder-move"


/** Offer exact downloaded IDs, including when two root folders have the same title. */
export function OfflineFolderPicker({ record, scope, note, move }: {
  record: JazzBoardReplicaRecord, scope: ReplicaScope, note: string, move: FolderMove
}) {
  const { t } = useCopy()
  const [target, setTarget] = useState("")
  if (!move.canStartFolderMove || navigator.onLine || !ownsCopy(record, scope)) return null
  const targets = reparentTargets(record, note)
  if (!targets.length) return null
  return <div className="mt-2 grid gap-2">
    <label>{t("Destination folder")}
      <select aria-label={t("Destination folder")} value={target} onChange={event => setTarget(event.target.value)}
        className="block w-full min-w-0 rounded-md border bg-background p-2">
        <option value="">{t("Choose a folder")}</option>
        {targets.map(folder => <option key={folder.id} value={folder.id}>
          {offlineNodeTitle(folder.payload)} ({folder.id})
        </option>)}
      </select>
    </label>
    <Button variant="outline" disabled={!targets.some(row => row.id === target)}
      onClick={() => void move.write(record, { kind: "save", note, target })}>{t("Save folder move")}</Button>
  </div>
}


/** Keep the pending action visible on every layer, even after its source is empty.
 * Lost access exposes neither the downloaded titles nor a new write action. */
export function OfflineFolderStatus({ record, scope, move }: {
  record?: JazzBoardReplicaRecord, scope: ReplicaScope, move: FolderMove
}) {
  const { t } = useCopy()
  const { entry } = move
  if (!sameOfflineIdentity(scope, readOfflineIdentity())) return null
  const error = move.failed && <p role="alert">{t("Could not update the folder move. Reopen this board.")}</p>
  if (!entry || scopeId(entry) !== scopeId(scope)) return error || null
  const allowed = record && ownsCopy(record, scope)
  const attention = !allowed || entry.state === "conflict" || reparentOverlay(record, entry) === record
  const title = (id: string) => {
    const row = record?.snapshot.entities.find(candidate => candidate.id === id)
    return row ? offlineNodeTitle(row.payload) : id
  }
  return <section className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm break-words"
    data-testid="offline-folder-move-status" data-state={entry.state}>
    <p role="status">{t(attention ? "Folder move needs attention" : "Folder move pending")}</p>
    {allowed && <p>{title(entry.entityId)}: {title(entry.sourceParentId)} → {title(entry.destinationParentId)}</p>}
    {allowed && !navigator.onLine && entry.state === "pending" && <Button variant="outline" disabled={move.busy}
      onClick={() => void move.write(record, { kind: "cancel", entry })}>{t("Cancel folder move")}</Button>}
    {!attention && navigator.onLine && !move.busy &&
      <Button variant="outline" onClick={move.retry}>{t("Retry folder move")}</Button>}
    {allowed && navigator.onLine && entry.state === "conflict" && <Button variant="outline" disabled={move.busy}
      onClick={() => void move.write(record, { kind: "resolve", entry })}>{t("Discard rejected move and refresh")}</Button>}
    {error}
  </section>
}
