#!/usr/bin/env bash
# Integrator only. No actual merge, ref or production settings change.
set -euo pipefail
repo="${1:?repository}"
scratch="${2:?fresh disposable directory}"
cd "$repo"
base=18fadff17b55796a1e0dfd17c837162170fccdd8
p216=97cc3c6b3d1d9672b4dc8af8ad180c35d43a6fc6
p217=e7326d46ef260717c384f8957f5775c5f9e8e614
p218=c8223e22c01c294532201427d327a9b3e0e37089
correction=b591069652bea300be3241ed78fadba0a2c1c583
tree=3e9c6ba6bc93fc26e71ffd7ce040f7879c14a271
uncorrected=34942807be643f40918bec17913f93905fc8d893
git merge-base --is-ancestor "$base" "$p216"
git merge-base --is-ancestor "$p217" "$p218"
test "$(git rev-parse "$correction^")" = "$p218"
test "$(git merge-tree --write-tree "$p216" "$p217")" = 626764ee64ee5c93eab56a9d1791a72426b55491
test "$(git merge-tree --write-tree "$p216" "$p218")" = "$uncorrected"
test "$(git merge-tree --write-tree "$p216" "$correction")" = "$tree"
prefix=integrations/patchboard
tests=(typed-catalog-migration.test.mjs typed-record-migration.test.mjs typed-view-migration.test.mjs)
expected=$(printf '%s
' "${tests[@]}" | sed "s@^@$prefix/apps/server/test/@" | sort)
actual=$(git diff --name-only "$uncorrected" "$tree" | sort)
test "$actual" = "$expected"
for name in "${tests[@]}"; do
  path="$prefix/apps/server/test/$name"
  test "$(git rev-parse "$tree:$path")" = "$(git rev-parse "$correction:$path")"
  git show "$tree:$path" | grep -q 'documentQuotaVersion:1'
done
# No network or dependency installation. Same lockfile and relevant manifests.
git diff --exit-code "$tree" HEAD -- "$prefix/pnpm-lock.yaml" "$prefix/apps/server/package.json" "$prefix/packages/jazz-schema/package.json" "$prefix/packages/account-domain/package.json"
test ! -e "$scratch"
mkdir -p "$scratch/source" "$scratch/home" "$scratch/tmp"
git archive "$tree" "$prefix" | tar -xf - -C "$scratch/source"
for rel in node_modules apps/server/node_modules packages/jazz-schema/node_modules packages/account-domain/node_modules; do
  test -d "$repo/$prefix/$rel"
  mkdir -p "$scratch/source/$prefix/$(dirname "$rel")"
  # macOS APFS copy-on-write; retain relative workspace and pnpm symlinks.
  cp -cRP "$repo/$prefix/$rel" "$scratch/source/$prefix/$rel"
done
cd "$scratch/source/$prefix/apps/server"
test "$(node --input-type=module -e 'import {fileURLToPath} from "node:url";import {realpathSync} from "node:fs";console.log(realpathSync(fileURLToPath(import.meta.resolve("@patchboard/jazz-schema"))))')" = "$scratch/source/$prefix/packages/jazz-schema/jazz.generated.ts"
for name in "${tests[@]}"; do
  test "$(git --git-dir="$repo/.git" hash-object "test/$name" 2>/dev/null || git hash-object "test/$name")" = "$(git -C "$repo" rev-parse "$tree:$prefix/apps/server/test/$name")"
done
echo "WAVE80_RECONCILED_MIGRATION_TREE $tree"
env -i PATH="$PATH" HOME="$scratch/home" TMPDIR="$scratch/tmp" CI=1 ./node_modules/.bin/tsx --test "${tests[@]/#/test/}"
