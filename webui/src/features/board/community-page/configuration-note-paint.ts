import { contentBounds, getContentHeight, getLineHeightPx, layoutTokens, tokenize, type Node } from "@canvas-harness/core"
import { translateCopy, type UiLanguage } from "@/i18n"
import type { BoardAppState } from "../harness/store/board-app-store"
import { dim0TypeToCanvas } from "../harness/convert/node-type"
import type { ConfirmedBoardProjection } from "../view-data/confirmed-board"
import { kindOf, markdown, object } from "../view-data/fields"
import { readAuthoring, validatedBody } from "./authoring"
import { resolveTemplate } from "./view-registry"

type BoardScope = Pick<BoardAppState, "viewMode" | "boardId" | "rootId" | "boardRole" |
  "boardVisibility" | "canEdit" | "presentationMode">
type PaintedNode = Readonly<Node>

function admitted(scope: BoardScope, snapshot: ConfirmedBoardProjection): boolean {
  return !!snapshot.accountId && !snapshot.publicRead &&
    (snapshot.nativeRole === "owner" || snapshot.nativeRole === "member") &&
    scope.boardRole === snapshot.nativeRole && scope.canEdit && scope.boardVisibility === "private" &&
    scope.viewMode === "board" && !scope.presentationMode &&
    scope.boardId === snapshot.boardId && scope.rootId === snapshot.rootId
}

/**
 * Optional display text, never a Note payload. The host supplies the ordinary
 * store's live projection and active Board scope. Prepare once per confirmed
 * projection/locale, never walk a Board inside its paint loop. No writer,
 * renderer registration, network, clipboard, or private Page authority.
 */
export function prepareConfigurationNotePaint(
  readSnapshot: () => ConfirmedBoardProjection | null,
  readScope: () => BoardScope,
  language: UiLanguage,
): ((node: PaintedNode) => string | undefined) | undefined {
  const snapshot = readSnapshot()
  if (!snapshot || !admitted(readScope(), snapshot)) return
  const authoring = readAuthoring(snapshot)
  const record = authoring.current
  if (!record || authoring.conflict || !Number.isSafeInteger(record.version) || record.version < 1 ||
      record.payload.version !== record.version || record.payload.deletedAt != null) return
  const config = object(authoring.value)
  const raw = object(record.payload.content)?.markdown
  const shape = kindOf(record)
  if ((shape !== "text" && shape !== "rectangle") || typeof raw !== "string" ||
      raw.length > 16_000 || !config || !validatedBody(config, authoring)) return
  const presentation = resolveTemplate(Object.hasOwn(config, "template") ? config.template : "cards")?.presentation
  if (!presentation) return
  const label = markdown(record.payload.label)
  const type = dim0TypeToCanvas(shape)
  const body = translateCopy(language, "Page settings") + "\n" + translateCopy(language, presentation.title)
  const compact = translateCopy(language, "Page")
  const detailTokens = tokenize(body)

  return node => {
    // An authority/scope change can precede React cleanup. A replaced lease,
    // a local edit, or a stale Node always falls back to the original paint.
    if (node.id !== record.id || node.type !== type || node.content !== raw ||
        readSnapshot() !== snapshot || !admitted(readScope(), snapshot)) return
    const data = object(node.data)
    if (!data || data.noteType !== "note" || data.styleType !== shape || data.deletedAt != null ||
        data.version !== record.version || data.graphUid !== snapshot.boardId ||
        (data.parentId ?? null) !== snapshot.rootId || Object.hasOwn(data, "sheetParentId") ||
        markdown(data.label) !== label) return
    // Standard text Notes are only 150×20; even at M, the second line of
    // the detail would be clipped. Use the actual renderer's content bounds
    // and line layout, without resizing or changing the canonical Note.
    // The full template name remains available in the Page settings Sheet.
    const { w, h } = contentBounds(node)
    const style = node.style
    const fontSize = style?.fontSize ?? "M"
    const lineHeight = getLineHeightPx(fontSize)
    if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 ||
        !Number.isFinite(lineHeight) || lineHeight <= 0 || h < 2 * lineHeight) return compact
    const lines = layoutTokens(detailTokens, { width: w, fontSize,
      fontFamily: style?.fontFamily ?? "handwriting", textStyle: style?.textStyle ?? "normal",
      textColor: style?.textColor,
    })
    // Only retain both lines when the intended two-line layout fits. Do not
    // promise an arbitrarily resized Note can display even the shorter label.
    return lines.length === 2 && getContentHeight(lines, lineHeight) <= h ? body : compact
  }
}
