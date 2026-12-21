import { useMemo } from "react"
import { useCanvasStore } from "@canvas-harness/react"
import { useBoardAppStore } from "../harness/store/board-app-store"
import { ParticipantPage } from "./participant-page"
import { projectCommunityPage } from "./model"
import { useConfirmedBoardProjection } from "../view-data/confirmed-board"


type SurfaceProps = { density: "preview" | "full"; appletId?: string }


/** Read the same accepted projection while the current board and layer still match. */
function useCommunityPageModel(appletId?: string) {
  const store = useCanvasStore()
  const boardId = useBoardAppStore(state => state.boardId)
  const rootId = useBoardAppStore(state => state.rootId)
  const projection = useConfirmedBoardProjection(store)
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
