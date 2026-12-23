import { useCopy } from "@/i18n"
import { CommunityPreviewControl } from "./preview-control"
import { QueueRankSection } from "./queue-rank-editor"
import { CommunityEventEditor } from "./event-editor"
import { useChronicleRead } from "./chronicle-read"
import { projectChronicle } from "./chronicle"
import { useMemo, useState, useSyncExternalStore } from "react"
import { useCanvasStore } from "@canvas-harness/react"
import type { CanvasStore } from "@canvas-harness/core"
import { useBoardAppStore } from "../harness/store/board-app-store"
import { JazzCanvasApiError, patchJazzCanvasMarkdown, writeJazzNote } from "../jazz/jazz-canvas-api"
import { readConfirmedBoardProjection, useConfirmedBoardProjection, type ConfirmedBoardProjection } from "../view-data/confirmed-board"
import { ParticipantPage } from "./participant-page"
import { projectCommunityPage, type CommunityPageModel } from "./model"
import { CommunityViewBuilder } from "./view-builder"
import { projectJazzPersonalPage } from "./jazz-personal-page"
import { personalPageResource, type PrivatePageUiScope, type VerifiedPersonalPageSource } from "./jazz-personal-page-source"
import { applyPersonalLayout, loadPersonalLayout, savePersonalLayout, type PersonalLayout } from "./personal-layout"
import { configurationId, configurationTitle, readAuthoring, readEventEditor, sameConfiguration, validatedBody, type AuthoringState } from "./authoring"

export type { VerifiedPersonalPageSource } from "./jazz-personal-page-source"

type SurfaceProps = {
  density: "preview" | "full"
  appletId?: string
  native?: boolean
  verifiedPersonalPage?: VerifiedPersonalPageSource
}

const noPresentation = () => null
const noSubscription = () => () => {}

function useVerifiedPersonalPage(source: VerifiedPersonalPageSource | undefined, scope: PrivatePageUiScope) {
  const { accountId, boardId, rootId } = scope
  const authorityRevision = source?.authorityRevision
  const resource = useMemo(() =>
    source && authorityRevision
      ? personalPageResource(source, Object.freeze({ accountId, boardId, rootId }), authorityRevision)
      : null,
    [source, accountId, boardId, rootId, authorityRevision])
  return useSyncExternalStore(resource?.subscribe ?? noSubscription, resource?.getSnapshot ?? noPresentation, noPresentation)
}

/** Applet and native view receive the same base model; only the native page may personalize it. */
export function CommunityPageSurface({ density, appletId, native, verifiedPersonalPage }: SurfaceProps) {
  const store = useCanvasStore()
  const boardId = useBoardAppStore(state => state.boardId)
  const rootId = useBoardAppStore(state => state.rootId)
  const visibility = useBoardAppStore(state => state.boardVisibility)
  const role = useBoardAppStore(state => state.boardRole)
  const incoming = useConfirmedBoardProjection(store)
  // Admission is product policy for the whole Community surface, not a Jazz ACL.
  // Never project Page/Applet records using a stale scope or an unconfirmed role.
  const admittedRole = role === "owner" || role === "member" || role === "viewer"
  const snapshot = visibility === "private" && admittedRole && incoming &&
    !incoming.publicRead && incoming.boardId === boardId && incoming.rootId === (rootId ?? null)
    ? incoming : null
  const baseModel = useMemo(() => projectCommunityPage(snapshot, appletId), [snapshot, appletId])
  const request = baseModel?.chronicleRead ?? null
  const chronicle = useChronicleRead(snapshot, request)
  const model = useMemo(() => baseModel?.template === "chronicle"
    ? chronicle && request ? { ...baseModel, blocks: projectChronicle(chronicle) } : null
    : baseModel, [baseModel, request, chronicle])
  if (native && appletId === undefined && density === "full" && snapshot) {
    const scopeKey = JSON.stringify([snapshot.accountId, snapshot.boardId, snapshot.rootId])
    return <PrivatePage key={verifiedPersonalPage ? scopeKey + ":jazz" : scopeKey}
      store={store} snapshot={snapshot} model={model}
      canConfigure={!verifiedPersonalPage && (role === "owner" || role === "member")}
      verifiedPersonalPage={verifiedPersonalPage} />
  }
  return <ParticipantPage model={model} density={density} previewAppletId={appletId} />
}

function PrivatePage({ model, snapshot, store, canConfigure, verifiedPersonalPage }: { model: CommunityPageModel | null
  snapshot: ConfirmedBoardProjection; store: CanvasStore; canConfigure: boolean; verifiedPersonalPage?: VerifiedPersonalPageSource }) {
  const { t } = useCopy()
  const writable = useBoardAppStore(state => state.canEdit)
  const [layout, setLayout] = useState<PersonalLayout>(() => verifiedPersonalPage ? {} : loadPersonalLayout(snapshot))
  const presentation = useVerifiedPersonalPage(model?.template === "schedule" ? verifiedPersonalPage : undefined, snapshot)
  const displayedModel = verifiedPersonalPage
    ? presentation ? projectJazzPersonalPage(model, "personal-full-page", presentation) : model
    : model ? applyPersonalLayout(model, layout) : null
  const [editing, setEditing] = useState<AuthoringState | null>(null)
  const [eventSource, setEventSource] = useState<{ base: AuthoringState; editor: NonNullable<ReturnType<typeof readEventEditor>> } | null>(null)
  const [notice, setNotice] = useState<string>()
  const latest = useMemo(() => canConfigure ? readAuthoring(snapshot) : null, [snapshot, canConfigure])
  const eventEditor = useMemo(() => latest ? readEventEditor(snapshot, latest) : null, [snapshot, latest])
  const choices = useMemo(() => latest ? Array.from(latest.data.rows(), row => ({
    id: row.id, kind: row.type, title: row.fields(["title"])[0]?.value || "",
  })) : [], [latest])
  const changeLayout = (next: PersonalLayout) => {
    if (verifiedPersonalPage) return
    const saved = savePersonalLayout(snapshot, next)
    setLayout(next)
    setNotice(saved ? undefined : t("The settings apply until you close the page: the browser did not allow saving them."))
  }
  const saveConfig = async (config: unknown) => {
    if (!editing) return
    const base = editing
    const stillCurrent = () => {
      const current = readConfirmedBoardProjection(store)
      const state = useBoardAppStore.getState()
      if (!current || current.publicRead || current.boardId !== snapshot.boardId ||
          current.accountId !== snapshot.accountId || current.rootId !== snapshot.rootId ||
          state.boardId !== snapshot.boardId || (state.rootId ?? null) !== snapshot.rootId ||
          state.boardVisibility !== "private" || (state.boardRole !== "owner" && state.boardRole !== "member"))
        throw new Error(t("Configuration access or the active board changed."))
      const authoring = readAuthoring(current)
      if (!sameConfiguration(base, authoring)) throw new Error(t("Someone changed the configuration on the board. Close it and open it again."))
      const body = validatedBody(config, authoring)
      if (!body) throw new Error(t("Check the selected notes, fields and frame."))
      return body
    }
    const { boardId, rootId, accountId } = snapshot
    try {
      if (base.current) {
        const content_markdown = stillCurrent()
        await patchJazzCanvasMarkdown(boardId, base.current.id, base.current.version, crypto.randomUUID(),
          { content_markdown }, accountId)
      } else {
        const id = await configurationId(boardId, rootId)
        await writeJazzNote(boardId, { id, title: configurationTitle, markdown: stillCurrent(),
          x: 0, y: 0, note_type: "text", parent_id: rootId }, accountId)
      }
    } catch (error) {
      if (error instanceof JazzCanvasApiError && error.status === 409)
        throw new Error(t("The configuration changed in another window. Your input was not submitted again."))
      throw error
    }
  }
  const saveEvent = async (id: string, version: number, content_markdown: string) => {
    const current = readConfirmedBoardProjection(store)
    const state = useBoardAppStore.getState()
    if (!eventSource || !current || current.publicRead || current.boardId !== snapshot.boardId ||
        current.accountId !== snapshot.accountId || current.rootId !== snapshot.rootId ||
        state.boardId !== snapshot.boardId || (state.rootId ?? null) !== snapshot.rootId ||
        state.boardVisibility !== "private" || (state.boardRole !== "owner" && state.boardRole !== "member"))
      throw new Error(t("Event editing access or the active board changed."))
    const authoring = readAuthoring(current)
    if (!sameConfiguration(eventSource.base, authoring))
      throw new Error(t("The frame or view settings changed. Close the form and open it again."))
    const selected = readEventEditor(current, authoring)?.choices.find(item => item.id === id)
    if (!selected || selected.version !== version) throw new Error(t("Someone changed the event on the board. Your input is still in the form."))
    if (content_markdown.length > 16_000) throw new Error(t("The description is too long."))
    try {
      await patchJazzCanvasMarkdown(current.boardId, id, version, crypto.randomUUID(), { content_markdown }, current.accountId)
    } catch (error) {
      if (error instanceof JazzCanvasApiError && error.status === 409)
        throw new Error(t("The event changed in another window. Your input is still in the form."))
      throw error
    }
  }
  return <>
    <div className="mx-auto flex w-full max-w-3xl flex-wrap items-start gap-4 px-5 pt-4 md:px-10">
      {model && !verifiedPersonalPage && <details className="text-sm">
        <summary className="cursor-pointer">{t("Personal view")}</summary>
        <p className="mt-1 text-xs text-muted-foreground">{t("Only in this browser and only on your screen")}</p>
        <label className="mt-2 block"><input type="checkbox" checked={layout.order === "reverse"}
          onChange={event => changeLayout({ ...layout, order: event.target.checked ? "reverse" : "default" })} /> {t("Reverse order")}</label>
        <label className="mt-1 block"><input type="checkbox" checked={layout.hideDetails === true}
          onChange={event => changeLayout({ ...layout, hideDetails: event.target.checked })} /> {t("Hide descriptions")}</label>
        {notice && <p role="status">{notice}</p>}
      </details>}
      {canConfigure && latest && !editing && !eventSource && <button className="rounded border px-2 py-1 text-sm" type="button"
        disabled={latest.conflict} onClick={() => setEditing(latest)}>{t("Configure page")}</button>}
      {canConfigure && writable && latest && !latest.conflict && !editing && !eventSource &&
        <CommunityPreviewControl store={store} snapshot={snapshot} />}
      {canConfigure && writable && !editing && !eventSource &&
        <QueueRankSection store={store} snapshot={snapshot} canConfigure={canConfigure} />}
      {canConfigure && eventEditor && latest && !editing && !eventSource &&
        <button className="rounded border px-2 py-1 text-sm" type="button" disabled={!eventEditor.choices.length}
          onClick={() => setEventSource({ base: latest, editor: eventEditor })}>{t("Edit event")}</button>}
      {canConfigure && eventEditor && latest && !editing && !eventSource && !eventEditor.choices.length &&
        <p role="status" className="text-sm text-muted-foreground">{t("No events are available to edit.")}</p>}
      {canConfigure && latest?.conflict && <p role="status">{t("This layer has two page configurations. Keep only one configuration note on the board.")}</p>}
    </div>
    {canConfigure && editing && <div className="mx-auto w-full max-w-3xl px-5 md:px-10">
      <CommunityViewBuilder initialConfig={editing.value} choices={choices} onSave={saveConfig} onClose={() => setEditing(null)} />
    </div>}
    {canConfigure && eventSource && <div className="mx-auto w-full max-w-3xl px-5 md:px-10">
      <CommunityEventEditor template={eventSource.editor.template} timeZone={eventSource.editor.timeZone}
        choices={eventEditor && latest && sameConfiguration(eventSource.base, latest) ? eventEditor.choices : eventSource.editor.choices}
        onSave={saveEvent} onClose={() => setEventSource(null)} />
    </div>}
    <ParticipantPage model={displayedModel} density="full"
      setupNeeded={!!(canConfigure && latest && !latest.current && !latest.conflict)} />
  </>
}
