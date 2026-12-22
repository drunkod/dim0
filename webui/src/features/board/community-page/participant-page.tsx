import { ChroniclePhaseBadge } from "./chronicle-phase"
import { ScheduleDisplay } from "./schedule-display"
import type { CommunityPageModel } from "./model"
import { cardsPresentation, resolveTemplate } from "./view-registry"

/** A pure presentation shared by the native view and the opted-in JSX host. */
export function ParticipantPage({ model, density, previewAppletId, setupNeeded = false }: {
  model: CommunityPageModel | null
  density: "preview" | "full"
  previewAppletId?: string
  setupNeeded?: boolean
}) {
  const compact = density === "preview"
  const isPreview = previewAppletId !== undefined
  if (!model && setupNeeded && !compact && !isPreview) return (
    <div role="status" data-community-page="setup-needed" className="p-4 text-sm text-muted-foreground">
      <p className="font-medium">Страница ещё не настроена</p>
      <p>Если на доске пока нет заметок, добавьте их через «Change view → Board».
        Затем вернитесь к странице и нажмите «Настроить страницу».</p>
    </div>
  )
  if (!model) return (
    <div role="status" data-community-page="unavailable" className="p-4 text-sm text-muted-foreground">
      Страница пока недоступна.
    </div>
  )
  const style = resolveTemplate(model.template ?? "cards")?.presentation ?? cardsPresentation
  return (
    <section
      aria-label={isPreview ? "Предпросмотр страницы участника" : "Страница"}
      data-community-page={density}
      data-community-template={model.template ?? "cards"}
      data-applet-id={previewAppletId ?? model.appletId}
      className={compact ? "h-full overflow-y-auto p-3" : "mx-auto w-full max-w-3xl px-5 py-10 md:px-10"}
    >
      <header className={compact ? "mb-3 border-b pb-2" : "mb-6 border-b pb-5"}>
        <p className="mb-1 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
          {isPreview ? "Предпросмотр участника" : "Сообщество"} · {style.caption}
        </p>
        <h1 className={compact ? "text-base font-semibold leading-tight" : "text-3xl font-semibold tracking-tight"}>{style.title}</h1>
      </header>
      {model.blocks.length === 0 && <p role="status" className="text-sm text-muted-foreground">Пока нет записей.</p>}
      <ol className={compact ? "space-y-2" : "space-y-4"}>
        {model.blocks.map((block, index) => (
          <li key={block.blockId} data-block-id={block.blockId} data-entity-id={block.entityId} data-entity-version={block.version}>
            <article className={compact ? "flex gap-2 rounded-lg border bg-card p-3" : "flex gap-4 rounded-xl border bg-card p-5"}>
              {style.numbered && <span aria-label={"Номер " + (index + 1)}
                className="inline-flex h-7 min-w-7 items-center justify-center rounded-full bg-primary px-2 text-sm font-bold text-primary-foreground">{index + 1}</span>}
              <div className="min-w-0">
              {block.phase && <ChroniclePhaseBadge phase={block.phase} />}
              {block.timing && <>
                {block.phase && <p className="text-xs text-muted-foreground">{block.phase === "planned" ? "По плану" : "Фактически"}</p>}
                <ScheduleDisplay timing={block.timing} compact={compact} />
                {block.phase && block.phase !== "planned" && block.timing.scheduledStart &&
                    block.timing.scheduledStart !== block.timing.start && <div>
                  <p className="text-xs text-muted-foreground">По плану</p>
                  <ScheduleDisplay timing={{ start: block.timing.scheduledStart, timeZone: block.timing.timeZone }} compact={compact} />
                </div>}
              </>}
              {block.fields.map(({ name, value }) => name === "title"
                ? <h2 key={name} className={compact ? "text-sm font-semibold" : "text-lg font-semibold"}>{value || index + 1}</h2>
                : value && <p key={name} className="mt-1 whitespace-pre-wrap break-words text-sm text-muted-foreground">{value}</p>)}
              </div>
            </article>
            {block.next && (
              <div aria-hidden="true" data-link-id={block.next.id} data-link-version={block.next.version}
                className="my-1 pl-4 text-sm text-muted-foreground">↓</div>
            )}
          </li>
        ))}
      </ol>
    </section>
  )
}
