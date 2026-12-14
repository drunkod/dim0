/** Jazz adapters for explicitly configured web services. */
import { z } from "zod"
import { setJazzSearchTrust } from "./jazz-search-trust"
import { defineTool, type Tool, type ToolContext } from "../engine/types"
import type { SearchClient, FetchClient, SearchResult } from "../engine/services/clients"
import { makeWebSearchTool, managedSearchClient } from "../engine/web-search"
import { makeFetchTool, managedFetchClient } from "../engine/fetch-url"
import { parallelSearchPost } from "../engine/services/parallel-search"
import {jazzServiceRunHeaders,type JazzServiceTurnContext} from "./jazz-service-turn-context"

export type JazzWebCapabilities = { search: ("linkup" | "tavily" | "perplexity" | "exa")[]; fetch: boolean; preview: boolean; localSearch?: boolean; localFetch?:boolean; localPreview?:boolean }
export const disabledJazzWebCapabilities: JazzWebCapabilities = { search: [], fetch: false, preview: false }

const capabilitiesSchema = z.object({ search: z.array(z.enum(["linkup", "tavily", "perplexity", "exa"])), fetch: z.boolean(), preview: z.boolean(), localSearch:z.boolean().optional(),localFetch:z.boolean().optional(),localPreview:z.boolean().optional() })

/** Reads provider availability without retrieving provider credentials. */
export const discoverJazzWebCapabilities = async (expectedAccountId?:string,localSubjectId?:string): Promise<JazzWebCapabilities> => {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return disabledJazzWebCapabilities
  try {
    const response = await fetch("/patchboard-private/api/assistant-web/capabilities", { credentials: "include", cache: "no-store",
      ...(localSubjectId?{redirect:"error" as const,headers:{"X-Expected-Account-Id":expectedAccountId??"","X-Expected-Subject-Id":localSubjectId,"X-Device-Local-Search":"1"}}:
        expectedAccountId?{headers:{"X-Expected-Account-Id":expectedAccountId}}:{}) })
    if (!response.ok) return disabledJazzWebCapabilities
    const parsed = capabilitiesSchema.safeParse(await response.json())
    return parsed.success ? parsed.data : disabledJazzWebCapabilities
  } catch { return disabledJazzWebCapabilities }
}

export type JazzWebSettings = { engine: string | null; fetchEnabled: boolean; previewEnabled?: boolean }
export const emptyJazzWebSettings=():JazzWebSettings=>({engine:null,fetchEnabled:false,previewEnabled:false})
const settingsSchema=z.object({engine:z.enum(["parallel","linkup","tavily","perplexity","exa"]).nullable(),fetchEnabled:z.boolean(),previewEnabled:z.boolean().optional()})
export function loadJazzWebSettings(accountKey:string):JazzWebSettings {
  try {
    const raw=localStorage.getItem(accountKey+":web")
    const parsed=settingsSchema.safeParse(raw?JSON.parse(raw):null)
    return parsed.success?parsed.data:emptyJazzWebSettings()
  }catch{return emptyJazzWebSettings()}
}
export function saveJazzWebSettings(accountKey:string,settings:JazzWebSettings):void {
  if (loadJazzWebSettings(accountKey).engine !== settings.engine) setJazzSearchTrust(accountKey, null, false)
  try{localStorage.setItem(accountKey+":web",JSON.stringify(settings))}catch{/* optional device preference */}
}
type SearchResponse = { answer: string; results: SearchResult[] }
type SearchPost = (body: { query: string; engine?: string }) => Promise<SearchResponse>
type FetchPost = (body: { url: string }) => Promise<{ url: string; title: string | null; text: string }>
const urlSchema=z.url({protocol:/^https?$/}).max(2048).refine(value=>{const parsed=new URL(value);return !parsed.username&&!parsed.password})
const searchSchema=z.object({answer:z.string(),results:z.array(z.object({url:urlSchema,title:z.string().optional(),content:z.string().optional()})).max(10)})
const fetchSchema=z.object({url:urlSchema,title:z.string().nullable(),text:z.string().max(20000)})
const previewSchema=z.object({url:urlSchema,title:z.string().nullable(),description:z.string().max(500)})


// Tool discovery can precede consent and asynchronous identity checks.
function assertWebOnline(interrupted = false) {
  if (interrupted || (typeof navigator !== "undefined" && !navigator.onLine)) throw new Error("Web service unavailable offline")
}

// A reconnect while an identity check is pending must not revive the old approval.
// Watch only pre-dispatch checks; do not cancel a request already sent.
export async function verifyJazzWebConnection(verify: () => Promise<void>) {
  assertWebOnline()
  let interrupted = false
  const onOffline = () => { interrupted = true }
  if (typeof window !== "undefined") window.addEventListener("offline", onOffline)
  try {
    await verify()
    assertWebOnline(interrupted)
  } finally {
    if (typeof window !== "undefined") window.removeEventListener("offline", onOffline)
  }
}

const jsonPost = async <T>(path: string, body: unknown, schema: z.ZodType<T>, expectedAccountId?:string, turn?:JazzServiceTurnContext, includeRun=true, localSearch=false): Promise<T> => {
  if (turn) await verifyJazzWebConnection(turn.verifyOrigin)
  const runHeaders=jazzServiceRunHeaders(turn,expectedAccountId)
  assertWebOnline()
  const response = await fetch(path, {
    method: "POST", credentials: "include", cache: "no-store", ...(turn?{redirect:"error" as const}:{}),
    headers: { "Content-Type": "application/json", ...(expectedAccountId?{"X-Expected-Account-Id":expectedAccountId}:{}), ...(includeRun?runHeaders:{}),
      ...(localSearch&&turn?{"X-Expected-Subject-Id":turn.scope.subjectId,"X-Device-Local-Search":"1"}:{}) }, body: JSON.stringify(body),
  })
  if(turn)await turn.verifyOrigin()
  if (!response.ok) throw new Error("Web service request failed: " + response.status)
  const result=schema.parse(await response.json())
  if(turn)await turn.verifyOrigin()
  return result
}

const guarded = (tool: Tool): Tool => ({
  ...tool,
  run: async (args: unknown, ctx: ToolContext) => {
    if (!ctx.confirmTool) return { error: "Confirmation is required before using this web service." }
    return tool.run(args, ctx)
  },
})

/** Builds only consent-gated tools whose provider is available in this run. */
export const createJazzWebTools = (
  caps: JazzWebCapabilities,
  settings: JazzWebSettings,
  verifyAccount: () => Promise<void>,
  expectedAccountId?:string,
  turn?:JazzServiceTurnContext,
): Tool[] => {
  if (typeof navigator !== "undefined" && !navigator.onLine) return []
  const verify = () => verifyJazzWebConnection(verifyAccount)
  const tools: Tool[] = []
  const engine = settings.engine
  if (engine === "parallel" || (engine && caps.search.includes(engine as JazzWebCapabilities["search"][number]))) {
    let post: SearchPost
    if (engine === "parallel") post = async (body) => {
      await verify()
      // Direct anonymous keyless search never receives our account/run IDs.
      if (turn) await verifyJazzWebConnection(turn.verifyOrigin)
      jazzServiceRunHeaders(turn,expectedAccountId)
      assertWebOnline()
      const result=await parallelSearchPost()(body)
      if(turn)await turn.verifyOrigin()
      return result
    }
    else post = async (body) => {
      await verify()
      return jsonPost<SearchResponse>("/patchboard-private/api/assistant-web/search", { ...body, engine },searchSchema,expectedAccountId,turn)
    }
    const client: SearchClient = managedSearchClient({ engine: engine === "parallel" ? undefined : engine, post })
    tools.push(guarded(makeWebSearchTool(client)))
  }
  if (settings.fetchEnabled && caps.fetch) {
    const post: FetchPost = async (body) => {
      await verify()
      return jsonPost("/patchboard-private/api/assistant-web/fetch", body,fetchSchema,expectedAccountId,turn)
    }
    const client: FetchClient = managedFetchClient({ post })
    tools.push(guarded(makeFetchTool(client)))
  }
  if (settings.previewEnabled && caps.preview) {
    tools.push(guarded(defineTool({
      name: "preview_link",
      description: "Get the title and short preview of a URL using the configured provider, only with user permission.",
      parameters: z.object({url:urlSchema}),
      run: async ({url}) => {
        await verify()
        // Preview has no original managed-run policy; fence the context
        // without assigning that service a new accounting contract.
        return jsonPost("/patchboard-private/api/assistant-web/preview",{url},previewSchema,expectedAccountId,turn,false)
      },
    })))
  }
  return tools
}

/** Reuse the canonical search result schema, client, consent and transport.
 * Local scope stays on-device; only the account/subject/run fence and the
 * explicit provider/query cross the wire. No other web tool or fallback. */
export function createJazzLocalConfiguredSearchTool(caps:JazzWebCapabilities,turn:JazzServiceTurnContext):Tool|null{
  if(!navigator.onLine||!caps.localSearch||!caps.search.includes("tavily"))return null
  const post:SearchPost=async body=>{
    if(!navigator.onLine)throw Error("Web search is unavailable offline")
    return jsonPost("/patchboard-private/api/assistant-web/search",{...body,engine:"tavily"},searchSchema,turn.scope.accountId,turn,true,true)
  }
  return guarded(makeWebSearchTool(managedSearchClient({engine:"tavily",post})))
}

/** The existing consent-gated fetch tool, restricted to an explicitly enabled
 * local deployment. Scope stays on device; the canonical route validates the
 * exact URL and only the fixed configured provider is contacted. */
export function createJazzLocalConfiguredFetchTool(caps:JazzWebCapabilities,turn:JazzServiceTurnContext):Tool|null{
  if(!navigator.onLine||!caps.localFetch||!caps.fetch)return null
  const post:FetchPost=async body=>{
    if(!navigator.onLine)throw Error("Web fetch is unavailable offline")
    const url=urlSchema.parse(body.url)
    const result=await jsonPost("/patchboard-private/api/assistant-web/fetch",{url},fetchSchema,turn.scope.accountId,turn,true,true)
    if(new URL(result.url).href!==new URL(url).href)throw Error("Web fetch returned an unexpected URL")
    return result
  }
  return guarded(makeFetchTool(managedFetchClient({post})))
}

/** The original preview tool, restricted to a separately admitted local
 * provider. The turn fence covers consent, dispatch and response parsing. */
export function createJazzLocalConfiguredPreviewTool(caps:JazzWebCapabilities,turn:JazzServiceTurnContext):Tool|null{
  if(!navigator.onLine||!caps.localPreview||!caps.preview)return null
  return guarded(defineTool({
    name:"preview_link",
    description:"Get the title and short preview of a URL using the configured provider, only with user permission.",
    parameters:z.object({url:urlSchema}),
    run:async({url})=>{
      if(!navigator.onLine)throw Error("Link preview is unavailable offline")
      const result=await jsonPost("/patchboard-private/api/assistant-web/preview",{url},previewSchema,turn.scope.accountId,turn,true,true)
      if(new URL(result.url).href!==new URL(url).href)throw Error("Link preview returned an unexpected URL")
      return result
    },
  }))
}
