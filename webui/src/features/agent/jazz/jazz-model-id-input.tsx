import { useId } from "react"
import type { ByokProvider } from "../engine/byok-client"
import { byokModelForId } from "../types/model-catalog"
import { jazzPublicModelCatalog } from "./jazz-model-catalog"

type Props = {
  provider: ByokProvider
  value: string
  onChange: (value: string) => void
  label: string
  className?: string
  placeholder?: string
  disabled?: boolean
}

/** Catalog suggestions are optional, not an availability or managed-model claim.
 * Keep free-text BYOK entry and provider-specific preferences in the caller. */
export function JazzModelIdInput({provider,value,onChange,label,className,placeholder,disabled}: Props) {
  const listId = useId()
  return <>
    <input aria-label={label} list={listId} maxLength={256} disabled={disabled} className={className}
      value={value} onChange={event=>onChange(event.target.value)} placeholder={placeholder} />
    <datalist id={listId}>
      {jazzPublicModelCatalog.map(entry=>{
        const route=byokModelForId(jazzPublicModelCatalog,entry.id,provider)
        return route?<option key={entry.id} value={route}>{entry.label}</option>:null
      })}
    </datalist>
  </>
}
