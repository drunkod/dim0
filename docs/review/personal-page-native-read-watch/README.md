# DIM0 private Page — native OAuth + Jazz Read and Watch acceptance fixture

Exact published app `06f232a77de37fcec7ed543483aa4dcfdde04c92` tree `7984de0f493f0493383e5c392ef549d610164d3a`; Jazz schema tree `66cfdff618848b9ea7b6bc01521029ed3694273f`. Pinned Node 24.24 + `jazz-tools@2.0.0-beta.5` with its normal Node native addon `jazz-napi@2.0.0-beta.5`. It opens the local SQLite store under the fixture's temporary root and uses the exact private-policy configuration and generated schema.

Approved isolated Better Auth 1.7.1 workspace: source HEAD `2344536054f9164ca5d1670c270d299049ee233e`, verified protected approval + pre-mint staged vendor tree `3413c038cf8ed974dc38cc8dc7ff6d6a6226a51b`, compiled provider manifest SHA-256 `8ba911f3f43d84ad8d10e69720fc1e589b63c60080ef9a5636c11cb152496a16`. Requires the same physical auth core for issuer and provider. The fixture adapts the already independently run native S256 consent/JWT fixture, preserving source and runtime provenance checks.

## Reproduce in a ready isolated cloud runner

Use a clean detached exact app checkout with existing dependencies available (do not change package versions). This run uses previously prepared dependency directories symlinked only inside a disposable checkout; app/server and schema package.json byte identities and full Jazz schema tree match. No build or dependency installation was performed for this fixture. Use exact staged/tested vendor workspace and independently verify the full dist manifest at the OAuth provider package root before executing. Set `RUN_FIXTURE` to this directory's `run-fixture.mjs`, `FIXTURE` to an empty writable temporary directory and `APP_CHECKOUT` to the separate, unmodified exact revision. Set `VERIFIED_PROVIDER_DIST` to the ready, verified vendor dist. Never point it at working browser data or an actual account. The test login is part of the standalone disposable native provider only and is not an application fallback.

```sh
env -i PATH="$PATH" HOME="$FIXTURE" TMPDIR="$FIXTURE" NODE_ENV=test NODE_NO_WARNINGS=1 BETTER_AUTH_TELEMETRY_ENABLED=false GIT_OPTIONAL_LOCKS=0 \
  timeout 35s node --experimental-transform-types "$RUN_FIXTURE" \
  "$APP_CHECKOUT" "$VERIFIED_PROVIDER_DIST/index.mjs" \
  2184a5adc441af9ee0775b45c3b38986130d1d45a3ce6fd7dd1e035bbcb28237 \
  authorize-D1K2kRmi.mjs d88308bb1c29d65d4254a456704534c6cbeca12730224c9b18bbcfd7ccdad9ed
```

A and B use distinct provider-owned synthetic sessions, Jazz accounts/membership IDs and confirmed Page refs, same checked canonical private board/config Page identity. A native organizer fixture provides saved Card/Page Note and one active lifetime. Both JWTs are first exchanged with native S256 and checked with same-process real JWKS signature and origin/resource. The fixture passes authorized requests to the published Page bearer and Fetch Read/Watch modules, including the actual native Jazz provider and serializable transaction; no artificial Jazz adapter or manual observer emission is used. The injected Watch port is fixture-only glue over real native db.subscribe on the exact settings-row ID derived from trusted grant and the published committed Disconnect consumer. A physical browser, WebAuthn, production host/proxy and production Watch assembly were not tested.

Observed: A=v4 / B=v9 from distinct native protected rows; first SSE version matches each; actual committed Jazz A change produced just A's v5; B remained v9 and unwoken. Published ledger Disconnect committed v2, closed and detached only A; the same signed A credential was denied Read/Watch 404, and a later A store change produced no A watch callback. B stayed subscribed, received v10 and read v10 independently. Only synthetic fixture administration directly seeded/versioned temporary native settings rows. No Save handler or Page receipts, no Board admission, no opaque/refresh token rows, no production mount. Credentials were never printed or moved outside the process. Temporary native provider/Jazz SQLite roots were closed and removed.

This is native pinned provider and Jazz runtime integration on synthetic accounts in a standalone in-process Fetch handler; it is not acceptance of an application mount, browser, device, proxy or actual users. No product, deployment or CI file is touched or required by this test; the two files in this directory are standalone and never discovered as normal test files.
