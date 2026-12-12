// src/features/newsfeed/components/newsfeeds/grid-masonry.tsx
import type { UrlAnnotation } from '@/features/agent/types/tool-outputs'
import { LinkPreviewCard } from '@/features/agent/components/link-preview'
import { cn } from '@/lib/utils'
import { useMemo } from 'react'

/**
 * Masonry using CSS columns:
 * - 1 col on mobile, 2 on sm, 3 on md, 4 on lg
 * - Each card fills the column width
 * - Tight vertical packing, zero JS overhead
 */
export function NewsfeedGrid({ annotations, viewMode = "grid" }: { annotations: UrlAnnotation[], viewMode: 'linear' | 'grid' }) {
  const className = cn(
    "columns-1",
    viewMode === "grid" && "sm:columns-2 md:columns-3 lg:columns-4 gap-4",
  )
  const previewCardClass = cn(
    "w-full p-3",
    viewMode === "grid" && "shadow-md dark:border dark:border-border/50"
  )

  const sortedAnnotations = useMemo(() => {
    // Keep undated sources in feed order after dated ones. Never render an
    // invalid date or change the saved annotation when preparing the preview.
    const previews = annotations.map(annotation => {
      const time = Date.parse(annotation.publishedAt ?? "")
      return Number.isFinite(time)
        ? { annotation, time }
        : { annotation: { ...annotation, publishedAt: undefined }, time: null }
    })
    return previews.sort((a, b) => {
      if (a.time === null) return b.time === null ? 0 : 1
      if (b.time === null) return -1
      return b.time - a.time
    }).map(preview => preview.annotation)
  }, [annotations])

  return (
    <div className={className}>
      {sortedAnnotations.map((ann, i) => (
        <div key={`item-${i}`} className='break-inside-avoid mb-4'>
          <LinkPreviewCard
            annotation={ann}
            className={previewCardClass}
            clipText={false}
            useWideLayoutIfPossible={true}
            useSmallFontSize={false}
          />
        </div>
      ))}
    </div>
  )
}