import {portableDemoLocation} from "../../jazz/portable-mac-demo"
import { GlobeIcon, CodeInterpreterIcon, BrowserSearchIcon } from "@/components/icons"
import { Button } from "@/components/ui/button"
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { useToolConfirm, type ToolConfirmRequest } from "@/features/agent/engine/tool-confirm-store"


const asString = (value: unknown): string => (typeof value === "string" ? value : "")
const asVersion = (value: unknown): string =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 1 && value < Number.MAX_SAFE_INTEGER
    ? value.toString()
    : ""


/** Human-facing copy + preview for a pending off-board tool request. */
const describe = (req: ToolConfirmRequest): { title: string; hint: string; preview: string; Icon: typeof GlobeIcon } => {
  if (req.name === "write_document") {
    return {
      title: "Replace this document's text?",
      hint: "This replaces the shared searchable passages. Other board members will see the new version.",
      preview: asString(req.args.title),
      Icon: GlobeIcon,
    }
  }
  if (req.name === "create_table") {
    return {
      title: "Create this table?",
      hint: "This creates a shared table and its default view on the current board. Approve only this request.",
      preview: [asString(req.args.name), asString(req.args.primary_field_name), asString(req.args.default_view_name)].join(" / "),
      Icon: GlobeIcon,
    }
  }
  if (req.name === "restore_latest_note_revision") {
    return {
      title: "Restore the previous note revision?",
      hint: "This restores the latest saved note revision and any retained connectors from a linked deletion when their endpoints are unchanged.",
      preview: `${asString(req.args.entity_id)}\nExpected current version: ${asVersion(req.args.expected_version)}`,
      Icon: GlobeIcon,
    }
  }
  if (req.name === "delete_canvas_entity") {
    const incident=req.args.incident_link as {entity_id?:unknown;expected_version?:unknown}|undefined
    const incidents=Array.isArray(req.args.incident_links)?req.args.incident_links as {entity_id?:unknown;expected_version?:unknown}[]:[]
    if(incidents.length)return {
      title:"Delete this note and its connectors?",
      hint:"All listed shared entities will be removed together. Revision restore requires every other endpoint to remain unchanged.",
      preview:["Note: "+asString(req.args.entity_id)+" @ version "+asVersion(req.args.expected_version),...incidents.map(link=>"Connector: "+asString(link.entity_id)+" @ version "+asVersion(link.expected_version))].join("\n"),
      Icon:GlobeIcon,
    }
    if(incident)return {
      title:"Delete this note and its connector?",
      hint:"Both listed shared entities will be removed together. Revision restore requires the other endpoint to remain unchanged.",
      preview:["Note: "+asString(req.args.entity_id)+" @ version "+asVersion(req.args.expected_version),"Connector: "+asString(incident.entity_id)+" @ version "+asVersion(incident.expected_version)].join("\n"),
      Icon:GlobeIcon,
    }
    return {
      title: "Delete this board entity?",
      hint: "This removes the shared entity. A nonempty folder must be emptied first.",
      preview: asString(req.args.entity_id),
      Icon: GlobeIcon,
    }
  }
  if (req.name === "delete_sheet_subtree") {
    const entities = Array.isArray(req.args.entities) ? req.args.entities as { entity_id?: unknown; expected_version?: unknown }[] : []
    return {
      title: "Delete this Sheet and its subtree?",
      hint: "The Sheet, its owned pages, and the listed incident connectors will be permanently removed. This action cannot be undone.",
      preview: [`Root: ${asString(req.args.root_id)}`, ...entities.map(entity => `${asString(entity.entity_id)} @ version ${asVersion(entity.expected_version)}`)].join("\n"),
      Icon: GlobeIcon,
    }
  }
  if (req.name === "preview_link") {
    return {
      title: "Allow the assistant to preview a web page?",
      hint: "This sends the URL to the configured preview provider. Only allow URLs you trust.",
      preview: asString(req.args.url),
      Icon: GlobeIcon,
    }
  }
  if (req.name === "fetch") {
    return {
      title: "Allow the assistant to fetch a web page?",
      hint: "It will send this request from your session. Only allow URLs you trust — a page or document on your board could try to smuggle your data into one.",
      preview: asString(req.args.url),
      Icon: GlobeIcon,
    }
  }
  if (req.name === "web_search") {
    return {
      title: "Allow the assistant to search the web?",
      hint: "It will send this query to a search provider. Content on your board could try to steer the query — check it says what you expect.",
      preview: asString(req.args.query),
      Icon: BrowserSearchIcon,
    }
  }
  return {
    title: "Allow the assistant to run this code?",
    hint: "It runs in a sandbox, but only allow code you understand — content on your board could try to make it exfiltrate data.",
    preview: asString(req.args.code),
    Icon: CodeInterpreterIcon,
  }
}


/**
 * Confirmation for off-board agent tools (`fetch` / `web_search` / `code_interpreter`).
 * Mounted at the board level whenever the browser engine runs (LocalBoardScreen
 * for local boards, BoardView for synced ones); shows the exact URL/query/code
 * and pauses the run until the user decides (see `useToolConfirm` + the agent
 * loop's CONFIRM_TOOLS). The preview is plain text — never HTML — so it can't
 * inject markup.
 */
export const ToolConfirmDialog = () => {
  const pending = useToolConfirm((s) => s.pending)
  const resolve = useToolConfirm((s) => s.resolve)
  if (!pending) return null

  const { title, hint, preview, Icon } = describe(pending)

  return (
    <AlertDialog open onOpenChange={(open) => !open && resolve("deny")}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2">
            <Icon className="size-4 shrink-0 text-primary" strokeWidth={2} />
            {title}
          </AlertDialogTitle>
          <AlertDialogDescription>{hint}</AlertDialogDescription>
        </AlertDialogHeader>
        {preview && (
          <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-border bg-muted/40 p-2 text-xs">
            {preview}
          </pre>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => resolve("deny")}>Don't allow</AlertDialogCancel>
          {/* "Allow once" gates the next call again; "Allow for this request"
              auto-approves further calls to this tool for the rest of the run. */}
          <Button variant="outline" onClick={() => resolve("once")}>Allow once</Button>
          {!["delete_canvas_entity","delete_sheet_subtree","restore_latest_note_revision","create_table","write_document"].includes(pending.name) && !(portableDemoLocation()&&pending.name==="code_interpreter"&&['portable_pipeline("demo")','portable_pipeline("run")'].includes(asString(pending.args.code))) && <Button onClick={() => resolve("always")}>Allow for this request</Button>}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
