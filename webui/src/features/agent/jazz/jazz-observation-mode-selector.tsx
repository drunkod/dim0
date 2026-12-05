import {useCopy} from "@/i18n"
import type {JazzExternalActivity} from "./use-jazz-external-activity"
import type {JazzAssistantMode} from "./jazz-observation-mode"

export function JazzObservationModeSelector({observing,ready,busy,onChange,activity}:{
  observing:boolean;ready:boolean;busy:boolean;onChange:(mode:JazzAssistantMode)=>void
  activity?:JazzExternalActivity|null|undefined
}){
  const {t}=useCopy()
  const observed=activity?.status==="active"
    ?t("External MCP — applying changes")+" ("+activity.active_count+")"
    :activity?.status==="idle"?t("External MCP mode — waiting for tool calls")
      :activity?.status==="recent"&&activity.last_result==="committed"?t("Last observed operation completed")
        :activity?.status==="recent"&&activity.last_result==="replayed"?t("Last observed operation replayed")
          :activity?.status==="recent"&&activity.last_result==="failed"?t("Last observed operation failed")
            :t("Activity unknown — reconnecting")
  const lastTool=activity?.status==="recent"&&activity.last_tool
    ?t(activity.last_tool==="create_canvas_entity"?"Create canvas entity":"Update canvas entity"):null
  return <div data-testid="jazz-observation-mode" className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 px-3 py-1.5 text-xs">
    <button type="button" aria-pressed={observing} disabled={busy}
      onClick={()=>onChange(observing?"embedded":"observe_external_mcp")}
      className="max-w-full rounded-md border border-border bg-background px-2 py-1.5 text-left font-medium hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary-foreground disabled:opacity-50">
      {t(observing?"Return to assistant":"Observe external MCP")}
    </button>
    {(observing||!ready)&&<div role="status" className="min-w-0 flex-1 basis-36 text-muted-foreground break-words">
      {observing&&(activity===undefined
        ?<span>{t("External MCP mode — activity not monitored")}. {t("External activity unknown.")}</span>
        :<span data-testid="jazz-external-activity">{observed}{lastTool?" — "+lastTool:""}</span>)}
      {!ready&&<span className="block">{t("Native chat unavailable. Open Model settings.")}</span>}
    </div>}
  </div>
}
