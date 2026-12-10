# MCP applet authoring: practical workflow for the programmer

Status: source-derived recipe, tested DSL fixtures; no live MCP writes were made. Use a disposable private board and a properly authorized client. This is not a request to change the live public board.

## Existing tool workflow (works with the current API contract)

1. Connect the existing dim0 MCP server using its normal OAuth flow with explicit board:read and board:write consent for the disposable board. Discover tools via tools/list. Do not copy tokens or secrets into source or fixtures.
2. Call list_boards with {} and use the exact returned board_id. Call list_canvas_entities with that board_id if placing alongside existing nodes. It is a bounded list, not a general paginated data API.
3. Author a single Widget JSX DSL source using the existing applet skill at webui/src/features/agent/prompts/skills/applet.md. Use only supported elements, state/data/derived props, actions and interpreter expressions. Avoid arbitrary JavaScript, imports, network requests and browser globals. The four examples in television-examples/ use synthetic data.
4. Validate with the local compiler before the write; current MCP does not independently compile applet source. Use a stable fresh UUID for the new node. Send create_canvas_entity with kind=node and the complete payload generated below. Read it back using get_canvas_entity with board_id and entity_id.
5. Open that board normally in dim0, inspect the applet, click a control, reload, and confirm the same entity/state on the second authorized browser. Do not interpret a successful create reply as proof of rendering.
6. For source changes, first read get_canvas_entity, preserve the complete existing payload, change only content.markdown, and submit update_canvas_entity with the returned entity revision as expected_version. Do not use patch_canvas_entity for source edits: it currently supports label_markdown only.
7. For runtime state use get_applet_state(board_id, note_id); read version and value. For a persist applet at version 0/value null, use its declared state defaults. Modify the full object and send update_applet_state(board_id, note_id, expected_version, value). The object must fit 16 KiB UTF-8. Never substitute entity version for state version.
8. On a conflict, read again and reconcile the requested change. On an uncertain create outcome, read the same UUID before any retry; duplicate create is not a replay receipt. On an uncertain state or update outcome, compare the authoritative revision/value before retry. Do not silently overwrite another collaborator's work.

## Generate the existing create_canvas_entity arguments locally

From dim0 repository root, set BOARD_ID to the returned disposable board UUID. The command only prints JSON; it does not contact the server. Keep that JSON and UUID stable until the create outcome is known.

```sh
BOARD_ID='REPLACE_WITH_AUTHORIZED_BOARD_UUID' python3 - <<'PY'
import json, os, uuid
from pathlib import Path
board_id = str(uuid.UUID(os.environ['BOARD_ID']))
entity_id = str(uuid.uuid4())
source = Path('docs/research/television-examples/shared-tasks.jsx').read_text()
print(json.dumps({
    'board_id': board_id, 'kind': 'node',
    'payload': {
        'id': entity_id, 'graphUid': board_id, 'type': 'note', 'version': 1,
        'label': {'markdown': 'Television-inspired release checklist'},
        'content': {'markdown': source}, 'style': {'type': 'applet'},
        'properties': {
            'nodePosition': {'type': 'position', 'position': {'x': 160, 'y': 140}},
            'nodeSize': {'type': 'size', 'size': {'width': 480, 'height': 320}},
            'nodeZIndex': {'type': 'number', 'number': 1},
        },
    },
}, ensure_ascii=False, indent=2))
PY
```

Submit the resulting object as the arguments to create_canvas_entity using the connected MCP client. The source contract and geometry match the existing private-oauth-mcp-proof.mjs and dim0-shared-applet-ui-proof.mjs tests. Change the example path/title/layout for other templates. The dashboard uses synthetic data; do not present its values as repository metrics.

## State mutation example

Existing tool argument shapes (placeholders, not executable until populated):

```json
{"board_id":"BOARD_UUID","note_id":"APPLET_UUID"}
```

After reading the actual state and revision, send the whole object. Example for the initial task fixture at state version zero only:

```json
{
  "board_id":"BOARD_UUID",
  "note_id":"APPLET_UUID",
  "expected_version":0,
  "value":{"tasks":[
    {"id":"t1","title":"Review spec","done":true},
    {"id":"t2","title":"Check acceptance","done":false},
    {"id":"t3","title":"Write handoff","done":true}
  ]}
}
```

Use actual returned revision and object if somebody has already interacted. `get_applet_state` and `update_applet_state` use note_id, not entity_id; the latter accepts value, not state. `get_canvas_entity` and `update_canvas_entity` use entity_id. Proposed convenience operations in the architecture report do not exist yet.

## Reproduce the research tests

Use a disposable archive/checkout of the pinned dim0 revision, not the live server checkout. The following example reuses matching existing dependencies on this Mac to avoid installing packages. If the manifest or lockfile comparison fails, stop and install dependencies in the disposable workspace according to the repo's own instructions. The two shell functions/commands below operate only in the scratch copy.

```sh
BASE=~/Documents/work/dim0
DEPS=~/work/patchwork/dim0-issue-21-font/webui
SCRATCH=$(mktemp -d /tmp/dim0-tv-repro.XXXXXX)
git -C "$BASE" archive 7376abcd2f0428a60295b61e529398a0c5924e01 webui | tar -xf - -C "$SCRATCH"
mkdir -p "$SCRATCH/docs/research"
cp -R "$BASE/docs/research/television-examples" "$SCRATCH/docs/research/"
cd "$SCRATCH/webui"
cmp package.json "$DEPS/package.json" && cmp package-lock.json "$DEPS/package-lock.json" && ln -s "$DEPS/node_modules" node_modules
```

Stop if the last command failed. Use the runner config workaround for the borrowed dependency tree (the first attempt with __dirname failed on this machine):

```sh
python3 - <<'PY'
from pathlib import Path
source = Path('vitest.config.ts').read_text().replace('__dirname', 'import.meta.dirname')
source = source.replace('defineConfig({', 'defineConfig({\n  cacheDir: ".vitest-research-cache",', 1)
Path('vitest.research.config.ts').write_text(source)
PY
run_tests() {
  ./node_modules/.bin/vitest run --config vitest.research.config.ts --configLoader runner --no-cache "$@"
}
run_tests src/features/applet src/features/board/components/flow/widget-document.test.ts src/features/board/harness/node-types/applet/def.test.ts
# Expected: 248 passing baseline tests.
cp ../docs/research/television-examples/validation.test.tsx src/features/applet/television-workaround.test.tsx
run_tests src/features/applet/television-workaround.test.tsx
# Expected: 7/7.
rm src/features/applet/television-workaround.test.tsx
cp ../docs/research/television-examples/regressions/lexical-scope.test.tsx src/features/applet/television-scope-regression.test.tsx
cp ../docs/research/television-examples/regressions/validation-original.test.tsx src/features/applet/television-original.test.tsx
run_tests src/features/applet/television-scope-regression.test.tsx src/features/applet/television-original.test.tsx
# Expected before patch: 5 failing, 4 passing.
cd "$SCRATCH"
patch -p1 < docs/research/television-examples/regressions/list-action-scope-candidate.patch
cd webui
run_tests src/features/applet src/features/board/components/flow/widget-document.test.ts src/features/board/harness/node-types/applet/def.test.ts
# Expected after patch: 257 passing tests across 16 files.
```

These are JSDOM/compiler/interpreter tests, not actual browser, server or OAuth acceptance. Before PR submission run real browser interaction, type-check/lint and repository-prescribed CI. Do not copy the temporary runner config or dependency symlink into a commit. Review and remove the disposable workspace when finished.

## Programmer's first task

Create a dedicated worktree/branch from the verified main commit. Add the two lexical-scope regression tests and an appropriate list-event fixture to the regular test suite. Reproduce failure, review candidate, implement minimal correction, prove all gates. Submit a small PR independent of the later shared validator or feature expansion.
