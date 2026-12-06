/* eslint-disable react-refresh/only-export-components -- this is a hook module (it returns a dialog element + drives toasts), not a component file. */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react"
import { toast } from "sonner"
import { CircleNotchIcon } from "@/components/icons"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { generateUuid } from "@/lib/common"
import { useIsSignedIn } from "@/lib/auth"
import { useByokStore } from "@/features/agent/byok/byok-store"
import { getLocalStores } from "@/features/local-stores"
import { getCanvasStoreRef } from "@/features/board/harness/canvas-store-ref"
import { useBoardAppStore } from "@/features/board/harness/store/board-app-store"
import { resolveParseClient } from "@/features/agent/engine/doc-parse"
import { ingestCanvasDocument } from "@/features/agent/local/ingest-canvas-document"
import { useJazzLocalAgentMode } from "./jazz-local-agent-mode"
import { useDeviceNetworkOnline } from "../engine/services/use-device-network"
import {devicePdfAvailable,currentDeviceTransport} from "../engine/services/device-local-policy"
import {useDeviceLocalPdfRelay} from "./use-device-local-pdf"
import {prepareDevicePdfImport,type DevicePdfImport} from "./device-local-pdf"


// Instant client-side reject (saves the upload); the /ai/parse endpoint enforces
// the same limits authoritatively. Keep in sync with MAX_PDF_BYTES.
const MAX_FILE_BYTES = 5 * 1024 * 1024


export type LocalDocUpload = {
  /** False when parsing is unavailable (no managed access and no BYOK key) → grey out. */
  canParse: boolean
  busy: boolean
  /** Open the native file picker and ingest the chosen PDF (guards double-pick). */
  pick: () => void
  /**
   * Mount ONCE at the call site: the hidden file input `pick()` clicks (kept in
   * the DOM so the picker opens on every browser) plus the same-name override
   * confirm dialog.
   */
  elements: ReactNode
}


/**
 * Shared PDF upload flow for a local board: OCR via `/ai/parse`, chunk + persist,
 * reindex, and drop a `document` node on the canvas. Backs BOTH the chat attach
 * button and the toolbar "Document" item so they behave identically.
 *
 * Titles are unique per board (the offline-first analog of a filename in a
 * folder): a same-name upload prompts to override in place. `canParse` is false
 * when parsing is unavailable (no managed access and no BYOK Mistral key).
 */
export const useLocalDocUpload = (boardId: string): LocalDocUpload => {
  const signedIn = useIsSignedIn()
  const localJazz = useJazzLocalAgentMode()
  const online = useDeviceNetworkOnline()
  // Raw so the button re-enables the moment a signed-out user saves a key.
  const byokKey = useByokStore((s) => s.parseKey).trim() || null
  const inputRef = useRef<HTMLInputElement>(null)
  // Synchronous re-entrancy guard: `busy` state lags a render, so a rapid second
  // pick could slip through before it flips. A ref closes that window.
  const inFlight = useRef(false)
  const [busy, setBusy] = useState(false)
  const [override, setOverride] = useState<{ file: File; expectedId: string; localImport:DevicePdfImport|null } | null>(null)
  const pendingRef=useRef<DevicePdfImport|null>(null)
  const confirming=useRef(false)
  const mounted=useRef(false)
  const generation=useRef(0)
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;generation.current++;pendingRef.current?.close();pendingRef.current=null}},[])
  const configuredRelay=useDeviceLocalPdfRelay(localJazz,online)
  const canParse=localJazz?devicePdfAvailable(byokKey,{...currentDeviceTransport(),online},configuredRelay):resolveParseClient({signedIn,byokKey})!==null

  const ingest = useCallback(
    async (file: File, expectedExistingId: string | null, localImport:DevicePdfImport|null): Promise<void> => {
      const client=localImport??resolveParseClient({signedIn,runId:generateUuid(),byokKey,deviceLocal:localJazz})
      const store=getCanvasStoreRef(),scope=useBoardAppStore.getState()
      setBusy(true)
      const id=toast(`Reading ${file.name}…`,{icon:<Spinner />,duration:Infinity})
      try{
        if(!client||localJazz&&!localImport)throw Error("PDF parsing is unavailable on this device")
        if(!store||scope.boardId!==boardId||!scope.canEdit)throw Error("Board context changed")
        const {markdown,pages,page_markdown}=await client.parse(file)
        if(localJazz&&(!markdown.trim()||markdown.length>200000||!Number.isInteger(pages)||pages<1||pages>30))
          throw Error("Document must contain readable text and at most 30 pages and 200,000 extracted characters")
        await localImport?.verify()
        const {docId,chunks,replaced}=await ingestCanvasDocument({store,boardId,rootId:scope.rootId,title:file.name,markdown,pages,...(page_markdown===undefined?{}:{page_markdown}),expectedExistingId,beforeCommit:localImport?.assertCurrent})
        toast.dismiss(id)
        if(chunks===0||!docId){toast.error("No readable text found in that PDF.");return}
        toast.success(`${replaced?"Replaced":"Added"} ${file.name} — ${chunks} passages ready to ask about.`)
      }catch(err){
        toast.dismiss(id)
        toast.error(err instanceof Error?`Couldn't read the PDF: ${err.message}`:"Couldn't read the PDF.")
      }finally{
        localImport?.close()
        if(pendingRef.current===localImport)pendingRef.current=null
        inFlight.current=false
        if(mounted.current)setBusy(false)
      }
    },
    [boardId,signedIn,byokKey,localJazz],
  )

  const cancelOverride=useCallback(()=>{
    confirming.current=false
    pendingRef.current?.close();pendingRef.current=null
    generation.current++;inFlight.current=false;setOverride(null);setBusy(false)
  },[])

  const onPickFile = useCallback(
    async (file: File): Promise<void> => {
      if(busy||inFlight.current||!canParse)return
      if(file.size>MAX_FILE_BYTES){toast.error("PDF must be under 5 MB.");return}
      inFlight.current=true;setBusy(true)
      let localImport:DevicePdfImport|null=null,awaitingConfirmation=false
      const token=++generation.current
      const active=()=>mounted.current&&generation.current===token
      try{
        if(localJazz){
          const store=getCanvasStoreRef(),scope=useBoardAppStore.getState()
          if(!store||scope.boardId!==boardId||!scope.canEdit)throw Error("Board context changed")
          localImport=await prepareDevicePdfImport({boardId,rootId:scope.rootId,store,active})
          pendingRef.current=localImport
        }
        const {docs}=await getLocalStores()
        const existing=await docs.findByTitle(boardId,file.name)
        if(!active())throw Error("PDF import cancelled")
        localImport?.assertCurrent()
        if(existing){
          awaitingConfirmation=true;confirming.current=true
          setOverride({file,expectedId:existing.id,localImport})
        }else await ingest(file,null,localImport)
      }catch(err){toast.error(err instanceof Error?err.message:"PDF parsing is unavailable")}
      finally{
        if(!awaitingConfirmation){
          localImport?.close()
          if(pendingRef.current===localImport)pendingRef.current=null
          inFlight.current=false
          if(mounted.current)setBusy(false)
        }
      }
    },
    [boardId,busy,ingest,canParse,localJazz],
  )

  const pick = useCallback((): void => {
    if (!canParse || busy || inFlight.current) return
    inputRef.current?.click()
  }, [canParse, busy])

  const elements = (
    <>
      <input
        ref={inputRef}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = "" // allow re-picking the same file
          if (file) void onPickFile(file)
        }}
      />
      <AlertDialog open={override !== null} onOpenChange={(o) => {if(!o&&confirming.current)cancelOverride()}}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Replace “{override?.file.name}”?</AlertDialogTitle>
            <AlertDialogDescription>
              A document with this name is already on this board. Uploading will replace its contents.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={cancelOverride}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const pending = override
                confirming.current=false
                setOverride(null)
                if (pending) void ingest(pending.file, pending.expectedId,pending.localImport)
              }}
            >
              Replace
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )

  return { canParse, busy, pick, elements }
}


/** Shared 16px spinning loader (composer button busy-state + upload toast). */
export const Spinner = () => (
  <CircleNotchIcon className="size-4 animate-spin [animation-duration:750ms]" strokeWidth={2} />
)
