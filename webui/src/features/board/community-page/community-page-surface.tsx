import { useMemo } from "react"
import { useCanvasStore } from "@canvas-harness/react"
import { useBoardAppStore } from "../harness/store/board-app-store"
import { projectCommunityPage, type CommunityPageModel } from "./model"
import { useCommunityPageProjection } from "./projection"


type SurfaceProps = { density: "preview" | "full"; appletId?: string }


/** Read the same accepted projection while the current board and layer still match. */
function useCommunityPageModel(appletId?: string) {
  const store = useCanvasStore()
  const boardId = useBoardAppStore(state => state.boardId)
  const rootId = useBoardAppStore(state => state.rootId)
  const projection = useCommunityPageProjection(store)
  return useMemo(() => projectCommunityPage(
    projection?.boardId === boardId && projection.rootId === (rootId ?? null) ? projection : null,
    appletId,
  ), [projection, boardId, rootId, appletId])
}


/** The binding owns subscriptions; the participant renderer only receives selected fields. */
export function CommunityPageSurface({ density, appletId }: SurfaceProps) {
  const model = useCommunityPageModel(appletId)
  return <ParticipantPage model={model} density={density} previewAppletId={appletId} />
}


function ParticipantPage({ model, density, previewAppletId }: {
  model: CommunityPageModel | null
  density: SurfaceProps["density"]
  previewAppletId?: string
}) {
  const compact = density === "preview"
  const isPreview = previewAppletId !== undefined
  if (!model) return (
    <div role="status" data-community-page="unavailable" className="p-4 text-sm text-muted-foreground">
      Страница пока недоступна.
    </div>
  )
  return (
    <section
      aria-label={isPreview ? "Предпросмотр страницы участника" : "Страница"}
      data-community-page={density}
      data-applet-id={previewAppletId ?? model.appletId}
      className={compact ? "h-full overflow-y-auto p-3" : "mx-auto w-full max-w-3xl px-5 py-10 md:px-10"}
    >
      {isPreview && <p className="mb-2 text-xs text-muted-foreground">Предпросмотр участника · выбранные записи</p>}
      {model.blocks.length === 0 && <p role="status" className="text-sm text-muted-foreground">Пока нет записей.</p>}
      <ol className={compact ? "space-y-2" : "space-y-4"}>
        {model.blocks.map((block, index) => (
          <li key={block.blockId} data-block-id={block.blockId} data-entity-id={block.entityId} data-entity-version={block.version}>
            <article className={compact ? "rounded-lg border bg-card p-3" : "rounded-xl border bg-card p-5"}>
              {block.fields.map(({ name, value }) => name === "title"
                ? <h2 key={name} className={compact ? "text-sm font-semibold" : "text-lg font-semibold"}>{value || index + 1}</h2>
                : value && <p key={name} className="mt-1 whitespace-pre-wrap break-words text-sm text-muted-foreground">{value}</p>)}
            </article>
            {block.next && (
              <div aria-hidden="true" data-link-id={block.next.id} data-link-version={block.next.version}
                className="my-1 pl-4 text-sm text-muted-foreground">↓</div>
            )}
          </li>
        ))}
      </ol>
    </section>
  )
}
