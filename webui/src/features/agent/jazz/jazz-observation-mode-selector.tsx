import {useCopy} from "@/i18n"
import type {JazzAssistantMode} from "./jazz-observation-mode"

export function JazzObservationModeSelector({observing,ready,busy,onChange}:{
  observing:boolean;ready:boolean;busy:boolean;onChange:(mode:JazzAssistantMode)=>void
}){
  const {t}=useCopy()
  return <div data-testid="jazz-observation-mode" className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 px-3 py-1.5 text-xs">
    <button type="button" aria-pressed={observing} disabled={busy}
      onClick={()=>onChange(observing?"embedded":"observe_external_mcp")}
      className="max-w-full rounded-md border border-border bg-background px-2 py-1.5 text-left font-medium hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary-foreground disabled:opacity-50">
      {t(observing?"Return to assistant":"Observe external MCP")}
    </button>
    {(observing||!ready)&&<div role="status" className="min-w-0 flex-1 basis-36 text-muted-foreground break-words">
      {observing&&<span>{t("External MCP mode — activity not monitored")}. {t("External activity unknown.")}</span>}
      {!ready&&<span className="block">{t("Native chat unavailable. Open Model settings.")}</span>}
    </div>}
  </div>
}
