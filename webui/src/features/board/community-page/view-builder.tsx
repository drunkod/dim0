import { isScheduleTimeZone } from "./schedule"
import { CommunityTemplateTransfer as TemplateTransfer } from "./template-transfer"
import { useRef, useState, type FormEvent } from "react"
import { parseBlocks } from "./view-registry"

type Field = "title" | "text"
type Block = { blockId: string; entityId: string; fields: Field[] }
type Template = "cards" | "performance-queue" | "catalog" | "schedule" | "chronicle"
const initialTemplate = (value: unknown): Template => value === "performance-queue" || value === "catalog" || value === "schedule" || value === "chronicle" ? value : "cards"
type Choice = { id: string; title: string; kind: "note" | "frame" }
type Props = {
  initialConfig: unknown
  choices: readonly Choice[]
  onSave: (config: unknown) => Promise<void>
  onClose: () => void
}
const LIMIT = 12

export function CommunityViewBuilder({ initialConfig, choices, onSave, onClose }: Props) {
  const config = initialConfig && typeof initialConfig === "object" && !Array.isArray(initialConfig)
    ? initialConfig as Record<string, unknown> : null
  const [template, setTemplate] = useState<Template>(() => initialTemplate(config?.template))
  const [blocks, setBlocks] = useState<Block[]>(() =>
    (parseBlocks(config?.blocks) ?? []).map(block => ({ ...block, fields: [...block.fields] })))
  const [frameId, setFrameId] = useState(() => typeof config?.frameId === "string" ? config.frameId : "")
  const [prefix, setPrefix] = useState(() => typeof config?.prefix === "string" ? config.prefix : "")
  const [timeZone, setTimeZone] = useState(() => isScheduleTimeZone(config?.timeZone) ? config.timeZone : "")
  const draftConfig = template === "cards" ? { blocks } : {
    template, frameId,
    ...(template === "catalog" && prefix.trim() ? { prefix: prefix.trim() } : {}),
    ...((template === "schedule" || template === "chronicle") ? { timeZone: timeZone.trim() } : {}),
  }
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
    if (busy.current) return
    if (template === "cards" && (!parseBlocks(blocks) || blocks.some(block => missing(block.entityId)))) {
      setError("Выберите заметку и хотя бы одно поле для каждого блока.")
      return
    }
    if (template !== "cards" && !frames.some(item => item.id === frameId)) {
      setError("Выберите доступную рамку.")
      return
    }
    if ((template === "schedule" || template === "chronicle") && !isScheduleTimeZone(timeZone.trim())) {
      setError("Укажите часовой пояс IANA, например Asia/Yekaterinburg или UTC.")
      return
    }
    busy.current = true
    setSaving(true)
    setError("")
    try {
      await onSave(draftConfig)
      onClose()
    } catch (reason) {
      setError(reason instanceof Error && reason.message ? reason.message : "Не удалось сохранить вид. Попробуйте ещё раз.")
    } finally {
      busy.current = false
      setSaving(false)
    }
  }

  return <form aria-label="Настройка страницы" onSubmit={submit}
    className="space-y-4 rounded-lg border bg-background p-4">
    <h2 className="text-lg font-semibold">Настройка страницы</h2>
    {malformed && <p role="status">Не удалось прочитать прежнюю настройку. Вы можете собрать её заново.</p>}
    <fieldset disabled={saving} className="space-y-4">
      <label className="block">Шаблон
        <select className="ml-2 rounded border bg-background p-1" value={template}
          onChange={event => setTemplate(event.target.value as Template)}>
          <option value="cards">Карточки</option>
          <option value="performance-queue">Очередь выступлений</option>
          <option value="catalog">Каталог</option>
          <option value="schedule">Расписание</option>
          <option value="chronicle">Хроника</option>
        </select>
      </label>
      {template === "cards" ? <>
        {blocks.map((block, index) => <fieldset key={block.blockId} className="space-y-2 rounded border p-2">
          <legend>Блок {index + 1}</legend>
          <label className="block">Заметка
            <select className="ml-2 max-w-full rounded border bg-background p-1" value={block.entityId}
              onChange={event => update(index, { entityId: event.target.value })}>
              <option value="">Выберите заметку</option>
              {block.entityId && missing(block.entityId) && <option value={block.entityId}>Заметка недоступна</option>}
              {notes.map(note => <option key={note.id} value={note.id}>{note.title || "Без названия"}</option>)}
            </select>
          </label>
          <div className="flex flex-wrap gap-2">
            {(["title", "text"] as const).map(field => <label key={field}>
              <input className="mr-1" type="checkbox" checked={block.fields.includes(field)}
                onChange={event => update(index, { fields: event.target.checked
                  ? [...block.fields, field] : block.fields.filter(value => value !== field) })} />
              {field === "title" ? "Заголовок" : "Текст"}
            </label>)}
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" aria-label={"Поднять блок " + (index + 1)} disabled={index === 0} onClick={() => move(index, -1)}>↑</button>
            <button type="button" aria-label={"Опустить блок " + (index + 1)} disabled={index === blocks.length - 1} onClick={() => move(index, 1)}>↓</button>
            <button type="button" aria-label={"Удалить блок " + (index + 1)} onClick={() => setBlocks(blocks.filter((_, i) => i !== index))}>Удалить</button>
          </div>
        </fieldset>)}
        <button type="button" disabled={blocks.length >= LIMIT || !notes.length} onClick={add}>Добавить блок</button>
        {!notes.length && <p>Нет доступных заметок. Сначала добавьте заметку на доску.</p>}
      </> : <>
        <label className="block">Рамка
          <select className="ml-2 max-w-full rounded border bg-background p-1" value={frameId}
            onChange={event => setFrameId(event.target.value)}>
            <option value="">Выберите рамку</option>
            {frameId && !frames.some(item => item.id === frameId) && <option value={frameId}>Рамка недоступна</option>}
            {frames.map(frame => <option key={frame.id} value={frame.id}>{frame.title || "Без названия"}</option>)}
          </select>
        </label>
        {(template === "schedule" || template === "chronicle") && <label className="block">Часовой пояс
          <input className="ml-2 rounded border bg-background p-1" maxLength={64} placeholder="Asia/Yekaterinburg"
            value={timeZone} onChange={event => setTimeZone(event.target.value)} />
        </label>}
        {template === "catalog" && <label className="block">Начало заголовка (необязательно)
          <input className="ml-2 rounded border bg-background p-1" maxLength={80}
            value={prefix} onChange={event => setPrefix(event.target.value)} />
        </label>}
      </>}
      <TemplateTransfer config={draftConfig} choices={choices} onApply={applyTemplate} />
      <div className="flex gap-3">
        <button className="rounded border px-3 py-1 font-medium" type="submit">{saving ? "Сохраняем…" : "Сохранить вид"}</button>
        <button type="button" onClick={onClose}>Отмена</button>
      </div>
    </fieldset>
    {error && <p role="alert">{error}</p>}
  </form>
}
