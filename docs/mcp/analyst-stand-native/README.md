# Native analyst stand · candidate native-ux-v2

This candidate replaces the installation sections of the older reviews. It uses 24 native folders, a Sheet with the full story in each folder, one directed story-to-Applet edge per view and a catalogue with 48 native links. It is not a website. The only live analytics are the fixed Python jobs for synthetic XML/BSL and lexical BSL. The six common workflow steps are exercises. Local exercises do not read or change the common approval, and no "delivery" here writes to 1C or sends anything.

## One supported setup, fresh Mac only

The templates are based on DIM0 9b9cd3667c7351b3d5942be32e23bb4bdf2f36da under docs/mcp/analyst-stand-native. The separate qualified native Mac host used in QA was 213e0e5451ac22900c4b339c8d92a82605ed6003. Do not mix in a production store. Only one loopback backend may serve a given private store. The four adapters below are a matched set, for this host and this scope only.

1. Follow [the portable Mac fixture runbook](../portable-mac-fixture-runbook.md) for the approved fixed analyzer, Node/Playwright dependencies, trusted Python closure and isolated private-auth/Jazz paths. Use a new directory matching dim0-vlad-native.XXXXXX, two unused localhost ports, new board and receipt Sheet UUIDs and a pristine native-repo checkout. Never copy sessions or board data. Supply the verified synthetic fixture under fixture/ including prepared-manifest.json, source/, bsl/, synthetic-prepared/ and python-closure.txt. Preserve file modification times to nanoseconds (shutil.copy2 or an equivalent metadata-preserving transfer). Verify every hash AND mtime before starting. The upstream files, inputs, session and outputs are not in this package.
2. Let KIT denote this directory in the candidate. Set VLAD_ROOT to the new directory, VLAD_REPO to its native-repo, VLAD_SERVER to the latter's integrations/patchboard/apps/server, PATCHBOARD_PRIVATE_ROOT and DIM0_268_PORTABLE_STORE to the new store/, DIM0_268_PORTABLE_ROOT to fixture/, DIM0_VLAD_CONSOLE_TEMPLATE to the new console.jsx and VLAD_REPORT_COUNT to 5. All paths absolute. Set DIM0_268_PORTABLE_BOARD_ID and VITE_DIM0_268_PORTABLE_BOARD_ID identically; set DIM0_268_PORTABLE_SHEET_ID, PATCHBOARD_PRIVATE_DEV=1, PATCHBOARD_PRIVATE_DIM0_ONLY=1, VITE_DIM0_JAZZ_CANVAS=1, DIM0_268_PORTABLE_ENABLE=1 and VITE_BILLING_ENABLED=0. PATCHBOARD_PRIVATE_ORIGIN, VITE_API_URL and VITE_DIM0_268_PORTABLE_ORIGIN must be the same http://localhost:<frontend-port>. Configure APP_PORT and PATCHBOARD_PRIVATE_PORT, DIM0_268_PORTABLE_PYTHON and DIM0_268_PORTABLE_MANIFEST_SHA256 per runbook. Do not expose a preview externally.
3. Before building, apply the four adapters once in this order:

```sh
set -eu
cd "$KIT"
python3 enable-local-lexical.py "$VLAD_REPO"
python3 enable-reviewed-receipts.py "$VLAD_REPO"
python3 enable-five-reports-ui.py "$VLAD_REPO"
python3 enable-native-focus.py "$VLAD_REPO"
export DIM0_APPLET_SOURCE="$VLAD_REPO/webui/src/features/applet"
export DIM0_APPLET_VALIDATOR="$VLAD_SERVER/src/generated/applet-validator.mjs"
sh test-all.sh
node manifest-audit.mjs "$KIT"
mkdir -p "$VLAD_ROOT/manifests" "$VLAD_ROOT/user-stories"
cp vlad-native-*.json "$VLAD_ROOT/manifests/"
cp user-stories/*.md "$VLAD_ROOT/user-stories/"
cp console.jsx "$VLAD_ROOT/"
(cd "$VLAD_REPO/webui" && node ./node_modules/.bin/vite build --outDir "$VLAD_ROOT/web-dist")
python3 enable-preview-reflow.py
(cd "$VLAD_SERVER" && node node_modules/typescript/bin/tsc --noEmit)
(cd "$VLAD_SERVER" && node --import tsx --input-type=module -e 'import {auth} from "./src/private-auth/auth.ts"; import {getMigrations} from "better-auth/db/migration"; await (await getMigrations(auth.options)).runMigrations()')
```

4. Start the new private server from VLAD_SERVER with node --import tsx src/private-demo.ts. From the isolated webui directory start node ./node_modules/.bin/vite preview --outDir "$VLAD_ROOT/web-dist" --host 127.0.0.1 --port "$APP_PORT" --strictPort. Run node "$KIT/board-qa.mjs" signup in installed Helium. Stop just this new backend before seeding. An existing board/store or --append is rejected.

```sh
(cd "$VLAD_SERVER" && node --import tsx "$KIT/seed.mjs")
export DIM0_VLAD_CONSOLE_ID="$(node -p "require('$VLAD_ROOT/native-evidence.json').console")"
```

5. Restart the isolated backend with that console ID. Open the catalogue in native-story-evidence.json in an authorized local session. In the board chat issue each fixed command separately and confirm in the native dialog. For isolated QA only, board-qa.mjs runs automates both commands, their two Allow once actions and independent checks of each report's bytes, hash and chat link. Never run this QA against a user's working board.

```sh
cd "$KIT"
node board-qa.mjs runs
node board-qa.mjs workflow
node verify-candidate.mjs
node story-browser.mjs
node ux-navigation-browser.mjs
node ux-layout-browser.mjs
# Explicit synthetic-only reset of the eight target Applet states, never the common console.
VLAD_STORY_RESET_QA=1 node ux-draft-browser.mjs
# Final checks: 07 stage reset, 23 choices and 02 editable Sheet rows.
VLAD_STORY_RESET_QA=1 node ux-extra-browser.mjs
VLAD_UX_PALETTE=parchment VLAD_VIEWS=05,07,15,17 VLAD_UX_WIDTHS=1440 node ux-layout-browser.mjs
```

The story browser exercises one representative action per native Applet. The other scripts cover named navigation, focus, clipping and draft preservation. See [the acceptance ledger](UX-ACCEPTANCE.md) for what each check does and does not prove. The separate deterministic tests cover refusal paths and stale inputs. Check the two centered canvas screenshots for 06 and 09 visually: rectangle notes are canvas paint, not Applet DOM. The optional board-qa.mjs invite creates a private single-use editor link; keep it outside logs and Git. The synthetic QA owner is not a real user's passkey account.

## Publication and recovery

- Before a writer dispatch, reserve a monotone order in this store and make the receipt Sheet, common console and 11 consuming Applets unavailable in one Jazz transaction. Their previous decision data is preserved. Invalid target lists abort before publication. A stale browser cannot durably save a stale completed decision while blocked, though it may show an unsaved optimistic change until reloaded.
- Completed Jazz runs, never an exported run list, supply candidate IDs. The server verifies the three original files and the two execution-scoped, hash-checked lexical files. Each receipt has an immutable dispatch generation. A single serializable transaction rechecks the canonical snapshot and the 13 versions, then uses the existing typed patch, revision, receipt and event logic. On a conflict there is no partial result. Viewer runs cannot publish. A local sheet index, the ordering directory and the two extra reports must remain available alongside the private store.
- After an interrupted publication, run node "$KIT/refresh-reviewed-views.mjs" using the scoped account. Both refresh filenames route to the same full, authenticated reconciliation, with no supplied reports or mode selection. It never writes to the user-maintained passports/plans in 23/24. Confirm verifiedTargets=13; an unchanged coherent snapshot has changed=0. The earlier confirmed request can also be replayed without running Python. A 429 means a dispatch or reconcile owns the lock. Never resolve an uncertain run by dispatching new work automatically. If this fails, inspect the scope, canonical artifacts and versions, and keep the result unapproved. Do not treat a partially rendered old browser tab as current.
- The lab assumes a single server per store. A transaction conflict and overlapping schedule in the model are not evidence of multi-host operation. This kit is not a production migration or an authorization to publish. The private provenance records and upstream scripts are deliberately excluded.

## Design references

The approach combines the generation check described in [Kubernetes kstatus](https://github.com/kubernetes-sigs/cli-utils/blob/master/pkg/kstatus/README.md) with the existing DIM0 Jazz transaction, rather than adding an independent database or treating multiple CAS requests as one write. Model tests distinguish logical dispatch order from response order. An accepted mock step is not statutory approval or a test of the actual 1C form.


## Focused Applet behavior

The fourth adapter pins the four host source blobs. It uses the existing node, renderer and versioned Jazz persistence hook. The native Preview already allows natural content height; the inline editor now follows that pattern while preserving layout and paint containment. Only the single synthetic loopback board opts into the task dialog via an explicit centered link. A native dialog uses the browser top layer rather than a second editing copy. Escape restores the canvas; the same controls stay mounted. Companion links are parsed from the local navigation Sheet, limited to this board and opened in a separate tab so the original position, field values and ID remain available.

The design applies TRIZ separation in space (canvas versus the same editor in the top layer) and time (preview versus confirmed replacement). Compare the [native dialog model](https://developer.mozilla.org/en-US/docs/Web/API/HTMLDialogElement/showModal), [WAI dialog conventions](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/), [reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html) and [unobscured focus](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html). No new agent capability, public URL or generated HTML application is installed. The MCP state operations keep the same Jazz representation; no claim of external OAuth client acceptance is made.
