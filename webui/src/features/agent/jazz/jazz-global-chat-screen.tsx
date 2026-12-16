import { useEffect, useRef, useState } from "react"
import { useNavigate, useRouterState } from "@tanstack/react-router"
import TextareaAutosize from "react-textarea-autosize"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { MarkdownView } from "@/components/markdown/markdown-view"
import { useCopy } from "@/i18n"
import { currentJazzIdentity, type JazzIdentity } from "@/features/board/jazz/jazz-auth-client"
import { SendButton } from "../components/chat/send-button"
import { UserMessage } from "../components/chat/user-message"
import { CopyAnswer } from "../components/chat/actions/copy-answer"
import { ToolConfirmDialog } from "../components/chat/tool-confirm-dialog"
import { useToolConfirm, type ToolConfirmRequest } from "../engine/tool-confirm-store"
import {disabledJazzCodeCapabilities,discoverJazzCodeCapabilities,jazzCodeAvailable,loadJazzCodeSettings,saveJazzCodeSettings,type JazzCodeSettings} from "./jazz-code-services"
import { disabledJazzWebCapabilities, discoverJazzWebCapabilities, loadJazzWebSettings, saveJazzWebSettings, type JazzWebSettings } from "./jazz-web-services"
import { confirmJazzSearch } from "./jazz-search-trust"
import { JazzFetchSetting } from "./jazz-fetch-setting"
import { JazzSearchTrustSetting } from "./jazz-search-trust-setting"
import { listGlobalAttachmentBoards } from "./jazz-global-attachment"
import type { JazzDirectoryBoard } from "@/features/board/jazz/jazz-board-directory"
import type { ChatMessage } from "../types/chat"
import { jazzChatScope, type JazzChatScope } from "./jazz-chat-history"
import { jazzThreadMessagesFromWire, readScopedJazzThread, sendJournaledJazzCommand } from "./jazz-assistant-thread-api"
import { createGlobalThread, listGlobalThreads, recoverGlobalThreads, runGlobalTurn, verifyGlobalScope, type GlobalThread } from "./jazz-global-turn"
import { JazzModelIdInput } from "./jazz-model-id-input"
import {JazzModelRouting} from "./jazz-managed-model-settings"
import {jazzManagedFailureNotice} from "./jazz-managed-model"
import {useJazzManagedModels} from "./use-jazz-managed-models"
import {beginManagedTurnOrigin,completeManagedTurnOrigin} from "./jazz-managed-turn-origin"
import {createJazzServiceTurnContext,type JazzServiceTurnContext} from "./jazz-service-turn-context"
import {useJazzManagedTurnRecovery} from "./use-jazz-managed-turn-recovery"
import { jazzModelStorageKey, jazzModelAvailable, jazzModelCredential, resolveJazzModel } from "./jazz-model-config"
import { useJazzGlobalModelSettings } from "./use-jazz-global-model-settings"


/** The chosen BYOK route is no longer the route the user agreed to use. */
class GlobalModelSettingsChanged extends Error {}

export function JazzGlobalChatScreen() {
  const {t}=useCopy()
  const navigate=useNavigate()
  const [identity,setIdentity]=useState<JazzIdentity|null>(null)
  const [unavailable,setUnavailable]=useState(false)
  useEffect(()=>{
    let active=true,sequence=0
    let last:JazzIdentity|null=null
    const refresh=async()=>{
      const n=++sequence
      try{
        const next=await currentJazzIdentity()
        if(!active||n!==sequence)return
        if(last&&next&&(last.id!==next.id||last.accountId!==next.accountId)){
          setIdentity(null)
          await navigate({to:"/chats",search:{},replace:true})
          if(!active||n!==sequence)return
        }
        if(next)last=next
        setIdentity(next);setUnavailable(!next)
      }catch{if(active&&n===sequence){setIdentity(null);setUnavailable(true)}}
    }
    void refresh()
    const focus=()=>{if(document.visibilityState==="visible")void refresh()}
    const timer=setInterval(focus,5000)
    window.addEventListener("focus",focus);document.addEventListener("visibilitychange",focus)
    return()=>{active=false;clearInterval(timer);window.removeEventListener("focus",focus);document.removeEventListener("visibilitychange",focus)}
  },[navigate])
  if(!identity)return <div className="p-16" role="status">{t(unavailable?"Conversation unavailable":"Loading…")}</div>
  return <GlobalChat key={identity.id+":"+identity.accountId} identity={identity}/>
}

function GlobalChat({identity}:{identity:JazzIdentity}) {
  const {t}=useCopy()
  const navigate=useNavigate()
  const selected=useRouterState({select:s=>s.location.pathname.match(/^\/chats\/([^/]+)\/?$/)?.[1]??null})
  const draftAttachment=useRouterState({select:s=>new URLSearchParams(s.location.searchStr).get("board_id")??""})
  const scope=useRef<JazzChatScope>(jazzChatScope(identity,"global")).current
  const accountKey=jazzModelStorageKey(scope)
  const selectedRef=useRef(selected);selectedRef.current=selected
  const [threads,setThreads]=useState<GlobalThread[]>([])
  const [view,setView]=useState<{id:string|null;messages:ChatMessage[];version:number;attachedBoardId:string|null}|null>(null)
  const [drafts,setDrafts]=useState<Record<string,string>>({})
  const [partial,setPartial]=useState<{id:string;text:string}|null>(null)
  const [pending,setPending]=useState(false)
  const [ready,setReady]=useState(false)
  // A reconciliation read can refresh the transcript, but must never clear
  // the terminal command interruption that keeps this controller blocked.
  const [failureNotice,setFailureNotice]=useState("")
  const [turnFailure,setTurnFailure]=useState<{threadId:string|null;notice:string}|null>(null)
  const originatingFailure=turnFailure&&turnFailure.threadId===selected?turnFailure.notice:""
  // Preserve the existing controller-wide terminal-command block until
  // reload. Only the managed origin-specific notice is scoped to its thread.
  const blocked=!!(failureNotice||turnFailure)
  const [notice,setNotice]=useState("")
  const [revision,setRevision]=useState(0)
  const {settings,currentSettings,updateSettings}=useJazzGlobalModelSettings(scope)
  const [settingsOpen,setSettingsOpen]=useState(false)
  const managedCaps=useJazzManagedModels(scope,settingsOpen)
  const [boards,setBoards]=useState<JazzDirectoryBoard[]>([])
  const [directoryReady,setDirectoryReady]=useState(false)
  const [webSettings,setWebSettings]=useState(()=>loadJazzWebSettings(accountKey))
  const [webCaps,setWebCaps]=useState(disabledJazzWebCapabilities)
  const [codeCaps,setCodeCaps]=useState(disabledJazzCodeCapabilities)
  const [codeSettings,setCodeSettings]=useState(()=>loadJazzCodeSettings(accountKey))
  const updateWebSettings=(next:JazzWebSettings)=>{setWebSettings(next);saveJazzWebSettings(accountKey,next)}
  const updateCodeSettings=(next:JazzCodeSettings)=>{setCodeSettings(next);saveJazzCodeSettings(accountKey,next)}
  const ownedConfirm=useRef<ReturnType<typeof useToolConfirm.getState>["pending"]>(null)
  const busy=useRef(false),alive=useRef(false)
  const key=selected??"new"
  const prompt=drafts[key]??""
  const visible=view?.id===selected?view:null
  const recoveryNotice=useJazzManagedTurnRecovery(ready&&visible&&selected?{...scope,conversationId:selected}:null,!pending)
  const attached=selected?(visible?.attachedBoardId??""):draftAttachment
  const refresh=()=>{if(alive.current)setRevision(n=>n+1)}
  const verify=async()=>{
    if(!alive.current)throw Error("Account changed")
    await verifyGlobalScope(scope)
    if(!alive.current)throw Error("Account changed")
  }
  const askConfirm=async(request:ToolConfirmRequest, admitted: readonly string[] = [])=>{
    await verify()
    if(request.name==="code_interpreter"&&codeSettings.autoAllow)return "once" as const
    const store=useToolConfirm.getState()
    if(store.pending)return "deny" as const
    return confirmJazzSearch(request.name, accountKey, webSettings.engine, admitted, async () => {
      const result=store.request(request)
      ownedConfirm.current=useToolConfirm.getState().pending
      try{const decision=await result;await verify();return decision}
      finally{ownedConfirm.current=null}
    })
  }
  const attach=async(id:string)=>{
    if(busy.current||blocked||!visible||id===attached)return
    if(id&&(!directoryReady||!boards.some(board=>board.board_id===id)))return
    if(!selected){await navigate({to:"/chats",search:id?{board_id:id}:{}});return}
    const threadId=selected
    busy.current=true;setPending(true);setNotice("")
    try{
      await verify()
      const result=await sendJournaledJazzCommand(scope,{threadId,scopeKey:"global",expectedVersion:visible.version,requestId:crypto.randomUUID(),change:{kind:"attach",boardId:id||null}})
      await verify()
      if(selectedRef.current===threadId){
        setView(current=>current?.id===threadId?{...current,version:result.thread.version,attachedBoardId:result.thread.attachedBoardId??null}:current)
        await navigate({to:"/chats/$id",params:{id:threadId},search:id?{board_id:id}:{},replace:true})
      }
      refresh()
    }catch{if(alive.current){setFailureNotice("Unable to update conversation")}}
    finally{busy.current=false;if(alive.current)setPending(false)}
  }
  const attachmentValid=!attached||(directoryReady&&boards.some(board=>board.board_id===attached))
  useEffect(()=>{
    alive.current=true
    let active=true
    void (async()=>{try{await recoverGlobalThreads(scope);if(active)setReady(true)}catch{if(active){setFailureNotice("Unable to load conversation")}}})()
    return()=>{
      active=false;alive.current=false
      if(ownedConfirm.current&&useToolConfirm.getState().pending===ownedConfirm.current)useToolConfirm.getState().resolve("deny")
    }
  },[scope])
  useEffect(()=>{
    let active=true
    const check=()=>verifyGlobalScope(scope)
    void listGlobalAttachmentBoards(check).then(rows=>{if(active){setBoards(rows);setDirectoryReady(true)}}).catch(()=>{if(active){setBoards([]);setDirectoryReady(false)}})
    const refreshDirectory=()=>{if(document.visibilityState==="visible")void listGlobalAttachmentBoards(check).then(rows=>{if(active){setBoards(rows);setDirectoryReady(true)}}).catch(()=>{if(active){setBoards([]);setDirectoryReady(false)}})}
    window.addEventListener("focus",refreshDirectory)
    const timer=setInterval(refreshDirectory,5000)
    return()=>{active=false;clearInterval(timer);window.removeEventListener("focus",refreshDirectory)}
  },[scope,revision])
  useEffect(()=>{
    if(!settingsOpen)return
    let active=true
    void (async()=>{
      try{
        await verifyGlobalScope(scope)
        const [web,code]=await Promise.all([discoverJazzWebCapabilities(scope.accountId),discoverJazzCodeCapabilities(scope)])
        await verifyGlobalScope(scope)
        if(active){setWebCaps(web);setCodeCaps(code)}
      }catch{if(active){setWebCaps(disabledJazzWebCapabilities);setCodeCaps(disabledJazzCodeCapabilities)}}
    })()
    return()=>{active=false}
  },[scope,settingsOpen])
  useEffect(()=>{
    if(!ready)return
    let active=true
    void (async()=>{try{
      const rows=await listGlobalThreads(scope)
      if(!active)return
      setThreads(rows)
      if(!selected){setView({id:null,messages:[],version:0,attachedBoardId:null});return}
      if(!rows.some(row=>row.threadId===selected)){setView(null);setNotice("Conversation unavailable");return}
      const record=await readScopedJazzThread(scope,selected)
      if(active){
        // A read started by an earlier save must not overwrite a newer confirmed
        // revision of the same selected thread.
        setView(current=>current?.id===selected&&current.version>record.thread.version?current:
          {id:selected,messages:jazzThreadMessagesFromWire(record.messages,scope,selected),version:record.thread.version,attachedBoardId:record.thread.attachedBoardId??null})
        setNotice("")
      }
    }catch{if(active){setView(null);setNotice("Unable to load conversation")}}})()
    return()=>{active=false}
  },[scope,ready,selected,revision])
  async function submit(){
    const question=prompt.trim(),origin=selected
    if(!question||!jazzModelAvailable(settings,managedCaps)||!ready||blocked||!visible||!attachmentValid||busy.current)return
    const credential=jazzModelCredential(settings)
    const verifyModel=credential?()=>{
      const current=jazzModelCredential(currentSettings())
      if(!current||current.provider!==credential.provider||current.model!==credential.model||current.apiKey!==credential.apiKey)
        throw new GlobalModelSettingsChanged()
    }:undefined
    busy.current=true;setPending(true);setNotice("")
    let threadId=origin
    let serviceTurn:JazzServiceTurnContext|undefined
    let userSaved=false,refreshNeeded=true
    const clearDraft=()=>{if(alive.current)setDrafts(current=>({...current,[origin??"new"]:""}))}
    try{
      verifyModel?.()
      await verifyGlobalScope(scope)
      verifyModel?.()
      if(!threadId){
        const thread=await createGlobalThread(scope,question,attached||undefined,verifyModel)
        threadId=thread.threadId
        verifyModel?.()
        if(alive.current&&selectedRef.current===origin)await navigate({to:"/chats/$id",params:{id:threadId},search:attached?{board_id:attached}:{}})
      }
      const frozenId=threadId
      const frozenScope={...scope,conversationId:frozenId}
      const managedOrigin=settings.managedModel!==undefined?await beginManagedTurnOrigin(frozenScope,crypto.randomUUID(),verify):undefined
      serviceTurn=createJazzServiceTurnContext(frozenScope,verify,managedOrigin?.runId)
      verifyModel?.()
      const llm=resolveJazzModel(settings,{scope:frozenScope,capabilities:managedCaps,verify:serviceTurn.verifyOrigin,runId:serviceTurn.runId})
      if(!llm)throw Error("Model unavailable")
      if(!verifyModel)clearDraft()
      const onSaved=()=>{
        if(verifyModel&&!userSaved)clearDraft()
        userSaved=true
        refresh()
      }
      const committedVersion=await runGlobalTurn(scope,frozenId,question,llm,text=>{if(alive.current)setPartial({id:frozenId,text})},onSaved,{attachedBoardId:attached||undefined,webSettings,codeSettings,verify,verifyModel,confirmTool:askConfirm,submissionId:managedOrigin?.submissionId,serviceTurn})
      if(managedOrigin)await completeManagedTurnOrigin(managedOrigin,verify)
      // Streaming text is not a committed thread revision. Hydrate the actual
      // confirmed transcript before enabling the next attachment or rename.
      if(alive.current&&selectedRef.current===frozenId){
        const record=await readScopedJazzThread(scope,frozenId)
        await verify()
        if(record.thread.version<committedVersion)throw Error("Conversation revision unavailable")
        if(alive.current&&selectedRef.current===frozenId)setView(current=>current?.id===frozenId&&current.version>record.thread.version?current:
          {id:frozenId,messages:jazzThreadMessagesFromWire(record.messages,scope,frozenId),version:record.thread.version,attachedBoardId:record.thread.attachedBoardId??null})
      }
    }catch(error){
      // An interrupted originating turn must not publish its notice in a
      // different selected thread. The durable metadata remains at origin.
      if(alive.current){
        if(error instanceof GlobalModelSettingsChanged&&!userSaved){
          refreshNeeded=threadId!==origin
          setNotice("Model settings changed. Review them before sending again.")
        }else{
          const message=jazzManagedFailureNotice(error)??"Turn interrupted. Reload to reconcile a saved conversation command before retrying."
          if(settings.managedModel!==undefined)setTurnFailure({threadId,notice:message})
          else setFailureNotice(message)
        }
      }
    }
    finally{serviceTurn?.close();busy.current=false;if(alive.current){setPending(false);setPartial(null);if(refreshNeeded)refresh()}}
  }
  async function changeThread(kind:"rename"|"delete"){
    if(!selected||!visible||busy.current||blocked)return
    const label=kind==="rename"?window.prompt(t("Rename conversation"),threads.find(row=>row.threadId===selected)?.label??""):null
    if(kind==="rename"&&(!label?.trim()||label.length>120))return
    if(kind==="delete"&&!window.confirm(t("Delete conversation?")))return
    busy.current=true;setPending(true)
    try{
      await verifyGlobalScope(scope)
      const command={threadId:selected,scopeKey:"global",expectedVersion:visible.version,requestId:crypto.randomUUID()}
      if(kind==="rename"){
        const result=await sendJournaledJazzCommand(scope,{...command,change:{kind,label:label!.trim()}})
        if(alive.current){
          setThreads(rows=>rows.map(row=>row.threadId===selected?result.thread:row))
          setView(current=>current?.id===selected?{...current,version:result.thread.version,attachedBoardId:result.thread.attachedBoardId??null}:current)
        }
      }else await sendJournaledJazzCommand(scope,{...command,change:{kind}})
      if(kind==="delete"&&alive.current&&selectedRef.current===selected)await navigate({to:"/chats"})
      refresh()
    }catch{if(alive.current){setFailureNotice("Unable to update conversation")}}
    finally{busy.current=false;if(alive.current)setPending(false)}
  }
  const enabled=ready&&!blocked&&!!visible&&attachmentValid&&jazzModelAvailable(settings,managedCaps)
  return <div className="absolute inset-0 flex min-h-0 flex-col pt-14">
    <div className="mx-auto flex w-full max-w-3xl flex-wrap items-center gap-2 px-4 pb-3">
      <h1 className="mr-auto text-base font-semibold">{t("Global chat")}</h1>
      <select aria-label={t("Conversation")} className="min-w-0 max-w-full rounded-md border bg-background px-2 py-1 text-sm" value={selected??""} onChange={e=>void (e.target.value?navigate({to:"/chats/$id",params:{id:e.target.value}}):navigate({to:"/chats"}))}>
        <option value="">{t("New chat")}</option>
        {selected&&!threads.some(row=>row.threadId===selected)&&<option value={selected}>{t("Conversation unavailable")}</option>}
        {threads.map(row=><option key={row.threadId} value={row.threadId}>{row.label||t("New chat")}</option>)}
      </select>
      <Button variant="outline" size="sm" onClick={()=>void navigate({to:"/chats"})}>{t("New chat")}</Button>
      {!!selected&&!!visible&&<><Button variant="ghost" size="sm" disabled={pending||blocked} onClick={()=>void changeThread("rename")}>{t("Rename")}</Button><Button variant="ghost" size="sm" disabled={pending||blocked} onClick={()=>void changeThread("delete")}>{t("Delete")}</Button></>}
    </div>
    <div role="log" className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-3xl px-4 pb-5">
        {visible?.messages.map(m=>m.role==="user"?<UserMessage key={m.id} message={m} isLatest={false}/>:<div key={m.id} className="space-y-2 py-3">{!!m.properties.reasoning?.reasoning.length&&<details className="text-xs"><summary>{t("Tool results")} ({m.properties.reasoning.reasoning.length})</summary>{m.properties.reasoning.reasoning.map(step=>step.type==="tool_call"&&<pre key={step.id} className="max-h-40 overflow-auto whitespace-pre-wrap">{step.name}: {typeof step.output==="string"?step.output:JSON.stringify(step.output)}</pre>)}</details>}{m.content.markdown&&<><MarkdownView content={m.content.markdown}/><CopyAnswer answer={m.content.markdown}/></>}</div>)}
        {partial?.id===selected&&<MarkdownView content={partial.text} isStreaming/>}
        {!visible&&!notice&&!failureNotice&&<p>{t("Loading…")}</p>}
      </div>
    </div>
    <div className="mx-auto w-full max-w-3xl px-4 pb-4">
      {(failureNotice||originatingFailure||notice||recoveryNotice||turnFailure)&&<p role="status" className="pb-2 text-xs text-muted-foreground">{t(failureNotice||originatingFailure||notice||recoveryNotice||"Turn interrupted. Reload to reconcile a saved conversation command before retrying.")}</p>}
      <form className="rounded-2xl flex flex-col gap-2 border bg-card p-3 shadow-md" onSubmit={e=>{e.preventDefault();void submit()}}>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <label className="flex min-w-0 items-center gap-2">{t("Attach board")}
            <select aria-label={t("Attach board")} className="min-w-0 max-w-[16rem] rounded border bg-background p-1" disabled={pending||blocked||!visible||!directoryReady} value={attached} onChange={e=>void attach(e.target.value)}>
              <option value="">{t("No attached board")}</option>
              {attached&&!boards.some(board=>board.board_id===attached)&&<option value={attached}>{t("Board attachment unavailable")}</option>}
              {boards.map(board=><option key={board.board_id} value={board.board_id}>{board.title}</option>)}
            </select>
          </label>
          {attached&&<Button type="button" size="sm" variant="ghost" disabled={pending||blocked||!visible} onClick={()=>void attach("")}>{t("Remove attachment")}</Button>}
          {attached&&<span className="text-muted-foreground">{t("Board tools use your current Jazz permissions.")}</span>}
        </div>
        <TextareaAutosize aria-label={t("Ask anything...")} placeholder={t(jazzModelAvailable(settings,managedCaps)?"Ask anything...":"Set a model key to start")} minRows={1} maxRows={12} disabled={!enabled||pending} value={prompt}
          onChange={e=>setDrafts(current=>({...current,[key]:e.target.value}))} onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();void submit()}}} className="w-full resize-none bg-transparent outline-none"/>
        <div className="flex items-center justify-between"><Button type="button" variant="ghost" size="sm" disabled={pending} onClick={()=>setSettingsOpen(true)}>{t("Model settings")}</Button><SendButton type="submit" disabled={!enabled||pending||!prompt.trim()} loadingStatus={pending?"loading":"loaded"}/></div>
      </form>
      <p className="p-2 text-center text-[11px] text-muted-foreground">{t("AI can make mistakes. Verify important details carefully.")}</p>
    </div>
    <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
      <DialogContent className="max-w-[calc(100vw-2rem)] max-h-[85vh] overflow-y-auto sm:max-w-md">
        <DialogTitle>{t("Model settings")}</DialogTitle>
        <JazzModelRouting caps={managedCaps} model={settings.managedModel} onChange={managedModel=>updateSettings(current=>({...current,managedModel}))}/>
        {settings.managedModel===undefined&&<><label className="grid gap-1">{t("Provider")}<select aria-label={t("Provider")} className="rounded-md border bg-background p-2" value={settings.provider} onChange={e=>updateSettings(current=>({...current,provider:e.target.value==="openrouter"?"openrouter":"openai"}))}><option value="openai">OpenAI</option><option value="openrouter">OpenRouter</option></select></label>
        <label className="grid gap-1">{t("Model ID")}<JazzModelIdInput label={t("Model ID")} provider={settings.provider} className="rounded-md border bg-background p-2" value={settings.models[settings.provider]??""} onChange={value=>updateSettings(current=>({...current,models:{...current.models,[settings.provider]:value}}))}/></label>
        <label className="grid gap-1">{t("Provider API key")}<input aria-label={t("Provider API key")} type="password" autoComplete="off" className="rounded-md border bg-background p-2" maxLength={4096} value={settings.keys[settings.provider]??""} onChange={e=>updateSettings(current=>({...current,keys:{...current.keys,[settings.provider]:e.target.value}}))}/></label></>}
        <label className="flex gap-2 text-sm"><input type="checkbox" checked={settings.rememberKey} onChange={e=>updateSettings(current=>({...current,rememberKey:e.target.checked}),"remember")}/>{t("Remember provider keys on this device")}</label>
        <Button variant="ghost" onClick={()=>updateSettings(current=>({...current,keys:{},rememberKey:false}),"forget")}>{t("Forget keys on this device")}</Button>
        <label className="grid gap-1">{t("Search provider")}
          <select aria-label={t("Search provider")} className="rounded-md border bg-background p-2" value={webSettings.engine??""} onChange={e=>updateWebSettings({...webSettings,engine:e.target.value||null})}>
            <option value="">{t("Disabled")}</option><option value="parallel">Parallel</option>
            {webCaps.search.map(engine=><option key={engine} value={engine}>{engine}</option>)}
            {webSettings.engine&&webSettings.engine!=="parallel"&&!webCaps.search.some(engine=>engine===webSettings.engine)&&<option value={webSettings.engine} disabled>{webSettings.engine} ({t("Unavailable")})</option>}
          </select>
        </label>
        {ready && <JazzSearchTrustSetting accountKey={accountKey} engine={webSettings.engine} admitted={webCaps.search} />}
        <JazzFetchSetting available={webCaps.fetch} enabled={webSettings.fetchEnabled}
          onChange={fetchEnabled => updateWebSettings({ ...webSettings, fetchEnabled })} />
        <label className="flex gap-2 text-sm"><input type="checkbox" disabled={!webCaps.preview} checked={webCaps.preview&&!!webSettings.previewEnabled} onChange={e=>updateWebSettings({...webSettings,previewEnabled:e.target.checked})}/>{t("Enable URL previews")}</label>
        <h2 className="font-semibold">{t("Code interpreter")}</h2>
        <p className="text-sm text-muted-foreground">{t("Runs in an isolated Daytona sandbox.")}</p>
        {!codeCaps.byok&&<p className="text-sm text-muted-foreground">{t("Code interpreter provider is not configured.")}</p>}
        <label className="flex gap-2 text-sm"><input type="checkbox" disabled={!codeCaps.byok} checked={codeSettings.enabled} onChange={e=>updateCodeSettings({...codeSettings,enabled:e.target.checked})}/>{t("Enable code interpreter")}</label>
        <label className="grid gap-1">{t("Daytona API key")}
          <input aria-label={t("Daytona API key")} type="password" autoComplete="off" maxLength={4096} className="rounded-md border bg-background p-2" value={codeSettings.key} onChange={e=>updateCodeSettings({...codeSettings,key:e.target.value})}/>
        </label>
        <label className="flex gap-2 text-sm"><input type="checkbox" checked={codeSettings.rememberKey} onChange={e=>updateCodeSettings({...codeSettings,rememberKey:e.target.checked})}/>{t("Remember Daytona key on this device")}</label>
        <Button variant="ghost" disabled={!codeSettings.key} onClick={()=>updateCodeSettings({...codeSettings,key:"",rememberKey:false})}>{t("Forget Daytona key")}</Button>
        <label className="flex gap-2 text-sm"><input type="checkbox" disabled={!jazzCodeAvailable(codeCaps,codeSettings)} checked={codeSettings.autoAllow} onChange={e=>updateCodeSettings({...codeSettings,autoAllow:e.target.checked})}/>{t("Always allow running code")}</label>
        <p className="text-xs text-muted-foreground">{t("Only enable automatic approval if you understand the risk.")}</p>
        <Button onClick={()=>setSettingsOpen(false)}>{t("Done")}</Button>
      </DialogContent>
    </Dialog>
    <ToolConfirmDialog/>
  </div>
}
