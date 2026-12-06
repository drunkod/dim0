import { useEffect } from "react"
import { useQuery } from "@tanstack/react-query"
import { apiFetch } from "@/api"
import type { PublicModel } from "../types/model-catalog"
import { useChatStore } from "../store/chat-store"
import { useJazzLocalAgentMode } from "../local/jazz-local-agent-mode"
import { jazzPublicModelCatalog } from "../jazz/jazz-model-catalog"
import type { LlmOption } from "../types/services"


/** Fetch the public model catalog (`GET /ai/models`) — no auth, so it works for
 *  signed-out / BYOK users too. */
const fetchModelCatalog = async (): Promise<PublicModel[]> => {
  const res = await apiFetch<{ data: { llm: PublicModel[] } }>({
    path: "/ai/models",
    method: "GET",
    noAuth: true,
  })
  return res.data.llm
}


/**
 * Load the model catalog into the chat store so the picker lists real models
 * (grouped by family, with tiers) for everyone — including signed-out BYOK,
 * which the old signed-in-only `/utils/services` fetch left showing just "Auto".
 */
export const useModelCatalog = (): PublicModel[] | undefined => {
  const localJazz = useJazzLocalAgentMode()
  const setModelCatalog = useChatStore((s) => s.setModelCatalog)
  const { data } = useQuery({
    queryKey: ["aiModels"],
    queryFn: fetchModelCatalog,
    enabled: !localJazz,
    staleTime: Infinity,
  })
  useEffect(() => {
    if (!localJazz && data) setModelCatalog(data)
  }, [data, localJazz, setModelCatalog])
  // Device-local Jazz reuses the pinned public suggestions. Do not populate
  // the legacy global picker or reset its selected model on route changes.
  return localJazz ? jazzPublicModelCatalog : data
}

/** Suggestions for the active provider, plus a saved manual model even if
 * absent from the pinned catalog. Selectable is not a live availability claim. */
export function deviceModelChoices(catalog: PublicModel[], provider: string, model: string): LlmOption[] {
  const choices = new Map<string, LlmOption>()
  for (const entry of catalog) {
    for (const route of entry.routes) {
      if (route.via === provider && !choices.has(route.model))
        choices.set(route.model, { name: route.model, label: entry.label, family: entry.family, provider, available: true })
    }
  }
  if (model && !choices.has(model)) choices.set(model, { name: model, label: model, family: provider, provider, available: true })
  return [...choices.values()]
}
