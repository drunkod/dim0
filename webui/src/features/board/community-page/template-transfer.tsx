import { useMemo, useRef, useState } from "react"
import { translateCopy, useCopy } from "@/i18n"
import { bindTemplate, exportTemplate } from "./portable-template"

import { configurationChoiceLabels, type ConfigurationChoice } from "./choice-labels"
type Slot = Readonly<{ id: string; kind: ConfigurationChoice["kind"] }>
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

export function CommunityTemplateTransfer({ config, choices, onApply }: {
  config: unknown
  choices: readonly ConfigurationChoice[]
  onApply: (config: unknown) => void
}) {
  const exported = exportTemplate(config)
  const json = exported ? JSON.stringify(exported, null, 2) : ""
  const [panel, setPanel] = useState<"export" | "import" | null>(null)
  const { t, language } = useCopy()
  const labels = useMemo(() => configurationChoiceLabels(choices, (copy, values) => translateCopy(language, copy, values)), [choices, language])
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
    setStatus(next ? t("Choose matches on this board.") :
      value.length > MAX_JSON ? t("Template is too long (8,192 characters maximum).") :
        t("Template not recognized: check the format and version."))
  }
  return <section aria-label={t("Transfer template")} className="min-w-0 space-y-2 border-t pt-2">
    <div className="flex flex-wrap gap-2">
      <button type="button" className="rounded border px-2 py-1" disabled={!exported} onClick={async () => {
        try {
          await navigator.clipboard.writeText(json)
          setStatus(t("Template copied without board data."))
        } catch {
          setPanel("export")
          setStatus(t("Could not copy. Select and copy the template text manually."))
        }
      }}>{t("Copy template")}</button>
      {exported && <a className="rounded border px-2 py-1" download="dim0-view-template.json"
        href={"data:application/json;charset=utf-8," + encodeURIComponent(json)}>
        {t("Download template")}
      </a>}
      <button type="button" className="rounded border px-2 py-1" aria-expanded={panel === "import"} onClick={() => {
        fileRequest.current += 1
        setPanel(panel === "import" ? null : "import")
        setStatus("")
      }}>{t("Import template")}</button>
      {exported && <button type="button" className="rounded border px-2 py-1" aria-expanded={panel === "export"} onClick={() => {
        fileRequest.current += 1
        setPanel(panel === "export" ? null : "export")
        setStatus("")
      }}>{t("Show JSON")}</button>}
    </div>
    {panel === "export" && exported && <label className="block">
      {t("JSON to export")}
      <textarea className="block w-full min-w-0 max-w-full rounded border p-2" rows={4} readOnly value={json} />
    </label>}
    {panel === "import" && <div className="min-w-0 space-y-2">
    <label className="block">
      {t("Choose template file")}
      <input type="file" accept=".json,application/json" className="block w-full min-w-0 max-w-full" onChange={async event => {
        const file = event.currentTarget.files?.[0]
        if (!file) return
        event.currentTarget.value = ""
        const request = ++fileRequest.current
        setChecked(null)
        setBindings({})
        setInput("")
        setStatus("")
        if (file.size > MAX_JSON * 4) {
          setStatus(t("Template is too long (8,192 characters maximum)."))
          return
        }
        try {
          const value = await file.text()
          if (fileRequest.current !== request) return
          if (value.length <= MAX_JSON) setInput(value)
          validate(value)
        } catch {
          if (fileRequest.current === request) setStatus(t("Could not read the template file."))
        }
      }} />
    </label>
    <details>
      <summary className="cursor-pointer">{t("Paste JSON manually")}</summary>
    <label className="block">
      {t("Template JSON to import")}
      <textarea className="block w-full min-w-0 max-w-full rounded border p-2" rows={4} value={input} onChange={event => {
        fileRequest.current += 1
        setInput(event.currentTarget.value)
        setChecked(null)
        setBindings({})
        setStatus("")
      }} />
    </label>
    <button type="button" className="rounded border px-3 py-1" disabled={!input.trim()} onClick={() => validate(input)}>{t("Check template")}</button>
    </details>
    {checked && <fieldset className="min-w-0 space-y-2">
      <legend>{t("Matches on this board")}</legend>
      {checked.slots.map(slot => <label key={slot.id} className="block">
        {slot.kind === "frame" ? t("Frame") : t("Record") + " " + slot.id.slice(5)}
        <select className="mt-1 block w-full min-w-0 max-w-full rounded border p-1" value={bound[slot.id] ?? ""} onChange={event => {
          const value = event.currentTarget.value
          setBindings(previous => ({ ...previous, [slot.id]: value }))
        }}>
          <option value="">{t("Not selected")}</option>
          {choices.filter(choice => choice.kind === slot.kind).map(choice =>
            <option key={choice.id} value={choice.id}>{labels.get(choice.id)}</option>)}
        </select>
      </label>)}
      <p>{t("Selected {{selected}} of {{total}}. The board will not change until you save the main form.", { selected: Object.keys(bound).length, total: checked.slots.length })}</p>
    </fieldset>}
    <button type="button" className="rounded border px-3 py-1" disabled={!ready} onClick={() => {
      if (!ready) return
      onApply(ready)
      setStatus(t("Template applied to the form. Changes are not saved yet."))
      setChecked(null)
      setBindings({})
      setInput("")
    }}>{t("Apply to form")}</button>
    </div>}
    {status && <p role="status">{status}</p>}
  </section>
}
