import { useCallback, useEffect, useRef, useState } from "react"
import { useIsLocalBoard } from "@/features/board/lib/use-is-local-board"
import { useCopy } from "@/i18n"
import { useByokStore } from "@/features/agent/byok/byok-store"
import { currentDeviceTransport, devicePdfAvailable } from "@/features/agent/engine/services/device-local-policy"
import { useDeviceNetworkOnline } from "@/features/agent/engine/services/use-device-network"
import {useDeviceLocalPdfRelay} from "@/features/agent/local/use-device-local-pdf"
import { AlertDialog, AlertDialogContent, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction } from "@/components/ui/alert-dialog"
import { toast } from "sonner"
import { useCanvasStore } from "@canvas-harness/react"
import {
  CancelStatusIcon,
  CheckCircleStatusIcon,
  LoaderRefreshIcon,
} from "@/components/icons"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { isNodeTypeAtLimit, nodeLimitFor } from "@/features/board/lib/board-limit"
import { useAppStore } from "@/store"
import { useHarnessParseDocument } from "../canvas/use-parse-document"
import { useBoardAppStore } from "../store/board-app-store"
import { isJazzPdfUploadName } from "@/features/agent/jazz/ingest-jazz-document"
import { getJazzDocumentParserCapabilities, type JazzDocumentParserCapabilities } from "@/features/agent/jazz/jazz-document-parser"


export type DocumentUploadDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
}


const LoadingIcon = () => (
  <LoaderRefreshIcon className="size-4 animate-spin [animation-duration:750ms]" />
)


const SuccessIcon = () => <CheckCircleStatusIcon className="size-4 text-foreground" />


const ErrorIcon = () => <CancelStatusIcon className="size-4 text-destructive" />


/**
 * Lazy body — graph subscriptions only spin up while the dialog is
 * open. Closes immediately on submit and surfaces parse progress via
 * toasts (same UX as prod) so a long PDF parse doesn't pin the modal.
 */
const DocumentUploadDialogBody = ({
  onOpenChange, confirmReplace,
}: {
  onOpenChange: (open: boolean) => void
  confirmReplace: (title: string) => Promise<boolean>
}) => {
  const { t } = useCopy()
  const store = useCanvasStore()
  const boardId = useBoardAppStore((s) => s.boardId)
  const rootId = useBoardAppStore((s) => s.rootId)
  const userPlan = useAppStore((s) => s.userPlan)

  const local=useIsLocalBoard()
  const jazzProfile=import.meta.env.VITE_DIM0_JAZZ_CANVAS==="1"
  const jazz=!local&&jazzProfile
  const localJazz=local&&jazzProfile
  const savedParseKey=useByokStore(s=>s.parseKey)
  const online=useDeviceNetworkOnline()
  const localPdfRelay=useDeviceLocalPdfRelay(localJazz,online)
  const localPdfAvailable=devicePdfAvailable(savedParseKey,{...currentDeviceTransport(),online},localPdfRelay)
  const [file, setFile] = useState<File | null>(null)
  const jazzPdf = jazz && isJazzPdfUploadName(file?.name ?? "")
  const [submitting, setSubmitting] = useState(false)
  const [capabilities, setCapabilities] = useState<JazzDocumentParserCapabilities | null>(null)
  const [providerKey, setProviderKey] = useState("")
  const parseDocument = useHarnessParseDocument(store, boardId, rootId, confirmReplace, providerKey)
  useEffect(() => {
    if (!jazz || !boardId) { setCapabilities(null); return }
    let active = true
    void getJazzDocumentParserCapabilities(boardId).then(value => { if (active) setCapabilities(value) }).catch(() => { if (active) setCapabilities(null) })
    return () => { active = false }
  }, [jazz, boardId])

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!file || !boardId || submitting) return
    if (localJazz && !/\.(md|markdown|txt)$/i.test(file.name) && !localPdfAvailable) {
      toast.error("PDF parsing is unavailable on this device")
      return
    }
    if (jazzPdf && !capabilities?.managed && !providerKey.trim()) {
      toast.error("Add a Mistral API key for this upload, or configure the server parser.")
      return
    }

    const documentCount = store.getAllNodes().filter((n) => n.type === "document").length
    if (!jazzProfile && isNodeTypeAtLimit("document", userPlan, documentCount)) {
      toast.error(
        `You've reached this board's document limit (${nodeLimitFor("document", userPlan)}). ` +
        `Upgrade for more.`,
      )
      return
    }

    setSubmitting(true)
    const startedAt = Date.now()
    const formatElapsed = () =>
      `${Math.max(0, Math.floor((Date.now() - startedAt) / 1000))}s`
    const id = toast(`Parsing & Analyzing document… ${formatElapsed()}`, {
      icon: <LoadingIcon />,
      duration: Infinity,
    })
    const timer = window.setInterval(() => {
      toast(`Parsing & Analyzing document… ${formatElapsed()}`, {
        id,
        icon: <LoadingIcon />,
        duration: Infinity,
      })
    }, 1000)
    // The form unmounts immediately. Retire only this PDF's notifications
    // when the board changes; the authorized origin write may still finish.
    let retired = false
    const unsubscribe = jazzPdf ? useBoardAppStore.subscribe((scope) => {
      if (retired || scope.boardId === boardId) return
      retired = true
      window.clearInterval(timer)
      toast.dismiss(id)
    }) : undefined
    onOpenChange(false)

    try {
      const result=await parseDocument(file)
      if (retired) return
      window.clearInterval(timer)
      toast.dismiss(id)
      if(result)toast.success(`Document parsed. (${formatElapsed()})`, {
        icon: <SuccessIcon />,
        duration: 3000,
      })
      setFile(null)
      setProviderKey("")
    } catch (err) {
      if (retired) return
      // Do not log provider credentials or document text.
      window.clearInterval(timer)
      toast.dismiss(id)
      toast.error(jazz && err instanceof Error ? (err.message.includes("DOCUMENT_LIMIT_REACHED")?t("DOCUMENT_LIMIT_REACHED"):err.message) : `Failed to parse document. (${formatElapsed()})`, {
        icon: <ErrorIcon />,
        duration: 4000,
      })
    } finally {
      unsubscribe?.()
      window.clearInterval(timer)
      setSubmitting(false)
      setProviderKey("")
    }
  }

  return (
    <form className="space-y-4" onSubmit={onSubmit}>
      <div className="space-y-2">
        <Input
          type="file"
          accept={jazzProfile?"application/pdf,.pdf,.md,.markdown,.txt":"application/pdf"}
          onChange={(event) => setFile(event.target.files?.[0] ?? null)}
        />
        <p className="text-xs text-muted-foreground">{localJazz?(localPdfAvailable?(localPdfRelay?"PDF (server-configured Mistral), Markdown and text files.":"PDF (your desktop Mistral key), Markdown and text files."):"Markdown and text files. PDF parsing is unavailable on this device."):jazzProfile?"PDF (configured parser), Markdown and text files.":"PDF files only."}</p>
        <p className="text-xs text-muted-foreground">
          Document must stay within both limits: 30 pages max and 5 MB max.
        </p>
        {localJazz && file && !/\.(md|markdown|txt)$/i.test(file.name) && !localPdfAvailable &&
          <p role="status" className="text-xs text-muted-foreground">PDF parsing requires the desktop app with a configured Mistral key, or an online signed-in account with a configured browser parser. Markdown and text can still be imported.</p>}
        {localJazz && file && /\.pdf$/i.test(file.name) && localPdfAvailable &&
          <p className="text-xs text-muted-foreground">{localPdfRelay?"PDF pages are sent through the configured server to Mistral OCR. Searchable text stays on this device.":"PDF pages are sent directly to Mistral using your saved key."}</p>}
        {jazzPdf && <>
          <p className="text-xs text-muted-foreground">PDF pages are sent to Mistral OCR to extract searchable text. No OCR text is generated locally.</p>
          {!capabilities?.managed && <Input type="password" autoComplete="off" value={providerKey} onChange={event => setProviderKey(event.target.value)} placeholder="Mistral API key for this upload" aria-label="Mistral API key for this upload" />}
          {capabilities?.managed && <p className="text-xs text-muted-foreground">Managed Mistral OCR is available. You may also provide a key for this upload only.</p>}
          {capabilities?.managed && <Input type="password" autoComplete="off" value={providerKey} onChange={event => setProviderKey(event.target.value)} placeholder="Optional Mistral key for this upload" aria-label="Optional Mistral key for this upload" />}
        </>}
      </div>
      <div className="flex justify-end gap-2">
        <Button
          type="button"
          variant="ghost"
          onClick={() => onOpenChange(false)}
          disabled={submitting}
        >
          {t("Cancel")}
        </Button>
        <Button type="submit" disabled={!file || !boardId || submitting || (localJazz && !/\.(md|markdown|txt)$/i.test(file?.name ?? "") && !localPdfAvailable) || (jazzPdf && !capabilities?.managed && !providerKey.trim())}>
          {t(submitting ? "Parsing…" : "Upload & Parse")}
        </Button>
      </div>
    </form>
  )
}


/**
 * Harness port of prod's DocumentUploadDialog. Routes the parsed
 * Notes + Links through `useHarnessParseDocument` so they land on
 * the canvas-harness store (the server has already persisted them).
 */
export const DocumentUploadDialog = ({ open, onOpenChange }: DocumentUploadDialogProps) => {
  const { t } = useCopy()
  const [replacement, setReplacement] = useState<string | null>(null)
  const mounted = useRef(false)
  const decision = useRef<((allow: boolean) => void) | null>(null)
  const finish = useCallback((allow: boolean) => {
    const resolve = decision.current
    decision.current = null
    setReplacement(null)
    resolve?.(allow)
  }, [])
  const confirmReplace = useCallback((title: string) => new Promise<boolean>(resolve => {
    if (!mounted.current || decision.current) { resolve(false); return }
    decision.current = resolve
    setReplacement(title)
  }), [])
  useEffect(() => { mounted.current=true; return () => { mounted.current=false; decision.current?.(false); decision.current=null } }, [])
  return <>
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("Upload a document")}</DialogTitle>
        </DialogHeader>
        {open && <DocumentUploadDialogBody onOpenChange={onOpenChange} confirmReplace={confirmReplace} />}
      </DialogContent>
    </Dialog>
    <AlertDialog open={replacement !== null} onOpenChange={next => { if (!next) finish(false) }}>
      <AlertDialogContent className="z-[70]">
        <AlertDialogTitle>{t("Replace document?")}</AlertDialogTitle>
        <AlertDialogDescription>{t("Replace {{title}}? This replaces its shared searchable text.", { title: replacement ?? "" })}</AlertDialogDescription>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => finish(false)}>{t("Cancel")}</AlertDialogCancel>
          <AlertDialogAction onClick={() => finish(true)}>{t("Replace document")}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </>
}
