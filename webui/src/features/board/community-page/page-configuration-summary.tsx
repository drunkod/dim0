import { useCopy } from "@/i18n"
import { validatedBody, type AuthoringState } from "./authoring"
import { resolveTemplate } from "./view-registry"
import { object } from "../view-data/fields"

/** A presentation-only summary of the one confirmed configuration. It uses
 * the ordinary authoring admission and never replaces or stores the Note. */
export function PageConfigurationSummary({ authoring }: { authoring: AuthoringState }) {
  const { t } = useCopy()
  if (!authoring.current || authoring.conflict) return null
  const config = object(authoring.value)
  const body = authoring.current.payload.content
  // Do not make an invalid, ambiguous, or oversized declaration look valid.
  const raw = object(body)?.markdown
  if (!config || typeof raw !== "string" || raw.length > 16_000 ||
      !validatedBody(config, authoring)) return null
  const template = Object.hasOwn(config, "template") ? config.template : "cards"
  const presentation = resolveTemplate(template)?.presentation
  if (!presentation) return null
  return <section aria-label={t("Saved page configuration")}
    data-page-config-id={authoring.current.id} data-page-config-version={authoring.current.version}
    className="space-y-1 rounded-lg border bg-muted/30 p-3">
    <p className="text-xs font-medium text-muted-foreground">{t("Saved page configuration")}</p>
    <h3 className="text-sm font-semibold">{t(presentation.title)}</h3>
    <p className="text-xs text-muted-foreground">{t(presentation.caption)}</p>
  </section>
}
