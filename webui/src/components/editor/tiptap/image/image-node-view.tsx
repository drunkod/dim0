import { useContext, useEffect, useState } from "react"
import { NodeViewWrapper } from "@tiptap/react"
import type { NodeViewProps } from "@tiptap/react"
import { useCopy } from "@/i18n"
import { resolveImageSrc, isDirectImageSrc } from "./image-cache"
import { ImageStorageModeContext } from "./image-storage-mode"

/** Legacy lookup is mounted only for non-direct sources in non-Jazz editors.
 * Its key includes source and mode, so a change cannot display an old result
 * even before an effect's cleanup runs. The shared legacy cache is never
 * consulted in Jazz mode. Direct URLs preserve existing rendering behavior. */
function LegacyImage({ src, alt }: { src: string; alt: string }) {
  const { t } = useCopy()
  const [resolved, setResolved] = useState<string | null>(null)
  const [error, setError] = useState(false)
  useEffect(() => {
    let cancelled = false
    resolveImageSrc(src).then(url => {
      if (!cancelled) setResolved(url)
    }).catch(err => {
      if (!cancelled) {
        console.error("[ImageNodeView] resolve failed", src, err)
        setError(true)
      }
    })
    return () => { cancelled = true }
  }, [src])
  return resolved ? <img src={resolved} alt={alt} className="editor-image" draggable={false} /> :
    <span className="editor-image-fallback">{t(error ? "Failed to load image" : "Loading image…")}</span>
}

export function ImageNodeView({ node }: NodeViewProps) {
  const mode = useContext(ImageStorageModeContext)
  const { t } = useCopy()
  const src = (node.attrs.src as string | undefined) ?? ""
  const alt = (node.attrs.alt as string | undefined) ?? ""
  return <NodeViewWrapper as="span" className="editor-image-wrap">
    {isDirectImageSrc(src) ? <img src={src} alt={alt} className="editor-image" draggable={false} /> :
      !src || mode === "jazz" ? <span className="editor-image-fallback">{t("Image unavailable")}</span> :
        <LegacyImage key={mode+":"+src} src={src} alt={alt} />}
  </NodeViewWrapper>
}
