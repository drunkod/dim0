import { nodeAABB, type NodeId } from "@canvas-harness/core"
import { useCanvasStore, useNodes, useSelection } from "@canvas-harness/react"
import { CommunityAppletReadingControl } from "./community-applet-reading-control"
import { useCopy } from "@/i18n"
import { overviewCamera, usableScreen } from "../canvas/board-overview"
import { useHarnessWrapRef } from "../canvas/wrap-ref-context"

/** Frame the selected Applet, not the editor-only inspector. This action only
 * moves the local camera and deliberately does not require authoring rights. */
export function AppletFitControl({ allowFullAppletPreview = false }: { allowFullAppletPreview?: boolean } = {}) {
  const { t } = useCopy()
  const store = useCanvasStore()
  const nodes = useNodes()
  const selection = useSelection()
  const wrapRef = useHarnessWrapRef()
  const selected = selection.length === 1
    ? nodes.find(node => node.id === selection[0] && node.type === "applet" && !node.hidden)
    : undefined
  if (!selected || !wrapRef) return null

  const fit = () => {
    const host = wrapRef.current
    // Recheck the live selection in case the board changed before activation.
    const currentSelection = store.getSelection()
    if (!host || currentSelection.length !== 1 || currentSelection[0] !== selected.id) return
    const node = store.getNode(currentSelection[0] as NodeId)
    if (!node || node.type !== "applet" || node.hidden) return
    const result = overviewCamera(nodeAABB(node), usableScreen(host))
    if (result) store.setCamera(result.camera)
  }

  return (
    <>
    <button
      type="button"
      onClick={fit}
      className="shrink-0 rounded-md px-2 py-2 text-xs font-medium text-card-foreground transition-colors hover:bg-secondary hover:text-secondary-foreground focus-visible:ring-2 focus-visible:ring-ring"
      aria-label={t("Fit Applet")}
      title={t("Fit Applet")}
    >
      {t("Fit Applet")}
    </button>
    {allowFullAppletPreview && <CommunityAppletReadingControl node={selected} />}
    </>
  )
}
