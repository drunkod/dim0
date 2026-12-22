import { useCopy } from "@/i18n"

type Phase = "planned" | "live" | "archived"

const badges = {
  planned: { label: "Preparation", theme: "border-current/30 text-foreground" },
  live: { label: "Live now", theme: "border-current bg-primary text-primary-foreground" },
  archived: { label: "Archive", theme: "border-current/25 text-muted-foreground" },
} satisfies Record<Phase, { label: string; theme: string }>

/** Display the saved phase as text, independent of local time or screen density. */
export function ChroniclePhaseBadge({ phase }: { phase: Phase }) {
  const { t } = useCopy()
  const { label, theme } = badges[phase]
  return <span data-chronicle-phase={phase}
    className={"inline-flex w-fit items-center rounded-full border px-2 py-0.5 text-xs font-medium " + theme}>
    {t(label)}
  </span>
}
