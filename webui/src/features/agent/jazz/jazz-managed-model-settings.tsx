import {useEffect,useState} from "react"
import {useCopy} from "@/i18n"
import {discoverJazzManagedModels,disabledJazzManagedModels,jazzManagedModelAvailable,type JazzManagedScope,type JazzManagedModelCapabilities} from "./jazz-managed-model"

export function useJazzManagedModels(scope:JazzManagedScope|null,refresh:boolean=false):JazzManagedModelCapabilities{
  const subjectId=scope?.subjectId,accountId=scope?.accountId
  const key=subjectId&&accountId?JSON.stringify([subjectId,accountId]):null
  const [discovered,setDiscovered]=useState<{key:string;caps:JazzManagedModelCapabilities}|null>(null)
  useEffect(()=>{
    if(!subjectId||!accountId||!key)return
    let active=true
    void discoverJazzManagedModels({subjectId,accountId}).then(caps=>{if(active)setDiscovered({key,caps})})
    return()=>{active=false}
  },[subjectId,accountId,key,refresh])
  return discovered?.key===key?discovered.caps:disabledJazzManagedModels
}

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
