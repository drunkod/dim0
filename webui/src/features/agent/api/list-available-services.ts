import { apiFetch } from "@/api"
import { useQuery } from "@tanstack/react-query"
import { AUTO_LLM_OPTION, defaultServices, type Services } from "../types/services"
import { useChatStore } from "../store/chat-store"
import { useEffect } from "react"
import { useIsSignedIn } from "@/lib/auth"
import { useByokStore } from "../byok/byok-store"
import { useJazzLocalAgentMode } from "../local/jazz-local-agent-mode"
import { agentResolveContext } from "../engine/services/context"
import { currentDeviceTransport, deviceSearchMode, resolveDeviceLocalServices } from "../engine/services/device-local-policy"
import { useDeviceNetworkOnline } from "../engine/services/use-device-network"
import { useDeviceLocalSearchRelay } from "../local/use-device-local-search-relay"
import {useDeviceLocalPdfRelay} from "../local/use-device-local-pdf"
import {useDeviceLocalCodeRelay} from "../local/use-device-local-code-relay"


/**
 * One reachable model as served by the backend catalog.
 */
export interface AvailableLlm {
  id: string
  label: string
  family: string
  tier?: string
  provider?: string
}


/**
 * Response structure for listing available services.
 */
export interface ListAvailableServicesResponse {
  llm: AvailableLlm[]
  search: string[]
  // The backend still names the fetch service "navigate" (legacy, retires in G5);
  // it's mapped to `services.fetch` client-side in updateDefaultServices.
  navigate: string[]
  code: string[]
  image_generation: string[]
}


/**
 * Update the default services with the available services from the server.
 *
 * @param availableServices - The available services from the server.
 * @returns Updated services with availability status.
 */
const updateDefaultServices = ({
  availableServices,
}: {
  availableServices: ListAvailableServicesResponse
}): Services => {
  // This function can be used to update the DefaultServices constant
  const services: Services = defaultServices()
  // The backend returns exactly the reachable models; render them as-is, with
  // the synthetic "auto" option always first.
  services.llm = [
    AUTO_LLM_OPTION,
    ...availableServices.llm.map((model) => ({
      name: model.id,
      label: model.label,
      family: model.family,
      tier: model.tier,
      provider: model.provider,
      available: true,
    })),
  ]
  services.search = services.search.map((service) => ({
    ...service,
    available: availableServices.search.includes(service.name),
  }))
  services.fetch = services.fetch.map((service) => ({
    ...service,
    available: availableServices.navigate.includes(service.name),
  }))
  services.code = services.code.map((service) => ({
    ...service,
    available: availableServices.code.includes(service.name),
  }))
  services.imageGeneration = services.imageGeneration.map((service) => ({
    ...service,
    available: availableServices.image_generation.includes(service.name),
  }))

  return services
}


/**
 * Fetch the list of available services from the server.
 *
 * @returns A promise that resolves to the available services.
 */
export async function listAvailableServices(): Promise<Services> {
  const res = await apiFetch<{ data: ListAvailableServicesResponse }>({
    path: `/utils/services`,
    method: "GET",
  })

  return updateDefaultServices({ availableServices: res.data })
}


/**
 * React Query hook to list available services.
 *
 * @returns Query result containing the available services.
 */
export const useListAvailableServices = () => {
  const syncDefaults = useChatStore((state) => state.syncDefaults)
  const signedIn = useIsSignedIn()
  const localJazz = useJazzLocalAgentMode()
  // Subscribe to the actual stored values (not only stable accessor functions).
  // Configuration is not proof of provider reachability.
  const byok = useByokStore()
  const online = useDeviceNetworkOnline()
  const deviceWeb=useDeviceLocalSearchRelay(localJazz,online)
  const deviceRelayAvailable=deviceWeb.search,deviceFetchRelayAvailable=deviceWeb.fetch,devicePreviewRelayAvailable=deviceWeb.preview
  const devicePdfRelayAvailable=useDeviceLocalPdfRelay(localJazz,online)
  const deviceCodeRelayAvailable=useDeviceLocalCodeRelay(localJazz,online)

  const { data: availableServices } = useQuery({
    queryKey: ["listAvailableServices"],
    queryFn: () => listAvailableServices(),
    // Server-side MCP connectors: never needed logged-out or on a device-only
    // board (the local agent runs via BYOK), and firing it logged-out 401s.
    enabled: signedIn && !localJazz,
    staleTime: Infinity,
  })

  useEffect(() => {
    if (!localJazz && availableServices) {
      syncDefaults(availableServices)
    }
  }, [availableServices, localJazz, syncDefaults])

  if (!localJazz) return { availableServices, deviceResolutions: undefined,deviceRelayAvailable:false,devicePdfRelayAvailable:false,deviceFetchRelayAvailable:false,deviceCodeRelayAvailable:false,devicePreviewRelayAvailable:false }
  const config = byok.asConfig()
  const transport = { ...currentDeviceTransport(), online }
  const deviceResolutions = resolveDeviceLocalServices(agentResolveContext({
    signedIn: false, llm: config, search: byok.searchByok(), searchEngine: byok.searchEngine,
    code: byok.codeByok(), parse: byok.parseByok(), online,
  }), transport,deviceRelayAvailable,devicePdfRelayAvailable,deviceFetchRelayAvailable,deviceCodeRelayAvailable)
  const services = defaultServices()
  services.llm = config ? [{ name: config.model, label: config.model, family: config.provider, provider: config.provider, available: true }] : []
  services.search = [...services.search, {name:"parallel", provider:"parallel", available:false}].map(service => ({
    ...service,
    available: deviceSearchMode(service.name, byok.search[service.name as keyof typeof byok.search], transport,deviceRelayAvailable) !== "off",
  }))
  services.fetch = [{name:"tavily",provider:"tavily",available:deviceResolutions.fetch.mode!=="off"}]
  services.code = [{name:"daytona", provider:"daytona", available:deviceResolutions.code.mode !== "off"}]
  // Local configuration must not overwrite legacy catalog/managed tool state.
  return { availableServices: services, deviceResolutions,deviceRelayAvailable,devicePdfRelayAvailable,deviceFetchRelayAvailable,deviceCodeRelayAvailable,devicePreviewRelayAvailable }
}