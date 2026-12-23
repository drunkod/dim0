# Reproduce the isolated Personal Page OAuth provider pilot

This is a research record for DIM0 `06f232a77de37fcec7ed543483aa4dcfdde04c92` (tree `7984de0f493f0493383e5c392ef549d610164d3a`), not an installation or rollout. It reproduces a **disposable Linux cloud build** of [Better Auth 1.7.1 at its exact release commit](https://github.com/better-auth/better-auth/tree/2344536054f9164ca5d1670c270d299049ee233e/packages/oauth-provider). It does not patch the application's dependency tree, expand its configured scopes, install into a product checkout, or start a service.

The four [ordered source diffs](patches/) are inert evidence. Better Auth's [MIT copyright and permission notice](UPSTREAM-LICENSE.md) applies to upstream lines retained in the diffs. [The manifest](source-manifest.json) pins inputs, each intermediate source tree, toolchain, every provider `dist` digest, the two shared runtime imports, and separately held native fixture identities. No compiled vendor files, packages, fixtures, raw trace, or database are checked in here.

| Profile | Full upstream source tree after patches | Included behavior |
| --- | --- | --- |
| `consent-only` | `063081bafbaf641a5aa5ca93dc1686d297f74191` | Three diffs: validated decision, explicit one-shot resume, exact verification readback then application acknowledgement before a code can return. |
| `initial-pre-mint` | `3413c038cf8ed974dc38cc8dc7ff6d6a6226a51b` | Those three diffs plus a fourth: first Page-only code exchange checks activation and live authority before signing and again before returning the response. |

Use the profiles separately. Do not apply a later diff to the pristine vendor source, mix chunks from another profile, or substitute the stock npm artifact for these patched bytes.

## Prepare a fresh source checkout

Use Bash, Git, GNU checksum tools, Node `24.24.0`, and the vendor's exact Corepack-managed pnpm `11.1.1`. The builds used the official lock (Git blob `848fe606f62ad2495567047c7b9efb2b1161a351`) and TypeScript `6.0.3`, tsdown `0.21.10`, Turbo `2.9.18`, and Vitest `4.1.10`. Fetch official sources and locked packages only when permitted on the disposable runner. Stop if a checksum, Git tree, or version differs.

Set `DOCS_DIR` to the absolute path of this directory in the documentation checkout, and keep the following commands in one shell. Do not use a Mac, live project, global package directory, or shared writable package store.

~~~bash
set -euo pipefail
export DOCS_DIR # Set this to the absolute path of this document's directory first.
test -f "$DOCS_DIR/source-manifest.json"
WORK="$(mktemp -d)"
BASE_PATH="$PATH"
VENDOR=2344536054f9164ca5d1670c270d299049ee233e
VENDOR_URL=https://github.com/better-auth/better-auth.git
VENDOR_TREE=146b5f06b1e262bc0affbce216bdb7ce7923bd5d
LOCK_BLOB=848fe606f62ad2495567047c7b9efb2b1161a351
test "$(node --version)" = v24.24.0

prepare_source() {
  local profile="$1" build="$2" cached_source="$3"
  local file sha expected
  mkdir -p "$build"
  if [ -n "$cached_source" ]; then
    git clone --shared --no-hardlinks --no-checkout "$cached_source" "$build/upstream"
  else
    git init "$build/upstream"
    git -C "$build/upstream" -c fetch.fsckObjects=true fetch --depth=1 "$VENDOR_URL" "$VENDOR"
  fi
  git -C "$build/upstream" checkout --detach "$VENDOR"
  test "$(git -C "$build/upstream" rev-parse HEAD^{tree})" = "$VENDOR_TREE"
  node --input-type=module - "$DOCS_DIR/source-manifest.json" "$profile" > "$build/source-trace.tsv" <<'NODE'
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const [file, profile] = process.argv.slice(2);
const manifest = JSON.parse(readFileSync(file, "utf8"));
assert.ok(Object.hasOwn(manifest.profiles, profile));
const build = manifest.profiles[profile];
const steps = manifest.orderedSourcePatches.slice(0, build.patchCount);
assert.equal(steps.at(-1).afterTree, build.sourceTree);
for (const step of steps) console.log([step.file, step.sha256, step.afterTree].join("\t"));
NODE

  while IFS=$'\t' read -r file sha expected; do
    printf '%s  %s\n' "$sha" "$DOCS_DIR/$file" | sha256sum -c -
    git -C "$build/upstream" apply --check "$DOCS_DIR/$file"
    git -C "$build/upstream" apply "$DOCS_DIR/$file"
    git -C "$build/upstream" add -- packages/oauth-provider/src
    test "$(git -C "$build/upstream" write-tree)" = "$expected"
  done < "$build/source-trace.tsv"

  git -C "$build/upstream" diff --cached --check
  test "$(git -C "$build/upstream" hash-object pnpm-lock.yaml)" = "$LOCK_BLOB"
  git -C "$build/upstream" diff --exit-code
}

use_local_toolchain() {
  local build="$1"
  export PATH="$BASE_PATH" HOME="$build/home" XDG_CACHE_HOME="$build/cache"
  export TMPDIR="$build/tmp" COREPACK_HOME="$build/corepack" npm_config_store_dir="$build/store"
  export TURBO_TELEMETRY_DISABLED=1 BETTER_AUTH_TELEMETRY=false
  mkdir -p "$HOME" "$XDG_CACHE_HOME" "$TMPDIR" "$COREPACK_HOME" "$build/bin"
  cd "$build/upstream"
  test "$(corepack pnpm --version)" = 11.1.1
  cat > "$build/bin/pnpm" <<'SH'
#!/bin/sh
exec node "$COREPACK_HOME/v1/pnpm/11.1.1/bin/pnpm.mjs" "$@"
SH
  chmod 0755 "$build/bin/pnpm"
  export PATH="$build/bin:$BASE_PATH"
  test "$(pnpm --version)" = 11.1.1
}
~~~

## Build the two profiles

The toolchain shim keeps Turbo's child processes on the same pnpm as the workspace install. If the expected Corepack package layout is unavailable, stop and resolve the exact local toolchain; do not silently use the host pnpm.

~~~bash
CONSENT_BUILD="$WORK/consent-only"
prepare_source consent-only "$CONSENT_BUILD" ""
use_local_toolchain "$CONSENT_BUILD"
pnpm --filter @better-auth/root --filter @better-auth/oauth-provider... \
  install --frozen-lockfile --store-dir "$CONSENT_BUILD/store"
test "$(git hash-object pnpm-lock.yaml)" = "$LOCK_BLOB"
pnpm exec turbo run build --filter=@better-auth/oauth-provider --cache=local:rw --concurrency=2
~~~

For the second profile, replay all four diffs in a **second** checkout. Reuse copies of the validated consent run's frozen store, Corepack cache and unchanged built workspace peers, not its provider package or any writable dependency directory. The observed second install used zero downloads.

~~~bash
PREMINT_BUILD="$WORK/initial-pre-mint"
prepare_source initial-pre-mint "$PREMINT_BUILD" "$CONSENT_BUILD/upstream"
cp -a --reflink=auto "$CONSENT_BUILD/corepack" "$PREMINT_BUILD/corepack"
cp -a --reflink=auto "$CONSENT_BUILD/store" "$PREMINT_BUILD/store"
for path in "$CONSENT_BUILD"/upstream/packages/*/dist; do
  package_dir="$(dirname "$path")"
  name="$(basename "$package_dir")"
  if [ "$name" != oauth-provider ]; then
    cp -a --reflink=auto "$path" "$PREMINT_BUILD/upstream/packages/$name/dist"
    diff -qr "$path" "$PREMINT_BUILD/upstream/packages/$name/dist"
  fi
done
use_local_toolchain "$PREMINT_BUILD"
pnpm --filter @better-auth/root --filter @better-auth/oauth-provider... \
  install --offline --frozen-lockfile --store-dir "$PREMINT_BUILD/store"
test "$(git hash-object pnpm-lock.yaml)" = "$LOCK_BLOB"
pnpm --filter @better-auth/oauth-provider run build
~~~

## Verify loaded bytes and provider regressions

Run this against **both** builds before treating either as the tested package. It hashes every emitted provider file, verifies the two pinned dependency entries, checks that both load paths resolve to the same physical Core and checks that the compiled provider exports both the authorize and consent endpoints. It performs no requests. The exact bytes below are evidence for the tested Linux toolchain, not a guarantee of matching output on a different platform or dependency selection.

~~~bash
verify_build() {
  local profile="$1" build="$2"
  use_local_toolchain "$build"
  node --input-type=module - "$DOCS_DIR/source-manifest.json" "$profile" "$build/upstream" <<'NODE'
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
const [manifestFile, profile, root] = process.argv.slice(2);
const manifest = JSON.parse(readFileSync(manifestFile, "utf8"));
const provider = manifest.profiles[profile].provider;
const base = join(root, "packages/oauth-provider");
const digest = value => createHash("sha256").update(value).digest("hex");
const expectedFiles = Object.keys(provider.distFilesSha256).sort();
assert.deepEqual(readdirSync(join(base, "dist")).map(name => "dist/" + name).sort(), expectedFiles);
const lines = expectedFiles.map(file => {
  const hash = digest(readFileSync(join(base, file)));
  assert.equal(hash, provider.distFilesSha256[file], file);
  return hash + "  " + file + "\n";
});
assert.equal(digest(lines.join("")), provider.distManifestSha256);
for (const [file, hash] of Object.entries(manifest.sharedWorkspaceImportSha256))
  assert.equal(digest(readFileSync(join(root, file))), hash, file);
const entry = join(base, provider.entry);
const req = createRequire(entry);
const runtime = realpathSync(req.resolve("better-auth"));
const core = realpathSync(req.resolve("@better-auth/core/context"));
assert.equal(runtime, realpathSync(join(root, "packages/better-auth/dist/index.mjs")));
assert.equal(core, realpathSync(join(root, "packages/core/dist/context/index.mjs")));
assert.equal(core, realpathSync(createRequire(runtime).resolve("@better-auth/core/context")));
for (const pkg of ["oauth-provider", "better-auth", "core"])
  assert.equal(JSON.parse(readFileSync(join(root,"packages",pkg,"package.json"),"utf8")).version, "1.7.1");
const { oauthProvider } = await import(pathToFileURL(entry).href);
const plugin = oauthProvider({ loginPage: "/login", consentPage: "/consent", disableJwtPlugin: true });
assert.equal(plugin.id, "oauth-provider");
assert.equal(typeof plugin.endpoints.oauth2Authorize, "function");
assert.equal(typeof plugin.endpoints.oauth2Consent, "function");
console.log(profile + ": compiled provider and same-workspace import bytes verified");
NODE

  pnpm --filter @better-auth/oauth-provider run typecheck
  (
    cd "$build/upstream/packages/oauth-provider"
    pnpm exec vitest run --config ./vitest.config.ts --maxWorkers=2 \
      src/authorize.test.ts src/public-types.test.ts
  )
}
verify_build consent-only "$CONSENT_BUILD"
verify_build initial-pre-mint "$PREMINT_BUILD"
~~~

Both source typechecks and strict consumers of the emitted declarations passed. The two selected upstream files passed **51/51 on each profile**. The build lane did not issue tokens. The manifest also records the two optional private `pnpm pack` tarball digests as provenance; a tarball is not needed for this replay, and nothing here instructs publishing or installing it into DIM0.

## Native results and limits

The separately held fixture scripts and redacted archives are identified by filename and SHA-256 in the manifest; they are not duplicated here. If authorized fixture inputs are available, verify the script hash, use a **clean** separate application checkout on the exact manifest SHA/tree, verify the full matching `dist` profile above, and run in an empty disposable fixture directory with no ambient keys, OAuth exchange against an external host, or open listener. Replay the recorded fixture scripts and arguments as follows:

~~~bash
# Use the approved fixture script and do not source an application .env.
env -i PATH="$BASE_PATH" HOME="$FIXTURE_DIR" TMPDIR="$FIXTURE_DIR" NODE_ENV=test \
  NODE_NO_WARNINGS=1 BETTER_AUTH_TELEMETRY=false GIT_OPTIONAL_LOCKS=0 \
  node --experimental-transform-types "$FIXTURE_DIR/native-consent-only.mjs" \
  "$FIXTURE_APP" "$CONSENT_BUILD/upstream/packages/oauth-provider/dist/index.mjs" \
  2937b90445c8cf5569bd326d74d16ecdc749506a264c6a04adab0cefebd71e93

env -i PATH="$BASE_PATH" HOME="$FIXTURE_DIR" TMPDIR="$FIXTURE_DIR" NODE_ENV=test \
  NODE_NO_WARNINGS=1 BETTER_AUTH_TELEMETRY=false GIT_OPTIONAL_LOCKS=0 \
  node --experimental-transform-types "$FIXTURE_DIR/native-initial-page-exchange.mjs" \
  "$FIXTURE_APP" "$PREMINT_BUILD/upstream/packages/oauth-provider/dist/index.mjs" \
  2184a5adc441af9ee0775b45c3b38986130d1d45a3ce6fd7dd1e035bbcb28237 \
  introspect-BoBCGW3F.mjs \
  80658eab6fb8721f2ff99bbc29fb7fadf85c7d7f08c16625bfb86c0bcbf75667
~~~

- **Consent only:** the in-process Better Auth handler and synthetic signed session exercised the actual signed consent continuation. Temporary SQLite showed one native verification, then two application sidecar records, then code return; repeated approval was denied. No token endpoint or live grant ran. The native creation timestamp is rounded to seconds; the distinct precise observation is taken only after exact readback.
- **Initial exchange:** the in-process Better Auth handler accepted the initial Page-only S256 exchange, verified the genuine issuer signature and exact scope, audience and expiry, issued no refresh or ID token, and did not admit Board operations. After confirmed application Disconnect, the already-signed bearer was denied; one controlled post-sign Disconnect withheld the second response. This is observation of those schedules, not atomic signer/Disconnect, rollback or proof about all schedules.
- **Still not established by this packet:** production wiring, real account login, mounted OAuth/Page routes, canonical Jazz data/permissions or cross-browser acceptance. Native Jazz data-plane work is separate. The native OAuth fixtures use synthetic Page and membership authority and local disposable data only. Do not use this evidence to widen `board:read`/`board:write`, add refresh, enable the provider hooks by default, change dependencies, start CI, or deploy. Production enablement requires a separate reviewed decision and acceptance.
