#!/usr/bin/env bash
set -euo pipefail
if (( $# != 2 && $# != 4 && $# != 6 )); then
  printf '%s\n' "Usage: $0 LOCAL_GIT_REPO EXACT_PUBLISHED_JAZZ_V2_PATCH [CLIENT_DRAFT_SHA256 CLIENT_DRAFT_STAGED_TREE [FENCE_SHA256 FENCE_STAGED_TREE]]" >&2
  exit 2
fi
root=$(cd -- "$(dirname -- "$0")" && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
base='8105f4fe0f640b93dfc1215a1a386b18d133e877'
base_tree='9fa3b057e9859aadd01583130a1044841ebcf76a'
client_before='ae2e619dc4433c4055b82b284b7da85ee60bc4ea'
native_tree='283b7f24aa5f43500536492c6a1c5cd8ad4fe93c'
native_patch=$(realpath -- "$2")
for repo in client native; do
  git clone --quiet --shared --no-checkout "$1" "$tmp/$repo"
  git -C "$tmp/$repo" -c advice.detachedHead=false checkout --detach "$base" --quiet
  test "$(git -C "$tmp/$repo" rev-parse HEAD^{tree})" = "$base_tree"
  test -z "$(git -C "$tmp/$repo" status --porcelain)"
done
apply() {
  printf '%s  %s\n' "$3" "$2" | sha256sum --check
  git -C "$tmp/$1" apply --check --index "$2"
  git -C "$tmp/$1" apply --index "$2"
}
apply client "$root/Personal-Page-Prototype.patch" 06674c5e467f93a5cb3fb83961ac65e2377144385942b51a791e29aa8b1fc6e5
apply client "$root/Personal-Page-Replay-Increment.patch" d214ce4daafb60ce44b152a22faae5bd9026f608f131298f6d3202582bd56620
apply client "$root/RECOVERY-CLIENT.patch" d30d0817142d09bc911aafe9e346ac963c647dc77b65ec70b052d33f880072d2
apply client "$root/RECOVERY-DISCONNECT.patch" 4468a788923f4bdbe336d0371c9ace9a8244ee31cf011fea0fc210ede01d9ad6
apply client "$root/CONTEXT-CLIENT.patch" 41241802f09d459a27559cdcec2129f06d386e51f3b86e64b0448c242966304e
test "$(git -C "$tmp/client" write-tree)" = "$client_before"
apply client "$root/CLIENT-BRIDGE.patch" 7665879cfcebee0433f9a35a2726f66bb90e5da29f46908993aa682afce85b07
test "$(git -C "$tmp/client" write-tree)" = c8c7a6ccc4f6f9a37a83fe575633df3d1c63d346
apply client "$root/CLIENT-BRIDGE-LIFETIME.patch" 0ecf6646ef49e88fac16d4c81ad5b3847f0793e9225c856d63fbccd9c2936471
target=9c8e6bcbba9fdb8cf0aa06bb6f49b63cbb38faec
test "$(git -C "$tmp/client" write-tree)" = "$target"
if (( $# >= 4 )); then
  apply client "$root/CLIENT-EDIT-DRAFT.patch" "$3"
  target=$4
  test "$(git -C "$tmp/client" write-tree)" = "$target"
fi
if (( $# == 6 )); then
  apply client "$root/CLIENT-EDIT-DRAFT-FENCE.patch" "$5"
  target=$6
  test "$(git -C "$tmp/client" write-tree)" = "$target"
fi
git -C "$tmp/native" apply --check --whitespace=error --index "$native_patch"
apply native "$native_patch" 78778c73a97680b4b8a04423dcfa7a0f826f03f432d33baefb2d9ac5084ec524
test "$(git -C "$tmp/native" write-tree)" = "$native_tree"
printf 'base %s\nclient before %s\nclient tested %s\nnative pure-contract tree %s\n' "$base" "$client_before" "$target" "$native_tree"
sha256sum "$tmp/client/research/personal-page-sprint/page-jazz-v2-client.mjs" \
  "$tmp/native/integrations/patchboard/apps/server/src/page-private-contract.ts" \
  "$root/CLIENT-DRAFT-QA.test.mjs"
node --version
opts=()
if (( $# == 2 )); then opts+=(--test-name-pattern='edit created on v4'); fi
DIM0_DRAFT_CLIENT_CHECKOUT="$tmp/client" DIM0_DRAFT_CLIENT_TREE="$target" DIM0_DRAFT_NATIVE_CONTRACT_CHECKOUT="$tmp/native" \
  node --test "${opts[@]}" "$root/CLIENT-DRAFT-QA.test.mjs"
