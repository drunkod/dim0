#!/bin/sh
# Use Node 24+ with the native webui dependencies installed; no network or writes.
set -eu
: "${DIM0_APPLET_SOURCE:?Set DIM0_APPLET_SOURCE to the absolute webui/src/features/applet path}"
export DIM0_APPLET_COMPILER="$DIM0_APPLET_SOURCE/compile/index.ts"
export DIM0_APPLET_INTERPRETER="$DIM0_APPLET_SOURCE/interpreter/index.ts"
cd "$(dirname "$0")"
for f in test-01-05.mjs test-06-09.mjs test-10-14-20-24.mjs test-15-19.mjs test-ux-*.mjs; do
  node --import ./test-loader.mjs "$f" .
done
node --import ./test-loader.mjs test-projection.mjs
