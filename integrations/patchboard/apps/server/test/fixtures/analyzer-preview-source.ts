/** Unmounted, single-tenant disposable Jazz setup. Fixture sessions stand in for
 * authenticated server context; never construct one from a request or proof. */
import { createHash, randomUUID } from "node:crypto";
import { types } from "node:util";
import { app } from "@patchboard/jazz-schema";
import {
  buildSharedAnalysisPreview, type AnalyzerPreviewResolver, type AnalyzerPreviewTarget,
} from "../../src/analyzer-shared-preview.ts";
import { projectCanvasEntity } from "../../src/canvas-entity-service.ts";
import { createCanonicalAnalyzerSourceFixture, readCanonicalAnalyzerSource } from "./analyzer-canonical-source.ts";

/** Join the current eligible reader set, canonical labels and exact Text binding in one transaction. */
export async function createAnalyzerPreviewSourceFixture() {
  const f = await createCanonicalAnalyzerSourceFixture();
  const sessions = new Map([f.owner, f.editor, f.viewer, f.outsider].map(actor => [actor, randomUUID()]));
  const previewTarget = (actorId: string): AnalyzerPreviewTarget =>
    Object.freeze({ ...f.target(actorId), sessionId: sessions.get(actorId) ?? "" });

  const resolvePreview: AnalyzerPreviewResolver = async input => {
    if (!input || typeof input !== "object" || types.isProxy(input)
      || Object.getPrototypeOf(input) !== Object.prototype) return null;
    // Copy only the expected context once. Ignore extra claims, including client labels and roles.
    const { actorId, tenantId, boardId, sourceId, sessionId } = Object.getOwnPropertyDescriptors(input);
    if (!actorId?.value || !tenantId?.value || !boardId?.value || !sourceId?.value || !sessionId?.value
      || sessions.get(actorId.value) !== sessionId.value) return null;
    const target = Object.freeze({
      actorId: actorId.value, tenantId: tenantId.value, boardId: boardId.value,
      sourceId: sourceId.value, sessionId: sessionId.value,
    });
    const result = await f.db.serializableTransaction(async tx => {
      const bound = await readCanonicalAnalyzerSource(tx, f.authority, target);
      if (!bound || (bound.scope.role !== "owner" && bound.scope.role !== "editor")) return null;
      const board = await tx.one(app.boards.where({ id: target.boardId }));
      const row = await tx.one(app.canvasEntities.where({ id: target.sourceId }));
      if (!board || !row || row.boardId !== board.id || row.deleted || row.version !== bound.source.version) return null;
      const { label, content } = projectCanvasEntity(row).payload;
      if (!label || typeof label !== "object" || Array.isArray(label) || typeof label.markdown !== "string"
        || !content || typeof content !== "object" || Array.isArray(content) || typeof content.markdown !== "string") {
        return null;
      }
      const members = await tx.all(app.boardMembers.where({ boardId: board.id }));
      // The canonical reader already rejected ambiguous membership in this transaction.
      const readers: [string, string][] = [[board.ownerId, "owner"]];
      for (const { userId, role } of members) readers.push([userId, role]);
      readers.sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
      const audienceDigest = createHash("sha256").update(JSON.stringify([
        "dim0.analyzer.preview-audience.v1", target.tenantId, board.id, readers,
      ])).digest("hex");
      const boardLabel = board.title, sourceLabel = label.markdown;
      const hidden = [content.markdown.trim().normalize("NFC"), ...Object.values(target),
        ...sessions.keys(), ...sessions.values(), ...members.map(m => m.id)];
      const labels = [boardLabel.toLowerCase(), sourceLabel.toLowerCase()];
      if (hidden.some(value => labels.some(label => label.includes(value.toLowerCase())))) return null;
      const proof = Object.freeze({ ...bound, boardLabel, sourceLabel, audienceDigest });
      return buildSharedAnalysisPreview(target, proof) ? proof : null;
    });
    await result.wait({ timeoutMs: 10000 });
    return result.value;
  };
  return { ...f, previewTarget, resolvePreview };
}
