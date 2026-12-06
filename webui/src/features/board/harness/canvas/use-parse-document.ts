import { useCallback } from "react"
import { useIsSignedIn } from "@/lib/auth"
import { useByokStore } from "@/features/agent/byok/byok-store"
import { resolveParseClient, type ParseResponse } from "@/features/agent/engine/doc-parse"
import { ingestJazzDocument } from "@/features/agent/jazz/ingest-jazz-document"
import { beneathBorderOrigin } from "../agent/beneath-border"
import { generateUuid } from "@/lib/common"
import {
  type CanvasStore,
  type Edge,
  type Node,
  type Op,
} from "@canvas-harness/core"
import { parseDocument } from "@/features/board/api/parse-document"
import { makeBatch } from "@/features/board/harness/make-batch"
import { linkToEdge } from "../convert/link-to-edge"
import { noteToNode } from "../convert/note-to-node"
import { useIsLocalBoard } from "@/features/board/lib/use-is-local-board"
import { ingestCanvasDocument } from "@/features/agent/local/ingest-canvas-document"
import { getLocalStores } from "@/features/local-stores"
import {prepareDevicePdfImport} from "@/features/agent/local/device-local-pdf"


/**
 * Result returned by the parse callback so the caller can react
 * (toast success, close dialog, etc.).
 */
export type ParseDocumentResult = {
  nodesAdded: number
  edgesAdded: number
}


/**
 * Apply parsed Notes / Links to the harness store as a single
 * `remote`-origin batch. The backend already wrote the rows when it
 * parsed the PDF; the batch only updates local state, the debounced
 * save loop skips it (same pattern as `apply-tool-output.ts` for AI
 * tool outputs).
 *
 * Filters to the current scope (matching `boardId` / `parentId === rootId`)
 * — if the user navigated to a different board mid-parse, the parsed
 * nodes silently land on the original board's data; they'll show up
 * the next time it's opened.
 */
export const useHarnessParseDocument = (
  store: CanvasStore,
  boardId: string | null,
  rootId: string | null,
  confirmReplace: (title: string) => Promise<boolean>,
  providerKey?: string,
) => {
  const signedIn=useIsSignedIn()
  const byokKey=useByokStore(s=>s.parseKey)
  const jazz=import.meta.env.VITE_DIM0_JAZZ_CANVAS==="1"
  const isLocal=useIsLocalBoard()
  return useCallback(
    async (file: File): Promise<ParseDocumentResult | null> => {
      if (!boardId) return null
      if(isLocal){
        if(file.size>5*1024*1024)throw new Error("Document must be under 5 MB")
        const textFile=/\.(md|markdown|txt)$/i.test(file.name)
        // A Jazz PDF import owns an immutable local origin through confirmation,
        // provider dispatch and the existing atomic document transaction.
        const localImport=jazz&&!textFile?await prepareDevicePdfImport({store,boardId,rootId}):null
        try{
          const {docs}=await getLocalStores()
          const existing=await docs.findByTitle(boardId,file.name)
          if(existing&&!(await confirmReplace(file.name)))return null
          let parsed:ParseResponse
          if(textFile)parsed={markdown:await file.text(),pages:1}
          else if(localImport)parsed=await localImport.parse(file)
          else{
            const client=resolveParseClient({signedIn,byokKey,runId:generateUuid()})
            if(!client)throw new Error("Sign in or configure a Mistral key to parse PDFs")
            parsed=await client.parse(file)
          }
          if(!parsed.markdown.trim())throw new Error("No readable text found")
          if(parsed.markdown.length>200000||!Number.isInteger(parsed.pages)||parsed.pages<1||parsed.pages>30)throw new Error("Document must have at most 30 pages and 200,000 extracted characters")
          await localImport?.verify()
          const result=await ingestCanvasDocument({store,boardId,rootId,title:file.name,...parsed,expectedExistingId:existing?.id??null,beforeCommit:localImport?.assertCurrent})
          return result.docId?{nodesAdded:existing?0:1,edgesAdded:0}:null
        }finally{localImport?.close()}
      }
      if(jazz){
        const result=await ingestJazzDocument({boardId,rootId,position:beneathBorderOrigin(store),file,
          providerKey,
          confirmReplace,
        })
        return result?{nodesAdded:1,edgesAdded:0}:null
      }
      const { notes, links } = await parseDocument(boardId, file, rootId ?? undefined)

      const scopeRoot = rootId ?? undefined
      const inScopeNotes = notes.filter(
        (n) => n.graphUid === boardId && (n.parentId ?? undefined) === scopeRoot,
      )
      if (inScopeNotes.length === 0) {
        // Backend returned rows for a different scope (user navigated)
        // — nothing to apply locally. Server-side state is still
        // intact; next hydrate will pick it up.
        return { nodesAdded: 0, edgesAdded: 0 }
      }

      const nodes: Node[] = inScopeNotes.map(noteToNode)
      const nodeMap = new Map<string, Node>(
        nodes.map((n) => [n.id as unknown as string, n]),
      )
      const edges: Edge[] = []
      for (const link of links) {
        if (link.graphUid !== boardId) continue
        if ((link.parentId ?? undefined) !== scopeRoot) continue
        edges.push(linkToEdge(link, nodeMap))
      }

      const ops: Op[] = []
      for (const node of nodes) ops.push({ type: "node.add", node })
      for (const edge of edges) ops.push({ type: "edge.add", edge })
      if (ops.length === 0) return { nodesAdded: 0, edgesAdded: 0 }

      store.applyBatch(makeBatch(store, "remote", ops))

      return { nodesAdded: nodes.length, edgesAdded: edges.length }
    },
    [store, boardId, rootId, jazz, isLocal, signedIn, byokKey, confirmReplace, providerKey],
  )
}
