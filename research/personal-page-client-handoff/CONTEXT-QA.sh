#!/usr/bin/env bash
set -euo pipefail
if (( $# != 2 && $# != 4 )); then
  printf '%s\n' "Usage: $0 LOCAL_GIT_REPO baseline | $0 LOCAL_GIT_REPO fix PATCH_SHA256 STAGED_TREE" >&2
  exit 2
fi
root=$(cd -- "$(dirname -- "$0")" && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
base='8105f4fe0f640b93dfc1215a1a386b18d133e877'
base_tree='9fa3b057e9859aadd01583130a1044841ebcf76a'
before='b0c53f07c121332ddb5653b908d9f590b45fcb6b'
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
apply "$root/RECOVERY-CLIENT.patch" d30d0817142d09bc911aafe9e346ac963c647dc77b65ec70b052d33f880072d2
apply "$root/RECOVERY-DISCONNECT.patch" 4468a788923f4bdbe336d0371c9ace9a8244ee31cf011fea0fc210ede01d9ad6
test "$(git -C "$tmp/repo" write-tree)" = "$before"
case "$2:$#" in
  baseline:2) target=$before ;;
  fix:4)
    apply "$root/CONTEXT-CLIENT.patch" "$3"
    target=$4
    ;;
  *) exit 2 ;;
esac
test "$(git -C "$tmp/repo" write-tree)" = "$target"
printf 'baseline: %s\nbaseline tree: %s\ntested staged tree: %s\n' "$base" "$base_tree" "$target"
sha256sum "$tmp/repo/research/personal-page-sprint/page-client.js" "$root/CONTEXT-QA.test.mjs"
node --version
DIM0_CONTEXT_QA_CHECKOUT="$tmp/repo" DIM0_CONTEXT_QA_TREE="$target" node --test "$root/CONTEXT-QA.test.mjs"
