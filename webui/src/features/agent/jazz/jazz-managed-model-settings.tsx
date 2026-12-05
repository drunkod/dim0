import {useCopy} from "@/i18n"
import {jazzManagedModelAvailable,type JazzManagedModelCapabilities} from "./jazz-managed-model"

export function JazzModelRouting({caps,model,disabled,onChange}:{caps:JazzManagedModelCapabilities;model?:string;disabled?:boolean;onChange:(model:string|undefined)=>void}){
  const {t}=useCopy()
  if(!caps.models.length&&model===undefined)return null
  return <label className="grid gap-1">{t("Model routing")}
    <select aria-label={t("Model routing")} value={model??""} disabled={disabled}
      onChange={event=>onChange(event.target.value||undefined)} className="rounded-md border bg-background p-2">
      <option value="">{t("Bring your own key")}</option>
      {caps.auto&&<option value="auto">{t("Managed auto")}</option>}
      {caps.models.map(id=><option key={id} value={id}>{id}</option>)}
      {model!==undefined&&!jazzManagedModelAvailable(model,caps)&&<option value={model} disabled>{model} ({t("Unavailable")})</option>}
    </select>
  </label>
}
