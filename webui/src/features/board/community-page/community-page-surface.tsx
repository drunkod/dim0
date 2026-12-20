import { useMemo } from "react"
import { useCanvasStore } from "@canvas-harness/react"
import { useBoardAppStore } from "../harness/store/board-app-store"
import { projectCommunityPage } from "./model"
import { useCommunityPageProjection } from "./projection"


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


/** One participant renderer; an Applet card only changes the available space. */
export function CommunityPageSurface({ density, appletId }: {
  density: "preview" | "full"
  appletId?: string
}) {
  const model = useCommunityPageModel(appletId)
  const compact = density === "preview"
  if (!model) return (
    <div role="status" data-community-page="unavailable" className="p-4 text-sm text-muted-foreground">
      Страница пока недоступна.
    </div>
  )
  return (
    <section
      aria-label={appletId ? "Предпросмотр страницы участника" : "Страница"}
      data-community-page={density}
      data-applet-id={model.appletId}
      className={compact ? "h-full overflow-y-auto p-3" : "mx-auto w-full max-w-3xl px-5 py-10 md:px-10"}
    >
      {appletId && <p className="mb-2 text-xs text-muted-foreground">Предпросмотр участника · выбранные записи</p>}
      <ol className={compact ? "space-y-2" : "space-y-4"}>
        {model.steps.map((step, index) => (
          <li key={step.id} data-entity-id={step.id} data-entity-version={step.version}>
            <article className={compact ? "rounded-lg border bg-card p-3" : "rounded-xl border bg-card p-5"}>
              <h2 className={compact ? "text-sm font-semibold" : "text-lg font-semibold"}>{step.title || index + 1}</h2>
              {step.text && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-muted-foreground">{step.text}</p>}
            </article>
            {step.next && (
              <div aria-hidden="true" data-link-id={step.next.id} data-link-version={step.next.version}
                className="my-1 pl-4 text-sm text-muted-foreground">↓</div>
            )}
          </li>
        ))}
      </ol>
    </section>
  )
}
