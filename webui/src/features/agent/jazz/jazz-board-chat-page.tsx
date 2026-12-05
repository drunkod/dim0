import type { ReactNode } from "react"
import { Button } from "@/components/ui/button"
import { SparklesIcon } from "@/components/icons"
import { useCopy } from "@/i18n"

/** A scoped full-page presentation of the existing board assistant controller,
 * not a second thread store or global-chat runtime. Keep canvas mounted behind
 * this opaque surface so the same board tools, transcript and settings work. */
export function JazzBoardChatPageFrame({open,onOpenChange,children}:{
  open:boolean
  onOpenChange:(open:boolean)=>void
  onOpenFullChat?:()=>void
  native?:boolean
  children:ReactNode
}){
  const {t}=useCopy()
  if(!open)return null
  return <section aria-label={t("Board conversation")} data-jazz-board-chat-page
    className="absolute inset-0 z-[65] flex min-h-0 flex-col overflow-hidden bg-background text-foreground">
    <header className="flex shrink-0 items-center justify-between gap-3 border-b px-4 py-3 sm:px-6">
      <h1 className="flex min-w-0 items-center gap-2 text-sm font-medium">
        <SparklesIcon className="size-4 shrink-0" weight="fill" />{t("Board assistant")}
      </h1>
      <Button variant="outline" size="sm" onClick={()=>onOpenChange(false)}>{t("Back to board")}</Button>
    </header>
    <div className="mx-auto flex min-h-0 w-full max-w-4xl flex-1 flex-col pt-4">{children}</div>
  </section>
}
