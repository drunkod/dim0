#!/usr/bin/env bash
set -euo pipefail
export REPO="${REPO:?disposable dependency-ready DIM0 checkout}"
export QA_CHROME="${QA_CHROME:?local Chromium executable}"
base=8105f4fe0f640b93dfc1215a1a386b18d133e877
test "$(git -C "$REPO" rev-parse HEAD)" = "$base"
git -C "$REPO" diff --quiet "$base" -- integrations/patchboard/apps/server/src integrations/patchboard/apps/web/src/private-auth-client.ts webui/src/features/board/jazz/jazz-canvas-api.ts
here=$(cd "$(dirname "$0")" && pwd); server="$REPO/integrations/patchboard/apps/server"; dist="$REPO/integrations/patchboard/apps/web/dist"
node --test "$here/preset.test.mjs"
static=$(mktemp -d "$dist/qa397-XXXXXX"); tmp=$(mktemp -d); srv=''
finish(){ if [[ -n "$srv" ]];then kill -TERM "$srv" 2>/dev/null||:;wait "$srv"||:;fi; rm -rf -- "$static" "$tmp"; }
trap finish EXIT
cp "$here/index.html" "$static/index.html"
"$REPO/webui/node_modules/.bin/esbuild" "$here/fixture.js" --bundle --platform=browser --format=esm "--alias:dim0-auth=$REPO/integrations/patchboard/apps/web/src/private-auth-client.ts" "--alias:dim0-canvas=$REPO/webui/src/features/board/jazz/jazz-canvas-api.ts" --outfile="$static/view.js"
export PATCHBOARD_PRIVATE_DEV=1 PATCHBOARD_PRIVATE_ROOT="$tmp/db" QA_PAGE="/patchboard-private/$(basename "$static")/index.html"
mkdir "$PATCHBOARD_PRIVATE_ROOT"
export PATCHBOARD_PRIVATE_PORT=$(node -e 'const s=require("node:net").createServer();s.listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})')
export PATCHBOARD_PRIVATE_ORIGIN="http://localhost:$PATCHBOARD_PRIVATE_PORT"
cd "$server";node_modules/.bin/auth migrate --config ./src/private-auth/auth.ts --yes > "$tmp/migrate.log" 2>&1 || { tail -5 "$tmp/migrate.log";exit 1; }
node --import tsx src/private-demo.ts > "$tmp/server.log" 2>&1 & srv=$!
for i in {1..120};do grep -q '^PRIVATE_AUTH_READY ' "$tmp/server.log" && break;sleep .25;done
grep -q '^PRIVATE_AUTH_READY ' "$tmp/server.log" || { tail -5 "$tmp/server.log";exit 1; }
node "$here/proof.mjs"
