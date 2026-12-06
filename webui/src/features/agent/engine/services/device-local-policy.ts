import { isTauri } from "@/platform"
import { isOnline } from "./context"
import { desktopSearchPost } from "./desktop-search"
import { keylessSearchPost } from "./parallel-search"
import { resolveAllServices } from "./resolve"
import type { ResolveContext, ServiceResolution } from "./kinds"

/** Existing direct transports plus an explicitly verified configured
 * browser Tavily relay. A saved key or legacy sign-in is never relay authority. */
export type DeviceTransport = { online: boolean; desktop: boolean }
export const currentDeviceTransport = (): DeviceTransport => ({ online: isOnline(), desktop: isTauri() })

export function deviceSearchMode(engine: string | undefined, key: string | null | undefined, transport = currentDeviceTransport(),configuredRelay=false): "keyless" | "byok" | "managed" | "off" {
  if (!transport.online) return "off"
  if (keylessSearchPost(engine)) return "keyless"
  if (transport.desktop && key?.trim() && desktopSearchPost(engine, key.trim())) return "byok"
  if (!transport.desktop&&engine==="tavily"&&configuredRelay) return "managed"
  return "off"
}

export function devicePdfAvailable(key: string | null | undefined, transport = currentDeviceTransport(), configuredRelay=false): boolean {
  return transport.online && (transport.desktop ? !!key?.trim() : configuredRelay)
}

/** Device UI and runtime use the same direct transport decisions. LLM retains
 * its device BYOK configuration status; a configured model is not a live check. */
export function resolveDeviceLocalServices(ctx: ResolveContext, transport = currentDeviceTransport(),configuredRelay=false,configuredPdfRelay=false,configuredFetchRelay=false,configuredCodeRelay=false) {
  const resolved = resolveAllServices({ ...ctx, signedIn: false, preferManaged: false, online: transport.online })
  const credential = ctx.byok.search
  const mode = deviceSearchMode(ctx.searchEngine, credential?.provider === ctx.searchEngine ? credential?.apiKey : undefined, transport,configuredRelay)
  const offSearch: ServiceResolution = { kind:"search", mode:"off" }
  if(mode==="managed")resolved.search={kind:"search",mode:"managed",provider:"tavily"}
  else if (mode === "off" || resolved.search.mode !== mode) resolved.search = offSearch
  if (!devicePdfAvailable(ctx.byok.parse?.apiKey, transport,configuredPdfRelay)) resolved.parse = { kind:"parse", mode:"off" }
  else if (!transport.desktop&&configuredPdfRelay) resolved.parse={kind:"parse",mode:"managed",provider:"mistral"}
  resolved.code = transport.online&&!transport.desktop&&configuredCodeRelay?{kind:"code",mode:"managed",provider:"daytona"}:{kind:"code",mode:"off"}
  resolved.fetch = transport.online&&!transport.desktop&&configuredFetchRelay?{kind:"fetch",mode:"managed",provider:"tavily"}:{kind:"fetch",mode:"off"}
  return resolved
}
