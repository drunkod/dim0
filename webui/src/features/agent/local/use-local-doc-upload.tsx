/* eslint-disable react-refresh/only-export-components -- this is a hook module (it returns a dialog element + drives toasts), not a component file. */
import { useCallback, useRef, useState, type ReactNode } from "react"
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
  const [override, setOverride] = useState<{ file: File; expectedId: string } | null>(null)
  const canParse = (!localJazz || online) && resolveParseClient({ signedIn, byokKey, deviceLocal:localJazz }) !== null

  const ingest = useCallback(
    async (file: File, expectedExistingId: string | null): Promise<void> => {
      const client = resolveParseClient({ signedIn, runId: generateUuid(), byokKey:localJazz?useByokStore.getState().parseKey:byokKey, deviceLocal:localJazz })
      if (!client) {
        toast.error(localJazz?"PDF parsing is unavailable on this device.":"Sign in or add a Mistral key to upload documents.")
        return
      }
      const store = getCanvasStoreRef()
      const scope = useBoardAppStore.getState()
      if (!store || scope.boardId !== boardId || !scope.canEdit) { setBusy(false); toast.error("Board context changed"); return }
      const id = toast(`Reading ${file.name}…`, { icon: <Spinner />, duration: Infinity })
      try {
        const { markdown, pages } = await client.parse(file)
        if(localJazz&&(!markdown.trim()||markdown.length>200000||!Number.isInteger(pages)||pages<1||pages>30))
          throw Error("Document must contain readable text and at most 30 pages and 200,000 extracted characters")
        const { docId, chunks, replaced } = await ingestCanvasDocument({ store, boardId, rootId: scope.rootId, title: file.name, markdown, pages, expectedExistingId })
        toast.dismiss(id)
        if (chunks === 0 || !docId) {
          toast.error("No readable text found in that PDF.")
          return
        }
        toast.success(`${replaced ? "Replaced" : "Added"} ${file.name} — ${chunks} passages ready to ask about.`)
      } catch (err) {
        toast.dismiss(id)
        toast.error(err instanceof Error ? `Couldn't read the PDF: ${err.message}` : "Couldn't read the PDF.")
      } finally {
        setBusy(false)
      }
    },
    [boardId, signedIn, byokKey, localJazz],
  )

  const onPickFile = useCallback(
    async (file: File): Promise<void> => {
      if (busy || inFlight.current || !canParse) return
      if (file.size > MAX_FILE_BYTES) {
        toast.error(`PDF must be under ${MAX_FILE_BYTES / (1024 * 1024)} MB.`)
        return
      }
      inFlight.current = true
      try {
        // Same-name on this board → confirm override (parse only AFTER the user
        // decides, so a cancelled override never spends an OCR call).
        const { docs } = await getLocalStores()
        const existing = await docs.findByTitle(boardId, file.name)
        if (existing) setOverride({ file, expectedId: existing.id })
        else await ingest(file, null)
      } finally {
        inFlight.current = false
      }
    },
    [boardId, busy, ingest, canParse],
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
      <AlertDialog open={override !== null} onOpenChange={(o) => !o && setOverride(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Replace “{override?.file.name}”?</AlertDialogTitle>
            <AlertDialogDescription>
              A document with this name is already on this board. Uploading will replace its contents.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setOverride(null)}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const pending = override
                setOverride(null)
                if (pending) void ingest(pending.file, pending.expectedId)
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
