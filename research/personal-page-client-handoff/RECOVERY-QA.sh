#!/usr/bin/env bash
set -euo pipefail
if (( $# != 2 && $# != 4 && $# != 6 )); then
  printf '%s\n' "Usage: $0 LOCAL_GIT_REPO v2 | $0 LOCAL_GIT_REPO v3 PATCH_SHA256 STAGED_TREE | $0 LOCAL_GIT_REPO disconnect V3_SHA256 V3_TREE PATCH_SHA256 STAGED_TREE" >&2
  exit 2
fi
root=$(cd -- "$(dirname -- "$0")" && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
base='8105f4fe0f640b93dfc1215a1a386b18d133e877'
base_tree='9fa3b057e9859aadd01583130a1044841ebcf76a'
v2_tree='1a77119f8e37b9ae9e1a9a7c96d5df2240f89ce8'
git clone --quiet --shared --no-checkout "$1" "$tmp/repo"
git -C "$tmp/repo" -c advice.detachedHead=false checkout --detach "$base" --quiet
test "$(git -C "$tmp/repo" rev-parse HEAD^{tree})" = "$base_tree"
test -z "$(git -C "$tmp/repo" status --porcelain)"
apply() {
  printf '%s  %s\n' "$2" "$1" | sha256sum --check
  git -C "$tmp/repo" apply --check --index "$1"
  git -C "$tmp/repo" apply --index "$1"
}
apply "$root/Personal-Page-Prototype.patch" 06674c5e467f93a5cb3fb83961ac65e2377144385942b51a791e29aa8b1fc6e5
apply "$root/Personal-Page-Replay-Increment.patch" d214ce4daafb60ce44b152a22faae5bd9026f608f131298f6d3202582bd56620
test "$(git -C "$tmp/repo" write-tree)" = "$v2_tree"
case "$2:$#" in
  v2:2) target=$v2_tree ;;
  v3:4)
    apply "$root/RECOVERY-CLIENT.patch" "$3"
    target=$4
    ;;
  disconnect:6)
    apply "$root/RECOVERY-CLIENT.patch" "$3"
    test "$(git -C "$tmp/repo" write-tree)" = "$4"
    apply "$root/RECOVERY-DISCONNECT.patch" "$5"
    target=$6
    ;;
  *) exit 2 ;;
esac
test "$(git -C "$tmp/repo" write-tree)" = "$target"
printf 'baseline: %s\nbaseline tree: %s\ntested staged tree: %s\n' "$base" "$base_tree" "$target"
sha256sum "$tmp/repo/research/personal-page-sprint/page-client.js" "$root/RECOVERY-QA.test.mjs" "$root/RECOVERY-RULES.mjs"
node --version
DIM0_RECOVERY_QA_CHECKOUT="$tmp/repo" DIM0_RECOVERY_QA_TREE="$target" node --test "$root/RECOVERY-QA.test.mjs"
