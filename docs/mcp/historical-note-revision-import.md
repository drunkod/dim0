# Historical Text revisions: offline rehearsal (#131 / #110)

Use this command only on a **disposable, stopped Jazz copy** and synthetic
inputs. It does not read PostgreSQL, start an application server, expose a
route, or replace the [legacy Jazz shapes migration](legacy-note-migration-runbook.md).
Do not use the original store, a backup, a live database, or an account's data.
A representative export and owner-approved production procedure are still pending.

**Scope:** two different, oldest-first snapshots of one active root Text note.
An ordinary same-ID, same-board Text note must already exist in Jazz with no
revision head, history or Restore receipts. No new note, identity, grant or
board membership is created. Import must leave current text, layout, writer,
version and permissions untouched. Existing **Restore** consumes the newest
snapshot first; the restoring account, not the historical author, owns that edit.

## Inputs and independent review

- Use the repository's pinned Node and server dependencies, Python with
  `zstandard`, and `lsof`. Fence all writers, including other machines.
  Use the established `integrations/patchboard/scripts/stopped-store-copy.mjs`
  workflow for a verified backup and a **separate** rehearsal copy. Keep the
  backup intact. Set `JAZZ_COPY` to the canonical absolute path of the copy's
  Jazz directory containing `jazz.sqlite` and `store-id`. No symlinks,
  hard-linked files or special files. Use private storage throughout.
- Set `RAW` to the oldest-first `dim0.note-revisions-rows.v1` fixture
  (`backend/test/unit/fixtures/legacy-note-revisions.rows.json`). Use fresh
  absolute paths outside the store for `MANIFEST` and `REVIEW`. The two JSON
  inputs must be regular files, UTF-8, no duplicate keys or links.
- From the repository root, create a **new** manifest. Stop if conversion
  fails. The decoder checks original UTF-8 SHA-256 after bounded zstd
  decompression, exact row/graph/note binding and strict UTC ordering.
  Both files contain note text. Never include these files in logs.

```sh
(umask 077; set -C; python backend/topix/store/legacy_note_revision_export.py < "$RAW" > "$MANIFEST")
```

- Prepare `REVIEW` separately. Its exact JSON shape is below (replace the
  placeholders). Obtain IDs, current owner and version from an independent
  inventory of the stopped target, **not** from an unverified source dump.
  The owner ID is checked against the board; this offline tool does not
  authenticate the person holding the copy. Protect the copy accordingly.

```json
{
  "boardId": "<board UUID>",
  "noteId": "<original note ID>",
  "actorId": "<current Jazz owner UUID>",
  "expectedVersion": 1,
  "authors": {
    "legacy-writer-1": "<Jazz UUID for first capture actor>",
    "legacy-writer-2": "<Jazz UUID for second capture actor>"
  },
  "previousWriters": {
    "0000000000000000000000000000000b": "<Jazz UUID for writer of first snapshot>",
    "0000000000000000000000000000000c": "<Jazz UUID for writer of second snapshot>"
  }
}
```

The legacy store snapshots **before** the edit. `authors` maps each legacy
`user_uid` to the person who triggered capture (`savedBy`), not necessarily
the writer. `previousWriters` maps each legacy **revision ID** to the writer
of that saved text. Require explicit evidence for both mappings. Do not infer
from names, emails, the current owner, or the next row. If any mapping is
unknown, ambiguous or outside the current owner/members, stop.

Pin two lowercase SHA-256 values separately from the review JSON. Use
`historicalRevisionHash` in `historical-note-revision-plan.ts` on the parsed
manifest (`SOURCE_HASH`) and independently inventoried live **payload only**
(`TARGET_HASH`). It hashes compact JSON with recursively sorted keys and
unchanged array order. Do not hash the pretty-printed files, reserialize
`snapshotJson` inside the manifest, or substitute a row digest for either hash.

If `TARGET_PAYLOAD` is the independently verified payload JSON, run this
locally in `integrations/patchboard/apps/server` to print only those digests:

```sh
node --import tsx --input-type=module - "$MANIFEST" "$TARGET_PAYLOAD" <<'JS'
import {readFileSync} from "node:fs";
import {historicalRevisionHash} from "./src/historical-note-revision-plan.ts";
import {decodeHistoricalMembershipJson as decode} from "./src/historical-membership-preflight.ts";
try {
  const values = process.argv.slice(2).map(p => historicalRevisionHash(decode(readFileSync(p), "INVALID_SOURCE")));
  console.log("SOURCE_HASH", values[0], "\nTARGET_HASH", values[1]);
} catch { console.error("INVALID_INPUT"); process.exitCode = 1; }
JS
```

## Rehearsal

From `integrations/patchboard/apps/server`, first run the disposable end-to-end
CLI test (it seeds its own Jazz store and does not need operator variables):

```sh
node --import tsx --test test/historical-note-revision-cli.test.mjs
```

After reviewing and fencing **only the separate rehearsal copy**:

```sh
export SASHAI_LEGACY_MIGRATION_OFFLINE=1
node --import tsx src/historical-note-revision-cli.ts dry-run \
  "$JAZZ_COPY" "$MANIFEST" "$REVIEW" "$SOURCE_HASH" "$TARGET_HASH"
```

The CLI refuses an open store or inconclusive `lsof`. This is a local check,
not a distributed lock. Dry-run opens an ephemeral sibling clone so that
Jazz startup cannot migrate even the rehearsal database. Allow free space for
one full copy. Check `status: ready`, both hashes and both mappings before
recording the returned `planHash` as `REVIEWED_PLAN_HASH`. Do not pipe the
dry-run result directly into a write.

```sh
node --import tsx src/historical-note-revision-cli.ts apply \
  "$JAZZ_COPY" "$MANIFEST" "$REVIEW" "$SOURCE_HASH" "$TARGET_HASH" "$REVIEWED_PLAN_HASH"
```

Expect `applied`; identical apply should give `replayed` without appending.
The transaction checks the owner, target, request and exact reviewed plan.
Confirm two snapshots, a single head and one server-only receipt. Legacy
versions are provenance, not Jazz CAS versions. Verify the unchanged live
payload, then on a separate test copy verify Restore returns the second
historical text and geometry once. **Do not Restore before testing rollback.**

For rollback, use exactly the same files, pins and original reviewed hash:

```sh
node --import tsx src/historical-note-revision-cli.ts rollback \
  "$JAZZ_COPY" "$MANIFEST" "$REVIEW" "$SOURCE_HASH" "$TARGET_HASH" "$REVIEWED_PLAN_HASH"
unset SASHAI_LEGACY_MIGRATION_OFFLINE
```

Expect `rolled_back` only for unchanged, unconsumed history and no Restore
receipt. It removes both imported rows and legacy attribution, retaining an
audit marker and the empty head at sequence 3. Jazz tombstones deleted IDs:
restarting from sequence 1 would break the next ordinary edit. Existing
Restore returns no revision after rollback. Verify a fresh edit and undo on
that test copy. For a byte-identical reset, discard the entire disposable
copy and start again from the untouched backup. A legacy shape-copy rollback
cannot orphan a note with an existing revision head.
Do not force a rollback or erase later edits. After deletion or history
eviction, imported provenance follows the affected snapshots; shared-board
attribution is not private account data ownership or a guarantee of physical
erasure of old Jazz bytes. Owner account deletion remains separately gated.

On nonzero exit, stop. `COPY_NOT_STOPPED` means inspect open files and `lsof`
availability. `CHECK_CLEANUP_FAILED` means secure any residual private
`.revision-check-*` sibling. For a timeout, `COMMIT_OUTCOME_UNKNOWN`, or any
interrupted write, preserve the inputs and inspect the receipt on a new stopped
copy before deciding on an exact replay. Never assume a write failed solely
because its reply was lost. Keep all identifiers, exports and text private.
