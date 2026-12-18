import { createContext, useContext } from "react"
import type { ReplicaScope } from "./jazz-offline-replica"
import type { JazzCanvasSnapshot } from "./jazz-canvas-api"
import { eligibleOfflineMarkdown, readOfflineNoteBody } from "./jazz-offline-markdown"


export type UnsavedMarkdown = ReplicaScope & {
  noteId: string
  parentId: string | null
  version: number
  base: string
  text: string
  tracksPredecessors: boolean
}


export const MarkdownSession = createContext<{
  restore?: UnsavedMarkdown | null
  remember: (edit: UnsavedMarkdown | null) => void
  captureSave: (scope: ReplicaScope, noteId: string, text: string) => () => void
} | null>(null)


/** Expose only this reader's in-memory edit, never a shared outbox entry. */
export function useMarkdownSession() {
  return useContext(MarkdownSession)
}


/** A fresh download timestamp is not a new base; a changed local or live revision is. */
export function sameMarkdownBase(edit: UnsavedMarkdown, snapshot: JazzCanvasSnapshot) {
  if (snapshot.board_id !== edit.boardId || snapshot.public_read ||
      (snapshot.role !== "owner" && snapshot.role !== "member")) return false
  const notes = snapshot.entities.filter(row => row.id === edit.noteId)
  const note = notes[0]
  return notes.length === 1 && note.boardId === edit.boardId && note.version === edit.version &&
    note.payload.id === edit.noteId && note.payload.graphUid === edit.boardId &&
    (note.payload.parentId ?? null) === edit.parentId && eligibleOfflineMarkdown(note) &&
    readOfflineNoteBody(note.payload) === edit.base
}
