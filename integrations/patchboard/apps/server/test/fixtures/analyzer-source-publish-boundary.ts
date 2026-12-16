// Unmounted synthetic adapter. Do not mount this or take context from the request.
import type { Db } from "jazz-tools";
import { validateAnalyzerLaunch, type AnalyzerAdmission } from "../../src/analyzer-release-policy.ts";
import { sameAnalyzerSource, type AnalyzerSourceBinding } from "../../src/analyzer-source-binding.ts";
import { CanvasPermissionDenied } from "../../src/canvas-entity-service.ts";
import { createPrototypeAnalyzerStore } from "../../src/portable-analyzer-results.ts";
import { readCanonicalAnalyzerSource } from "./analyzer-canonical-source.ts";

type Publication = Parameters<ReturnType<typeof createPrototypeAnalyzerStore>["publish"]>[0];
type Commit = {
  db: Db;
  context: Parameters<typeof readCanonicalAnalyzerSource>[1];
  /** Trusted synthetic session and board, independent of the confirmation. */
  target: Parameters<typeof readCanonicalAnalyzerSource>[2];
  binding: AnalyzerSourceBinding;
  admitted: AnalyzerAdmission;
  publication: Publication;
  beforeTransaction?(): void | Promise<void>;
  afterValidation?(): void | Promise<void>;
};

/** Couple the pinned input and current authority to the existing store's actual
 * serializable write. The hooks are deterministic synthetic-test barriers only. */
export async function publishAnalyzerSource(input: Commit) {
  const { db, context, beforeTransaction, afterValidation } = input;
  // No caller-owned object may retarget the guard while a barrier is pending.
  const { target, binding, admitted, publication } = structuredClone({
    target: input.target, binding: input.binding, admitted: input.admitted, publication: input.publication,
  });
  const { boardId, actorId } = target;
  const prepared = publication.prepared;
  if (publication.actorId !== actorId || publication.requestId !== admitted.requestId
    || publication.mode !== "run" || !prepared || !binding?.prepared
    || prepared.fixtureId !== binding.prepared.fixtureId
    || prepared.version !== binding.prepared.version
    || prepared.manifestSha256 !== binding.prepared.manifestSha256) {
    throw new CanvasPermissionDenied();
  }

  const guarded: Db["serializableTransaction"] = async body => {
    await beforeTransaction?.();
    return db.serializableTransaction(async tx => {
      const current = await readCanonicalAnalyzerSource(tx, context, target);
      if (!current || !sameAnalyzerSource(binding, current.source)
        || !validateAnalyzerLaunch(current.scope, current.source, admitted)) {
        throw new CanvasPermissionDenied();
      }
      await afterValidation?.();
      return body(tx);
    });
  };
  // Per-call facade, not a monkey patch. Only permit the store's guarded write
  // and ordinary receipt reads; do not silently delegate new mutation paths.
  const facade = new Proxy(db, {
    get(target, key) {
      if (key === "serializableTransaction") return guarded;
      if (key === "one") return target.one.bind(target);
      throw new Error("Unexpected analyzer store dependency");
    },
  });
  return createPrototypeAnalyzerStore(facade, boardId, "editor").publish(publication);
}
