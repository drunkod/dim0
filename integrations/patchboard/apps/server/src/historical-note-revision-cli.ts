/** Offline rehearsal only. No server, listener, default store or live legacy reader. */
import { spawnSync } from "node:child_process";
import {
  closeSync, constants, cpSync, fstatSync, lstatSync, mkdtempSync, openSync, readSync,
  readdirSync, realpathSync, rmSync,
} from "node:fs";
import { dirname, isAbsolute, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { createJazz, sqlite } from "jazz-tools/backend";
import { app } from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with { type: "json" };
import { decodeHistoricalMembershipJson as decode } from "./historical-membership-preflight.ts";
import { CanvasPatchCommitUnknown } from "./canvas-commit-identity.ts";
import { CanvasConflict, CanvasInvalid, CanvasPermissionDenied } from "./canvas-entity-service.ts";
import { importHistoricalNoteRevisions } from "./historical-note-revision-import.ts";
import { historicalRevisionHash } from "./historical-note-revision-plan.ts";

const digest = z.string().regex(/^[0-9a-f]{64}$/);
const inputs = [z.string().min(1), z.string().min(1), z.string().min(1), digest, digest] as const;
const command = z.union([
  z.tuple([z.literal("dry-run"), ...inputs]),
  z.tuple([z.enum(["apply", "rollback"]), ...inputs, digest]),
]);
const uuid = z.string().uuid();
const reviewSchema = z.object({
  boardId: uuid, actorId: uuid, noteId: z.string().min(1).max(36),
  expectedVersion: z.number().int().positive().safe(),
  authors: z.record(uuid), previousWriters: z.record(uuid),
}).strict();

class Refusal extends Error {}

/** No implicit resolution, symlink ancestors or writable aliases of the legacy files. */
function canonical(path: string) {
  return isAbsolute(path) && resolve(path) === path && realpathSync(path) === path;
}

/** Require a standalone existing Jazz copy. Check sidecars and blob paths, not just the DB. */
function checkCopy(store: string) {
  try {
    if (!canonical(store) || dirname(store) === store || !lstatSync(store).isDirectory()) throw new Error();
    const directories = [store];
    while (directories.length) {
      const directory = directories.pop()!;
      for (const name of readdirSync(directory)) {
        const path = join(directory, name);
        const file = lstatSync(path);
        if (file.isDirectory()) directories.push(path);
        else if (!file.isFile() || file.nlink !== 1) throw new Error();
      }
    }
    const db = join(store, "jazz.sqlite");
    if (!lstatSync(db).isFile() || !lstatSync(join(store, "store-id")).isFile()) throw new Error();
    const fd = openSync(db, constants.O_RDONLY | constants.O_NOFOLLOW);
    try {
      const header = Buffer.alloc(16);
      if (readSync(fd, header) !== 16 || header.toString() !== "SQLite format 3\0") throw new Error();
    } finally { closeSync(fd); }
  } catch { throw new Refusal("INVALID_COPY"); }
}

/** Additional local guard, not a substitute for fencing every writer. */
function checkStopped(store: string) {
  const result = spawnSync("lsof", ["-t", "+D", store], { encoding: "utf8", timeout: 30_000 });
  if (result.error || result.status !== 1 || result.stdout.trim() || result.stderr.trim())
    throw new Refusal("COPY_NOT_STOPPED");
}

/** Decode unambiguous bounded UTF-8 JSON from a regular file outside the Jazz tree. */
function readInput(store: string, path: string, kind: "INVALID_SOURCE" | "INVALID_REVIEW") {
  if (!canonical(path) || path.startsWith(store + sep) || !lstatSync(path).isFile()) throw new Error();
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const { size, nlink } = fstatSync(fd);
    if (nlink !== 1 || size < 1 || size > (kind === "INVALID_SOURCE" ? 512 * 1024 : 16 * 1024)) throw new Error();
    const bytes = Buffer.alloc(size + 1);
    if (readSync(fd, bytes) !== size) throw new Error();
    return decode(bytes.subarray(0, size), kind);
  } finally { closeSync(fd); }
}

/** Fail visibly if a disposable copy containing note text could not be removed. */
function removeScratch(path: string) {
  try { rmSync(path, { recursive: true, force: true }); }
  catch { throw new Refusal("CHECK_CLEANUP_FAILED"); }
}

/** Open only the selected rehearsal database. Jazz logs its path by default. */
async function run(args: string[]) {
  const parsed = command.safeParse(args);
  if (!parsed.success) throw new Refusal("INVALID_ARGUMENTS");
  if (process.env.SASHAI_LEGACY_MIGRATION_OFFLINE !== "1") throw new Refusal("OFFLINE_ACK_REQUIRED");
  const [mode, store, source, approval, sourceHash, targetHash, expectedPlanHash] = parsed.data;
  checkCopy(store);
  const manifest = readInput(store, source, "INVALID_SOURCE");
  const review = reviewSchema.parse(readInput(store, approval, "INVALID_REVIEW"));
  if (historicalRevisionHash(manifest) !== sourceHash) throw new Refusal("SOURCE_MISMATCH");
  checkStopped(store);

  // Jazz startup itself can migrate SQLite metadata. Keep dry-run byte-read-only.
  const scratch = mode === "dry-run" ? mkdtempSync(join(dirname(store), ".revision-check-")) : undefined;
  const info = console.info;
  try {
    const path = scratch ? join(scratch, "jazz") : store;
    if (scratch) {
      cpSync(store, path, { recursive: true, force: false, errorOnExist: true });
      checkStopped(store);
    }
    process.env.JAZZ_APP_DIR = fileURLToPath(new URL("../../../packages/jazz-schema", import.meta.url));
    console.info = () => {}; // Suppress Jazz's absolute store path on this isolated CLI process.
    const jazz = await createJazz({ app, permissions, store: sqlite({ path }), authenticate: () => null }).ready();
    try {
      const result = await importHistoricalNoteRevisions(jazz.db, {
        ...review, manifest, mode, sourceHash, targetHash, ...(expectedPlanHash ? { expectedPlanHash } : {}),
      });
      return { mode, status: result.status, sourceHash, targetHash, planHash: result.planHash };
    } finally { await jazz.close(); }
  } catch (error) {
    if (error instanceof Refusal) throw error;
    if (error instanceof CanvasPatchCommitUnknown) throw new Refusal("COMMIT_OUTCOME_UNKNOWN");
    if (error instanceof CanvasInvalid || error instanceof CanvasConflict || error instanceof CanvasPermissionDenied)
      throw new Refusal("IMPORT_REFUSED");
    throw new Refusal("REHEARSAL_FAILED");
  } finally {
    console.info = info;
    if (scratch) removeScratch(scratch);
  }
}

try { console.log(JSON.stringify(await run(process.argv.slice(2)))); }
catch (error) {
  console.error(error instanceof Refusal ? error.message : "INVALID_INPUT");
  process.exitCode = 1;
}
