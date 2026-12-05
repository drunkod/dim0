#!/bin/bash
set -euo pipefail
# Invoked by the integrator, never by Codex. The source archive is already
# verified against the pinned baseline plus the one app-version lock edit.
scratch="$(cd "$1" && pwd -P)"
source="$scratch/native-source/webui"
test -d "$source/src-tauri"
test -d "$scratch/cargo-home"
test ! -e "$scratch/native-build-config.json"
test ! -e "$source/.env" && test ! -e "$source/.env.local"
bundle="com.sashai.wave82.$(/usr/bin/uuidgen | tr '[:upper:]' '[:lower:]' | tr -d '-')"
name="SashAI-Wave82-${bundle##*.}"
test ! -e "$HOME/Library/Application Support/$bundle"
test ! -e "$HOME/Library/WebKit/$bundle"
test ! -e "$HOME/Library/Caches/$bundle"
printf '%s
' "$bundle" > "$scratch/native-bundle-id"
printf '%s
' "$name" > "$scratch/native-bundle-name"
python3 - "$scratch" "$bundle" "$name" <<'PYCONFIG'
import json,sys
from pathlib import Path
s,b,n=sys.argv[1:]
# Identity only; no capability, security, window or remote-origin changes.
Path(s,"native-build-config.json").write_text(json.dumps({"productName":n,"identifier":b,"build":{"beforeBuildCommand":""}})+chr(10))
PYCONFIG
nodebin=/nix/store/6hbiyfa4gzcjr6bnr440nnwznlsaldlc-nodejs-22.23.2/bin
test -x "$nodebin/node"
path="$nodebin:$HOME/.cargo/bin:/usr/bin:/bin:/usr/sbin:/sbin"
cd "$source"
# No dotenv or real API configuration. The staged archive excludes untracked env.
common=(env -i HOME="$HOME" PATH="$path" TMPDIR="${TMPDIR:-/tmp}" CI=1 VITE_DIM0_JAZZ_CANVAS=1 VITE_DIM0_PERSISTENT_TEXT_CATALOG=1 VITE_DIM0_QA_NATIVE_SAVED_VIEW=0 VITE_DIM0_QA_NATIVE_CATALOG_READONLY=0 VITE_DIM0_PERSISTENT_FILTERED_SHARING=0 VITE_API_URL="")
"${common[@]}" ./node_modules/.bin/vite build --config vite.mini-app.config.ts
"${common[@]}" ./node_modules/.bin/tsc -p tsconfig.app.json --noEmit
"${common[@]}" ./node_modules/.bin/vite build
"${common[@]}" CARGO_HOME="$scratch/cargo-home" RUSTUP_HOME="$HOME/.rustup" CARGO_TARGET_DIR="$scratch/native-target" CARGO_NET_OFFLINE=true ./node_modules/.bin/tauri build --debug --bundles app --ci --config "$scratch/native-build-config.json" -- --locked
app="$scratch/native-target/debug/bundle/macos/$name.app"
test -d "$app"
test "$(/usr/libexec/PlistBuddy -c 'Print CFBundleIdentifier' "$app/Contents/Info.plist")" = "$bundle"
printf '%s
' "$app" > "$scratch/native-app-path"
echo "WAVE82_NATIVE_BUNDLE_READY $bundle $app"
