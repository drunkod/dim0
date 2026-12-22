import { useRef, useState } from "react"
import { bindTemplate, exportTemplate } from "./portable-template"

type Choice = Readonly<{ id: string; title: string; kind: "note" | "frame" }>
type Slot = Readonly<{ id: string; kind: Choice["kind"] }>
const MAX_JSON = 8_192

/** Discover slots structurally, then use the codec to validate the entire document. */
function inspect(input: string): { doc: unknown; slots: Slot[] } | null {
  if (input.length > MAX_JSON) return null
  let doc: unknown
  try { doc = JSON.parse(input) } catch { return null }
  if (!doc || typeof doc !== "object") return null
  const shape = doc as { blocks?: unknown; slot?: unknown }
  const slots: Slot[] = []
  if (Array.isArray(shape.blocks) && shape.blocks.length <= 12) {
    for (const block of shape.blocks) {
      const match = typeof block?.slot === "string" && /^note-([1-9]|1[0-2])$/.exec(block.slot)
      if (!match) return null
      if (!slots.some(slot => slot.id === match[0])) {
        slots.push({ id: match[0], kind: "note" })
      }
    }
  } else if (shape.slot === "frame") {
    slots.push({ id: "frame", kind: "frame" })
  }
  const probe = Object.fromEntries(slots.map((slot, i) => [slot.id, (i + 1).toString(16).padStart(32, "0")]))
  return slots.length && bindTemplate(doc, probe) ? { doc, slots } : null
}

export function CommunityTemplateTransfer({ config, choices, onApply, t = (_, fallback) => fallback }: {
  config: unknown
  choices: readonly Choice[]
  onApply: (config: unknown) => void
  t?: (key: string, fallback: string) => string
}) {
  const exported = exportTemplate(config)
  const json = exported ? JSON.stringify(exported, null, 2) : ""
  const [panel, setPanel] = useState<"export" | "import" | null>(null)
  const label = (key: string, fallback: string) => t("community.template." + key, fallback)
  const fileRequest = useRef(0)
  const [input, setInput] = useState("")
  const [checked, setChecked] = useState<ReturnType<typeof inspect>>(null)
  const [bindings, setBindings] = useState<Record<string, string>>({})
  const [status, setStatus] = useState("")
  const bound = Object.fromEntries((checked?.slots ?? []).flatMap(slot => {
    const id = bindings[slot.id]
    return choices.some(choice => choice.id === id && choice.kind === slot.kind) ? [[slot.id, id]] : []
  }))
  const ready = checked ? bindTemplate(checked.doc, bound) : null

  const validate = (value: string) => {
    const next = inspect(value)
    setChecked(next)
    setBindings({})
    setStatus(next ? label("choose", "Выберите соответствия на этой доске.") :
      value.length > MAX_JSON ? label("tooLong", "Шаблон слишком длинный (максимум 8192 символа).") :
        label("invalid", "Шаблон не распознан: проверьте формат и версию."))
  }
  return <section aria-label={label("title", "Перенос шаблона")} className="space-y-2 border-t pt-2">
    <div className="flex flex-wrap gap-2">
      <button type="button" className="rounded border px-2 py-1" disabled={!exported} onClick={async () => {
        try {
          await navigator.clipboard.writeText(json)
          setStatus(label("copied", "Шаблон скопирован без данных доски."))
        } catch {
          setPanel("export")
          setStatus(label("copyFailed", "Копирование недоступно. Выделите текст шаблона и скопируйте вручную."))
        }
      }}>{label("copy", "Копировать шаблон")}</button>
      {exported && <a className="rounded border px-2 py-1" download="dim0-view-template.json"
        href={"data:application/json;charset=utf-8," + encodeURIComponent(json)}>
        {label("download", "Скачать шаблон")}
      </a>}
      <button type="button" className="rounded border px-2 py-1" aria-expanded={panel === "import"} onClick={() => {
        fileRequest.current += 1
        setPanel(panel === "import" ? null : "import")
        setStatus("")
      }}>{label("import", "Импортировать шаблон")}</button>
      {exported && <button type="button" className="rounded border px-2 py-1" aria-expanded={panel === "export"} onClick={() => {
        fileRequest.current += 1
        setPanel(panel === "export" ? null : "export")
        setStatus("")
      }}>{label("json", "Показать JSON")}</button>}
    </div>
    {panel === "export" && exported && <label className="block">
      {label("exportLabel", "JSON для экспорта")}
      <textarea className="block w-full rounded border p-2" rows={4} readOnly value={json} />
    </label>}
    {panel === "import" && <div className="space-y-2">
    <label className="block">
      {label("file", "Выбрать файл шаблона")}
      <input type="file" accept=".json,application/json" className="block w-full" onChange={async event => {
        const file = event.currentTarget.files?.[0]
        if (!file) return
        event.currentTarget.value = ""
        const request = ++fileRequest.current
        setChecked(null)
        setBindings({})
        setInput("")
        setStatus("")
        if (file.size > MAX_JSON * 4) {
          setStatus(label("tooLong", "Шаблон слишком длинный (максимум 8192 символа)."))
          return
        }
        try {
          const value = await file.text()
          if (fileRequest.current !== request) return
          if (value.length <= MAX_JSON) setInput(value)
          validate(value)
        } catch {
          if (fileRequest.current === request) setStatus(label("fileFailed", "Не удалось прочитать файл шаблона."))
        }
      }} />
    </label>
    <details>
      <summary className="cursor-pointer">{label("paste", "Вставить JSON вручную")}</summary>
    <label className="block">
      {label("importLabel", "JSON шаблона для импорта")}
      <textarea className="block w-full rounded border p-2" rows={4} value={input} onChange={event => {
        fileRequest.current += 1
        setInput(event.currentTarget.value)
        setChecked(null)
        setBindings({})
        setStatus("")
      }} />
    </label>
    <button type="button" className="rounded border px-3 py-1" disabled={!input.trim()} onClick={() => validate(input)}>{label("check", "Проверить шаблон")}</button>
    </details>
    {checked && <fieldset className="space-y-2">
      <legend>{label("bindings", "Соответствия на этой доске")}</legend>
      {checked.slots.map(slot => <label key={slot.id} className="block">
        {slot.kind === "frame" ? label("frame", "Рамка") : label("note", "Запись") + " " + slot.id.slice(5)}
        <select className="ml-2 rounded border p-1" value={bound[slot.id] ?? ""} onChange={event => {
          const value = event.currentTarget.value
          setBindings(previous => ({ ...previous, [slot.id]: value }))
        }}>
          <option value="">{label("unbound", "Не выбрано")}</option>
          {choices.filter(choice => choice.kind === slot.kind).map(choice =>
            <option key={choice.id} value={choice.id}>{choice.title || label("untitled", "Без названия")}</option>)}
        </select>
      </label>)}
      <p>{label("progress", "Выбрано {selected} из {total}. Доска не изменится, пока вы не сохраните основную форму.").replace("{selected}", String(Object.keys(bound).length)).replace("{total}", String(checked.slots.length))}</p>
    </fieldset>}
    <button type="button" className="rounded border px-3 py-1" disabled={!ready} onClick={() => {
      if (!ready) return
      onApply(ready)
      setStatus(label("applied", "Шаблон применён к форме. Изменения ещё не сохранены."))
      setChecked(null)
      setBindings({})
      setInput("")
    }}>{label("apply", "Применить к форме")}</button>
    </div>}
    {status && <p role="status">{status}</p>}
  </section>
}
