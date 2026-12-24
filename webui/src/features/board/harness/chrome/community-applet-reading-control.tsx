import { useMemo } from "react"
import type { Node } from "@canvas-harness/core"
import { useCanvasStore } from "@canvas-harness/react"
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { useCopy } from "@/i18n"
import { CommunityPageSurface } from "../../community-page/community-page-surface"
import { projectCommunityPage } from "../../community-page/model"
import { useConfirmedBoardProjection } from "../../view-data/confirmed-board"
import { kindOf, markdown, object } from "../../view-data/fields"
import { useBoardAppStore } from "../store/board-app-store"

/** Only the existing, bound participant projection, never the source/inspector or private Page. */
export function CommunityAppletReadingControl({ node }: { node: Node }) {
  const { t } = useCopy()
  const store = useCanvasStore()
  const snapshot = useConfirmedBoardProjection(store)
  const boardId = useBoardAppStore(s => s.boardId)
  const rootId = useBoardAppStore(s => s.rootId)
  const role = useBoardAppStore(s => s.boardRole)
  const visibility = useBoardAppStore(s => s.boardVisibility)
  const id = String(node.id)
  const readable = useMemo(() => {
    if (!snapshot?.nativeRole || snapshot.publicRead || visibility !== "private" || !role ||
        snapshot.boardId !== boardId || snapshot.rootId !== rootId || node.hidden || node.type !== "applet") return false
    const data = object(node.data)
    const row = snapshot.records.find(row => row.id === id)
    if (!data || data.graphUid !== boardId || (data.parentId ?? null) !== rootId ||
        !row || kindOf(row) !== "applet" || markdown(row.payload.content) !== node.content ||
        (row.payload.version !== undefined && data.version !== row.payload.version)) return false
    return projectCommunityPage(snapshot, id) !== null
  }, [snapshot, boardId, rootId, role, visibility, node, id])
  if (!readable || !snapshot) return null

  // Changing participant/board/layer/Applet closes the old dialog rather than retargeting it.
  return <Dialog key={JSON.stringify([snapshot.accountId, boardId, rootId, id])}>
    <DialogTrigger className="shrink-0 rounded-md bg-background px-2 py-2 text-xs font-medium text-card-foreground hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring">
      {t("Read full preview")}
    </DialogTrigger>
    <DialogContent className="max-h-[calc(100dvh-2rem)] min-w-0 grid-rows-[auto_minmax(0,1fr)] overflow-hidden p-3 sm:max-w-3xl">
      <DialogTitle className="pr-10">{t("Participant page preview")}</DialogTitle>
      <div className="min-w-0 overflow-auto [overflow-wrap:anywhere]">
        <CommunityPageSurface density="full" appletId={id} />
      </div>
    </DialogContent>
  </Dialog>
}
