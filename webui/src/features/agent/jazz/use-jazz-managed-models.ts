import {useEffect,useState} from "react"
import {discoverJazzManagedModels,disabledJazzManagedModels,type JazzManagedScope,type JazzManagedModelCapabilities} from "./jazz-managed-model"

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
