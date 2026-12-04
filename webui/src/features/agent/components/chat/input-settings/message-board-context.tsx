import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { SelectionContextIcon } from "@/components/icons"
import { useChatStore } from "@/features/agent/store/chat-store"
import { clsx } from "clsx"
import { useCopy } from "@/i18n"


export const MessageBoardContextChoiceMenu = ({compact=false,disabled=false}:{compact?:boolean;disabled?:boolean}={}) => {
  const {t}=useCopy()
  const enabled = useChatStore((state) => state.enableMessageBoardContextSelection)
  const setEnabled = useChatStore((state) => state.setEnableMessageBoardContextSelection)

  const handleToggle = () => {
    setEnabled(!enabled)
  }

  const tooltipText = enabled
    ? "Disable selected nodes context"
    : "Enable selected nodes context"

  const buttonClass = clsx(
    "transition-all shrink-0 my-icon rounded-lg hover:bg-accent dark:bg-input/30 dark:hover:bg-accent/50 border border-transparent hover:border-border transition-colors disabled:opacity-40",
    compact?"p-1":"p-2",
    enabled ? "!text-secondary-foreground" : "text-muted-foreground"
  )

  return (
    <Tooltip delayDuration={400}>
      <div className="rounded-lg bg-background backdrop-blur-md supports-[backdrop-filter]:bg-sidebar/50">
        <TooltipTrigger asChild>
          <button
            className={buttonClass}
            onClick={handleToggle}
            type="button" disabled={disabled} aria-pressed={enabled}
            aria-label={t("Toggle selected nodes context")}
          >
            <SelectionContextIcon className="size-4 shrink-0" strokeWidth={2} />
          </button>
        </TooltipTrigger>
      </div>
      <TooltipContent>
        {t(tooltipText)}
      </TooltipContent>
    </Tooltip>
  )
}
