#!/usr/bin/env bash
# Offline fixture: the real installer sees only synthetic files and shell stubs.
set -euo pipefail
installer="$(dirname "$0")/install-chromium.sh"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

# Redirect the fixed source probe without adding a CI override to the installer.
test() {
  [[ $2 == /etc/apt/sources.list.d/ubuntu.sources ]] || exit 90
  builtin test "$1" "$tmp/ubuntu.sources"
}
sudo() {
  echo "$1" >> "$tmp/calls"
  case "$1" in
    mktemp) echo "$tmp/config" ;;
    tee) [[ $2 == "$tmp/config" ]]; while read -r line; do echo "$line"; done > "$tmp/config" ;;
    rm) [[ $2 == -f && $3 == "$tmp/config" ]] ;;
    *) exit 91 ;;
  esac
}
pnpm() { echo "pnpm $*" >> "$tmp/calls"; }
npx() { echo "npx $*" >> "$tmp/calls"; return 42; }

run() {
  : > "$tmp/calls"
  set +e
  (PATH="$tmp"; source "$installer" "$@") 2>"$tmp/err"
  rc=$?
  set -e
}

run npx
[[ $rc == 1 && ! -s "$tmp/calls" ]]
grep -q '^::error::Chromium setup: .*ubuntu[.]sources.*missing' "$tmp/err"

: > "$tmp/ubuntu.sources"
run pnpm --filter @patchboard/web exec
[[ $rc == 1 && ! -s "$tmp/calls" ]]
grep -q '^::error::Chromium setup: .*ubuntu[.]sources.*empty' "$tmp/err"

echo 'synthetic-only' > "$tmp/ubuntu.sources"
run pnpm --filter @patchboard/web exec
[[ $rc == 0 && ! -s "$tmp/err" ]]
[[ $(<"$tmp/calls") == $'mktemp\ntee\npnpm --filter @patchboard/web exec playwright install --with-deps chromium\nrm' ]]
grep -Fxq 'Dir::Etc::sourcelist "sources.list.d/ubuntu.sources";' "$tmp/config"
grep -Fxq 'Dir::Etc::sourceparts "-";' "$tmp/config"

# A failed install must still fail the job and clean up its temporary config.
run npx
[[ $rc == 42 && ! -s "$tmp/err" ]]
[[ $(<"$tmp/calls") == $'mktemp\ntee\nnpx playwright install --with-deps chromium\nrm' ]]
echo "Chromium preflight: missing, empty, install, cleanup on failure passed"
