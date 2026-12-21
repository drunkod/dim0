import { useState } from "react"
import { bindTemplate, exportTemplate } from "./portable-template"

type Choice = Readonly<{ id: string; title: string; kind: "note" | "frame" }>
type Slot = Readonly<{ id: string; label: string; kind: Choice["kind"] }>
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
        slots.push({ id: match[0], label: "Запись " + match[1], kind: "note" })
      }
    }
  } else if (shape.slot === "frame") {
    slots.push({ id: "frame", label: "Рамка", kind: "frame" })
  }
  const probe = Object.fromEntries(slots.map((slot, i) => [slot.id, (i + 1).toString(16).padStart(32, "0")]))
  return slots.length && bindTemplate(doc, probe) ? { doc, slots } : null
}

export function CommunityTemplateTransfer({ config, choices, onApply }: {
  config: unknown
  choices: readonly Choice[]
  onApply: (config: unknown) => void
}) {
  const exported = exportTemplate(config)
  const [input, setInput] = useState("")
  const [checked, setChecked] = useState<ReturnType<typeof inspect>>(null)
  const [bindings, setBindings] = useState<Record<string, string>>({})
  const [status, setStatus] = useState("")
  const bound = Object.fromEntries((checked?.slots ?? []).flatMap(slot => {
    const id = bindings[slot.id]
    return choices.some(choice => choice.id === id && choice.kind === slot.kind) ? [[slot.id, id]] : []
  }))
  const ready = checked ? bindTemplate(checked.doc, bound) : null

  return <section aria-label="Перенос шаблона" className="space-y-3">
    <h3 className="font-semibold">Перенос шаблона</h3>
    {exported ? <label className="block">
      JSON для экспорта
      <textarea className="block w-full rounded border p-2" rows={4} readOnly value={JSON.stringify(exported, null, 2)} />
    </label> : <p>Сначала настройте корректный вид для экспорта.</p>}
    <label className="block">
      JSON шаблона для импорта
      <textarea className="block w-full rounded border p-2" rows={4} value={input} onChange={event => {
        setInput(event.currentTarget.value)
        setChecked(null)
        setBindings({})
        setStatus("")
      }} />
    </label>
    <button type="button" className="rounded border px-3 py-1" disabled={!input.trim()} onClick={() => {
      const next = inspect(input)
      setChecked(next)
      setBindings({})
      setStatus(next ? "Выберите соответствия на этой доске." :
        input.length > MAX_JSON ? "Шаблон слишком длинный (максимум 8192 символа)." :
          "Шаблон не распознан: проверьте формат и версию.")
    }}>Проверить шаблон</button>
    {checked && <fieldset className="space-y-2">
      <legend>Соответствия на этой доске</legend>
      {checked.slots.map(slot => <label key={slot.id} className="block">
        {slot.label}
        <select className="ml-2 rounded border p-1" value={bound[slot.id] ?? ""} onChange={event => {
          const value = event.currentTarget.value
          setBindings(previous => ({ ...previous, [slot.id]: value }))
        }}>
          <option value="">Не выбрано</option>
          {choices.filter(choice => choice.kind === slot.kind).map(choice =>
            <option key={choice.id} value={choice.id}>{choice.title || "Без названия"}</option>)}
        </select>
      </label>)}
      <p>Выбрано {Object.keys(bound).length} из {checked.slots.length}. Доска не изменится, пока вы не сохраните основную форму.</p>
    </fieldset>}
    <button type="button" className="rounded border px-3 py-1" disabled={!ready} onClick={() => {
      if (!ready) return
      onApply(ready)
      setStatus("Шаблон применён к форме. Изменения ещё не сохранены.")
      setChecked(null)
      setBindings({})
      setInput("")
    }}>Применить к форме</button>
    {status && <p role="status">{status}</p>}
  </section>
}
