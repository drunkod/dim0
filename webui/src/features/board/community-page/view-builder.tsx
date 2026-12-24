import { translateCopy, useCopy } from "@/i18n"
import { isScheduleTimeZone } from "./schedule"
import { CommunityTemplateTransfer as TemplateTransfer } from "./template-transfer"
import { useId, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from "react"
import { parseBlocks } from "./view-registry"
import { configurationChoiceLabels, type ConfigurationChoice } from "./choice-labels"

type Field = "title" | "text"
type Block = { blockId: string; entityId: string; fields: Field[] }
type Template = "cards" | "performance-queue" | "catalog" | "schedule" | "chronicle"
const initialTemplate = (value: unknown): Template => value === "performance-queue" || value === "catalog" || value === "schedule" || value === "chronicle" ? value : "cards"

/** In-memory editor state may be incomplete; it is not a persisted Page configuration. */
export type CommunityViewDraft = Readonly<{
  template: Template
  blocks: readonly Readonly<{ blockId: string; entityId: string; fields: readonly Field[] }>[]
  frameId: string
  prefix: string
  timeZone: string
}>
type Props = {
  initialConfig: unknown
  initialDraft?: CommunityViewDraft | null
  choices: readonly ConfigurationChoice[]
  onSave: (config: unknown) => Promise<void>
  onClose: () => void
  onDraftChange?: (draft: CommunityViewDraft, modified: boolean) => void
  saveBlocked?: boolean
  onCheckSave?: () => Promise<string>
  onRetryOriginalSave?: () => Promise<string>
}
const LIMIT = 12

export function CommunityViewBuilder({ initialConfig, initialDraft, choices, onSave, onClose, onDraftChange, saveBlocked = false, onCheckSave, onRetryOriginalSave }: Props) {
  const { t, language } = useCopy()
  const labels = useMemo(() => configurationChoiceLabels(choices, (copy, values) => translateCopy(language, copy, values)), [choices, language])
  const draftHint = useId()
  const config = initialConfig && typeof initialConfig === "object" && !Array.isArray(initialConfig)
    ? initialConfig as Record<string, unknown> : null
  const [template, setTemplate] = useState<Template>(() => initialDraft?.template ?? initialTemplate(config?.template))
  const [blocks, setBlocks] = useState<Block[]>(() =>
    (initialDraft?.blocks ?? parseBlocks(config?.blocks) ?? []).map(block => ({ ...block, fields: [...block.fields] })))
  const [frameId, setFrameId] = useState(() => initialDraft?.frameId ?? (typeof config?.frameId === "string" ? config.frameId : ""))
  const [prefix, setPrefix] = useState(() => initialDraft?.prefix ?? (typeof config?.prefix === "string" ? config.prefix : ""))
  const [timeZone, setTimeZone] = useState(() => initialDraft?.timeZone ?? (isScheduleTimeZone(config?.timeZone) ? config.timeZone : ""))
  const draftConfig = template === "cards" ? { blocks } : {
    template, frameId,
    ...(template === "catalog" && prefix.trim() ? { prefix: prefix.trim() } : {}),
    ...((template === "schedule" || template === "chronicle") ? { timeZone: timeZone.trim() } : {}),
  }
  // An untouched form is not an unsent draft. On reopen, a retained draft
  // remains modified even before the user types again.
  const initialInput = useRef(JSON.stringify({ template, blocks, frameId, prefix, timeZone }))
  const resumedDraft = useRef(initialDraft != null)
  useLayoutEffect(() => {
    const draft = { template, blocks, frameId, prefix, timeZone }
    onDraftChange?.(draft, resumedDraft.current || JSON.stringify(draft) !== initialInput.current)
  }, [template, blocks, frameId, prefix, timeZone, onDraftChange])

  function applyTemplate(candidate: unknown) {
    if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) return
    const next = candidate as Record<string, unknown>
    setTemplate(initialTemplate(next.template))
    setBlocks((parseBlocks(next.blocks) ?? []).map(block => ({ ...block, fields: [...block.fields] })))
    setFrameId(typeof next.frameId === "string" ? next.frameId : "")
    setPrefix(typeof next.prefix === "string" ? next.prefix : "")
    setTimeZone(isScheduleTimeZone(next.timeZone) ? next.timeZone : "")
    setError("")
  }
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const [checking, setChecking] = useState(false)
  const [checkMessage, setCheckMessage] = useState("")
  const busy = useRef(false)
  const nextBlock = useRef(0)
  const notes = choices.filter(choice => choice.kind === "note")
  const frames = choices.filter(choice => choice.kind === "frame")
  const missing = (noteId: string) => !notes.some(choice => choice.id === noteId)
  const malformed = initialConfig != null && (!config || (
    config.template === "performance-queue" || config.template === "catalog" || config.template === "schedule" || config.template === "chronicle"
      ? typeof config.frameId !== "string" || ((config.template === "schedule" || config.template === "chronicle") && !isScheduleTimeZone(config.timeZone))
      : (config.template !== undefined && config.template !== "cards") || !parseBlocks(config.blocks)
  ))

  function add() {
    if (blocks.length >= LIMIT) return
    let blockId: string
    do { blockId = "block-" + ++nextBlock.current } while (blocks.some(block => block.blockId === blockId))
    setBlocks([...blocks, { blockId, entityId: "", fields: ["title", "text"] }])
  }

  function update(index: number, patch: Partial<Block>) {
    setBlocks(blocks.map((block, i) => i === index ? { ...block, ...patch } : block))
  }

  function move(index: number, delta: number) {
    const target = index + delta
    if (target < 0 || target >= blocks.length) return
    const copy = [...blocks]
    ;[copy[target], copy[index]] = [copy[index], copy[target]]
    setBlocks(copy)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy.current || saveBlocked) return
    if (template === "cards" && (!parseBlocks(blocks) || blocks.some(block => missing(block.entityId)))) {
      setError(t("Choose a note and at least one field for each block."))
      return
    }
    if (template !== "cards" && !frames.some(item => item.id === frameId)) {
      setError(t("Choose an available frame."))
      return
    }
    if ((template === "schedule" || template === "chronicle") && !isScheduleTimeZone(timeZone.trim())) {
      setError(t("Enter an IANA time zone such as Asia/Yekaterinburg or UTC."))
      return
    }
    busy.current = true
    setSaving(true)
    setError("")
    setCheckMessage("")
    try {
      // Even an otherwise untouched form becomes an attempted draft once Save
      // is dispatched. Preserve its captured base if that outcome is unknown.
      resumedDraft.current = true
      onDraftChange?.({ template, blocks, frameId, prefix, timeZone }, true)
      await onSave(draftConfig)
      onClose()
    } catch (reason) {
      setError(reason instanceof Error && reason.message ? reason.message : t("Could not save this view. Try again."))
    } finally {
      busy.current = false
      setSaving(false)
    }
  }

  async function checkSavedPage() {
    const action = onRetryOriginalSave ?? onCheckSave
    if (busy.current || !action) return
    busy.current = true
    setChecking(true)
    setError("")
    setCheckMessage("")
    try { setCheckMessage(await action()) }
    catch (reason) { setError(reason instanceof Error && reason.message ? reason.message : t("Could not verify the saved page. Your input is still in the form.")) }
    finally { busy.current = false; setChecking(false) }
  }

  return <form aria-label={t("Page settings")} onSubmit={submit}
    className="w-full min-w-0 max-w-full space-y-4 rounded-lg border bg-background p-4">
    <div className="sticky top-0 z-10 -mx-4 -mt-4 flex flex-wrap items-center justify-between gap-3 rounded-t-lg border-b bg-background px-4 py-3">
      <h2 className="text-lg font-semibold">{t("Page settings")}</h2>
      <div className="flex flex-wrap gap-3">
        <button className="rounded border px-3 py-1 font-medium" type="submit" disabled={saving || checking || saveBlocked}>{saving ? t("Saving…") : t("Save view")}</button>
        {(onCheckSave || onRetryOriginalSave) && <button className="rounded border px-3 py-1" type="button" disabled={saving || checking}
          onClick={checkSavedPage}>{onRetryOriginalSave
            ? t(checking ? "Retrying original save…" : "Retry original save")
            : t(checking ? "Checking saved page…" : "Check saved page")}</button>}
        <button type="button" disabled={saving || checking} aria-describedby={draftHint} onClick={onClose}>{t("Close and keep draft")}</button>
      </div>
    </div>
    <p id={draftHint} className="text-xs text-muted-foreground">{t("Drafts stay in this editor only. Reloading, leaving the board or changing its view can clear them.")}</p>
    {malformed && <p role="status">{t("Selected page configuration could not be read. You can rebuild it.")}</p>}
    <fieldset disabled={saving || checking} className="min-w-0 space-y-4">
      <label className="block">{t("Template")}
        <select className="mt-1 block w-full min-w-0 max-w-full rounded border bg-background p-1" value={template}
          onChange={event => setTemplate(event.target.value as Template)}>
          <option value="cards">{t("Cards")}</option>
          <option value="performance-queue">{t("Performance queue")}</option>
          <option value="catalog">{t("Catalog")}</option>
          <option value="schedule">{t("Schedule")}</option>
          <option value="chronicle">{t("Chronicle")}</option>
        </select>
      </label>
      {template === "cards" ? <>
        {blocks.map((block, index) => <fieldset key={block.blockId} className="min-w-0 space-y-2 rounded border p-2">
          <legend>{t("Block {{number}}", { number: index + 1 })}</legend>
          <label className="block">{t("Note")}
            <select className="mt-1 block w-full min-w-0 max-w-full rounded border bg-background p-1" value={block.entityId}
              onChange={event => update(index, { entityId: event.target.value })}>
              <option value="">{t("Choose a note")}</option>
              {block.entityId && missing(block.entityId) && <option value={block.entityId}>{t("Note unavailable")}</option>}
              {notes.map(note => <option key={note.id} value={note.id}>{labels.get(note.id)}</option>)}
            </select>
          </label>
          <div className="flex flex-wrap gap-2">
            {(["title", "text"] as const).map(field => <label key={field}>
              <input className="mr-1" type="checkbox" checked={block.fields.includes(field)}
                onChange={event => update(index, { fields: event.target.checked
                  ? [...block.fields, field] : block.fields.filter(value => value !== field) })} />
              {field === "title" ? t("Title") : t("Text")}
            </label>)}
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" aria-label={t("Move block {{number}} up", { number: index + 1 })} disabled={index === 0} onClick={() => move(index, -1)}>↑</button>
            <button type="button" aria-label={t("Move block {{number}} down", { number: index + 1 })} disabled={index === blocks.length - 1} onClick={() => move(index, 1)}>↓</button>
            <button type="button" aria-label={t("Remove block {{number}}", { number: index + 1 })} onClick={() => setBlocks(blocks.filter((_, i) => i !== index))}>{t("Remove")}</button>
          </div>
        </fieldset>)}
        <button type="button" disabled={blocks.length >= LIMIT || !notes.length} onClick={add}>{t("Add block")}</button>
        {!notes.length && <p>{t("There are no notes available. Add a note to the board first.")}</p>}
      </> : <>
        <label className="block">{t("Frame")}
          <select className="mt-1 block w-full min-w-0 max-w-full rounded border bg-background p-1" value={frameId}
            onChange={event => setFrameId(event.target.value)}>
            <option value="">{t("Choose a frame")}</option>
            {frameId && !frames.some(item => item.id === frameId) && <option value={frameId}>{t("Frame unavailable")}</option>}
            {frames.map(frame => <option key={frame.id} value={frame.id}>{labels.get(frame.id)}</option>)}
          </select>
        </label>
        {(template === "schedule" || template === "chronicle") && <label className="block">{t("Time zone")}
          <input className="mt-1 block w-full min-w-0 max-w-full rounded border bg-background p-1" maxLength={64} placeholder="Asia/Yekaterinburg"
            value={timeZone} onChange={event => setTimeZone(event.target.value)} />
        </label>}
        {template === "catalog" && <label className="block">{t("Title prefix (optional)")}
          <input className="mt-1 block w-full min-w-0 max-w-full rounded border bg-background p-1" maxLength={80}
            value={prefix} onChange={event => setPrefix(event.target.value)} />
        </label>}
      </>}
      <TemplateTransfer config={draftConfig} choices={choices} onApply={applyTemplate} />
    </fieldset>
    {checkMessage && <p role="status">{checkMessage}</p>}
    {error && <p role="alert">{error}</p>}
  </form>
}
