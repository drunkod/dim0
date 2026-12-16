import {useState,useEffect,useRef,useCallback} from "react"
import {useQueryClient} from "@tanstack/react-query"
import {useNavigate} from "@tanstack/react-router"
import {Button} from "@/components/ui/button"
import {Textarea} from "@/components/ui/textarea"
import {MarkdownView} from "@/components/markdown/markdown-view"
import {CopyAnswer} from "@/features/agent/components/chat/actions/copy-answer"
import {useCopy} from "@/i18n"
import type {JazzIdentity} from "@/features/board/jazz/jazz-auth-client"
import {useJazzNewsletterCapabilities,useJazzNewsletters,useJazzNewsletter,useJazzGenerateNewsletter,useJazzMutateNewsletter,NewsletterRequestError,jazzNewsletterRoot,type JazzNewsletter,type NewsletterCreate,type NewsletterMutation} from "../api/jazz-newsletters"
import type {JazzTopicSubscription} from "../api/jazz-subscriptions"
import type {ViewMode} from "../types/newsfeeds-view"
import {NewsletterCardSurface} from "./newsfeeds/card"
import {CreateNewsfeedTileSurface} from "./newsfeeds/create-new"
import {NewsfeedGrid} from "./newsfeeds/grid"
import {TopViewPanel} from "./newsfeeds/top-panel"
import {formatNewsletterDate} from "../utils/date"
import {JazzSubscriptionInfo} from "./jazz-subscription-info"
import {NewsletterBoardActions} from "./newsletter-board-actions"

const message=(failure:string)=>failure==="PROVIDER_UNAVAILABLE"?"Newsletter generation is unavailable":failure==="PROVIDER_QUOTA"?"Newsletter provider quota exceeded":failure==="TOPIC_CHANGED"?"Topic changed during generation": "Newsletter generation failed"
const safeFailure=(error:unknown)=>error instanceof NewsletterRequestError?message(error.code):"Could not confirm newsletter generation. Retry the same issue."
type NewsletterPanelProps={identity:JazzIdentity;topic:JazzTopicSubscription;issueId?:string}
type ArticleDraft={article:string;original:string;version:number;uid:string;generation:number;stale?:boolean}
const temporaryReadStatuses=new Set([500,502,503,504])


/** Scope all local draft state to one verified identity and route target. */
export function JazzNewsfeedPanel(props:NewsletterPanelProps){
  const {identity,topic,issueId}=props
  return <ScopedNewsfeedPanel key={JSON.stringify([identity.id,identity.accountId,topic.id,issueId??null])} {...props}/>
}


/** Missing targets and lost authority are distinct from a temporary detail failure. */
function lostNewsletterScope(error:unknown):boolean{
  if(error instanceof NewsletterRequestError)return error.status===401||error.status===403||error.code==="ACCOUNT_CHANGED"||
    (error.status===404&&(error.code==="ISSUE_NOT_FOUND"||error.code==="TOPIC_NOT_FOUND"))
  return error instanceof Error&&error.message==="Account changed"
}


function ScopedNewsfeedPanel({identity,topic,issueId}:NewsletterPanelProps){
  const {t}=useCopy(),navigate=useNavigate(),cache=useQueryClient()
  const {id:subjectId,accountId}=identity,{id:topicId}=topic
  const caps=useJazzNewsletterCapabilities(identity),list=useJazzNewsletters(identity,topic.id)
  const generate=useJazzGenerateNewsletter(identity),mutation=useJazzMutateNewsletter(identity)
  const [mode,setMode]=useState<ViewMode>(issueId?"article":"history")
  const [attempt,setAttempt]=useState<NewsletterCreate|null>(null)
  const [generationError,setGenerationError]=useState("")
  const [actionError,setActionError]=useState("")
  const [mutationAttempt,setMutationAttempt]=useState<NewsletterMutation|null>(null)
  const [draft,setDraft]=useState<ArticleDraft|null>(null)
  const busy=useRef(false),mutationBusy=useRef(false),alive=useRef(true),editGeneration=useRef(0)
  useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[])
  const rows=list.isError?[]:list.data??[]
  const latest=rows.find(row=>row.status==="ready")
  // A newer issue can arrive while editing the latest one. Never rebase onto it.
  const currentId=issueId??(mode==="history"?undefined:draft?.uid??latest?.id)
  const read=useJazzNewsletter(identity,topic.id,currentId)
  const lostScope=[read.error,list.error,caps.error].some(lostNewsletterScope)
  const discardDeniedEdit=useCallback(()=>{
    editGeneration.current++
    setDraft(null)
    setMutationAttempt(previous=>previous?.kind==="edit"?null:previous)
  },[])
  useEffect(()=>{
    if(lostScope)discardDeniedEdit()
  },[lostScope,discardDeniedEdit])
  useEffect(()=>{
    const listKey=[...jazzNewsletterRoot({id:subjectId,accountId}),topicId]
    const observed=[listKey,[...listKey,"detail",currentId??""],["jazz-newsletter-capabilities",subjectId,accountId]]
    // A definitive denial invalidates this generation at the cache event, even
    // if React batches it with a later temporary error before the next render.
    return cache.getQueryCache().subscribe(event=>{
      if(event.type!=="updated"||event.action.type!=="error"||!lostNewsletterScope(event.action.error))return
      const key=event.query.queryKey
      if(observed.some(target=>target.length===key.length&&target.every((part,index)=>part===key[index])))discardDeniedEdit()
    })
  },[cache,subjectId,accountId,topicId,currentId,discardDeniedEdit])
  const current=read.isError||lostScope?undefined:read.data
  // Use only locally modified text, never the canonical query cache, on a
  // temporary detail failure. Keep the existing read Retry and block writes.
  const recoverDraft=read.isError&&read.error instanceof NewsletterRequestError&&temporaryReadStatuses.has(read.error.status)&&
    !lostScope&&list.isSuccess&&topic.userUid===identity.accountId&&!mutationAttempt&&draft!==null&&draft.uid===currentId&&draft.article!==draft.original
    ?draft:null
  const needsReview=!!draft&&(draft.stale===true||(current?.status==="ready"&&current.version!==draft.version))
  const article=current?.status==="ready"?current.content?.markdown??"":""
  const sources=current?.properties?.newsGrid?.sources??[]
  const open=(uid:string)=>void navigate({to:"/subscriptions/$id/newsfeeds/$newsfeedId",params:{id:topic.id,newsfeedId:uid}})
  const back=()=>void navigate({to:"/subscriptions/$id",params:{id:topic.id}})
  const start=async(command:NewsletterCreate)=>{
    if(busy.current)return
    busy.current=true;setAttempt(command);setGenerationError("")
    try{
      const receipt=await generate.mutateAsync(command)
      if(!alive.current)return
      setAttempt(null)
      if(receipt.issue.status==="failed")setGenerationError(message(receipt.issue.failure))
    }catch(error){if(alive.current)setGenerationError(safeFailure(error))}
    finally{busy.current=false}
  }
  const submit=async(command:NewsletterMutation,replay=false)=>{
    if(mutationBusy.current)return
    const generation=editGeneration.current
    if(command.kind==="edit"){
      // A stale button can still receive a click before React paints a failed
      // refetch. Gate the actual write on the exact current detail cache.
      const state=cache.getQueryState<JazzNewsletter>([...jazzNewsletterRoot(identity),topicId,"detail",command.uid])
      const row=state?.data
      if(!draft||draft.generation!==generation||draft.uid!==command.uid||command.subscriptionId!==topicId||
        state?.status!=="success"||row?.status!=="ready"||row.id!==command.uid||row.subscriptionId!==topicId||row.userUid!==accountId||
        (replay?command!==mutationAttempt:row.version!==command.expectedVersion))return
    }
    const active=()=>alive.current&&(command.kind!=="edit"||editGeneration.current===generation)
    mutationBusy.current=true;setMutationAttempt(command);setActionError("")
    try{
      await mutation.mutateAsync(command)
      if(!active())return
      setMutationAttempt(null)
      if(command.kind==="edit")setDraft(null)
      if(command.kind==="delete"&&issueId===command.uid)back()
    }catch(error){
      if(!active())return
      if(error instanceof NewsletterRequestError&&error.code==="STALE_VERSION"){
        setMutationAttempt(null)
        if(command.kind==="edit"){
          // A confirmed conflict is not an unknown write: keep the text,
          // but never repeat it against a different version automatically.
          setDraft(previous=>previous?.uid===command.uid?
            {...previous,article:command.article,version:command.expectedVersion,stale:true}:previous)
        }else setActionError("Newsletter changed. Open the latest version before editing.")
      }else setActionError("Could not confirm newsletter change. Retry the same request.")
    }finally{mutationBusy.current=false}
  }
  const base=(row:JazzNewsletter)=>({subscriptionId:topic.id,uid:row.id,expectedVersion:row.version,requestId:crypto.randomUUID()})
  const remove=(row:JazzNewsletter)=>{
    if(row.id===draft?.uid||mutationAttempt||!window.confirm(t("Delete this newsletter? This cannot be undone.")))return
    void submit({...base(row),kind:"delete"})
  }
  const changeMode=(next:ViewMode)=>{setMode(next);if(next==="history"&&issueId)back()}
  const canRetryMutation=mutationAttempt&&(mutationAttempt.kind!=="edit"||
    (current?.status==="ready"&&current.id===mutationAttempt.uid))
  return <section className="relative w-full min-h-[420px] max-w-5xl">
    <TopViewPanel viewMode={mode} setViewMode={changeMode} hasLatest={!!latest} copy={t}/>
    <div className="space-y-4 pt-20 pb-12 pr-12 md:pr-0">
      {issueId&&<Button variant="ghost" onClick={back}>{t("Back to newsletters")}</Button>}
      {caps.data!==true&&<p role="status" className="text-center text-sm text-muted-foreground">{t(caps.isLoading?"Loading…":"Newsletter generation is unavailable")}</p>}
      {generationError&&<div role="alert" className="text-sm text-destructive">{t(generationError)} {attempt&&<Button variant="ghost" disabled={generate.isPending} onClick={()=>void start(attempt)}>{t("Retry same issue")}</Button>}</div>}
      {actionError&&<div role="alert" className="text-sm text-destructive">{t(actionError)} {mutationAttempt&&canRetryMutation&&<Button variant="ghost" disabled={mutation.isPending} onClick={()=>void submit(mutationAttempt,true)}>{t("Retry")}</Button>}</div>}
      {list.isLoading&&<p role="status">{t("Loading newsletters…")}</p>}
      {list.isError&&<p role="alert">{t("Failed to load newsletters")} <Button variant="ghost" onClick={()=>void list.refetch()}>{t("Retry")}</Button></p>}
      {mode==="history"&&!issueId&&<div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <CreateNewsfeedTileSurface label={t("Create Newsfeed")} disabled={caps.data!==true||generate.isPending||!!attempt}
          pending={generate.isPending} onClick={()=>void start({subscriptionId:topic.id,uid:crypto.randomUUID()})}/>
        {generate.isPending&&<p role="status" className="text-sm">{t("Generating…")}</p>}
        {rows.map(row=><div key={row.id} data-newsletter-id={row.id} className="space-y-1">
          <NewsletterCardSurface id={row.id} createdAt={row.createdAt} active={false} generating={row.status==="pending"}
            onClick={()=>open(row.id)} onDelete={()=>remove(row)} deleting={row.id===draft?.uid||mutation.isPending||!!mutationAttempt} copy={t}/>
          {row.status==="ready"&&<p className="text-xs text-muted-foreground">{t(row.properties?.markedAsRead?.boolean?"Read":"Unread")}</p>}
          {row.status==="pending"&&<Button size="sm" variant="ghost" disabled={mutation.isPending||!!mutationAttempt} onClick={()=>remove(row)}>{t("Delete newsletter")}</Button>}
          {row.status==="failed"&&<p role="status" className="text-sm text-destructive">{t(message(row.failure))}</p>}
        </div>)}
      </div>}
      {mode==="history"&&!rows.length&&!list.isLoading&&!list.isError&&<p className="text-center text-sm">{t("No newsletters yet")}</p>}
      {mode!=="history"&&mode!=="info"&&currentId&&<>
        {read.isLoading&&<p role="status">{t("Loading…")}</p>}
        {read.isError&&<p role="alert">{t("Failed to load newsfeed")} <Button variant="ghost" onClick={()=>void read.refetch()}>{t("Retry")}</Button></p>}
        {recoverDraft&&<div className="mx-auto max-w-[800px] space-y-3">
          <Textarea aria-label={t("Newsletter article")} rows={12} value={recoverDraft.article} readOnly/>
          <Button variant="ghost" onClick={()=>setDraft(null)}>{t("Cancel")}</Button>
        </div>}
        {current?.status==="pending"&&<p role="status">{t("Generating…")}</p>}
        {current?.status==="failed"&&<p role="alert">{t(message(current.failure))}</p>}
        {current?.status==="ready"&&<div className="space-y-4">
          <h1 className="text-center text-xl font-semibold">{t("Newsletter")} {formatNewsletterDate(current.createdAt)}</h1>
          <div className="flex flex-wrap justify-center items-center gap-2">
            {!!article&&!draft&&<><CopyAnswer answer={article}/><NewsletterBoardActions key={current.id+":"+current.version} identity={identity} issue={current} disabled={mutation.isPending||!!mutationAttempt}/></>}
            <Button variant="outline" disabled={!!draft||mutation.isPending||!!mutationAttempt} onClick={()=>setDraft({article,original:article,version:current.version,uid:current.id,generation:editGeneration.current})}>{t("Edit newsletter")}</Button>
            <Button variant="ghost" disabled={!!draft||mutation.isPending||!!mutationAttempt} onClick={()=>void submit({...base(current),kind:"read",markedAsRead:!current.properties?.markedAsRead?.boolean})}>{t(current.properties?.markedAsRead?.boolean?"Mark as unread":"Mark as read")}</Button>
            <Button variant="ghost" className="text-destructive" disabled={!!draft||mutation.isPending||!!mutationAttempt} onClick={()=>remove(current)}>{t("Delete newsletter")}</Button>
          </div>
          {draft?<div className="mx-auto max-w-[800px] space-y-3">
            {needsReview&&<div role="alert" className="space-y-2 text-sm">
              <p>{t("Newsletter changed. Your draft is still in the editor.")}</p>
              {current.id===draft.uid&&current.version>draft.version&&<>
                <p className="font-medium">{t("Latest newsletter version")}</p>
                <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words">{article}</pre>
                <Button variant="outline" onClick={()=>setDraft({...draft,version:current.version,stale:false})}>
                  {t("Use latest version for this draft")}
                </Button>
              </>}
            </div>}
            <Textarea aria-label={t("Newsletter article")} rows={12} maxLength={240000} value={draft.article} disabled={!!mutationAttempt} onChange={e=>setDraft({...draft,article:e.target.value})}/>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" disabled={mutation.isPending||!!mutationAttempt} onClick={()=>setDraft(null)}>{t("Cancel")}</Button>
              <Button disabled={needsReview||!draft.article.trim()||mutation.isPending||!!mutationAttempt} onClick={()=>void submit({subscriptionId:topic.id,uid:draft.uid,expectedVersion:draft.version,requestId:crypto.randomUUID(),kind:"edit",article:draft.article})}>{t("Save")}</Button>
            </div>
          </div>:mode==="article"?<div className="prose mx-auto max-w-[800px]"><MarkdownView content={article}/></div>:
            sources.length?<NewsfeedGrid annotations={sources} viewMode={mode==="grid"?"grid":"linear"}/>:<p>{t("No links in this newsfeed")}</p>}
        </div>}
      </>}
      {mode==="info"&&<JazzSubscriptionInfo identity={identity} topic={topic}/>}
    </div>
  </section>
}
