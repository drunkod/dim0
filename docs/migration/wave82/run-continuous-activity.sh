#!/bin/bash
set -euo pipefail
scratch="$(cd "$1" && pwd -P)"
repo="$(cd "$2" && pwd -P)"
source="$scratch/activity-source"
test ! -e "$source"
mkdir -p "$source" "$scratch/activity-browser"
git -C "$repo" archive e0195c6b webui integrations/patchboard/packages/jazz-schema | tar -xf - -C "$source"
ln -s "$repo/webui/node_modules" "$source/webui/node_modules"
nodebin=/nix/store/6hbiyfa4gzcjr6bnr440nnwznlsaldlc-nodejs-22.23.2/bin
pnpm_bin="$(command -v pnpm)"
test -n "$pnpm_bin"
path="$nodebin:$(dirname "$pnpm_bin"):/usr/bin:/bin:/usr/sbin:/sbin"
cd "$source/webui"
env -i HOME="$HOME" PATH="$path" TMPDIR="${TMPDIR:-/tmp}" CI=1 VITE_DIM0_JAZZ_CANVAS=1 VITE_DIM0_PERSISTENT_TEXT_CATALOG=1 VITE_DIM0_QA_NATIVE_SAVED_VIEW=0 VITE_DIM0_QA_NATIVE_CATALOG_READONLY=0 VITE_DIM0_PERSISTENT_FILTERED_SHARING=0 VITE_SASHAI_MCP_OBSERVE=1 VITE_SASHAI_MCP_ACTIVITY=1 VITE_API_URL="" ./node_modules/.bin/vite build --outDir "$scratch/activity-dist"
cd "$repo/integrations/patchboard/apps/server"
env -i HOME="$HOME" PATH="$path" TMPDIR="${TMPDIR:-/tmp}" CI=1 DIM0_WAVE82_ACTIVITY_UI=1 DIM0_WAVE82_ACTIVITY_DIST="$scratch/activity-dist" DIM0_WAVE82_ACTIVITY_EVIDENCE="$scratch/activity-browser" pnpm exec tsx --test test/catalog-mcp-lease.test.mjs
