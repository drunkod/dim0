import { isTauri } from "@/platform"
import { isOnline } from "./context"
import { desktopSearchPost } from "./desktop-search"
import { keylessSearchPost } from "./parallel-search"
import { resolveAllServices } from "./resolve"
import type { ResolveContext, ServiceResolution } from "./kinds"

/** Only existing direct transports are bound to a device-only board. The
 * synced Jazz relay needs its own authorized account/turn binding; never
 * infer it from a saved legacy credential or invent a remote board ID. */
export type DeviceTransport = { online: boolean; desktop: boolean }
export const currentDeviceTransport = (): DeviceTransport => ({ online: isOnline(), desktop: isTauri() })

export function deviceSearchMode(engine: string | undefined, key: string | null | undefined, transport = currentDeviceTransport()): "keyless" | "byok" | "off" {
  if (!transport.online) return "off"
  if (keylessSearchPost(engine)) return "keyless"
  if (transport.desktop && key?.trim() && desktopSearchPost(engine, key.trim())) return "byok"
  return "off"
}

export function devicePdfAvailable(key: string | null | undefined, transport = currentDeviceTransport()): boolean {
  return transport.online && transport.desktop && !!key?.trim()
}

/** Device UI and runtime use the same direct transport decisions. LLM retains
 * its device BYOK configuration status; a configured model is not a live check. */
export function resolveDeviceLocalServices(ctx: ResolveContext, transport = currentDeviceTransport()) {
  const resolved = resolveAllServices({ ...ctx, signedIn: false, preferManaged: false, online: transport.online })
  const credential = ctx.byok.search
  const mode = deviceSearchMode(ctx.searchEngine, credential?.provider === ctx.searchEngine ? credential?.apiKey : undefined, transport)
  const offSearch: ServiceResolution = { kind:"search", mode:"off" }
  if (mode === "off" || resolved.search.mode !== mode) resolved.search = offSearch
  if (!devicePdfAvailable(ctx.byok.parse?.apiKey, transport)) resolved.parse = { kind:"parse", mode:"off" }
  resolved.code = { kind:"code", mode:"off" }
  resolved.fetch = { kind:"fetch", mode:"off" }
  return resolved
}
