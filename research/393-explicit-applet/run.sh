#!/usr/bin/env bash
# Run only in a disposable DIM0 checkout with the documented QA dependencies.
set -euo pipefail
repo=$(git rev-parse --show-toplevel); cd "$repo"
test "$(git rev-parse HEAD)" = 8105f4fe0f640b93dfc1215a1a386b18d133e877 || { echo 'Use pinned base or compare inputs before running' >&2; exit 1; }
fixture="$repo/research/393-explicit-applet"
srvdir="$repo/integrations/patchboard/apps/server"
tmp=$(mktemp -d "$repo/.qa393-XXXXXX")
mkdir -p "$repo/integrations/patchboard/apps/web/dist"
static=$(mktemp -d "$repo/integrations/patchboard/apps/web/dist/qa393-XXXXXX")
driver=$(mktemp "$srvdir/.qa393-XXXXXX.mjs"); srv=''
cleanup() { if [[ -n "$srv" ]]; then kill -TERM "$srv" 2>/dev/null || true; wait "$srv" || true; fi; rm -f -- "$driver"; rm -rf -- "$tmp" "$static"; }
trap cleanup EXIT
cp "$fixture/form.ts" "$tmp/form.ts"; cp "$fixture/proof.mjs" "$driver"
if [[ -n "${QA_EFFECT_PACKAGE:-}" ]]; then
 node -e 'if(require(process.argv[1]+"/package.json").version!=="4.2.0") process.exit(1)' "$QA_EFFECT_PACKAGE"
 mkdir "$tmp/node_modules"; ln -s "$QA_EFFECT_PACKAGE" "$tmp/node_modules/effect"
else npm install --prefix "$tmp" --no-audit --no-fund --ignore-scripts --save-exact effect@4.2.0; fi
printf '%s\n' '<!doctype html><meta charset=utf-8><title>Isolated DIM0 Applet #393 research</title><button id="register">Register synthetic user</button><main id="mount"></main><script type=module src="./form.js"></script>' > "$static/index.html"
"$repo/webui/node_modules/.bin/esbuild" "$tmp/form.ts" --bundle --platform=browser --format=esm --outfile="$static/form.js"
export QA_393_PAGE="/patchboard-private/$(basename "$static")/index.html"
export PATCHBOARD_PRIVATE_DEV=1 PATCHBOARD_PRIVATE_ROOT="$tmp/db"
# Use a private random listening port; never attach the proof to an existing server.
export PATCHBOARD_PRIVATE_PORT=$(node -e 'const s=require("node:net").createServer(); s.listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})')
export PATCHBOARD_PRIVATE_ORIGIN="http://localhost:$PATCHBOARD_PRIVATE_PORT"
cd "$srvdir"; node_modules/.bin/auth migrate --config ./src/private-auth/auth.ts --yes > "$tmp/migrate.log" 2>&1
node --import tsx src/private-demo.ts > "$tmp/server.log" 2>&1 & srv=$!
for i in {1..100}; do if ! kill -0 "$srv" 2>/dev/null; then echo 'Private fixture server exited' >&2; exit 1; fi; if grep -q '^PRIVATE_AUTH_READY ' "$tmp/server.log"; then break; fi; sleep .2; done
grep -q '^PRIVATE_AUTH_READY ' "$tmp/server.log" || { echo 'No private fixture listener' >&2; exit 1; }
node "$driver"
